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
const DISPATCH_READ_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'DISPATCH', 'QUALITY', 'SALES_HEAD', 'SALESPERSON'];
const DISPATCH_WRITE_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'DISPATCH'];
const createDispatchSchema = zod_1.z.object({
    orderId: zod_1.z.string().min(1),
    dispatchDate: zod_1.z.string().optional(),
    packingInstructions: zod_1.z.string().optional().nullable(),
    transporter: zod_1.z.string().optional().nullable(),
    vehicleNumber: zod_1.z.string().optional().nullable(),
    ewayBillNumber: zod_1.z.string().optional().nullable(),
    deliveryChallanNumber: zod_1.z.string().optional().nullable(),
    trackingDetails: zod_1.z.string().optional().nullable(),
    items: zod_1.z
        .array(zod_1.z.object({
        orderItemId: zod_1.z.string().min(1),
        itemId: zod_1.z.string().optional().nullable(),
        partCode: zod_1.z.string().min(1),
        description: zod_1.z.string().min(1),
        quantity: zod_1.z.number().positive(),
        unit: zod_1.z.string().optional().default('PCS'),
    }))
        .min(1, 'At least one dispatch item is required'),
});
const deliverSchema = zod_1.z.object({
    deliveredAt: zod_1.z.string().optional(),
    receivedByName: zod_1.z.string().optional().nullable(),
    proofOfDelivery: zod_1.z.string().optional().nullable(),
    remarks: zod_1.z.string().optional().nullable(),
});
// GET /dispatches/ready-orders - Orders ready or partially dispatched (Quality cleared)
router.get('/dispatches/ready-orders', (0, auth_1.requireRole)(...DISPATCH_READ_ROLES), async (req, res, next) => {
    try {
        const where = {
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
        const orders = await prisma_1.prisma.order.findMany({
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
    }
    catch (error) {
        next(error);
    }
});
// GET /dispatches - List dispatches
router.get('/dispatches', (0, auth_1.requireRole)(...DISPATCH_READ_ROLES), async (req, res, next) => {
    try {
        const where = {};
        if (req.user?.role === 'SALESPERSON') {
            where.order = {
                OR: [
                    { lead: { accountOwnerId: req.user.id } },
                    { customer: { accountOwnerId: req.user.id } },
                    { createdById: req.user.id },
                ],
            };
        }
        const dispatches = await prisma_1.prisma.dispatch.findMany({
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
    }
    catch (error) {
        next(error);
    }
});
// POST /dispatches - Create packing & dispatch (supports partial dispatch)
router.post('/dispatches', (0, auth_1.requireRole)(...DISPATCH_WRITE_ROLES), (0, validate_1.validate)(createDispatchSchema), async (req, res, next) => {
    try {
        const { orderId, dispatchDate, packingInstructions, transporter, vehicleNumber, ewayBillNumber, deliveryChallanNumber, trackingDetails, items, } = req.body;
        const currentUserId = req.user.id;
        const order = await prisma_1.prisma.order.findUnique({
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
        const dispatchNumber = await (0, erp_helpers_1.generateSequentialNumber)('DSP', async (prefix) => {
            const last = await prisma_1.prisma.dispatch.findFirst({
                where: { dispatchNumber: { startsWith: prefix } },
                orderBy: { dispatchNumber: 'desc' },
                select: { dispatchNumber: true },
            });
            return last?.dispatchNumber || null;
        });
        const createdDispatch = await prisma_1.prisma.$transaction(async (tx) => {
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
                        create: items.map((it) => ({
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
                    const inv = await (0, erp_helpers_1.ensureInventoryRecord)(tx, it.itemId);
                    const dispatchQty = Number(it.quantity);
                    const newPhysical = Math.max(0, Number(inv.physicalStock) - dispatchQty);
                    await tx.inventory.update({
                        where: { itemId: it.itemId },
                        data: {
                            physicalStock: newPhysical,
                            issuedQty: Number(inv.issuedQty) + dispatchQty,
                        },
                    });
                    const synced = await (0, erp_helpers_1.syncInventoryTotals)(tx, it.itemId);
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
        await (0, erp_helpers_1.notifyRoles)(['DIRECTOR'], {
            title: 'Dispatch Created',
            message: `Dispatch ${dispatchNumber} created for Sales Order ${order.orderNumber}${transporter ? ` via ${transporter}` : ''}.`,
            type: 'DISPATCH_CREATED',
            metadata: { dispatchId: createdDispatch.id, dispatchNumber, orderId },
        });
        await (0, erp_helpers_1.notifyUsers)([order.createdById, order.lead?.accountOwnerId], {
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
    }
    catch (error) {
        next(error);
    }
});
// POST /dispatches/:id/deliver - Confirm Customer Delivery & mark Order COMPLETED once all items delivered
router.post('/dispatches/:id/deliver', (0, auth_1.requireRole)(...DISPATCH_WRITE_ROLES), (0, validate_1.validate)(deliverSchema), async (req, res, next) => {
    try {
        const { id } = req.params;
        const { deliveredAt, receivedByName, proofOfDelivery, remarks } = req.body;
        const currentUserId = req.user.id;
        const dispatch = await prisma_1.prisma.dispatch.findUnique({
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
        const result = await prisma_1.prisma.$transaction(async (tx) => {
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
            }
            else {
                await tx.order.update({
                    where: { id: dispatch.orderId },
                    data: { erpStatus: 'DELIVERED', status: 'DELIVERED' },
                });
            }
            return confirmation;
        });
        await (0, erp_helpers_1.notifyRoles)(['DIRECTOR', 'SALES_HEAD'], {
            title: 'Delivery Confirmed',
            message: `Delivery confirmed for Dispatch ${dispatch.dispatchNumber} (Order: ${dispatch.order.orderNumber}).`,
            type: 'DELIVERY_CONFIRMED',
            metadata: { dispatchId: id, orderId: dispatch.orderId },
        });
        await (0, erp_helpers_1.notifyUsers)([dispatch.order.createdById, dispatch.order.lead?.accountOwnerId], {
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
    }
    catch (error) {
        next(error);
    }
});
// GET /dispatches/:id/pdf - Delivery Challan & Packing Slip PDF
router.get('/dispatches/:id/pdf', (0, auth_1.requireRole)(...DISPATCH_READ_ROLES), async (req, res, next) => {
    try {
        const dispatch = await prisma_1.prisma.dispatch.findUnique({
            where: { id: req.params.id },
            include: {
                order: { select: { orderNumber: true, customerPoNumber: true } },
                customer: true,
                dispatchedBy: { select: { firstName: true, lastName: true } },
                items: true,
                deliveryConfirmation: true,
            },
        });
        if (!dispatch) {
            res.status(404).json({ success: false, error: 'Dispatch record not found' });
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
            res.setHeader('Content-Disposition', `inline; filename="DeliveryChallan-${dispatch.dispatchNumber}.pdf"`);
            res.setHeader('Content-Length', buf.length);
            res.end(buf);
        });
        doc.fontSize(18).fillColor('#064e3b').text(companyName);
        doc.fontSize(9).fillColor('#475569').text(companyData.address || 'Industrial Sensors & Process Automation');
        if (companyData.gstNumber)
            doc.text(`GSTIN: ${companyData.gstNumber}`);
        doc.moveDown(0.8);
        doc.rect(40, doc.y, 515, 24).fillColor('#064e3b').fill();
        doc.fontSize(12).fillColor('#ffffff').text('DELIVERY CHALLAN & PACKING SLIP', 40, doc.y - 18, { align: 'center', width: 515 });
        doc.moveDown(1.2);
        const topY = doc.y;
        doc.fontSize(10).fillColor('#064e3b').text('Consignee / Customer:', 40, topY);
        doc.fontSize(9).fillColor('#0f172a').text(dispatch.customer.name, 40, topY + 14);
        if (dispatch.customer.address)
            doc.fillColor('#475569').text(dispatch.customer.address, 40, doc.y, { width: 250 });
        if (dispatch.customer.city)
            doc.text(`${dispatch.customer.city}${dispatch.customer.state ? `, ${dispatch.customer.state}` : ''}`);
        if (dispatch.customer.gstNumber)
            doc.text(`GSTIN: ${dispatch.customer.gstNumber}`);
        doc.fontSize(9).fillColor('#0f172a');
        doc.text(`Dispatch ID: ${dispatch.dispatchNumber}`, 320, topY, { align: 'right', width: 235 });
        doc.text(`Challan #: ${dispatch.deliveryChallanNumber || dispatch.dispatchNumber}`, 320, topY + 14, { align: 'right', width: 235 });
        doc.text(`Sales Order: ${dispatch.order.orderNumber}`, 320, topY + 28, { align: 'right', width: 235 });
        if (dispatch.order.customerPoNumber)
            doc.text(`Customer PO: ${dispatch.order.customerPoNumber}`, 320, topY + 42, { align: 'right', width: 235 });
        doc.text(`Dispatch Date: ${dispatch.dispatchDate.toISOString().split('T')[0]}`, 320, topY + 56, { align: 'right', width: 235 });
        let y = Math.max(doc.y + 15, topY + 85);
        doc.fontSize(8.5).fillColor('#334155').text(`Transporter: ${dispatch.transporter || 'N/A'}   |   Vehicle #: ${dispatch.vehicleNumber || 'N/A'}   |   E-Way Bill: ${dispatch.ewayBillNumber || 'N/A'}`, 40, y);
        y += 20;
        doc.rect(40, y, 515, 20).fillColor('#ecfdf5').fill();
        doc.fontSize(8.5).fillColor('#064e3b');
        doc.text('#', 45, y + 6);
        doc.text('Part Code', 70, y + 6);
        doc.text('Item Description', 165, y + 6);
        doc.text('Dispatched Qty', 430, y + 6, { width: 120, align: 'right' });
        y += 24;
        dispatch.items.forEach((it, idx) => {
            doc.fontSize(8.5).fillColor('#0f172a');
            doc.text(String(idx + 1), 45, y);
            doc.text(it.partCode, 70, y, { width: 90 });
            doc.text(it.description, 165, y, { width: 260 });
            doc.text(`${Number(it.quantity)} ${it.unit}`, 430, y, { width: 120, align: 'right' });
            y += 20;
        });
        if (dispatch.packingInstructions) {
            y += 12;
            doc.fontSize(9).fillColor('#064e3b').text('Packing Instructions:', 40, y);
            doc.fontSize(8.5).fillColor('#334155').text(dispatch.packingInstructions, 40, y + 14, { width: 515 });
        }
        doc.moveDown(3);
        doc.fontSize(8.5).fillColor('#64748b').text(`Prepared By: ${dispatch.dispatchedBy.firstName} ${dispatch.dispatchedBy.lastName}`, 40);
        doc.text(`Status: ${dispatch.status}`, 40);
        if (dispatch.deliveryConfirmation) {
            doc.fillColor('#065f46').text(`Delivered: ${dispatch.deliveryConfirmation.deliveredAt.toISOString().split('T')[0]} | Received By: ${dispatch.deliveryConfirmation.receivedByName || 'Confirmed'}`, 40);
        }
        doc.end();
    }
    catch (error) {
        next(error);
    }
});
exports.default = router;
