import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { verifyToken, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { ensureInventoryRecord, syncInventoryTotals, notifyRoles } from '../lib/erp.helpers';

const router = Router();
router.use(verifyToken);

const INVENTORY_READ_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'PURCHASE_STORES', 'PRODUCTION', 'QUALITY', 'DISPATCH'];
const INVENTORY_WRITE_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'PURCHASE_STORES'];
const BOM_WRITE_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'PRODUCTION', 'PURCHASE_STORES'];

const adjustStockSchema = z.object({
  itemId: z.string().min(1),
  type: z.enum(['OPENING', 'ADJUSTMENT']),
  quantity: z.number(), // positive to add, negative to reduce on ADJUSTMENT; sets physical on OPENING if desired or adds
  minStockLevel: z.number().min(0).optional(),
  remarks: z.string().optional(),
});

const bomLineSchema = z.object({
  finishedItemId: z.string().min(1),
  componentItemId: z.string().min(1),
  requiredQty: z.number().positive(),
  unit: z.string().optional().default('PCS'),
  wastagePercent: z.number().min(0).max(100).optional().default(0),
  version: z.string().optional().default('v1.0'),
});

// ─── CENTRAL INVENTORY ─────────────────────────────────────

// GET /inventory - List all central store inventory (auto-syncs active Items)
router.get(
  '/inventory',
  requireRole(...INVENTORY_READ_ROLES),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const search = (req.query.search as string | undefined)?.trim();
      const filter = req.query.filter as string | undefined; // 'low_stock' | 'quarantined' | 'reserved'

      // Ensure every active Item has a central Inventory row
      const itemsWithoutInv = await prisma.item.findMany({
        where: { inventory: null },
        select: { id: true, currentStock: true, unit: true },
      });

      if (itemsWithoutInv.length > 0) {
        await prisma.inventory.createMany({
          data: itemsWithoutInv.map((item) => {
            const stock = Number(item.currentStock || 0);
            return {
              itemId: item.id,
              openingStock: stock,
              physicalStock: stock,
              availableStock: stock,
              unit: item.unit || 'PCS',
            };
          }),
          skipDuplicates: true,
        });
      }

      const where: any = {};
      if (search) {
        where.item = {
          OR: [
            { itemCode: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
            { productName: { contains: search, mode: 'insensitive' } },
            { category: { contains: search, mode: 'insensitive' } },
          ],
        };
      }

      const records = await prisma.inventory.findMany({
        where,
        include: {
          item: {
            select: {
              id: true,
              itemCode: true,
              productName: true,
              description: true,
              category: true,
              unit: true,
              status: true,
              hasBom: true,
              standardCost: true,
            },
          },
        },
        orderBy: { item: { itemCode: 'asc' } },
      });

      let filtered = records;
      if (filter === 'low_stock') {
        filtered = records.filter((r) => Number(r.availableStock) <= Number(r.minStockLevel));
      } else if (filter === 'quarantined') {
        filtered = records.filter((r) => Number(r.quarantinedQty) > 0);
      } else if (filter === 'reserved') {
        filtered = records.filter((r) => Number(r.reservedQty) > 0);
      }

      res.json({
        success: true,
        data: filtered,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /inventory/adjust - Update opening stock, minimum stock level, or manual adjustment
router.post(
  '/inventory/adjust',
  requireRole(...INVENTORY_WRITE_ROLES),
  validate(adjustStockSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { itemId, type, quantity, minStockLevel, remarks } = req.body;
      const currentUserId = req.user!.id;

      const updated = await prisma.$transaction(async (tx) => {
        const inv = await ensureInventoryRecord(tx, itemId);
        let newPhysical = Number(inv.physicalStock);
        let newOpening = Number(inv.openingStock);

        if (type === 'OPENING') {
          newOpening = Math.max(0, quantity);
          const diff = newOpening - Number(inv.openingStock);
          newPhysical = Math.max(0, newPhysical + diff);
        } else {
          newPhysical = Math.max(0, newPhysical + quantity);
        }

        await tx.inventory.update({
          where: { itemId },
          data: {
            openingStock: newOpening,
            physicalStock: newPhysical,
            minStockLevel: minStockLevel !== undefined ? minStockLevel : inv.minStockLevel,
          },
        });

        const synced = await syncInventoryTotals(tx, itemId);

        await tx.stockTransaction.create({
          data: {
            itemId,
            type,
            quantity,
            balanceAfter: synced.availableStock,
            referenceType: 'MANUAL',
            remarks: remarks || `${type} stock update`,
            createdById: currentUserId,
          },
        });

        return synced;
      });

      if (Number(updated.availableStock) <= Number(updated.minStockLevel) && Number(updated.minStockLevel) > 0) {
        const item = await prisma.item.findUnique({ where: { id: itemId }, select: { itemCode: true } });
        await notifyRoles(['PURCHASE_STORES', 'DIRECTOR'], {
          title: 'Low Stock Alert',
          message: `Part ${item?.itemCode || itemId} available stock (${updated.availableStock}) is at or below minimum level (${updated.minStockLevel}).`,
          type: 'LOW_STOCK',
          metadata: { itemId },
        });
      }

      res.json({
        success: true,
        data: updated,
        message: 'Central inventory updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /inventory/:itemId/transactions - Stock movement history & reservations for an item
router.get(
  '/inventory/:itemId/transactions',
  requireRole(...INVENTORY_READ_ROLES),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { itemId } = req.params;

      const [transactions, reservations] = await Promise.all([
        prisma.stockTransaction.findMany({
          where: { itemId },
          include: {
            createdBy: { select: { firstName: true, lastName: true, role: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        prisma.stockReservation.findMany({
          where: { itemId, status: 'ACTIVE' },
          include: {
            order: { select: { id: true, orderNumber: true, customer: { select: { name: true } } } },
          },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      res.json({
        success: true,
        data: { transactions, reservations },
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── BILL OF MATERIALS (BOM) ───────────────────────────────

// GET /bom - List all active BOM mappings
router.get(
  '/bom',
  requireRole(...INVENTORY_READ_ROLES),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const finishedItemId = req.query.finishedItemId as string | undefined;

      const boms = await prisma.productBom.findMany({
        where: finishedItemId ? { finishedItemId } : undefined,
        include: {
          finishedItem: { select: { id: true, itemCode: true, productName: true, description: true, unit: true } },
          componentItem: {
            select: {
              id: true,
              itemCode: true,
              productName: true,
              description: true,
              unit: true,
              inventory: { select: { availableStock: true, physicalStock: true } },
            },
          },
        },
        orderBy: [{ finishedItem: { itemCode: 'asc' } }, { componentItem: { itemCode: 'asc' } }],
      });

      res.json({ success: true, data: boms });
    } catch (error) {
      next(error);
    }
  }
);

// POST /bom - Add or update a BOM line item
router.post(
  '/bom',
  requireRole(...BOM_WRITE_ROLES),
  validate(bomLineSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { finishedItemId, componentItemId, requiredQty, unit, wastagePercent, version } = req.body;

      if (finishedItemId === componentItemId) {
        res.status(400).json({ success: false, error: 'A product cannot reference itself as a raw material component.' });
        return;
      }

      const bom = await prisma.$transaction(async (tx) => {
        const upserted = await tx.productBom.upsert({
          where: {
            finishedItemId_componentItemId_version: {
              finishedItemId,
              componentItemId,
              version,
            },
          },
          update: {
            requiredQty,
            unit,
            wastagePercent,
            isActive: true,
          },
          create: {
            finishedItemId,
            componentItemId,
            requiredQty,
            unit,
            wastagePercent,
            version,
          },
          include: {
            finishedItem: { select: { itemCode: true, description: true } },
            componentItem: { select: { itemCode: true, description: true } },
          },
        });

        await tx.item.update({
          where: { id: finishedItemId },
          data: { hasBom: true },
        });

        return upserted;
      });

      res.status(201).json({
        success: true,
        data: bom,
        message: 'BOM component saved successfully',
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /bom/:id - Remove a BOM component
router.delete(
  '/bom/:id',
  requireRole(...BOM_WRITE_ROLES),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const existing = await prisma.productBom.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, error: 'BOM entry not found' });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.productBom.delete({ where: { id } });
        const remainingCount = await tx.productBom.count({
          where: { finishedItemId: existing.finishedItemId, isActive: true },
        });
        if (remainingCount === 0) {
          await tx.item.update({
            where: { id: existing.finishedItemId },
            data: { hasBom: false },
          });
        }
      });

      res.json({ success: true, message: 'BOM component removed' });
    } catch (error) {
      next(error);
    }
  }
);

// POST /bom/calculate - Preview raw material requirements + live store shortages for a given production qty
router.post(
  '/bom/calculate',
  requireRole(...INVENTORY_READ_ROLES),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { finishedItemId, quantity } = req.body;
      const qty = Number(quantity || 1);
      if (!finishedItemId || qty <= 0) {
        res.status(400).json({ success: false, error: 'finishedItemId and positive quantity are required' });
        return;
      }

      const bomLines = await prisma.productBom.findMany({
        where: { finishedItemId, isActive: true },
        include: {
          componentItem: {
            include: { inventory: true },
          },
        },
      });

      const requirements = bomLines.map((line) => {
        const baseReq = Number(line.requiredQty) * qty;
        const wastageMultiplier = 1 + Number(line.wastagePercent || 0) / 100;
        const totalRequired = Number((baseReq * wastageMultiplier).toFixed(2));
        const available = Number(line.componentItem.inventory?.availableStock ?? line.componentItem.currentStock ?? 0);
        const deficiency = Math.max(0, Number((totalRequired - available).toFixed(2)));

        return {
          componentItemId: line.componentItemId,
          partCode: line.componentItem.itemCode,
          description: line.componentItem.description,
          unit: line.unit,
          perUnitQty: Number(line.requiredQty),
          wastagePercent: Number(line.wastagePercent),
          totalRequired,
          availableStock: available,
          deficiencyQty: deficiency,
        };
      });

      res.json({ success: true, data: requirements });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
