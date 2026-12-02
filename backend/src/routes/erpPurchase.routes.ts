import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import PDFDocument from 'pdfkit';
import { prisma } from '../lib/prisma';
import { verifyToken, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  generateSequentialNumber,
  notifyRoles,
  notifyUsers,
  recordApprovalLog,
  ensureInventoryRecord,
  syncInventoryTotals,
} from '../lib/erp.helpers';

const router = Router();
router.use(verifyToken);

const PURCHASE_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'PURCHASE_STORES'];
const DIRECTOR_ROLES = ['ADMINISTRATOR', 'DIRECTOR'];

// ─── SCHEMAS ───────────────────────────────────────────────

const vendorSchema = z.object({
  name: z.string().min(2, 'Vendor name is required'),
  contactPerson: z.string().optional().nullable(),
  mobile: z.string().optional().nullable(),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  gstNumber: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  productCategory: z.string().optional().nullable(),
  paymentTerms: z.string().optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'BLACKLISTED']).optional().default('ACTIVE'),
});

const createPrSchema = z.object({
  orderId: z.string().optional().nullable(),
  preferredVendorId: z.string().optional().nullable(),
  requiredDate: z.string().optional().nullable(),
  reason: z.string().min(2, 'Purchase reason is required'),
  supportingDoc: z.string().optional().nullable(),
  items: z
    .array(
      z.object({
        itemId: z.string().optional().nullable(),
        partCode: z.string().min(1),
        partDescription: z.string().min(1),
        requiredQty: z.number().positive(),
        availableQty: z.number().min(0).optional().default(0),
        deficiencyQty: z.number().positive(),
        unit: z.string().optional().default('PCS'),
      })
    )
    .min(1, 'At least one item is required'),
});

const createPoSchema = z.object({
  purchaseRequestId: z.string().optional().nullable(),
  vendorId: z.string().min(1, 'Vendor is required'),
  expectedDeliveryDate: z.string().optional().nullable(),
  paymentTerms: z.string().optional().nullable(),
  currency: z.string().optional().default('INR'),
  notes: z.string().optional().nullable(),
  items: z
    .array(
      z.object({
        itemId: z.string().optional().nullable(),
        partCode: z.string().min(1),
        partDescription: z.string().min(1),
        quantity: z.number().positive(),
        unit: z.string().optional().default('PCS'),
        unitPrice: z.number().min(0),
        taxRate: z.number().min(0).max(100).optional().default(18),
      })
    )
    .min(1, 'At least one line item is required'),
});

const createGrnSchema = z.object({
  purchaseOrderId: z.string().min(1, 'Purchase Order is required'),
  invoiceNumber: z.string().min(1, 'Supplier invoice number is required'),
  receivedDate: z.string().optional(),
  notes: z.string().optional().nullable(),
  items: z
    .array(
      z.object({
        poItemId: z.string().optional().nullable(),
        itemId: z.string().optional().nullable(),
        partCode: z.string().min(1),
        partDescription: z.string().min(1),
        receivedQty: z.number().positive(),
        acceptedQty: z.number().min(0),
        rejectedQty: z.number().min(0).default(0),
        batchNumber: z.string().optional().nullable(),
        inspectionRemarks: z.string().optional().nullable(),
        unit: z.string().optional().default('PCS'),
      })
    )
    .min(1, 'At least one received item is required'),
});

// ─── VENDOR MASTER ─────────────────────────────────────────

router.get('/vendors', requireRole(...PURCHASE_ROLES), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = (req.query.search as string | undefined)?.trim();
    const where: any = {};
    if (search) {
      where.OR = [
        { vendorCode: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
        { productCategory: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } },
      ];
    }

    const vendors = await prisma.vendor.findMany({
      where,
      include: { _count: { select: { purchaseOrders: true, goodsReceipts: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: vendors });
  } catch (error) {
    next(error);
  }
});

router.post(
  '/vendors',
  requireRole(...PURCHASE_ROLES),
  validate(vendorSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const vendorCode = await generateSequentialNumber(
        'VND',
        async (prefix) => {
          const last = await prisma.vendor.findFirst({
            where: { vendorCode: { startsWith: prefix } },
            orderBy: { vendorCode: 'desc' },
            select: { vendorCode: true },
          });
          return last?.vendorCode || null;
        },
        false
      );

      const vendor = await prisma.vendor.create({
        data: { ...req.body, vendorCode, email: req.body.email || null },
      });

      res.status(201).json({ success: true, data: vendor, message: `Vendor ${vendorCode} created` });
    } catch (error) {
      next(error);
    }
  }
);

router.put(
  '/vendors/:id',
  requireRole(...PURCHASE_ROLES),
  validate(vendorSchema.partial()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = await prisma.vendor.update({
        where: { id: req.params.id },
        data: { ...req.body, email: req.body.email || null },
      });
      res.json({ success: true, data: updated, message: 'Vendor updated successfully' });
    } catch (error) {
      next(error);
    }
  }
);

// ─── PURCHASE REQUESTS & MATERIAL DEFICIENCIES ─────────────

router.get(
  '/purchase-requests/deficiencies',
  requireRole(...PURCHASE_ROLES),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      // Find ProductionMaterialRequirements where issuedQty < requiredQty and Central Store available < shortage
      const pendingOrders = await prisma.productionOrder.findMany({
        where: { status: { in: ['MATERIAL_PENDING', 'PENDING', 'PLANNED'] } },
        include: {
          order: { select: { id: true, orderNumber: true, deliveryDate: true, customer: { select: { name: true } } } },
          materials: {
            include: {
              item: {
                include: { inventory: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      const deficiencies: any[] = [];
      for (const po of pendingOrders) {
        for (const mat of po.materials) {
          const remainingReq = Math.max(0, Number(mat.requiredQty) - Number(mat.issuedQty));
          const available = Number(mat.item?.inventory?.availableStock ?? mat.item?.currentStock ?? 0);
          const reservedForThisOrder = await prisma.stockReservation.aggregate({
            where: { orderId: po.orderId, itemId: mat.itemId || '', status: 'ACTIVE' },
            _sum: { quantity: true },
          });
          const coveredByRes = Number(reservedForThisOrder._sum.quantity || 0);
          const shortage = Math.max(0, Number((remainingReq - coveredByRes - available).toFixed(2)));
          if (shortage > 0) {
            deficiencies.push({
              productionOrderId: po.id,
              productionNumber: po.productionNumber,
              orderId: po.orderId,
              orderNumber: po.order.orderNumber,
              customerName: po.order.customer.name,
              deliveryDate: po.order.deliveryDate,
              itemId: mat.itemId,
              partCode: mat.partCode,
              partDescription: mat.partDescription,
              requiredQty: remainingReq,
              availableQty: available + coveredByRes,
              deficiencyQty: shortage,
              unit: mat.unit,
            });
          }
        }
      }

      res.json({ success: true, data: deficiencies });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/purchase-requests',
  requireRole(...PURCHASE_ROLES),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = req.query.status as string | undefined;
      const where: any = {};
      if (status) where.status = status;

      const prs = await prisma.purchaseRequest.findMany({
        where,
        include: {
          order: { select: { id: true, orderNumber: true, customer: { select: { name: true } } } },
          preferredVendor: { select: { id: true, vendorCode: true, name: true } },
          requestedBy: { select: { firstName: true, lastName: true } },
          items: true,
          purchaseOrders: { select: { id: true, poNumber: true, status: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      res.json({ success: true, data: prs });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/purchase-requests',
  requireRole(...PURCHASE_ROLES),
  validate(createPrSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { orderId, preferredVendorId, requiredDate, reason, supportingDoc, items } = req.body;
      const currentUserId = req.user!.id;

      const prNumber = await generateSequentialNumber('PR', async (prefix) => {
        const last = await prisma.purchaseRequest.findFirst({
          where: { prNumber: { startsWith: prefix } },
          orderBy: { prNumber: 'desc' },
          select: { prNumber: true },
        });
        return last?.prNumber || null;
      });

      const pr = await prisma.purchaseRequest.create({
        data: {
          prNumber,
          orderId: orderId || null,
          preferredVendorId: preferredVendorId || null,
          requiredDate: requiredDate ? new Date(requiredDate) : null,
          reason,
          supportingDoc: supportingDoc || null,
          approvalStatus: 'PENDING',
          status: 'PENDING_APPROVAL',
          requestedById: currentUserId,
          items: {
            create: items.map((it: any) => ({
              itemId: it.itemId || null,
              partCode: it.partCode,
              partDescription: it.partDescription,
              requiredQty: it.requiredQty,
              availableQty: it.availableQty || 0,
              deficiencyQty: it.deficiencyQty,
              unit: it.unit || 'PCS',
            })),
          },
        },
        include: { items: true, preferredVendor: true },
      });

      await recordApprovalLog({
        entityType: 'PURCHASE_REQUEST',
        entityId: pr.id,
        entityNumber: prNumber,
        action: 'SUBMITTED',
        remarks: reason,
        actedById: currentUserId,
      });

      await notifyRoles(['DIRECTOR'], {
        title: 'Purchase Approval Required',
        message: `Purchase Request ${prNumber} has been submitted for Director approval (${reason}).`,
        type: 'PURCHASE_APPROVAL_REQUIRED',
        metadata: { purchaseRequestId: pr.id, prNumber },
      });

      res.status(201).json({ success: true, data: pr, message: `Purchase Request ${prNumber} submitted for approval` });
    } catch (error) {
      next(error);
    }
  }
);

router.put(
  '/purchase-requests/:id/approval',
  requireRole(...DIRECTOR_ROLES),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { action, remarks } = req.body; // APPROVED | REJECTED | REVISION_REQUESTED
      if (!['APPROVED', 'REJECTED', 'REVISION_REQUESTED'].includes(action)) {
        res.status(400).json({ success: false, error: 'Invalid approval action' });
        return;
      }

      const pr = await prisma.purchaseRequest.findUnique({ where: { id } });
      if (!pr) {
        res.status(404).json({ success: false, error: 'Purchase Request not found' });
        return;
      }

      const statusMap: Record<string, any> = {
        APPROVED: 'APPROVED',
        REJECTED: 'REJECTED',
        REVISION_REQUESTED: 'REVISION_REQUESTED',
      };

      const updated = await prisma.purchaseRequest.update({
        where: { id },
        data: {
          approvalStatus: action,
          status: statusMap[action],
          approvedById: req.user!.id,
          approvedAt: new Date(),
          approvalRemarks: remarks || null,
        },
      });

      await recordApprovalLog({
        entityType: 'PURCHASE_REQUEST',
        entityId: id,
        entityNumber: pr.prNumber,
        action,
        remarks,
        actedById: req.user!.id,
      });

      await notifyUsers([pr.requestedById], {
        title: `Purchase Request ${action.replace(/_/g, ' ')}`,
        message: `PR ${pr.prNumber} was ${action.toLowerCase().replace(/_/g, ' ')} by Director.${remarks ? ` Remarks: ${remarks}` : ''}`,
        type: action === 'APPROVED' ? 'PURCHASE_APPROVED' : 'PURCHASE_REJECTED',
        metadata: { purchaseRequestId: id, prNumber: pr.prNumber },
      });

      await notifyRoles(['PURCHASE_STORES'], {
        title: `PR ${pr.prNumber} ${action.replace(/_/g, ' ')}`,
        message: `Director marked Purchase Request ${pr.prNumber} as ${action.replace(/_/g, ' ')}.`,
        type: action === 'APPROVED' ? 'PURCHASE_APPROVED' : 'PURCHASE_REJECTED',
        metadata: { purchaseRequestId: id, prNumber: pr.prNumber },
      });

      res.json({ success: true, data: updated, message: `Purchase Request ${pr.prNumber} ${action.toLowerCase()}` });
    } catch (error) {
      next(error);
    }
  }
);

// ─── PURCHASE ORDERS & PO PDF ──────────────────────────────

router.get(
  '/purchase-orders',
  requireRole(...PURCHASE_ROLES),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const pos = await prisma.purchaseOrder.findMany({
        include: {
          vendor: true,
          purchaseRequest: { select: { id: true, prNumber: true } },
          items: true,
          _count: { select: { goodsReceipts: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ success: true, data: pos });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/purchase-orders',
  requireRole(...PURCHASE_ROLES),
  validate(createPoSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { purchaseRequestId, vendorId, expectedDeliveryDate, paymentTerms, currency, notes, items } = req.body;
      const currentUserId = req.user!.id;

      if (purchaseRequestId) {
        const pr = await prisma.purchaseRequest.findUnique({ where: { id: purchaseRequestId } });
        if (!pr) {
          res.status(404).json({ success: false, error: 'Linked Purchase Request not found' });
          return;
        }
        if (pr.approvalStatus !== 'APPROVED') {
          res.status(403).json({
            success: false,
            error: 'Director approval is strictly required on the Purchase Request before issuing a Purchase Order.',
          });
          return;
        }
      }

      const poNumber = await generateSequentialNumber('PO', async (prefix) => {
        const last = await prisma.purchaseOrder.findFirst({
          where: { poNumber: { startsWith: prefix } },
          orderBy: { poNumber: 'desc' },
          select: { poNumber: true },
        });
        return last?.poNumber || null;
      });

      let subtotal = 0;
      let taxAmount = 0;
      const computedItems = items.map((it: any) => {
        const base = Number(it.quantity) * Number(it.unitPrice);
        const tax = (base * Number(it.taxRate || 0)) / 100;
        const lineTotal = base + tax;
        subtotal += base;
        taxAmount += tax;
        return {
          itemId: it.itemId || null,
          partCode: it.partCode,
          partDescription: it.partDescription,
          quantity: it.quantity,
          unit: it.unit || 'PCS',
          unitPrice: it.unitPrice,
          taxRate: it.taxRate || 0,
          lineTotal,
        };
      });

      const po = await prisma.$transaction(async (tx) => {
        const createdPo = await tx.purchaseOrder.create({
          data: {
            poNumber,
            purchaseRequestId: purchaseRequestId || null,
            vendorId,
            expectedDeliveryDate: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
            paymentTerms: paymentTerms || null,
            currency: currency || 'INR',
            subtotal,
            taxAmount,
            totalAmount: subtotal + taxAmount,
            notes: notes || null,
            status: 'ISSUED',
            createdById: currentUserId,
            items: { create: computedItems },
          },
          include: { vendor: true, items: true },
        });

        if (purchaseRequestId) {
          await tx.purchaseRequest.update({
            where: { id: purchaseRequestId },
            data: { status: 'PO_CREATED' },
          });
        }

        return createdPo;
      });

      res.status(201).json({ success: true, data: po, message: `Purchase Order ${poNumber} issued` });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/purchase-orders/:id/pdf',
  requireRole(...PURCHASE_ROLES),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const po = await prisma.purchaseOrder.findUnique({
        where: { id: req.params.id },
        include: { vendor: true, items: true, createdBy: { select: { firstName: true, lastName: true } } },
      });
      if (!po) {
        res.status(404).json({ success: false, error: 'Purchase Order not found' });
        return;
      }

      const companySetting = await prisma.setting.findUnique({ where: { key: 'company_profile' } });
      const companyData = (companySetting?.value as Record<string, any>) || {};
      const companyName = companyData.companyName || 'MV GREENTECH PVT LTD';

      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => {
        const buf = Buffer.concat(chunks);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="PO-${po.poNumber}.pdf"`);
        res.setHeader('Content-Length', buf.length);
        res.end(buf);
      });

      doc.fontSize(18).fillColor('#064e3b').text(companyName, { align: 'left' });
      doc.fontSize(9).fillColor('#475569').text(companyData.address || 'Industrial Sensors & Automation ERP');
      if (companyData.gstNumber) doc.text(`GSTIN: ${companyData.gstNumber}`);
      doc.moveDown(0.8);

      doc.rect(40, doc.y, 515, 24).fillColor('#064e3b').fill();
      doc.fontSize(12).fillColor('#ffffff').text('PURCHASE ORDER', 50, doc.y - 18, { align: 'center' });
      doc.moveDown(1.2);

      const topY = doc.y;
      doc.fontSize(10).fillColor('#064e3b').text('Supplier / Vendor:', 40, topY);
      doc.fontSize(9).fillColor('#0f172a').text(po.vendor.name, 40, topY + 14);
      if (po.vendor.address) doc.fillColor('#475569').text(po.vendor.address, 40, doc.y, { width: 250 });
      if (po.vendor.gstNumber) doc.text(`GSTIN: ${po.vendor.gstNumber}`);
      if (po.vendor.email) doc.text(`Email: ${po.vendor.email}`);

      doc.fontSize(9).fillColor('#0f172a');
      doc.text(`PO Number: ${po.poNumber}`, 330, topY, { align: 'right', width: 225 });
      doc.text(`Order Date: ${po.orderDate.toISOString().split('T')[0]}`, 330, topY + 14, { align: 'right', width: 225 });
      if (po.expectedDeliveryDate) {
        doc.text(`Expected Delivery: ${po.expectedDeliveryDate.toISOString().split('T')[0]}`, 330, topY + 28, {
          align: 'right',
          width: 225,
        });
      }
      doc.moveDown(3);

      let y = Math.max(doc.y + 10, topY + 80);
      doc.rect(40, y, 515, 20).fillColor('#ecfdf5').fill();
      doc.fontSize(8.5).fillColor('#064e3b');
      doc.text('#', 45, y + 6);
      doc.text('Part Code', 65, y + 6);
      doc.text('Description', 145, y + 6);
      doc.text('Qty', 310, y + 6, { width: 45, align: 'right' });
      doc.text('Rate', 360, y + 6, { width: 65, align: 'right' });
      doc.text('Tax%', 430, y + 6, { width: 35, align: 'right' });
      doc.text('Total', 470, y + 6, { width: 80, align: 'right' });
      y += 24;

      po.items.forEach((it, idx) => {
        doc.fontSize(8.5).fillColor('#1e293b');
        doc.text(String(idx + 1), 45, y);
        doc.text(it.partCode, 65, y, { width: 75 });
        doc.text(it.partDescription, 145, y, { width: 160 });
        doc.text(`${Number(it.quantity)} ${it.unit}`, 310, y, { width: 45, align: 'right' });
        doc.text(Number(it.unitPrice).toFixed(2), 360, y, { width: 65, align: 'right' });
        doc.text(`${Number(it.taxRate).toFixed(1)}%`, 430, y, { width: 35, align: 'right' });
        doc.text(Number(it.lineTotal).toFixed(2), 470, y, { width: 80, align: 'right' });
        y += 20;
      });

      y += 10;
      doc.moveTo(40, y).lineTo(555, y).strokeColor('#cbd5e1').stroke();
      y += 12;

      doc.fontSize(9).fillColor('#475569').text(`Subtotal: ${po.currency} ${Number(po.subtotal).toFixed(2)}`, 350, y, { align: 'right', width: 205 });
      y += 14;
      doc.text(`Tax: ${po.currency} ${Number(po.taxAmount).toFixed(2)}`, 350, y, { align: 'right', width: 205 });
      y += 16;
      doc.fontSize(11).fillColor('#064e3b').text(`Grand Total: ${po.currency} ${Number(po.totalAmount).toFixed(2)}`, 350, y, { align: 'right', width: 205 });

      if (po.paymentTerms || po.notes) {
        doc.moveDown(2);
        doc.fontSize(9).fillColor('#064e3b').text('Terms & Instructions:', 40);
        doc.fontSize(8).fillColor('#475569');
        if (po.paymentTerms) doc.text(`Payment Terms: ${po.paymentTerms}`);
        if (po.notes) doc.text(`Notes: ${po.notes}`);
      }

      doc.end();
    } catch (error) {
      next(error);
    }
  }
);

// ─── GOODS RECEIPT NOTE (GRN) & MATERIAL INSPECTION ────────

router.get('/grns', requireRole(...PURCHASE_ROLES), async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const grns = await prisma.goodsReceipt.findMany({
      include: {
        purchaseOrder: { select: { id: true, poNumber: true, status: true } },
        vendor: { select: { id: true, vendorCode: true, name: true } },
        receivedBy: { select: { firstName: true, lastName: true } },
        items: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: grns });
  } catch (error) {
    next(error);
  }
});

router.post(
  '/grns',
  requireRole(...PURCHASE_ROLES),
  validate(createGrnSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { purchaseOrderId, invoiceNumber, receivedDate, notes, items } = req.body;
      const currentUserId = req.user!.id;

      const po = await prisma.purchaseOrder.findUnique({
        where: { id: purchaseOrderId },
        include: { items: true },
      });
      if (!po) {
        res.status(404).json({ success: false, error: 'Purchase Order not found' });
        return;
      }

      for (const line of items) {
        if (Math.abs(Number(line.acceptedQty) + Number(line.rejectedQty) - Number(line.receivedQty)) > 0.001) {
          res.status(400).json({
            success: false,
            error: `For part ${line.partCode}, Accepted Qty + Rejected Qty must equal Received Qty.`,
          });
          return;
        }
      }

      const grnNumber = await generateSequentialNumber('GRN', async (prefix) => {
        const last = await prisma.goodsReceipt.findFirst({
          where: { grnNumber: { startsWith: prefix } },
          orderBy: { grnNumber: 'desc' },
          select: { grnNumber: true },
        });
        return last?.grnNumber || null;
      });

      const createdGrn = await prisma.$transaction(async (tx) => {
        const grn = await tx.goodsReceipt.create({
          data: {
            grnNumber,
            purchaseOrderId,
            vendorId: po.vendorId,
            invoiceNumber,
            receivedDate: receivedDate ? new Date(receivedDate) : new Date(),
            notes: notes || null,
            receivedById: currentUserId,
            items: {
              create: items.map((it: any) => ({
                poItemId: it.poItemId || null,
                itemId: it.itemId || null,
                partCode: it.partCode,
                partDescription: it.partDescription,
                receivedQty: it.receivedQty,
                acceptedQty: it.acceptedQty,
                rejectedQty: it.rejectedQty || 0,
                batchNumber: it.batchNumber || null,
                inspectionRemarks: it.inspectionRemarks || null,
                unit: it.unit || 'PCS',
              })),
            },
          },
          include: { items: true, vendor: true },
        });

        // Update PO Item received quantities & Central Store Inventory
        for (const it of items) {
          if (it.poItemId) {
            await tx.purchaseOrderItem.update({
              where: { id: it.poItemId },
              data: { receivedQty: { increment: it.receivedQty } },
            });
          }

          if (it.itemId) {
            const inv = await ensureInventoryRecord(tx, it.itemId);
            const acc = Number(it.acceptedQty);
            const rej = Number(it.rejectedQty || 0);

            // Physical stock reflects all physically stored units, quarantined holds rejected units,
            // so availableStock = physical - reserved - quarantined increases ONLY by acceptedQty!
            await tx.inventory.update({
              where: { itemId: it.itemId },
              data: {
                receivedQty: Number(inv.receivedQty) + acc + rej,
                physicalStock: Number(inv.physicalStock) + acc + rej,
                quarantinedQty: Number(inv.quarantinedQty) + rej,
              },
            });

            const synced = await syncInventoryTotals(tx, it.itemId);

            if (acc > 0) {
              await tx.stockTransaction.create({
                data: {
                  itemId: it.itemId,
                  type: 'GRN_ACCEPTED',
                  quantity: acc,
                  balanceAfter: synced.availableStock,
                  referenceType: 'GRN',
                  referenceId: grn.id,
                  referenceNumber: grnNumber,
                  remarks: `Accepted via ${grnNumber} (Inv: ${invoiceNumber}${it.batchNumber ? `, Batch: ${it.batchNumber}` : ''})`,
                  createdById: currentUserId,
                },
              });
            }

            if (rej > 0) {
              await tx.stockTransaction.create({
                data: {
                  itemId: it.itemId,
                  type: 'GRN_REJECTED',
                  quantity: rej,
                  balanceAfter: synced.availableStock,
                  referenceType: 'GRN',
                  referenceId: grn.id,
                  referenceNumber: grnNumber,
                  remarks: `Rejected/Quarantined via ${grnNumber}: ${it.inspectionRemarks || 'Failed inward inspection'}`,
                  createdById: currentUserId,
                },
              });
            }
          }
        }

        // Check if PO is fully or partially received
        const updatedPoItems = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId } });
        const allFullyReceived = updatedPoItems.every((pi) => Number(pi.receivedQty) >= Number(pi.quantity));

        await tx.purchaseOrder.update({
          where: { id: purchaseOrderId },
          data: { status: allFullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
        });

        return grn;
      });

      await notifyRoles(['PRODUCTION', 'DIRECTOR'], {
        title: 'Material Received in Store',
        message: `GRN ${grnNumber} recorded against PO ${po.poNumber} (Invoice: ${invoiceNumber}). Central inventory updated for accepted materials.`,
        type: 'MATERIAL_RECEIVED',
        metadata: { grnId: createdGrn.id, grnNumber, purchaseOrderId },
      });

      res.status(201).json({
        success: true,
        data: createdGrn,
        message: `GRN ${grnNumber} recorded and usable inventory updated`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /grns/:id/pdf - GRN & Inward Material Inspection Certificate PDF
router.get(
  '/grns/:id/pdf',
  requireRole(...PURCHASE_ROLES),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const grn = await prisma.goodsReceipt.findUnique({
        where: { id: req.params.id },
        include: {
          purchaseOrder: { select: { poNumber: true } },
          vendor: true,
          receivedBy: { select: { firstName: true, lastName: true } },
          items: true,
        },
      });
      if (!grn) {
        res.status(404).json({ success: false, error: 'GRN not found' });
        return;
      }

      const companySetting = await prisma.setting.findUnique({ where: { key: 'company_profile' } });
      const companyData = (companySetting?.value as Record<string, any>) || {};
      const companyName = companyData.companyName || 'MV GREENTECH PVT LTD';

      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => {
        const buf = Buffer.concat(chunks);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="GRN-${grn.grnNumber}.pdf"`);
        res.setHeader('Content-Length', buf.length);
        res.end(buf);
      });

      doc.fontSize(18).fillColor('#064e3b').text(companyName);
      doc.fontSize(9).fillColor('#475569').text('Central Store — Goods Receipt & Inward Inspection');
      doc.moveDown(0.8);

      doc.rect(40, doc.y, 515, 24).fillColor('#064e3b').fill();
      doc.fontSize(12).fillColor('#ffffff').text('GOODS RECEIPT NOTE (GRN)', 40, doc.y - 18, { align: 'center', width: 515 });
      doc.moveDown(1.2);

      const topY = doc.y;
      doc.fontSize(9).fillColor('#0f172a');
      doc.text(`GRN Number: ${grn.grnNumber}`, 40, topY);
      doc.text(`PO Reference: ${grn.purchaseOrder.poNumber}`, 40, topY + 14);
      doc.text(`Vendor: ${grn.vendor.name} (${grn.vendor.vendorCode})`, 40, topY + 28);
      doc.text(`Supplier Invoice #: ${grn.invoiceNumber}`, 320, topY, { align: 'right', width: 235 });
      doc.text(`Received Date: ${grn.receivedDate.toISOString().split('T')[0]}`, 320, topY + 14, { align: 'right', width: 235 });
      doc.text(`Inspector: ${grn.receivedBy.firstName} ${grn.receivedBy.lastName}`, 320, topY + 28, { align: 'right', width: 235 });

      let y = topY + 55;
      doc.rect(40, y, 515, 20).fillColor('#ecfdf5').fill();
      doc.fontSize(8.5).fillColor('#064e3b');
      doc.text('#', 45, y + 6);
      doc.text('Part Code', 65, y + 6);
      doc.text('Description', 145, y + 6);
      doc.text('Batch', 300, y + 6);
      doc.text('Recv', 360, y + 6, { width: 55, align: 'right' });
      doc.text('Accepted', 420, y + 6, { width: 65, align: 'right' });
      doc.text('Rejected', 490, y + 6, { width: 60, align: 'right' });
      y += 24;

      grn.items.forEach((it, idx) => {
        doc.fontSize(8.5).fillColor('#0f172a');
        doc.text(String(idx + 1), 45, y);
        doc.text(it.partCode, 65, y, { width: 75 });
        doc.text(it.partDescription, 145, y, { width: 150 });
        doc.text(it.batchNumber || '—', 300, y, { width: 55 });
        doc.text(`${Number(it.receivedQty)} ${it.unit}`, 360, y, { width: 55, align: 'right' });
        doc.fillColor('#065f46').text(String(Number(it.acceptedQty)), 420, y, { width: 65, align: 'right' });
        doc.fillColor(Number(it.rejectedQty) > 0 ? '#be123c' : '#475569').text(String(Number(it.rejectedQty)), 490, y, { width: 60, align: 'right' });
        y += 20;
      });

      doc.end();
    } catch (error) {
      next(error);
    }
  }
);

export default router;
