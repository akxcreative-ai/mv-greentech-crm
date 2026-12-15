"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateSequentialNumber = generateSequentialNumber;
exports.notifyRoles = notifyRoles;
exports.notifyUsers = notifyUsers;
exports.resolveValidUserId = resolveValidUserId;
exports.recordApprovalLog = recordApprovalLog;
exports.ensureInventoryRecord = ensureInventoryRecord;
exports.syncInventoryTotals = syncInventoryTotals;
const prisma_1 = require("./prisma");
const email_service_1 = require("./email.service");
const escapeHtml = (str) => str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function dispatchWorkflowEmailAlerts(recipients, payload) {
    const validRecipients = recipients.filter((u) => Boolean(u.email && u.email.includes('@')));
    if (validRecipients.length === 0)
        return;
    const portalLink = payload.actionUrl || 'https://mvgreentechcrm.in';
    const safeTitle = escapeHtml(payload.title);
    const safeMessage = escapeHtml(payload.message);
    void Promise.allSettled(validRecipients.map((u) => {
        const greeting = u.firstName ? `Dear ${escapeHtml(u.firstName)},` : 'Hello,';
        const html = `
        <div style="font-family: Arial, 'Segoe UI', sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 14px; background-color: #ffffff;">
          <div style="border-bottom: 2px solid #064e3b; padding-bottom: 12px; margin-bottom: 18px;">
            <h2 style="color: #064e3b; margin: 0; font-size: 18px;">MV GREENTECH PVT LTD</h2>
            <p style="color: #64748b; font-size: 11px; margin: 4px 0 0 0;">Automated CRM &amp; ERP Workflow Alert</p>
          </div>
          <p style="font-size: 14px; color: #1e293b; margin: 0 0 10px 0;">${greeting}</p>
          <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 10px; padding: 14px 16px; margin: 14px 0 20px 0;">
            <p style="margin: 0 0 6px 0; font-size: 14px; font-weight: 700; color: #064e3b;">${safeTitle}</p>
            <p style="margin: 0; font-size: 13px; color: #334155; line-height: 1.55;">${safeMessage}</p>
          </div>
          <div style="text-align: center; margin: 0 0 18px 0;">
            <a href="${portalLink}" style="display: inline-block; background-color: #059669; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 10px 22px; border-radius: 8px;">
              Open in MV Greentech CRM
            </a>
          </div>
          <p style="font-size: 11px; color: #94a3b8; text-align: center; margin: 0; border-top: 1px solid #f1f5f9; padding-top: 12px;">
            Automated notification from MV GREENTECH CRM &amp; ERP
          </p>
        </div>
      `;
        const text = `${payload.title}\n\n${payload.message}\n\nOpen CRM: ${portalLink}`;
        return (0, email_service_1.sendEmail)({
            to: u.email,
            subject: `MV GREENTECH CRM — ${payload.title}`,
            html,
            text,
        });
    })).catch((err) => {
        console.warn('[Workflow Email] Non-fatal email alert error:', err);
    });
}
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
 * Sends in-app notifications (and optional email alerts) to all active users matching any of the given roles.
 */
async function notifyRoles(roles, payload) {
    try {
        const users = await prisma_1.prisma.user.findMany({
            where: { role: { in: roles }, isActive: true },
            select: { id: true, email: true, firstName: true },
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
        if (payload.sendEmailAlert) {
            dispatchWorkflowEmailAlerts(users, {
                title: payload.title,
                message: payload.message,
                actionUrl: payload.actionUrl,
            });
        }
    }
    catch (err) {
        console.warn('Non-fatal notification dispatch error:', err);
    }
}
/**
 * Sends an in-app notification (and optional email alert) to specific user IDs.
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
        if (payload.sendEmailAlert) {
            const recipients = await prisma_1.prisma.user.findMany({
                where: { id: { in: cleanIds }, isActive: true },
                select: { email: true, firstName: true },
            });
            dispatchWorkflowEmailAlerts(recipients, {
                title: payload.title,
                message: payload.message,
                actionUrl: payload.actionUrl,
            });
        }
    }
    catch (err) {
        console.warn('Non-fatal user notification error:', err);
    }
}
async function resolveValidUserId(userId) {
    if (!userId || userId.startsWith('demo-'))
        return null;
    const found = await prisma_1.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    return found?.id || null;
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
