"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateSequentialNumber = generateSequentialNumber;
exports.notifyRoles = notifyRoles;
exports.notifyUsers = notifyUsers;
exports.recordApprovalLog = recordApprovalLog;
exports.ensureInventoryRecord = ensureInventoryRecord;
exports.syncInventoryTotals = syncInventoryTotals;
const prisma_1 = require("./prisma");
/**
 * Generates sequential date-based document numbers for ERP & CRM entities.
 */
async function generateSequentialNumber(prefix, findLatest, withDate = true) {
    let fullPrefix = prefix;
    if (withDate) {
        const today = new Date();
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, '0');
        const dd = String(today.getDate()).padStart(2, '0');
        fullPrefix = `${prefix}-${yyyy}${mm}${dd}`;
    }
    const latest = await findLatest(fullPrefix);
    let nextSeq = 1;
    if (latest) {
        const parts = latest.split('-');
        const num = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(num)) {
            nextSeq = num + 1;
        }
    }
    return `${fullPrefix}-${String(nextSeq).padStart(4, '0')}`;
}
/**
 * Sends in-app notifications to all active users matching any of the given roles.
 */
async function notifyRoles(roles, payload) {
    try {
        const users = await prisma_1.prisma.user.findMany({
            where: { role: { in: roles }, isActive: true },
            select: { id: true },
        });
        if (users.length === 0)
            return;
        await prisma_1.prisma.notification.createMany({
            data: users.map((u) => ({
                userId: u.id,
                title: payload.title,
                message: payload.message,
                type: payload.type,
                metadata: (payload.metadata || {}),
            })),
        });
    }
    catch (err) {
        console.warn('Non-fatal notification dispatch error:', err);
    }
}
/**
 * Sends an in-app notification to specific user IDs.
 */
async function notifyUsers(userIds, payload) {
    try {
        const cleanIds = Array.from(new Set(userIds.filter((id) => Boolean(id))));
        if (cleanIds.length === 0)
            return;
        await prisma_1.prisma.notification.createMany({
            data: cleanIds.map((userId) => ({
                userId,
                title: payload.title,
                message: payload.message,
                type: payload.type,
                metadata: (payload.metadata || {}),
            })),
        });
    }
    catch (err) {
        console.warn('Non-fatal user notification error:', err);
    }
}
/**
 * Records an immutable approval log entry.
 */
async function recordApprovalLog(params) {
    try {
        await prisma_1.prisma.approvalLog.create({
            data: {
                entityType: params.entityType,
                entityId: params.entityId,
                entityNumber: params.entityNumber || null,
                action: params.action,
                remarks: params.remarks || null,
                actedById: params.actedById,
            },
        });
    }
    catch (err) {
        console.warn('Non-fatal approval log error:', err);
    }
}
/**
 * Ensures an Inventory record exists for an Item inside a Prisma transaction and returns it.
 */
async function ensureInventoryRecord(tx, itemId) {
    let inv = await tx.inventory.findUnique({ where: { itemId } });
    if (!inv) {
        const item = await tx.item.findUnique({
            where: { id: itemId },
            select: { currentStock: true, unit: true },
        });
        const opening = Number(item?.currentStock || 0);
        inv = await tx.inventory.create({
            data: {
                itemId,
                openingStock: opening,
                physicalStock: opening,
                availableStock: opening,
                unit: item?.unit || 'PCS',
            },
        });
    }
    return inv;
}
/**
 * Recomputes availableStock = max(0, physicalStock - reservedQty - quarantinedQty) and keeps Item.currentStock synced.
 */
async function syncInventoryTotals(tx, itemId) {
    const inv = await ensureInventoryRecord(tx, itemId);
    const physical = Number(inv.physicalStock);
    const reserved = Number(inv.reservedQty);
    const quarantined = Number(inv.quarantinedQty);
    const available = Math.max(0, physical - reserved - quarantined);
    const updated = await tx.inventory.update({
        where: { itemId },
        data: { availableStock: available },
    });
    await tx.item.update({
        where: { id: itemId },
        data: { currentStock: Math.round(available) },
    });
    return updated;
}
