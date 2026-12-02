import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { verifyToken, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  generateSequentialNumber,
  notifyRoles,
  notifyUsers,
  ensureInventoryRecord,
  syncInventoryTotals,
} from '../lib/erp.helpers';

const router = Router();
router.use(verifyToken);

const DISPATCH_READ_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'DISPATCH', 'QUALITY', 'SALES_HEAD', 'SALESPERSON'];
const DISPATCH_WRITE_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'DISPATCH'];

const createDispatchSchema = z.object({
  orderId: z.string().min(1),
  dispatchDate: z.string().optional(),
  packingInstructions: z.string().optional().nullable(),
  transporter: z.string().optional().nullable(),
  vehicleNumber: z.string().optional().nullable(),
  ewayBillNumber: z.string().optional().nullable(),
  deliveryChallanNumber: z.string().optional().nullable(),
  trackingDetails: z.string().optional().nullable(),
  items: z
    .array(
      z.object({
        orderItemId: z.string().min(1),
        itemId: z.string().optional().nullable(),
        partCode: z.string().min(1),
        description: z.string().min(1),
        quantity: z.number().positive(),
        unit: z.string().optional().default('PCS'),
      })
    )
    .min(1, 'At least one dispatch item is required'),
});

const deliverSchema = z.object({
  deliveredAt: z.string().optional(),
  receivedByName: z.string().optional().nullable(),
  proofOfDelivery: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
});

// GET /dispatches/ready-orders - Orders ready or partially dispatched (Quality cleared)
router.get(
  '/dispatches/ready-orders',
  requireRole(...DISPATCH_READ_ROLES),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const where: any = {
        approvalStatus: 'APPROVED',
        erpStatus: { in: ['READY_FOR_DISPATCH', 'PARTIALLY_DISPATCHED', 'DISPATCHED'] },
      };

      if (req.user?.role === 'SALESPERSON') {
        where.OR = [
          { lead: { accountOwnerId: req.user.id } },
          { customer: { accountOwnerId: req.user.id } },
          { createdById: req.user.id },
        ];
      }

      const orders = await prisma.order.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, city: true, address: true } },
          items: {
            include: {
              item: { select: { id: true, itemCode: true, description: true } },
            },
          },
          productionOrders: { select: { id: true, productionNumber: true, status: true } },
        },
        orderBy: { deliveryDate: 'asc' },
      });

      res.json({ success: true, data: orders });
    } catch (error) {
      next(error);
    }
  }
);

// GET /dispatches - List dispatches
router.get(
  '/dispatches',
  requireRole(...DISPATCH_READ_ROLES),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const where: any = {};
      if (req.user?.role === 'SALESPERSON') {
        where.order = {
          OR: [
            { lead: { accountOwnerId: req.user.id } },
            { customer: { accountOwnerId: req.user.id } },
            { createdById: req.user.id },
          ],
        };
      }

      const dispatches = await prisma.dispatch.findMany({
        where,
        include: {
          order: { select: { id: true, orderNumber: true, totalAmount: true, erpStatus: true } },
          customer: { select: { id: true, name: true, city: true } },
          dispatchedBy: { select: { firstName: true, lastName: true } },
          items: true,
          deliveryConfirmation: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      res.json({ success: true, data: dispatches });
    } catch (error) {
      next(error);
    }
  }
);

// POST /dispatches - Create packing & dispatch (supports partial dispatch)
router.post(
  '/dispatches',
  requireRole(...DISPATCH_WRITE_ROLES),
  validate(createDispatchSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        orderId,
        dispatchDate,
        packingInstructions,
        transporter,
        vehicleNumber,
        ewayBillNumber,
        deliveryChallanNumber,
        trackingDetails,
        items,
      } = req.body;
      const currentUserId = req.user!.id;

      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          items: true,
          lead: { select: { accountOwnerId: true } },
          productionOrders: true,
        },
      });

      if (!order) {
        res.status(404).json({ success: false, error: 'Sales Order not found' });
        return;
      }

      if (order.approvalStatus !== 'APPROVED') {
        res.status(403).json({ success: false, error: 'Sales Order must be approved by Director before dispatch.' });
        return;
      }

      // Enforce QC completion when production orders exist
      const hasIncompleteProd = order.productionOrders.some((p) => p.status !== 'COMPLETED');
      if (order.productionOrders.length > 0 && hasIncompleteProd) {
        res.status(400).json({
          success: false,
          error: 'Only Quality-approved finished products can be dispatched. Complete Quality Inspection first.',
        });
        return;
      }

      for (const reqItem of items) {
        const orderItem = order.items.find((oi) => oi.id === reqItem.orderItemId);
        if (!orderItem) {
          res.status(400).json({ success: false, error: `Order item ${reqItem.orderItemId} does not belong to this order.` });
          return;
        }
        const remainingQty = Number(orderItem.quantity) - Number(orderItem.dispatchedQty);
        if (Number(reqItem.quantity) > remainingQty + 0.001) {
          res.status(400).json({
            success: false,
            error: `Dispatch quantity (${reqItem.quantity}) exceeds remaining quantity (${remainingQty}) for ${reqItem.partCode}.`,
          });
          return;
        }
      }

      const dispatchNumber = await generateSequentialNumber('DSP', async (prefix) => {
        const last = await prisma.dispatch.findFirst({
          where: { dispatchNumber: { startsWith: prefix } },
          orderBy: { dispatchNumber: 'desc' },
          select: { dispatchNumber: true },
        });
        return last?.dispatchNumber || null;
      });

      const createdDispatch = await prisma.$transaction(async (tx) => {
        const dispatch = await tx.dispatch.create({
          data: {
            dispatchNumber,
            orderId,
            customerId: order.customerId,
            dispatchDate: dispatchDate ? new Date(dispatchDate) : new Date(),
            packingInstructions: packingInstructions || order.packingInstructions || null,
            transporter: transporter || null,
            vehicleNumber: vehicleNumber || null,
            ewayBillNumber: ewayBillNumber || null,
            deliveryChallanNumber: deliveryChallanNumber || null,
            trackingDetails: trackingDetails || null,
            status: 'DISPATCHED',
            dispatchedById: currentUserId,
            items: {
              create: items.map((it: any) => ({
                orderItemId: it.orderItemId,
                itemId: it.itemId || null,
                partCode: it.partCode,
                description: it.description,
                quantity: it.quantity,
                unit: it.unit || 'PCS',
              })),
            },
          },
          include: { items: true, customer: true },
        });

        // Update OrderItem dispatchedQty and deduct finished goods stock if tracked in Inventory
        for (const it of items) {
          await tx.orderItem.update({
            where: { id: it.orderItemId },
            data: { dispatchedQty: { increment: it.quantity } },
          });

          if (it.itemId) {
            const inv = await ensureInventoryRecord(tx, it.itemId);
            const dispatchQty = Number(it.quantity);
            const newPhysical = Math.max(0, Number(inv.physicalStock) - dispatchQty);
            await tx.inventory.update({
              where: { itemId: it.itemId },
              data: {
                physicalStock: newPhysical,
                issuedQty: Number(inv.issuedQty) + dispatchQty,
              },
            });
            const synced = await syncInventoryTotals(tx, it.itemId);

            await tx.stockTransaction.create({
              data: {
                itemId: it.itemId,
                type: 'DISPATCH',
                quantity: -dispatchQty,
                balanceAfter: synced.availableStock,
                referenceType: 'DISPATCH',
                referenceId: dispatch.id,
                referenceNumber: dispatchNumber,
                remarks: `Dispatched against SO ${order.orderNumber}${deliveryChallanNumber ? ` (DC: ${deliveryChallanNumber})` : ''}`,
                createdById: currentUserId,
              },
            });
          }
        }

        const updatedItems = await tx.orderItem.findMany({ where: { orderId } });
        const fullyDispatched = updatedItems.every((ui) => Number(ui.dispatchedQty) >= Number(ui.quantity));

        await tx.order.update({
          where: { id: orderId },
          data: {
            erpStatus: fullyDispatched ? 'DISPATCHED' : 'PARTIALLY_DISPATCHED',
            status: 'SHIPPED',
          },
        });

        return dispatch;
      });

      await notifyRoles(['DIRECTOR'], {
        title: 'Dispatch Created',
        message: `Dispatch ${dispatchNumber} created for Sales Order ${order.orderNumber}${transporter ? ` via ${transporter}` : ''}.`,
        type: 'DISPATCH_CREATED',
        metadata: { dispatchId: createdDispatch.id, dispatchNumber, orderId },
      });

      await notifyUsers([order.createdById, order.lead?.accountOwnerId], {
        title: 'Order Dispatched',
        message: `Sales Order ${order.orderNumber} has been dispatched (${dispatchNumber}).`,
        type: 'DISPATCH_CREATED',
        metadata: { dispatchId: createdDispatch.id, dispatchNumber, orderId },
      });

      res.status(201).json({
        success: true,
        data: createdDispatch,
        message: `Dispatch ${dispatchNumber} created successfully`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /dispatches/:id/deliver - Confirm Customer Delivery & mark Order COMPLETED once all items delivered
router.post(
  '/dispatches/:id/deliver',
  requireRole(...DISPATCH_WRITE_ROLES),
  validate(deliverSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { deliveredAt, receivedByName, proofOfDelivery, remarks } = req.body;
      const currentUserId = req.user!.id;

      const dispatch = await prisma.dispatch.findUnique({
        where: { id },
        include: {
          order: { include: { items: true, lead: { select: { accountOwnerId: true } } } },
        },
      });

      if (!dispatch) {
        res.status(404).json({ success: false, error: 'Dispatch record not found' });
        return;
      }

      if (dispatch.status === 'DELIVERED') {
        res.status(400).json({ success: false, error: 'Delivery is already confirmed for this dispatch' });
        return;
      }

      const result = await prisma.$transaction(async (tx) => {
        const confirmation = await tx.deliveryConfirmation.create({
          data: {
            dispatchId: id,
            deliveredAt: deliveredAt ? new Date(deliveredAt) : new Date(),
            receivedByName: receivedByName || null,
            proofOfDelivery: proofOfDelivery || null,
            remarks: remarks || null,
            confirmedById: currentUserId,
          },
        });

        await tx.dispatch.update({
          where: { id },
          data: { status: 'DELIVERED' },
        });

        // Order can ONLY be marked COMPLETED when ALL ordered quantities are dispatched AND ALL dispatches are DELIVERED
        const [allOrderItems, siblingDispatches] = await Promise.all([
          tx.orderItem.findMany({ where: { orderId: dispatch.orderId } }),
          tx.dispatch.findMany({ where: { orderId: dispatch.orderId } }),
        ]);

        const allQtyDispatched = allOrderItems.every((oi) => Number(oi.dispatchedQty) >= Number(oi.quantity));
        const allDispatchesDelivered = siblingDispatches.every((d) => d.id === id || d.status === 'DELIVERED');

        if (allQtyDispatched && allDispatchesDelivered) {
          await tx.order.update({
            where: { id: dispatch.orderId },
            data: { erpStatus: 'COMPLETED', status: 'COMPLETED' },
          });
        } else {
          await tx.order.update({
            where: { id: dispatch.orderId },
            data: { erpStatus: 'DELIVERED', status: 'DELIVERED' },
          });
        }

        return confirmation;
      });

      await notifyRoles(['DIRECTOR', 'SALES_HEAD'], {
        title: 'Delivery Confirmed',
        message: `Delivery confirmed for Dispatch ${dispatch.dispatchNumber} (Order: ${dispatch.order.orderNumber}).`,
        type: 'DELIVERY_CONFIRMED',
        metadata: { dispatchId: id, orderId: dispatch.orderId },
      });

      await notifyUsers([dispatch.order.createdById, dispatch.order.lead?.accountOwnerId], {
        title: 'Customer Delivery Confirmed',
        message: `Your customer's order ${dispatch.order.orderNumber} (${dispatch.dispatchNumber}) has been delivered!`,
        type: 'DELIVERY_CONFIRMED',
        metadata: { dispatchId: id, orderId: dispatch.orderId },
      });

      res.status(201).json({
        success: true,
        data: result,
        message: `Delivery confirmed for ${dispatch.dispatchNumber}`,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
