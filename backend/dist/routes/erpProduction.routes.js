"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const auth_1 = require("../middleware/auth");
const validate_1 = require("../middleware/validate");
const erp_helpers_1 = require("../lib/erp.helpers");
const router = (0, express_1.Router)();
router.use(auth_1.verifyToken);
const PRODUCTION_READ_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'PRODUCTION', 'QUALITY', 'PURCHASE_STORES'];
const PRODUCTION_WRITE_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'PRODUCTION'];
const QUALITY_READ_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'QUALITY', 'PRODUCTION', 'DISPATCH'];
const QUALITY_WRITE_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'QUALITY'];
const updateProductionSchema = zod_1.z.object({
    status: zod_1.z.enum([
        'PENDING',
        'PLANNED',
        'MATERIAL_PENDING',
        'READY_TO_START',
        'IN_PROGRESS',
        'ON_HOLD',
        'QUALITY_INSPECTION',
        'COMPLETED',
    ]),
    producedQty: zod_1.z.number().min(0).optional(),
    rejectedQty: zod_1.z.number().min(0).optional(),
    startDate: zod_1.z.string().optional().nullable(),
    expectedCompletionDate: zod_1.z.string().optional().nullable(),
});
const qcSchema = zod_1.z.object({
    productionOrderId: zod_1.z.string().min(1),
    inspectedQty: zod_1.z.number().positive(),
    acceptedQty: zod_1.z.number().min(0),
    rejectedQty: zod_1.z.number().min(0).default(0),
    remarks: zod_1.z.string().optional().nullable(),
    reportNotes: zod_1.z.string().optional().nullable(),
});
// ─── PRODUCTION ORDERS ─────────────────────────────────────
router.get('/production', (0, auth_1.requireRole)(...PRODUCTION_READ_ROLES), async (req, res, next) => {
    try {
        const status = req.query.status;
        const where = {};
        if (status)
            where.status = status;
        const productionOrders = await prisma_1.prisma.productionOrder.findMany({
            where,
            include: {
                order: {
                    select: {
                        id: true,
                        orderNumber: true,
                        deliveryDate: true,
                        customer: { select: { id: true, name: true } },
                    },
                },
                item: { select: { id: true, itemCode: true, productName: true, description: true, hasBom: true } },
                materials: {
                    include: {
                        item: {
                            include: { inventory: true },
                        },
                    },
                },
                qualityInspections: {
                    orderBy: { createdAt: 'desc' },
                },
            },
            orderBy: { createdAt: 'desc' },
        });
        // Attach live material readiness summary to each production order
        const enriched = await Promise.all(productionOrders.map(async (po) => {
            let totalShortage = 0;
            const materialsWithAvailability = await Promise.all(po.materials.map(async (m) => {
                const reqQty = Number(m.requiredQty);
                const issuedQty = Number(m.issuedQty);
                const remainingToIssue = Math.max(0, reqQty - issuedQty);
                const invAvailable = Number(m.item?.inventory?.availableStock ?? m.item?.currentStock ?? 0);
                const reservedSum = m.itemId
                    ? await prisma_1.prisma.stockReservation.aggregate({
                        where: { orderId: po.orderId, itemId: m.itemId, status: 'ACTIVE' },
                        _sum: { quantity: true },
                    })
                    : { _sum: { quantity: 0 } };
                const orderReserved = Number(reservedSum._sum.quantity || 0);
                const effectiveAvailable = invAvailable + orderReserved;
                const shortage = Math.max(0, remainingToIssue - effectiveAvailable);
                totalShortage += shortage;
                return {
                    ...m,
                    availableStock: invAvailable,
                    reservedForOrder: orderReserved,
                    shortageQty: shortage,
                };
            }));
            return {
                ...po,
                materials: materialsWithAvailability,
                isMaterialReady: po.materialsIssued || totalShortage <= 0,
                totalShortage,
            };
        }));
        res.json({ success: true, data: enriched });
    }
    catch (error) {
        next(error);
    }
});
// POST /production/:id/issue-materials - Issue required materials from Central Store to Production
router.post('/production/:id/issue-materials', (0, auth_1.requireRole)('ADMINISTRATOR', 'DIRECTOR', 'PURCHASE_STORES', 'PRODUCTION'), async (req, res, next) => {
    try {
        const { id } = req.params;
        const currentUserId = req.user.id;
        const po = await prisma_1.prisma.productionOrder.findUnique({
            where: { id },
            include: {
                order: true,
                materials: true,
            },
        });
        if (!po) {
            res.status(404).json({ success: false, error: 'Production Order not found' });
            return;
        }
        if (po.materialsIssued) {
            res.status(400).json({ success: false, error: 'Materials have already been issued for this production order' });
            return;
        }
        const updatedPo = await prisma_1.prisma.$transaction(async (tx) => {
            for (const mat of po.materials) {
                if (!mat.itemId)
                    continue;
                const inv = await (0, erp_helpers_1.ensureInventoryRecord)(tx, mat.itemId);
                const needed = Number(mat.requiredQty) - Number(mat.issuedQty);
                if (needed <= 0)
                    continue;
                // Check active reservations for this Sales Order + unreserved available stock
                const activeReservations = await tx.stockReservation.findMany({
                    where: { orderId: po.orderId, itemId: mat.itemId, status: 'ACTIVE' },
                });
                const reservedForOrder = activeReservations.reduce((s, r) => s + Number(r.quantity), 0);
                const usableTotal = Number(inv.availableStock) + reservedForOrder;
                if (usableTotal + 0.0001 < needed) {
                    throw new Error(`Insufficient stock for ${mat.partCode}: Required ${needed} ${mat.unit}, Available ${usableTotal.toFixed(2)} ${mat.unit}. Wait for GRN inward.`);
                }
                // Mark matching reservations as ISSUED and release from reservedQty
                let reservedUsed = Math.min(reservedForOrder, needed);
                if (reservedUsed > 0) {
                    for (const resv of activeReservations) {
                        if (reservedUsed <= 0)
                            break;
                        await tx.stockReservation.update({
                            where: { id: resv.id },
                            data: { status: 'ISSUED' },
                        });
                        reservedUsed -= Number(resv.quantity);
                    }
                }
                const newReserved = Math.max(0, Number(inv.reservedQty) - Math.min(reservedForOrder, needed));
                const newPhysical = Math.max(0, Number(inv.physicalStock) - needed);
                const newIssued = Number(inv.issuedQty) + needed;
                await tx.inventory.update({
                    where: { itemId: mat.itemId },
                    data: {
                        reservedQty: newReserved,
                        physicalStock: newPhysical,
                        issuedQty: newIssued,
                    },
                });
                const synced = await (0, erp_helpers_1.syncInventoryTotals)(tx, mat.itemId);
                await tx.stockTransaction.create({
                    data: {
                        itemId: mat.itemId,
                        type: 'ISSUE_TO_PRODUCTION',
                        quantity: -needed,
                        balanceAfter: synced.availableStock,
                        referenceType: 'PRODUCTION',
                        referenceId: po.id,
                        referenceNumber: po.productionNumber,
                        remarks: `Issued for ${po.productionNumber} (SO: ${po.order.orderNumber})`,
                        createdById: currentUserId,
                    },
                });
                await tx.productionMaterialRequirement.update({
                    where: { id: mat.id },
                    data: { issuedQty: mat.requiredQty },
                });
            }
            const result = await tx.productionOrder.update({
                where: { id },
                data: {
                    materialsIssued: true,
                    status: 'READY_TO_START',
                },
            });
            await tx.order.update({
                where: { id: po.orderId },
                data: { erpStatus: 'IN_PRODUCTION', status: 'IN_PRODUCTION' },
            });
            return result;
        });
        res.json({
            success: true,
            data: updatedPo,
            message: `Materials issued for ${po.productionNumber}. Production is now Ready to Start.`,
        });
    }
    catch (error) {
        if (error.message?.startsWith('Insufficient stock')) {
            res.status(400).json({ success: false, error: error.message });
            return;
        }
        next(error);
    }
});
// PUT /production/:id/status - Update production progress & status
router.put('/production/:id/status', (0, auth_1.requireRole)(...PRODUCTION_WRITE_ROLES), (0, validate_1.validate)(updateProductionSchema), async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, producedQty, rejectedQty, startDate, expectedCompletionDate } = req.body;
        const po = await prisma_1.prisma.productionOrder.findUnique({
            where: { id },
            include: { order: true },
        });
        if (!po) {
            res.status(404).json({ success: false, error: 'Production Order not found' });
            return;
        }
        // Strictly enforce: Production cannot start without material issue!
        if (['IN_PROGRESS', 'QUALITY_INSPECTION', 'COMPLETED'].includes(status) && !po.materialsIssued) {
            res.status(400).json({
                success: false,
                error: 'Production cannot start until required materials are available and issued from Central Store.',
            });
            return;
        }
        const newProduced = producedQty !== undefined ? producedQty : Number(po.producedQty);
        const newRejected = rejectedQty !== undefined ? rejectedQty : Number(po.rejectedQty);
        const remaining = Math.max(0, Number(po.plannedQty) - newProduced);
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const resPo = await tx.productionOrder.update({
                where: { id },
                data: {
                    status,
                    producedQty: newProduced,
                    rejectedQty: newRejected,
                    remainingQty: remaining,
                    startDate: startDate ? new Date(startDate) : po.startDate || (status === 'IN_PROGRESS' ? new Date() : null),
                    expectedCompletionDate: expectedCompletionDate ? new Date(expectedCompletionDate) : po.expectedCompletionDate,
                    actualCompletionDate: status === 'COMPLETED' ? new Date() : po.actualCompletionDate,
                },
            });
            if (status === 'IN_PROGRESS') {
                await tx.order.update({
                    where: { id: po.orderId },
                    data: { erpStatus: 'IN_PRODUCTION', status: 'IN_PRODUCTION' },
                });
            }
            else if (status === 'QUALITY_INSPECTION') {
                await tx.order.update({
                    where: { id: po.orderId },
                    data: { erpStatus: 'QUALITY_PENDING' },
                });
            }
            return resPo;
        });
        if (status === 'IN_PROGRESS' && po.status !== 'IN_PROGRESS') {
            await (0, erp_helpers_1.notifyRoles)(['DIRECTOR'], {
                title: 'Production Started',
                message: `Production ${po.productionNumber} (${po.partCode}) for Sales Order ${po.order.orderNumber} has started.`,
                type: 'PRODUCTION_STARTED',
                metadata: { productionOrderId: id, productionNumber: po.productionNumber, orderId: po.orderId },
            });
        }
        else if (status === 'QUALITY_INSPECTION') {
            await (0, erp_helpers_1.notifyRoles)(['QUALITY', 'DIRECTOR'], {
                title: 'Quality Inspection Required',
                message: `Production ${po.productionNumber} (${po.partCode}, Qty: ${newProduced}) is ready for Quality Inspection.`,
                type: 'QUALITY_INSPECTION',
                metadata: { productionOrderId: id, productionNumber: po.productionNumber, orderId: po.orderId },
            });
        }
        res.json({ success: true, data: updated, message: `Production Order updated to ${status}` });
    }
    catch (error) {
        next(error);
    }
});
// ─── QUALITY CONTROL INSPECTION ────────────────────────────
router.get('/quality', (0, auth_1.requireRole)(...QUALITY_READ_ROLES), async (_req, res, next) => {
    try {
        const [inspections, pendingQueue] = await Promise.all([
            prisma_1.prisma.qualityInspection.findMany({
                include: {
                    productionOrder: {
                        select: {
                            id: true,
                            productionNumber: true,
                            productDescription: true,
                            order: { select: { id: true, orderNumber: true, customer: { select: { name: true } } } },
                        },
                    },
                    inspector: { select: { firstName: true, lastName: true } },
                },
                orderBy: { createdAt: 'desc' },
            }),
            prisma_1.prisma.productionOrder.findMany({
                where: { status: { in: ['QUALITY_INSPECTION', 'IN_PROGRESS'] } },
                include: {
                    order: { select: { id: true, orderNumber: true, deliveryDate: true, customer: { select: { name: true } } } },
                },
                orderBy: { updatedAt: 'desc' },
            }),
        ]);
        res.json({ success: true, data: { inspections, pendingQueue } });
    }
    catch (error) {
        next(error);
    }
});
router.post('/quality', (0, auth_1.requireRole)(...QUALITY_WRITE_ROLES), (0, validate_1.validate)(qcSchema), async (req, res, next) => {
    try {
        const { productionOrderId, inspectedQty, acceptedQty, rejectedQty, remarks, reportNotes } = req.body;
        const currentUserId = req.user.id;
        if (Math.abs(Number(acceptedQty) + Number(rejectedQty) - Number(inspectedQty)) > 0.001) {
            res.status(400).json({
                success: false,
                error: 'Accepted Qty + Rejected Qty must equal Inspected Qty.',
            });
            return;
        }
        const po = await prisma_1.prisma.productionOrder.findUnique({
            where: { id: productionOrderId },
            include: { order: { include: { customer: true } } },
        });
        if (!po) {
            res.status(404).json({ success: false, error: 'Production Order not found' });
            return;
        }
        const inspectionNumber = await (0, erp_helpers_1.generateSequentialNumber)('QC', async (prefix) => {
            const last = await prisma_1.prisma.qualityInspection.findFirst({
                where: { inspectionNumber: { startsWith: prefix } },
                orderBy: { inspectionNumber: 'desc' },
                select: { inspectionNumber: true },
            });
            return last?.inspectionNumber || null;
        });
        const qcStatus = Number(rejectedQty) === 0 ? 'PASSED' : Number(acceptedQty) > 0 ? 'PARTIAL' : 'FAILED';
        const inspection = await prisma_1.prisma.$transaction(async (tx) => {
            const created = await tx.qualityInspection.create({
                data: {
                    inspectionNumber,
                    productionOrderId,
                    itemId: po.itemId,
                    partCode: po.partCode,
                    inspectedQty,
                    acceptedQty,
                    rejectedQty,
                    inspectorId: currentUserId,
                    remarks: remarks || null,
                    reportNotes: reportNotes || null,
                    status: qcStatus,
                },
            });
            // Add ONLY QC-approved finished goods to Central Inventory (rejected remains separate)
            if (po.itemId && (Number(acceptedQty) > 0 || Number(rejectedQty) > 0)) {
                const inv = await (0, erp_helpers_1.ensureInventoryRecord)(tx, po.itemId);
                await tx.inventory.update({
                    where: { itemId: po.itemId },
                    data: {
                        receivedQty: Number(inv.receivedQty) + Number(acceptedQty) + Number(rejectedQty),
                        physicalStock: Number(inv.physicalStock) + Number(acceptedQty) + Number(rejectedQty),
                        quarantinedQty: Number(inv.quarantinedQty) + Number(rejectedQty),
                    },
                });
                const synced = await (0, erp_helpers_1.syncInventoryTotals)(tx, po.itemId);
                if (Number(acceptedQty) > 0) {
                    await tx.stockTransaction.create({
                        data: {
                            itemId: po.itemId,
                            type: 'QC_PASS',
                            quantity: Number(acceptedQty),
                            balanceAfter: synced.availableStock,
                            referenceType: 'QC',
                            referenceId: created.id,
                            referenceNumber: inspectionNumber,
                            remarks: `QC approved finished output from ${po.productionNumber}`,
                            createdById: currentUserId,
                        },
                    });
                }
                if (Number(rejectedQty) > 0) {
                    await tx.stockTransaction.create({
                        data: {
                            itemId: po.itemId,
                            type: 'QC_REJECT',
                            quantity: Number(rejectedQty),
                            balanceAfter: synced.availableStock,
                            referenceType: 'QC',
                            referenceId: created.id,
                            referenceNumber: inspectionNumber,
                            remarks: `QC rejected finished output from ${po.productionNumber}: ${remarks || 'Quality fail'}`,
                            createdById: currentUserId,
                        },
                    });
                }
            }
            // Complete Production Order if QC passed or partial acceptance covers planned qty
            const isCompleted = qcStatus !== 'FAILED';
            await tx.productionOrder.update({
                where: { id: productionOrderId },
                data: {
                    producedQty: Number(acceptedQty),
                    rejectedQty: Number(po.rejectedQty) + Number(rejectedQty),
                    remainingQty: Math.max(0, Number(po.plannedQty) - Number(acceptedQty)),
                    status: isCompleted ? 'COMPLETED' : 'ON_HOLD',
                    actualCompletionDate: isCompleted ? new Date() : null,
                },
            });
            if (isCompleted) {
                const siblingOrders = await tx.productionOrder.findMany({ where: { orderId: po.orderId } });
                const allDone = siblingOrders.every((s) => s.id === productionOrderId || s.status === 'COMPLETED');
                if (allDone) {
                    await tx.order.update({
                        where: { id: po.orderId },
                        data: { erpStatus: 'READY_FOR_DISPATCH' },
                    });
                }
            }
            return created;
        });
        await (0, erp_helpers_1.notifyRoles)(qcStatus === 'FAILED' ? ['PRODUCTION', 'DIRECTOR'] : ['DISPATCH', 'DIRECTOR'], {
            title: `Quality Inspection ${qcStatus}`,
            message: `QC ${inspectionNumber} for ${po.productionNumber} (${po.order.orderNumber}): ${acceptedQty} accepted, ${rejectedQty} rejected.`,
            type: 'QUALITY_INSPECTION',
            metadata: { inspectionId: inspection.id, inspectionNumber, orderId: po.orderId },
        });
        res.status(201).json({
            success: true,
            data: inspection,
            message: `Quality Inspection ${inspectionNumber} recorded (${qcStatus})`,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.default = router;
