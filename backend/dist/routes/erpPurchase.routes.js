"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const pdfkit_1 = __importDefault(require("pdfkit"));
const prisma_1 = require("../lib/prisma");
const auth_1 = require("../middleware/auth");
const validate_1 = require("../middleware/validate");
const erp_helpers_1 = require("../lib/erp.helpers");
const router = (0, express_1.Router)();
router.use(auth_1.verifyToken);
const PURCHASE_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'PURCHASE_STORES'];
const DIRECTOR_ROLES = ['ADMINISTRATOR', 'DIRECTOR'];
// ─── SCHEMAS ───────────────────────────────────────────────
const vendorSchema = zod_1.z.object({
    name: zod_1.z.string().min(2, 'Vendor name is required'),
    contactPerson: zod_1.z.string().optional().nullable(),
    mobile: zod_1.z.string().optional().nullable(),
    email: zod_1.z.string().email().optional().or(zod_1.z.literal('')).nullable(),
    gstNumber: zod_1.z.string().optional().nullable(),
    address: zod_1.z.string().optional().nullable(),
    city: zod_1.z.string().optional().nullable(),
    state: zod_1.z.string().optional().nullable(),
    productCategory: zod_1.z.string().optional().nullable(),
    paymentTerms: zod_1.z.string().optional().nullable(),
    status: zod_1.z.enum(['ACTIVE', 'INACTIVE', 'BLACKLISTED']).optional().default('ACTIVE'),
});
const createPrSchema = zod_1.z.object({
    orderId: zod_1.z.string().optional().nullable(),
    preferredVendorId: zod_1.z.string().optional().nullable(),
    requiredDate: zod_1.z.string().optional().nullable(),
    reason: zod_1.z.string().min(2, 'Purchase reason is required'),
    supportingDoc: zod_1.z.string().optional().nullable(),
    items: zod_1.z
        .array(zod_1.z.object({
        itemId: zod_1.z.string().optional().nullable(),
        partCode: zod_1.z.string().min(1),
        partDescription: zod_1.z.string().min(1),
        requiredQty: zod_1.z.number().positive(),
        availableQty: zod_1.z.number().min(0).optional().default(0),
        deficiencyQty: zod_1.z.number().positive(),
        unit: zod_1.z.string().optional().default('PCS'),
    }))
        .min(1, 'At least one item is required'),
});
const createPoSchema = zod_1.z.object({
    purchaseRequestId: zod_1.z.string().optional().nullable(),
    vendorId: zod_1.z.string().min(1, 'Vendor is required'),
    expectedDeliveryDate: zod_1.z.string().optional().nullable(),
    paymentTerms: zod_1.z.string().optional().nullable(),
    currency: zod_1.z.string().optional().default('INR'),
    notes: zod_1.z.string().optional().nullable(),
    items: zod_1.z
        .array(zod_1.z.object({
        itemId: zod_1.z.string().optional().nullable(),
        partCode: zod_1.z.string().min(1),
        partDescription: zod_1.z.string().min(1),
        quantity: zod_1.z.number().positive(),
        unit: zod_1.z.string().optional().default('PCS'),
        unitPrice: zod_1.z.number().min(0),
        taxRate: zod_1.z.number().min(0).max(100).optional().default(18),
    }))
        .min(1, 'At least one line item is required'),
});
const createGrnSchema = zod_1.z.object({
    purchaseOrderId: zod_1.z.string().min(1, 'Purchase Order is required'),
    invoiceNumber: zod_1.z.string().min(1, 'Supplier invoice number is required'),
    receivedDate: zod_1.z.string().optional(),
    notes: zod_1.z.string().optional().nullable(),
    items: zod_1.z
        .array(zod_1.z.object({
        poItemId: zod_1.z.string().optional().nullable(),
        itemId: zod_1.z.string().optional().nullable(),
        partCode: zod_1.z.string().min(1),
        partDescription: zod_1.z.string().min(1),
        receivedQty: zod_1.z.number().positive(),
        acceptedQty: zod_1.z.number().min(0),
        rejectedQty: zod_1.z.number().min(0).default(0),
        batchNumber: zod_1.z.string().optional().nullable(),
        inspectionRemarks: zod_1.z.string().optional().nullable(),
        unit: zod_1.z.string().optional().default('PCS'),
    }))
        .min(1, 'At least one received item is required'),
});
// ─── VENDOR MASTER ─────────────────────────────────────────
router.get('/vendors', (0, auth_1.requireRole)(...PURCHASE_ROLES), async (req, res, next) => {
    try {
        const search = req.query.search?.trim();
        const where = {};
        if (search) {
            where.OR = [
                { vendorCode: { contains: search, mode: 'insensitive' } },
                { name: { contains: search, mode: 'insensitive' } },
                { productCategory: { contains: search, mode: 'insensitive' } },
                { city: { contains: search, mode: 'insensitive' } },
            ];
        }
        const vendors = await prisma_1.prisma.vendor.findMany({
            where,
            include: { _count: { select: { purchaseOrders: true, goodsReceipts: true } } },
            orderBy: { createdAt: 'desc' },
        });
        res.json({ success: true, data: vendors });
    }
    catch (error) {
        next(error);
    }
});
router.post('/vendors', (0, auth_1.requireRole)(...PURCHASE_ROLES), (0, validate_1.validate)(vendorSchema), async (req, res, next) => {
    try {
        const vendorCode = await (0, erp_helpers_1.generateSequentialNumber)('VND', async (prefix) => {
            const last = await prisma_1.prisma.vendor.findFirst({
                where: { vendorCode: { startsWith: prefix } },
                orderBy: { vendorCode: 'desc' },
                select: { vendorCode: true },
            });
            return last?.vendorCode || null;
        }, false);
        const vendor = await prisma_1.prisma.vendor.create({
            data: { ...req.body, vendorCode, email: req.body.email || null },
        });
        res.status(201).json({ success: true, data: vendor, message: `Vendor ${vendorCode} created` });
    }
    catch (error) {
        next(error);
    }
});
router.put('/vendors/:id', (0, auth_1.requireRole)(...PURCHASE_ROLES), (0, validate_1.validate)(vendorSchema.partial()), async (req, res, next) => {
    try {
        const updated = await prisma_1.prisma.vendor.update({
            where: { id: req.params.id },
            data: { ...req.body, email: req.body.email || null },
        });
        res.json({ success: true, data: updated, message: 'Vendor updated successfully' });
    }
    catch (error) {
        next(error);
    }
});
// ─── PURCHASE REQUESTS & MATERIAL DEFICIENCIES ─────────────
router.get('/purchase-requests/deficiencies', (0, auth_1.requireRole)(...PURCHASE_ROLES), async (_req, res, next) => {
    try {
        // Find ProductionMaterialRequirements where issuedQty < requiredQty and Central Store available < shortage
        const pendingOrders = await prisma_1.prisma.productionOrder.findMany({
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
        const deficiencies = [];
        for (const po of pendingOrders) {
            for (const mat of po.materials) {
                const remainingReq = Math.max(0, Number(mat.requiredQty) - Number(mat.issuedQty));
                const available = Number(mat.item?.inventory?.availableStock ?? mat.item?.currentStock ?? 0);
                const reservedForThisOrder = await prisma_1.prisma.stockReservation.aggregate({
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
    }
    catch (error) {
        next(error);
    }
});
router.get('/purchase-requests', (0, auth_1.requireRole)(...PURCHASE_ROLES), async (req, res, next) => {
    try {
        const status = req.query.status;
        const where = {};
        if (status)
            where.status = status;
        const prs = await prisma_1.prisma.purchaseRequest.findMany({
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
    }
    catch (error) {
        next(error);
    }
});
router.post('/purchase-requests', (0, auth_1.requireRole)(...PURCHASE_ROLES), (0, validate_1.validate)(createPrSchema), async (req, res, next) => {
    try {
        const { orderId, preferredVendorId, requiredDate, reason, supportingDoc, items } = req.body;
        const currentUserId = req.user.id;
        const prNumber = await (0, erp_helpers_1.generateSequentialNumber)('PR', async (prefix) => {
            const last = await prisma_1.prisma.purchaseRequest.findFirst({
                where: { prNumber: { startsWith: prefix } },
                orderBy: { prNumber: 'desc' },
                select: { prNumber: true },
            });
            return last?.prNumber || null;
        });
        const pr = await prisma_1.prisma.purchaseRequest.create({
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
                    create: items.map((it) => ({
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
        await (0, erp_helpers_1.recordApprovalLog)({
            entityType: 'PURCHASE_REQUEST',
            entityId: pr.id,
            entityNumber: prNumber,
            action: 'SUBMITTED',
            remarks: reason,
            actedById: currentUserId,
        });
        await (0, erp_helpers_1.notifyRoles)(['DIRECTOR'], {
            title: 'Purchase Approval Required',
            message: `Purchase Request ${prNumber} has been submitted for Director approval (${reason}).`,
            type: 'PURCHASE_APPROVAL_REQUIRED',
            metadata: { purchaseRequestId: pr.id, prNumber },
        });
        res.status(201).json({ success: true, data: pr, message: `Purchase Request ${prNumber} submitted for approval` });
    }
    catch (error) {
        next(error);
    }
});
router.put('/purchase-requests/:id/approval', (0, auth_1.requireRole)(...DIRECTOR_ROLES), async (req, res, next) => {
    try {
        const { id } = req.params;
        const { action, remarks } = req.body; // APPROVED | REJECTED | REVISION_REQUESTED
        if (!['APPROVED', 'REJECTED', 'REVISION_REQUESTED'].includes(action)) {
            res.status(400).json({ success: false, error: 'Invalid approval action' });
            return;
        }
        const pr = await prisma_1.prisma.purchaseRequest.findUnique({ where: { id } });
        if (!pr) {
            res.status(404).json({ success: false, error: 'Purchase Request not found' });
            return;
        }
        const statusMap = {
            APPROVED: 'APPROVED',
            REJECTED: 'REJECTED',
            REVISION_REQUESTED: 'REVISION_REQUESTED',
        };
        const updated = await prisma_1.prisma.purchaseRequest.update({
            where: { id },
            data: {
                approvalStatus: action,
                status: statusMap[action],
                approvedById: req.user.id,
                approvedAt: new Date(),
                approvalRemarks: remarks || null,
            },
        });
        await (0, erp_helpers_1.recordApprovalLog)({
            entityType: 'PURCHASE_REQUEST',
            entityId: id,
            entityNumber: pr.prNumber,
            action,
            remarks,
            actedById: req.user.id,
        });
        await (0, erp_helpers_1.notifyUsers)([pr.requestedById], {
            title: `Purchase Request ${action.replace(/_/g, ' ')}`,
            message: `PR ${pr.prNumber} was ${action.toLowerCase().replace(/_/g, ' ')} by Director.${remarks ? ` Remarks: ${remarks}` : ''}`,
            type: action === 'APPROVED' ? 'PURCHASE_APPROVED' : 'PURCHASE_REJECTED',
            metadata: { purchaseRequestId: id, prNumber: pr.prNumber },
        });
        await (0, erp_helpers_1.notifyRoles)(['PURCHASE_STORES'], {
            title: `PR ${pr.prNumber} ${action.replace(/_/g, ' ')}`,
            message: `Director marked Purchase Request ${pr.prNumber} as ${action.replace(/_/g, ' ')}.`,
            type: action === 'APPROVED' ? 'PURCHASE_APPROVED' : 'PURCHASE_REJECTED',
            metadata: { purchaseRequestId: id, prNumber: pr.prNumber },
        });
        res.json({ success: true, data: updated, message: `Purchase Request ${pr.prNumber} ${action.toLowerCase()}` });
    }
    catch (error) {
        next(error);
    }
});
// ─── PURCHASE ORDERS & PO PDF ──────────────────────────────
router.get('/purchase-orders', (0, auth_1.requireRole)(...PURCHASE_ROLES), async (_req, res, next) => {
    try {
        const pos = await prisma_1.prisma.purchaseOrder.findMany({
            include: {
                vendor: true,
                purchaseRequest: { select: { id: true, prNumber: true } },
                items: true,
                _count: { select: { goodsReceipts: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json({ success: true, data: pos });
    }
    catch (error) {
        next(error);
    }
});
router.post('/purchase-orders', (0, auth_1.requireRole)(...PURCHASE_ROLES), (0, validate_1.validate)(createPoSchema), async (req, res, next) => {
    try {
        const { purchaseRequestId, vendorId, expectedDeliveryDate, paymentTerms, currency, notes, items } = req.body;
        const currentUserId = req.user.id;
        if (purchaseRequestId) {
            const pr = await prisma_1.prisma.purchaseRequest.findUnique({ where: { id: purchaseRequestId } });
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
        const poNumber = await (0, erp_helpers_1.generateSequentialNumber)('PO', async (prefix) => {
            const last = await prisma_1.prisma.purchaseOrder.findFirst({
                where: { poNumber: { startsWith: prefix } },
                orderBy: { poNumber: 'desc' },
                select: { poNumber: true },
            });
            return last?.poNumber || null;
        });
        let subtotal = 0;
        let taxAmount = 0;
        const computedItems = items.map((it) => {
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
        const po = await prisma_1.prisma.$transaction(async (tx) => {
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
    }
    catch (error) {
        next(error);
    }
});
router.get('/purchase-orders/:id/pdf', (0, auth_1.requireRole)(...PURCHASE_ROLES), async (req, res, next) => {
    try {
        const po = await prisma_1.prisma.purchaseOrder.findUnique({
            where: { id: req.params.id },
            include: { vendor: true, items: true, createdBy: { select: { firstName: true, lastName: true } } },
        });
        if (!po) {
            res.status(404).json({ success: false, error: 'Purchase Order not found' });
            return;
        }
        const companySetting = await prisma_1.prisma.setting.findUnique({ where: { key: 'company_profile' } });
        const companyData = companySetting?.value || {};
        const companyName = companyData.companyName || 'MV GREENTECH PVT LTD';
        const doc = new pdfkit_1.default({ margin: 40, size: 'A4' });
        const chunks = [];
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
        if (companyData.gstNumber)
            doc.text(`GSTIN: ${companyData.gstNumber}`);
        doc.moveDown(0.8);
        doc.rect(40, doc.y, 515, 24).fillColor('#064e3b').fill();
        doc.fontSize(12).fillColor('#ffffff').text('PURCHASE ORDER', 50, doc.y - 18, { align: 'center' });
        doc.moveDown(1.2);
        const topY = doc.y;
        doc.fontSize(10).fillColor('#064e3b').text('Supplier / Vendor:', 40, topY);
        doc.fontSize(9).fillColor('#0f172a').text(po.vendor.name, 40, topY + 14);
        if (po.vendor.address)
            doc.fillColor('#475569').text(po.vendor.address, 40, doc.y, { width: 250 });
        if (po.vendor.gstNumber)
            doc.text(`GSTIN: ${po.vendor.gstNumber}`);
        if (po.vendor.email)
            doc.text(`Email: ${po.vendor.email}`);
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
            if (po.paymentTerms)
                doc.text(`Payment Terms: ${po.paymentTerms}`);
            if (po.notes)
                doc.text(`Notes: ${po.notes}`);
        }
        doc.end();
    }
    catch (error) {
        next(error);
    }
});
// ─── GOODS RECEIPT NOTE (GRN) & MATERIAL INSPECTION ────────
router.get('/grns', (0, auth_1.requireRole)(...PURCHASE_ROLES), async (_req, res, next) => {
    try {
        const grns = await prisma_1.prisma.goodsReceipt.findMany({
            include: {
                purchaseOrder: { select: { id: true, poNumber: true, status: true } },
                vendor: { select: { id: true, vendorCode: true, name: true } },
                receivedBy: { select: { firstName: true, lastName: true } },
                items: true,
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json({ success: true, data: grns });
    }
    catch (error) {
        next(error);
    }
});
router.post('/grns', (0, auth_1.requireRole)(...PURCHASE_ROLES), (0, validate_1.validate)(createGrnSchema), async (req, res, next) => {
    try {
        const { purchaseOrderId, invoiceNumber, receivedDate, notes, items } = req.body;
        const currentUserId = req.user.id;
        const po = await prisma_1.prisma.purchaseOrder.findUnique({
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
        const grnNumber = await (0, erp_helpers_1.generateSequentialNumber)('GRN', async (prefix) => {
            const last = await prisma_1.prisma.goodsReceipt.findFirst({
                where: { grnNumber: { startsWith: prefix } },
                orderBy: { grnNumber: 'desc' },
                select: { grnNumber: true },
            });
            return last?.grnNumber || null;
        });
        const createdGrn = await prisma_1.prisma.$transaction(async (tx) => {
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
                        create: items.map((it) => ({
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
                    const inv = await (0, erp_helpers_1.ensureInventoryRecord)(tx, it.itemId);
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
                    const synced = await (0, erp_helpers_1.syncInventoryTotals)(tx, it.itemId);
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
        await (0, erp_helpers_1.notifyRoles)(['PRODUCTION', 'DIRECTOR'], {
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
    }
    catch (error) {
        next(error);
    }
});
// GET /grns/:id/pdf - GRN & Inward Material Inspection Certificate PDF
router.get('/grns/:id/pdf', (0, auth_1.requireRole)(...PURCHASE_ROLES), async (req, res, next) => {
    try {
        const grn = await prisma_1.prisma.goodsReceipt.findUnique({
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
        const companySetting = await prisma_1.prisma.setting.findUnique({ where: { key: 'company_profile' } });
        const companyData = companySetting?.value || {};
        const companyName = companyData.companyName || 'MV GREENTECH PVT LTD';
        const doc = new pdfkit_1.default({ margin: 40, size: 'A4' });
        const chunks = [];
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
    }
    catch (error) {
        next(error);
    }
});
exports.default = router;
