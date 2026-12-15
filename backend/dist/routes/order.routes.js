"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const auth_1 = require("../middleware/auth");
const validate_1 = require("../middleware/validate");
const erp_helpers_1 = require("../lib/erp.helpers");
const router = (0, express_1.Router)();
router.use(auth_1.verifyToken);
const orderStatusEnum = zod_1.z.enum([
    'PENDING_APPROVAL',
    'CONFIRMED',
    'IN_PRODUCTION',
    'SHIPPED',
    'DELIVERED',
    'COMPLETED',
    'CANCELLED',
]);
const updateOrderStatusSchema = zod_1.z.object({
    status: orderStatusEnum,
    notes: zod_1.z.string().optional().nullable(),
});
// GET / - List orders with filters & pagination (Role-scoped: Salesperson sees own orders without restricted PR/Vendor internals)
router.get('/', async (req, res, next) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.max(1, Math.min(500, parseInt(req.query.limit, 10) || 20));
        const skip = (page - 1) * limit;
        const { status, erpStatus, approvalStatus, customerId, leadId, quotationId, fromDate, toDate, search } = req.query;
        const where = {};
        if (req.user?.role === 'SALESPERSON') {
            where.OR = [
                { createdById: req.user.id },
                { lead: { accountOwnerId: req.user.id } },
                { customer: { accountOwnerId: req.user.id } },
            ];
        }
        if (status && Object.values(client_1.OrderStatus).includes(status)) {
            where.status = status;
        }
        if (erpStatus) {
            where.erpStatus = erpStatus;
        }
        if (approvalStatus) {
            where.approvalStatus = approvalStatus;
        }
        if (customerId) {
            where.customerId = customerId;
        }
        if (leadId) {
            where.leadId = leadId;
        }
        if (quotationId) {
            where.quotationId = quotationId;
        }
        if (fromDate || toDate) {
            where.orderDate = {};
            if (fromDate)
                where.orderDate.gte = new Date(fromDate);
            if (toDate) {
                const to = new Date(toDate);
                to.setHours(23, 59, 59, 999);
                where.orderDate.lte = to;
            }
        }
        if (search) {
            where.AND = [
                ...(where.AND || []),
                {
                    OR: [
                        { orderNumber: { contains: search, mode: 'insensitive' } },
                        { customerPoNumber: { contains: search, mode: 'insensitive' } },
                        { customer: { name: { contains: search, mode: 'insensitive' } } },
                    ],
                },
            ];
        }
        const isCrmSalesRep = req.user?.role === 'SALESPERSON' || req.user?.role === 'CUSTOMER_SUPPORT';
        const [total, orders] = await Promise.all([
            prisma_1.prisma.order.count({ where }),
            prisma_1.prisma.order.findMany({
                where,
                include: {
                    customer: { select: { id: true, name: true, city: true } },
                    quotation: { select: { id: true, quotationNumber: true } },
                    lead: { select: { id: true, leadNumber: true, customerName: true } },
                    items: true,
                    dispatches: {
                        select: {
                            id: true,
                            dispatchNumber: true,
                            status: true,
                            dispatchDate: true,
                            deliveryConfirmation: { select: { deliveredAt: true, receivedByName: true } },
                        },
                    },
                    ...(!isCrmSalesRep
                        ? {
                            productionOrders: {
                                select: { id: true, productionNumber: true, status: true, plannedQty: true, producedQty: true },
                            },
                            purchaseRequests: { select: { id: true, prNumber: true, status: true } },
                        }
                        : {}),
                    _count: { select: { items: true, productionOrders: true, dispatches: true } },
                },
                skip,
                take: limit,
                orderBy: { orderDate: 'desc' },
            }),
        ]);
        res.json({
            success: true,
            data: orders,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });
    }
    catch (error) {
        next(error);
    }
});
// GET /:id - Get order by ID with items and ERP progress
router.get('/:id', async (req, res, next) => {
    try {
        const { id } = req.params;
        const isCrmSalesRep = req.user?.role === 'SALESPERSON' || req.user?.role === 'CUSTOMER_SUPPORT';
        const order = await prisma_1.prisma.order.findUnique({
            where: { id },
            include: {
                customer: true,
                quotation: true,
                lead: {
                    select: {
                        id: true,
                        leadNumber: true,
                        customerName: true,
                        accountOwnerId: true,
                        accountOwner: { select: { id: true, firstName: true, lastName: true } },
                    },
                },
                items: {
                    include: {
                        item: { select: { id: true, itemCode: true, description: true } },
                    },
                },
                dispatches: { include: { items: true, deliveryConfirmation: true } },
                ...(!isCrmSalesRep
                    ? {
                        productionOrders: { include: { materials: true, qualityInspections: true } },
                        purchaseRequests: { include: { items: true } },
                        stockReservations: true,
                    }
                    : {}),
            },
        });
        if (!order) {
            res.status(404).json({ success: false, error: 'Order not found' });
            return;
        }
        if (req.user?.role === 'SALESPERSON' &&
            order.createdById !== req.user.id &&
            order.lead?.accountOwnerId !== req.user.id &&
            order.customer.accountOwnerId !== req.user.id) {
            res.status(403).json({ success: false, error: 'Access forbidden: You can only view orders for your customers' });
            return;
        }
        res.json({
            success: true,
            data: order,
        });
    }
    catch (error) {
        next(error);
    }
});
// PUT /:id/approval - Director Sales Order Approval -> Automatic Central Store Check, Reservation & Production Order Generation
router.put('/:id/approval', (0, auth_1.requireRole)('DIRECTOR', 'ADMINISTRATOR'), async (req, res, next) => {
    try {
        const { id } = req.params;
        const { action, remarks } = req.body; // APPROVED | REJECTED | REVISION_REQUESTED
        const currentUserId = req.user.id;
        if (!['APPROVED', 'REJECTED', 'REVISION_REQUESTED'].includes(action)) {
            res.status(400).json({ success: false, error: 'Invalid approval action' });
            return;
        }
        const order = await prisma_1.prisma.order.findUnique({
            where: { id },
            include: {
                customer: true,
                lead: { select: { accountOwnerId: true } },
                items: { include: { item: true } },
                productionOrders: true,
            },
        });
        if (!order) {
            res.status(404).json({ success: false, error: 'Sales Order not found' });
            return;
        }
        if (action !== 'APPROVED') {
            const updated = await prisma_1.prisma.order.update({
                where: { id },
                data: {
                    approvalStatus: action,
                    approvedById: currentUserId,
                    approvedAt: new Date(),
                    approvalRemarks: remarks || null,
                    erpStatus: action === 'REJECTED' ? 'REJECTED' : 'PENDING_APPROVAL',
                    status: action === 'REJECTED' ? 'CANCELLED' : 'PENDING_APPROVAL',
                },
            });
            await (0, erp_helpers_1.recordApprovalLog)({
                entityType: 'SALES_ORDER',
                entityId: id,
                entityNumber: order.orderNumber,
                action,
                remarks,
                actedById: currentUserId,
            });
            await (0, erp_helpers_1.notifyUsers)([order.createdById, order.lead?.accountOwnerId], {
                title: `Sales Order ${action.replace(/_/g, ' ')}`,
                message: `Sales Order ${order.orderNumber} was ${action.toLowerCase().replace(/_/g, ' ')} by Director.${remarks ? ` Remarks: ${remarks}` : ''}`,
                type: 'SALES_ORDER_REJECTED',
                metadata: { orderId: id, orderNumber: order.orderNumber },
            });
            res.json({ success: true, data: updated, message: `Sales Order ${order.orderNumber} ${action.toLowerCase()}` });
            return;
        }
        if (order.approvalStatus === 'APPROVED' && order.productionOrders.length > 0) {
            res.status(400).json({ success: false, error: 'Sales Order is already approved and in execution.' });
            return;
        }
        // DIRECTOR APPROVAL EXECUTION:
        // 1. Central Inventory Check & Stock Reservation (atomic transaction prevents double allocation)
        // 2. Material Deficiency Calculation
        // 3. Automatic Production Order Generation (with BOM expansion if available)
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            let totalDeficiencyCount = 0;
            const createdProductionOrders = [];
            const deficientSummary = [];
            for (const orderItem of order.items) {
                const orderedQty = Number(orderItem.quantity);
                const partCode = orderItem.partCode || orderItem.item?.itemCode || 'CUSTOM-PART';
                // Check if Item has an active BOM
                const bomLines = orderItem.itemId
                    ? await tx.productBom.findMany({
                        where: { finishedItemId: orderItem.itemId, isActive: true },
                        include: { componentItem: true },
                    })
                    : [];
                const reqMaterials = [];
                if (bomLines.length > 0) {
                    for (const b of bomLines) {
                        const qtyNeeded = Number((Number(b.requiredQty) * orderedQty * (1 + Number(b.wastagePercent || 0) / 100)).toFixed(4));
                        reqMaterials.push({
                            itemId: b.componentItemId,
                            partCode: b.componentItem.itemCode,
                            partDescription: b.componentItem.description,
                            requiredQty: qtyNeeded,
                            unit: b.unit,
                        });
                    }
                }
                else {
                    reqMaterials.push({
                        itemId: orderItem.itemId,
                        partCode,
                        partDescription: orderItem.description,
                        requiredQty: orderedQty,
                        unit: orderItem.unit,
                    });
                }
                let itemHasDeficiency = false;
                for (const mat of reqMaterials) {
                    if (!mat.itemId) {
                        itemHasDeficiency = true;
                        totalDeficiencyCount++;
                        deficientSummary.push({
                            partCode: mat.partCode,
                            description: mat.partDescription,
                            deficiencyQty: mat.requiredQty,
                            unit: mat.unit,
                        });
                        continue;
                    }
                    const inv = await (0, erp_helpers_1.ensureInventoryRecord)(tx, mat.itemId);
                    const available = Number(inv.availableStock);
                    const reserveQty = Math.min(available, mat.requiredQty);
                    const deficiency = Math.max(0, Number((mat.requiredQty - available).toFixed(2)));
                    if (reserveQty > 0) {
                        await tx.stockReservation.create({
                            data: {
                                orderId: order.id,
                                itemId: mat.itemId,
                                quantity: reserveQty,
                                status: 'ACTIVE',
                            },
                        });
                        await tx.inventory.update({
                            where: { itemId: mat.itemId },
                            data: { reservedQty: Number(inv.reservedQty) + reserveQty },
                        });
                        const synced = await (0, erp_helpers_1.syncInventoryTotals)(tx, mat.itemId);
                        await tx.stockTransaction.create({
                            data: {
                                itemId: mat.itemId,
                                type: 'RESERVE',
                                quantity: reserveQty,
                                balanceAfter: synced.availableStock,
                                referenceType: 'ORDER',
                                referenceId: order.id,
                                referenceNumber: order.orderNumber,
                                remarks: `Reserved for Sales Order ${order.orderNumber}`,
                                createdById: currentUserId,
                            },
                        });
                    }
                    if (deficiency > 0) {
                        itemHasDeficiency = true;
                        totalDeficiencyCount++;
                        deficientSummary.push({
                            partCode: mat.partCode,
                            description: mat.partDescription,
                            deficiencyQty: deficiency,
                            unit: mat.unit,
                        });
                    }
                }
                // Generate Production Order automatically
                const prodNumber = await (0, erp_helpers_1.generateSequentialNumber)('PRD', async (prefix) => {
                    const last = await tx.productionOrder.findFirst({
                        where: { productionNumber: { startsWith: prefix } },
                        orderBy: { productionNumber: 'desc' },
                        select: { productionNumber: true },
                    });
                    return last?.productionNumber || null;
                });
                const prodOrder = await tx.productionOrder.create({
                    data: {
                        productionNumber: prodNumber,
                        orderId: order.id,
                        orderItemId: orderItem.id,
                        itemId: orderItem.itemId,
                        partCode,
                        productDescription: orderItem.description,
                        plannedQty: orderedQty,
                        remainingQty: orderedQty,
                        deliveryDate: order.deliveryDate,
                        packingInstructions: order.packingInstructions,
                        specialInstructions: order.specialInstructions,
                        status: itemHasDeficiency ? 'MATERIAL_PENDING' : 'PENDING',
                        materialsIssued: false,
                        materials: {
                            create: reqMaterials.map((m) => ({
                                itemId: m.itemId,
                                partCode: m.partCode,
                                partDescription: m.partDescription,
                                requiredQty: m.requiredQty,
                                unit: m.unit,
                            })),
                        },
                    },
                });
                createdProductionOrders.push(prodOrder);
            }
            const updatedOrder = await tx.order.update({
                where: { id },
                data: {
                    approvalStatus: 'APPROVED',
                    approvedById: currentUserId,
                    approvedAt: new Date(),
                    approvalRemarks: remarks || null,
                    status: 'CONFIRMED',
                    erpStatus: totalDeficiencyCount > 0 ? 'MATERIAL_PENDING' : 'INVENTORY_CHECKED',
                },
                include: {
                    customer: true,
                    items: true,
                    productionOrders: true,
                },
            });
            return { updatedOrder, createdProductionOrders, deficientSummary, totalDeficiencyCount };
        });
        await (0, erp_helpers_1.recordApprovalLog)({
            entityType: 'SALES_ORDER',
            entityId: id,
            entityNumber: order.orderNumber,
            action: 'APPROVED',
            remarks,
            actedById: currentUserId,
        });
        await (0, erp_helpers_1.notifyRoles)(['PRODUCTION'], {
            title: 'Production Order Generated',
            message: `${result.createdProductionOrders.length} Production Order(s) auto-generated for approved SO ${order.orderNumber} (${order.customer.name}).`,
            type: 'PRODUCTION_ORDER_GENERATED',
            metadata: { orderId: id, orderNumber: order.orderNumber },
        });
        if (result.totalDeficiencyCount > 0) {
            await (0, erp_helpers_1.notifyRoles)(['PURCHASE_STORES', 'DIRECTOR'], {
                title: 'Material Deficiency Alert',
                message: `SO ${order.orderNumber} has ${result.totalDeficiencyCount} material shortage(s). Please review Purchase Requests.`,
                type: 'MATERIAL_DEFICIENCY',
                metadata: { orderId: id, orderNumber: order.orderNumber, deficiencies: result.deficientSummary },
            });
        }
        await (0, erp_helpers_1.notifyUsers)([order.createdById, order.lead?.accountOwnerId], {
            title: 'Sales Order Approved',
            message: `Sales Order ${order.orderNumber} has been approved by Director and moved to execution.`,
            type: 'SALES_ORDER_APPROVED',
            metadata: { orderId: id, orderNumber: order.orderNumber },
        });
        res.json({
            success: true,
            data: result.updatedOrder,
            productionOrders: result.createdProductionOrders,
            deficiencies: result.deficientSummary,
            message: `Sales Order ${order.orderNumber} approved! Stock checked & ${result.createdProductionOrders.length} Production Order(s) generated.`,
        });
    }
    catch (error) {
        next(error);
    }
});
// PUT /:id/status - Update order status (preserving existing CRM behavior)
router.put('/:id/status', (0, auth_1.requireRole)('ADMINISTRATOR', 'DIRECTOR', 'SALES_HEAD', 'DISPATCH', 'PRODUCTION'), (0, validate_1.validate)(updateOrderStatusSchema), async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, notes } = req.body;
        const order = await prisma_1.prisma.order.findUnique({ where: { id } });
        if (!order) {
            res.status(404).json({ success: false, error: 'Order not found' });
            return;
        }
        const updated = await prisma_1.prisma.order.update({
            where: { id },
            data: {
                status,
                notes: notes !== undefined ? notes : order.notes,
            },
            include: {
                customer: true,
                items: true,
            },
        });
        if (order.leadId) {
            await prisma_1.prisma.leadActivity.create({
                data: {
                    leadId: order.leadId,
                    userId: req.user.id,
                    type: 'ORDER_STATUS_CHANGE',
                    description: `Order ${order.orderNumber} status changed from ${order.status} to ${status}`,
                    metadata: { orderId: order.id, oldStatus: order.status, newStatus: status, notes },
                },
            });
        }
        res.json({
            success: true,
            data: updated,
            message: `Order status updated to ${status}`,
        });
    }
    catch (error) {
        next(error);
    }
});
// DELETE /:id - Permanently delete a Sales Order and release any reserved inventory (Director / Administrator)
router.delete('/:id', (0, auth_1.requireRole)('ADMINISTRATOR', 'DIRECTOR'), async (req, res, next) => {
    try {
        const { id } = req.params;
        const order = await prisma_1.prisma.order.findUnique({
            where: { id },
            include: {
                customer: { select: { name: true } },
                stockReservations: { where: { status: 'ACTIVE' } },
                productionOrders: { select: { id: true } },
            },
        });
        if (!order) {
            res.status(404).json({ success: false, error: 'Sales Order not found' });
            return;
        }
        const auditUserId = await (0, erp_helpers_1.resolveValidUserId)(req.user?.id);
        await prisma_1.prisma.$transaction(async (tx) => {
            // Release any active stock reservations back to central inventory
            for (const resv of order.stockReservations) {
                const inv = await (0, erp_helpers_1.ensureInventoryRecord)(tx, resv.itemId);
                const nextReserved = Math.max(0, Number(inv.reservedQty) - Number(resv.quantity));
                await tx.inventory.update({
                    where: { itemId: resv.itemId },
                    data: { reservedQty: nextReserved },
                });
                await (0, erp_helpers_1.syncInventoryTotals)(tx, resv.itemId);
            }
            // Remove dependent child records cleanly
            const prodIds = order.productionOrders.map((p) => p.id);
            if (prodIds.length > 0) {
                await tx.qualityInspection.deleteMany({ where: { productionOrderId: { in: prodIds } } });
            }
            await tx.dispatch.deleteMany({ where: { orderId: id } });
            await tx.productionOrder.deleteMany({ where: { orderId: id } });
            await tx.stockReservation.deleteMany({ where: { orderId: id } });
            await tx.customerPayment.deleteMany({ where: { orderId: id } });
            await tx.purchaseRequest.updateMany({ where: { orderId: id }, data: { orderId: null } });
            await tx.paymentRequest.updateMany({ where: { orderId: id }, data: { orderId: null } });
            await tx.approvalLog.deleteMany({ where: { entityType: 'SALES_ORDER', entityId: id } });
            await tx.orderItem.deleteMany({ where: { orderId: id } });
            await tx.order.delete({ where: { id } });
            await tx.auditLog.create({
                data: {
                    userId: auditUserId,
                    action: 'DELETE',
                    entity: 'Order',
                    entityId: id,
                    changes: {
                        orderNumber: order.orderNumber,
                        customerName: order.customer?.name || null,
                        totalAmount: order.totalAmount.toString(),
                        deletedAt: new Date().toISOString(),
                    },
                },
            });
        });
        res.json({
            success: true,
            message: `Sales Order ${order.orderNumber} permanently deleted.`,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.default = router;
