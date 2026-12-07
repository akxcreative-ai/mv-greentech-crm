"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const crypto_1 = __importDefault(require("crypto"));
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const validate_1 = require("../middleware/validate");
const portalAuth_1 = require("../middleware/portalAuth");
const email_service_1 = require("../lib/email.service");
const erp_helpers_1 = require("../lib/erp.helpers");
/**
 * Customer portal API (crm.mvgreentech.com)
 * Mounted at /api/v1/portal. Everything except register / login / password
 * reset requires a portal token (see middleware/portalAuth.ts) and is scoped
 * to the logged-in customer's own record.
 */
const router = (0, express_1.Router)();
const PORTAL_URL = (process.env.PORTAL_URL || 'https://crm.mvgreentech.com').replace(/\/$/, '');
const STAFF_URL = process.env.STAFF_CRM_URL || 'https://mvgreentechcrm.in';
const GST_RATE = Number(process.env.PORTAL_GST_RATE || 18);
// Item Master prices are only exposed to portal users when explicitly enabled.
const SHOW_PRICES = process.env.PORTAL_SHOW_PRICES === 'true';
const BILL_FROM = {
    name: 'MV Greentech Pvt. Ltd',
    address: 'Plot no 78, Sector 59, Pragati Vihar, Industrial area, Faridabad, Haryana, 121004',
    gstin: '06AARCM3315J1ZA',
};
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const sha256 = (v) => crypto_1.default.createHash('sha256').update(v).digest('hex');
function emailShell(title, bodyHtml, cta) {
    return `
  <div style="font-family:Arial,'Segoe UI',sans-serif;max-width:580px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;background:#fff">
    <div style="border-bottom:2px solid #064e3b;padding-bottom:12px;margin-bottom:18px">
      <h2 style="color:#064e3b;margin:0;font-size:18px">MV GREENTECH PVT LTD</h2>
      <p style="color:#64748b;font-size:11px;margin:4px 0 0">Customer Portal</p>
    </div>
    <p style="font-size:15px;font-weight:700;color:#064e3b;margin:0 0 10px">${esc(title)}</p>
    <div style="font-size:13px;color:#334155;line-height:1.6">${bodyHtml}</div>
    ${cta ? `<div style="text-align:center;margin:20px 0"><a href="${esc(cta.url)}" style="display:inline-block;background:#059669;color:#fff;text-decoration:none;font-weight:700;font-size:13px;padding:10px 22px;border-radius:8px">${esc(cta.label)}</a></div>` : ''}
    <p style="font-size:11px;color:#94a3b8;text-align:center;margin:18px 0 0;border-top:1px solid #f1f5f9;padding-top:12px">Automated message from MV Greentech Pvt. Ltd</p>
  </div>`;
}
// Fire-and-forget: a failed email must never fail the request.
function mail(to, subject, html) {
    void (0, email_service_1.sendEmail)({ to, subject, html }).catch((e) => console.warn('[Portal] email failed:', e?.message));
}
const money = (n) => Math.round(n * 100) / 100;
// ─── Validation schemas ────────────────────────────────────
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const contactSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1, 'Contact person name is required').max(120),
    designation: zod_1.z.string().trim().max(120).optional().default(''),
    mobile: zod_1.z.string().trim().min(6, 'Contact number is required').max(20),
    email: zod_1.z.string().trim().toLowerCase().email('Valid contact email is required'),
});
const basicRegisterSchema = zod_1.z.object({
    firstName: zod_1.z.string().trim().min(1, 'First name is required').max(60),
    lastName: zod_1.z.string().trim().min(1, 'Last name is required').max(60),
    email: zod_1.z.string().trim().toLowerCase().email('A valid email is required').max(160),
    phone: zod_1.z.string().trim().min(6, 'Phone number is required').max(20),
    password: zod_1.z.string().min(8, 'Password must be at least 8 characters').max(100),
});
/** A customer has finished the Customer Registration Form once the company address block is on file. */
const isProfileComplete = (c) => Boolean(c.address && c.city && c.state && c.country && c.postalCode);
const profileSchema = zod_1.z
    .object({
    name: zod_1.z.string().trim().min(2, 'Name of customer is required').max(200),
    contacts: zod_1.z.array(contactSchema).min(1, 'Add at least one contact person').max(10),
    billingAddress: zod_1.z.string().trim().min(5, 'Billing address is required').max(500),
    city: zod_1.z.string().trim().min(1, 'City is required').max(100),
    district: zod_1.z.string().trim().min(1, 'District is required').max(100),
    state: zod_1.z.string().trim().min(1, 'State / Province is required').max(100),
    country: zod_1.z.string().trim().min(1, 'Country is required').max(100),
    postalCode: zod_1.z.string().trim().min(3, 'PIN / ZIP code is required').max(12),
    gstin: zod_1.z.string().trim().toUpperCase().optional().default(''),
    pan: zod_1.z.string().trim().toUpperCase().optional().default(''),
    turnovers: zod_1.z
        .array(zod_1.z.object({
        year: zod_1.z.string().trim().min(1).max(20),
        amount: zod_1.z.coerce.number().min(0),
        currency: zod_1.z.enum(['INR', 'USD']),
    }))
        .max(2)
        .optional()
        .default([]),
})
    .superRefine((v, ctx) => {
    const india = v.country.trim().toLowerCase() === 'india';
    if (india && !v.gstin)
        ctx.addIssue({ code: 'custom', path: ['gstin'], message: 'GSTIN is required for Indian customers' });
    if (india && !v.pan)
        ctx.addIssue({ code: 'custom', path: ['pan'], message: 'PAN is required for Indian customers' });
    if (v.gstin && !GSTIN_RE.test(v.gstin))
        ctx.addIssue({ code: 'custom', path: ['gstin'], message: 'Invalid GSTIN format' });
    if (v.pan && !PAN_RE.test(v.pan))
        ctx.addIssue({ code: 'custom', path: ['pan'], message: 'Invalid PAN format' });
});
const loginSchema = zod_1.z.object({
    loginId: zod_1.z.string().trim().min(1, 'Customer user ID is required'),
    password: zod_1.z.string().min(1, 'Password is required'),
});
const ATTACHMENT_MAX_CHARS = 7_000_000; // ~5 MB file as base64
const ATTACHMENT_TYPES = [
    'application/pdf',
    'image/png',
    'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/msword',
    'application/vnd.ms-excel',
];
const orderSchema = zod_1.z.object({
    customerPoNumber: zod_1.z.string().trim().max(60).optional().default(''),
    currency: zod_1.z.enum(['INR', 'USD']),
    deliveryTerms: zod_1.z.enum(['Ex works', 'Freight Paid']),
    notes: zod_1.z.string().trim().max(2000).optional().default(''),
    items: zod_1.z
        .array(zod_1.z.object({
        itemId: zod_1.z.string().min(1),
        quantity: zod_1.z.coerce.number().positive('Quantity must be greater than 0').max(10_000_000),
        unitPrice: zod_1.z.coerce.number().min(0).max(1_000_000_000).optional(),
        deliveryDate: zod_1.z.string().min(1, 'Delivery date is required'),
    }))
        .min(1, 'Add at least one product')
        .max(50),
    attachment: zod_1.z
        .object({
        name: zod_1.z.string().trim().min(1).max(200),
        type: zod_1.z.string(),
        data: zod_1.z.string().max(ATTACHMENT_MAX_CHARS, 'Attachment must be under 5 MB'),
    })
        .optional(),
});
const quoteRequestSchema = zod_1.z.object({
    items: zod_1.z
        .array(zod_1.z.object({
        itemId: zod_1.z.string().optional(),
        description: zod_1.z.string().trim().max(300).optional().default(''),
        quantity: zod_1.z.coerce.number().positive().max(10_000_000),
    }))
        .min(1, 'Add at least one product')
        .max(50),
    message: zod_1.z.string().trim().max(2000).optional().default(''),
});
// ─── Public: register / login / reset ──────────────────────
router.post('/register', (0, validate_1.validate)(basicRegisterSchema), async (req, res, next) => {
    try {
        const b = req.body;
        const loginId = b.email;
        const fullName = `${b.firstName} ${b.lastName}`.trim();
        if (await prisma_1.prisma.customerAccount.findUnique({ where: { loginId } })) {
            res.status(409).json({
                success: false,
                error: 'This email is already registered. Please log in, or use "Password reset request" if you forgot your password.',
            });
            return;
        }
        const passwordHash = await bcryptjs_1.default.hash(b.password, 10);
        let created = null;
        for (let attempt = 0; attempt < 3 && !created; attempt++) {
            const customerCode = await (0, erp_helpers_1.generateSequentialNumber)('MVC', async (prefix) => {
                const last = await prisma_1.prisma.customer.findFirst({
                    where: { customerCode: { startsWith: `${prefix}-` } },
                    orderBy: { customerCode: 'desc' },
                    select: { customerCode: true },
                });
                return last?.customerCode || null;
            }, false);
            try {
                const customer = await prisma_1.prisma.customer.create({
                    data: {
                        customerCode,
                        // Placeholder until the customer fills in the Customer Registration Form with the company name.
                        name: fullName,
                        registeredViaPortal: true,
                        contacts: { create: [{ name: fullName, mobile: b.phone, email: loginId, isPrimary: true }] },
                        portalAccount: { create: { loginId, passwordHash } },
                    },
                    include: { portalAccount: true },
                });
                created = { customerId: customer.id, customerCode };
                const token = (0, portalAuth_1.signPortalToken)({ accountId: customer.portalAccount.id, customerId: customer.id, loginId });
                mail(loginId, 'Welcome to MV Greentech Customer Portal', emailShell('Account created', `<p>Dear ${esc(b.firstName)},</p>
             <p>Your customer portal account has been created. Your customer code is <b>${esc(customerCode)}</b> and your user ID is <b>${esc(loginId)}</b>.</p>
             <p>Please log in and complete the <b>Customer Registration Form</b> (company name, address, GSTIN and PAN) to start placing purchase orders.</p>`, { label: 'Open Customer Portal', url: `${PORTAL_URL}/portal/login` }));
                void (0, erp_helpers_1.notifyRoles)(['DIRECTOR', 'ADMINISTRATOR', 'SALES_HEAD'], {
                    title: 'New customer signed up on portal',
                    message: `${fullName} (${customerCode}) created a customer portal account. Phone: ${b.phone}, email: ${loginId}. Company details will follow once they fill the Customer Registration Form.`,
                    type: 'PORTAL_REGISTRATION',
                    metadata: { customerId: customer.id },
                    sendEmailAlert: true,
                    actionUrl: `${STAFF_URL}/customers/${customer.id}`,
                });
                res.status(201).json({ success: true, data: { token, customerCode, customerId: customer.id } });
            }
            catch (e) {
                // P2002 on customerCode = race with another registration; retry with a fresh code.
                if (e?.code === 'P2002' && String(e?.meta?.target || '').includes('customerCode'))
                    continue;
                throw e;
            }
        }
        if (!created) {
            res.status(503).json({ success: false, error: 'Could not complete registration. Please try again.' });
        }
    }
    catch (err) {
        next(err);
    }
});
router.post('/login', (0, validate_1.validate)(loginSchema), async (req, res, next) => {
    try {
        const { loginId, password } = req.body;
        const id = loginId.toLowerCase();
        // User ID is the registered email; the customer code (e.g. MVC-0001) also works.
        const account = await prisma_1.prisma.customerAccount.findFirst({
            where: {
                OR: [{ loginId: id }, { customer: { customerCode: { equals: loginId, mode: 'insensitive' } } }],
            },
            include: { customer: { select: { id: true, name: true, customerCode: true, isActive: true } } },
        });
        const ok = account ? await bcryptjs_1.default.compare(password, account.passwordHash) : false;
        if (!account || !ok) {
            res.status(401).json({ success: false, error: 'Invalid user ID or password' });
            return;
        }
        if (!account.isActive || !account.customer.isActive) {
            res.status(403).json({ success: false, error: 'Your account is deactivated. Please contact MV Greentech.' });
            return;
        }
        await prisma_1.prisma.customerAccount.update({ where: { id: account.id }, data: { lastLogin: new Date() } });
        const token = (0, portalAuth_1.signPortalToken)({ accountId: account.id, customerId: account.customerId, loginId: account.loginId });
        res.json({
            success: true,
            data: { token, customer: { id: account.customer.id, name: account.customer.name, customerCode: account.customer.customerCode } },
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/forgot-password', (0, validate_1.validate)(zod_1.z.object({ loginId: zod_1.z.string().trim().min(1, 'Enter your user ID') })), async (req, res, next) => {
    try {
        const id = String(req.body.loginId).toLowerCase();
        const account = await prisma_1.prisma.customerAccount.findFirst({
            where: { OR: [{ loginId: id }, { customer: { customerCode: { equals: req.body.loginId, mode: 'insensitive' } } }] },
        });
        if (account && account.isActive) {
            const token = crypto_1.default.randomBytes(32).toString('hex');
            await prisma_1.prisma.customerAccount.update({
                where: { id: account.id },
                data: { resetTokenHash: sha256(token), resetExpiresAt: new Date(Date.now() + 60 * 60 * 1000) },
            });
            mail(account.loginId, 'Reset your MV Greentech portal password', emailShell('Password reset request', '<p>We received a request to reset your password. This link is valid for 1 hour. If you did not ask for this, you can ignore this email.</p>', { label: 'Reset password', url: `${PORTAL_URL}/portal/reset-password?token=${token}` }));
        }
        // Same response either way so user IDs cannot be probed.
        res.json({ success: true, message: 'If this user ID exists, a reset link has been sent to the registered email.' });
    }
    catch (err) {
        next(err);
    }
});
router.post('/reset-password', (0, validate_1.validate)(zod_1.z.object({ token: zod_1.z.string().min(10), password: zod_1.z.string().min(8, 'Password must be at least 8 characters').max(100) })), async (req, res, next) => {
    try {
        const account = await prisma_1.prisma.customerAccount.findFirst({
            where: { resetTokenHash: sha256(req.body.token), resetExpiresAt: { gt: new Date() } },
        });
        if (!account) {
            res.status(400).json({ success: false, error: 'This reset link is invalid or has expired. Please request a new one.' });
            return;
        }
        await prisma_1.prisma.customerAccount.update({
            where: { id: account.id },
            data: { passwordHash: await bcryptjs_1.default.hash(req.body.password, 10), resetTokenHash: null, resetExpiresAt: null },
        });
        res.json({ success: true, message: 'Password updated. You can now log in.' });
    }
    catch (err) {
        next(err);
    }
});
// ─── Authenticated (customer only) ─────────────────────────
router.use(portalAuth_1.verifyPortalToken);
router.get('/me', async (req, res, next) => {
    try {
        const customer = await prisma_1.prisma.customer.findUnique({
            where: { id: req.portal.customerId },
            include: { contacts: { orderBy: { isPrimary: 'desc' } }, turnovers: true },
        });
        if (!customer) {
            res.status(404).json({ success: false, error: 'Customer not found' });
            return;
        }
        const india = (customer.country || '').trim().toLowerCase() === 'india';
        const account = await prisma_1.prisma.customerAccount.findUnique({
            where: { customerId: req.portal.customerId },
            select: { createdAt: true, lastLogin: true },
        });
        res.json({
            success: true,
            data: {
                customer,
                account,
                profileCompleted: isProfileComplete(customer),
                loginId: req.portal.loginId,
                config: { gstRate: india ? GST_RATE : 0, showPrices: SHOW_PRICES, billFrom: BILL_FROM },
            },
        });
    }
    catch (err) {
        next(err);
    }
});
// Product picker: code + description only (prices only if PORTAL_SHOW_PRICES=true; never cost).
router.post('/change-password', (0, validate_1.validate)(zod_1.z.object({
    currentPassword: zod_1.z.string().min(1, 'Current password is required'),
    newPassword: zod_1.z.string().min(8, 'New password must be at least 8 characters').max(100),
})), async (req, res, next) => {
    try {
        const { currentPassword, newPassword } = req.body;
        const account = await prisma_1.prisma.customerAccount.findUnique({ where: { customerId: req.portal.customerId } });
        if (!account || !account.isActive) {
            res.status(404).json({ success: false, error: 'Account not found' });
            return;
        }
        if (!(await bcryptjs_1.default.compare(currentPassword, account.passwordHash))) {
            res.status(400).json({ success: false, error: 'Current password is incorrect' });
            return;
        }
        if (currentPassword === newPassword) {
            res.status(400).json({ success: false, error: 'New password must be different from the current one' });
            return;
        }
        await prisma_1.prisma.customerAccount.update({
            where: { id: account.id },
            data: { passwordHash: await bcryptjs_1.default.hash(newPassword, 10), resetTokenHash: null, resetExpiresAt: null },
        });
        mail(account.loginId, 'Your MV Greentech portal password was changed', emailShell('Password changed', '<p>The password for your customer portal account was just changed. If this was not you, please reset your password immediately using the "Password reset request" link on the login page and contact us.</p>'));
        res.json({ success: true, message: 'Password updated successfully.' });
    }
    catch (err) {
        next(err);
    }
});
router.put('/registration', (0, validate_1.validate)(profileSchema), async (req, res, next) => {
    try {
        const b = req.body;
        const customerId = req.portal.customerId;
        const customer = await prisma_1.prisma.customer.findUnique({ where: { id: customerId } });
        if (!customer || !customer.isActive) {
            res.status(404).json({ success: false, error: 'Customer not found' });
            return;
        }
        if (b.gstin) {
            const dup = await prisma_1.prisma.customer.findFirst({ where: { gstNumber: b.gstin, id: { not: customerId } }, select: { id: true } });
            if (dup) {
                // Deliberately vague: do not reveal whether another customer holds this GSTIN.
                res.status(409).json({
                    success: false,
                    error: 'This GSTIN is already registered. Please contact MV Greentech sales if you need help.',
                });
                return;
            }
        }
        const wasComplete = isProfileComplete(customer);
        // The first contact is the account holder; their email is the portal login and stays fixed.
        const contacts = b.contacts.map((c, i) => ({ ...c, email: i === 0 ? req.portal.loginId : c.email }));
        await prisma_1.prisma.$transaction(async (tx) => {
            await tx.customer.update({
                where: { id: customerId },
                data: {
                    name: b.name,
                    address: b.billingAddress,
                    city: b.city,
                    district: b.district,
                    state: b.state,
                    country: b.country,
                    postalCode: b.postalCode,
                    gstNumber: b.gstin || null,
                    panNumber: b.pan || null,
                },
            });
            await tx.contact.deleteMany({ where: { customerId } });
            await tx.contact.createMany({
                data: contacts.map((c, i) => ({
                    customerId,
                    name: c.name,
                    designation: c.designation || null,
                    mobile: c.mobile,
                    email: c.email,
                    isPrimary: i === 0,
                })),
            });
            await tx.customerTurnover.deleteMany({ where: { customerId } });
            if (b.turnovers.length) {
                await tx.customerTurnover.createMany({
                    data: b.turnovers.map((t) => ({ customerId, year: t.year, amount: t.amount, currency: t.currency })),
                });
            }
        });
        if (!wasComplete) {
            void (0, erp_helpers_1.notifyRoles)(['DIRECTOR', 'ADMINISTRATOR', 'SALES_HEAD'], {
                title: 'Portal customer completed registration',
                message: `${b.name} (${customer.customerCode ?? ''}) filled in the Customer Registration Form (${b.city}, ${b.state}, ${b.country}). Please review the details.`,
                type: 'PORTAL_REGISTRATION',
                metadata: { customerId },
                sendEmailAlert: true,
                actionUrl: `${STAFF_URL}/customers/${customerId}`,
            });
        }
        res.json({ success: true, message: 'Registration details saved.' });
    }
    catch (err) {
        next(err);
    }
});
router.get('/items', async (req, res, next) => {
    try {
        const search = String(req.query.search || '').trim();
        const items = await prisma_1.prisma.item.findMany({
            where: {
                status: 'ACTIVE',
                ...(search
                    ? {
                        OR: [
                            { itemCode: { contains: search, mode: 'insensitive' } },
                            { productName: { contains: search, mode: 'insensitive' } },
                            { description: { contains: search, mode: 'insensitive' } },
                        ],
                    }
                    : {}),
            },
            orderBy: { itemCode: 'asc' },
            take: 30,
            select: { id: true, itemCode: true, productName: true, description: true, unit: true, currency: true, standardPrice: true },
        });
        res.json({
            success: true,
            data: items.map(({ standardPrice, ...rest }) => ({
                ...rest,
                ...(SHOW_PRICES ? { standardPrice: standardPrice ? Number(standardPrice) : null } : {}),
            })),
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/orders', async (req, res, next) => {
    try {
        const orders = await prisma_1.prisma.order.findMany({
            where: { customerId: req.portal.customerId, source: 'PORTAL' },
            orderBy: { createdAt: 'desc' },
            take: 100,
            select: {
                id: true, orderNumber: true, customerPoNumber: true, orderDate: true, deliveryDate: true, currency: true,
                totalAmount: true, status: true, approvalStatus: true, deliveryTerms: true,
                items: { select: { partCode: true, description: true, quantity: true, unitPrice: true, lineTotal: true, deliveryDate: true } },
            },
        });
        res.json({ success: true, data: orders });
    }
    catch (err) {
        next(err);
    }
});
router.post('/orders', (0, validate_1.validate)(orderSchema), async (req, res, next) => {
    try {
        const b = req.body;
        const customer = await prisma_1.prisma.customer.findUnique({
            where: { id: req.portal.customerId },
            include: { contacts: { where: { isPrimary: true }, take: 1 } },
        });
        if (customer && customer.isActive && !isProfileComplete(customer)) {
            res.status(403).json({
                success: false,
                code: 'PROFILE_INCOMPLETE',
                error: 'Please complete your Customer Registration Form before placing an order.',
            });
            return;
        }
        if (!customer || !customer.isActive) {
            res.status(403).json({ success: false, error: 'Account not active' });
            return;
        }
        let attachmentMime = '';
        if (b.attachment) {
            const m = /^data:([^;]+);base64,/.exec(b.attachment.data);
            attachmentMime = m?.[1] || b.attachment.type;
            if (!ATTACHMENT_TYPES.includes(attachmentMime)) {
                res.status(400).json({ success: false, error: 'Attachment must be a PDF, image, Word or Excel file' });
                return;
            }
        }
        // Always build from the Item Master on the server; the client only supplies item IDs.
        const ids = [...new Set(b.items.map((i) => i.itemId))];
        const dbItems = await prisma_1.prisma.item.findMany({ where: { id: { in: ids }, status: 'ACTIVE' } });
        const byId = new Map(dbItems.map((i) => [i.id, i]));
        const lines = [];
        for (const [idx, l] of b.items.entries()) {
            const item = byId.get(l.itemId);
            if (!item) {
                res.status(400).json({ success: false, error: `Line ${idx + 1}: product not found or no longer available` });
                return;
            }
            let price = l.unitPrice;
            if (price === undefined && SHOW_PRICES && item.standardPrice !== null && item.currency === b.currency) {
                price = Number(item.standardPrice);
            }
            if (price === undefined) {
                res.status(400).json({ success: false, error: `Line ${idx + 1}: enter the price per piece for ${item.itemCode}` });
                return;
            }
            const dd = new Date(l.deliveryDate);
            if (isNaN(dd.getTime())) {
                res.status(400).json({ success: false, error: `Line ${idx + 1}: invalid delivery date` });
                return;
            }
            lines.push({
                itemId: item.id,
                partCode: item.itemCode,
                description: item.productName ? `${item.productName} — ${item.description}` : item.description,
                quantity: l.quantity,
                unit: item.unit || 'PCS',
                unitPrice: price,
                lineTotal: money(price * l.quantity),
                deliveryDate: dd,
            });
        }
        const subtotal = money(lines.reduce((s, l) => s + l.lineTotal, 0));
        const freight = 0; // confirmed by MV Greentech during approval when "Freight Paid"
        const india = (customer.country || '').trim().toLowerCase() === 'india';
        const gst = india ? money(((subtotal + freight) * GST_RATE) / 100) : 0;
        const total = money(subtotal + freight + gst);
        const earliest = new Date(Math.min(...lines.map((l) => l.deliveryDate.getTime())));
        const order = await prisma_1.prisma.$transaction(async (tx) => {
            const orderNumber = await (0, erp_helpers_1.generateSequentialNumber)('ORD', async (prefix) => {
                const last = await tx.order.findFirst({
                    where: { orderNumber: { startsWith: prefix } },
                    orderBy: { orderNumber: 'desc' },
                    select: { orderNumber: true },
                });
                return last?.orderNumber || null;
            });
            return tx.order.create({
                data: {
                    orderNumber,
                    customerId: customer.id,
                    customerPoNumber: b.customerPoNumber || null,
                    deliveryDate: earliest,
                    currency: b.currency,
                    subtotalAmount: subtotal,
                    freightAmount: freight,
                    gstAmount: gst,
                    totalAmount: total,
                    status: 'PENDING_APPROVAL',
                    erpStatus: 'PENDING_APPROVAL',
                    approvalStatus: 'PENDING',
                    deliveryTerms: b.deliveryTerms,
                    notes: b.notes || null,
                    source: 'PORTAL',
                    hasAttachment: Boolean(b.attachment),
                    items: { create: lines },
                    ...(b.attachment
                        ? { attachments: { create: [{ name: b.attachment.name, mimeType: attachmentMime, data: b.attachment.data }] } }
                        : {}),
                },
                select: { id: true, orderNumber: true },
            });
        });
        const primary = customer.contacts[0];
        if (primary?.email) {
            mail(primary.email, `Order received — ${order.orderNumber}`, emailShell('Order confirmation', `<p>Dear ${esc(primary.name)},</p>
           <p>We have received your purchase order <b>${esc(order.orderNumber)}</b>${b.customerPoNumber ? ` (your PO: ${esc(b.customerPoNumber)})` : ''}.</p>
           <p>Total: <b>${esc(b.currency)} ${total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</b> &middot; ${lines.length} line item(s) &middot; ${esc(b.deliveryTerms)}.</p>
           <p>Our team will review and confirm it shortly. You will be notified once it is approved.</p>`, { label: 'View my orders', url: `${PORTAL_URL}/portal/orders` }));
        }
        void (0, erp_helpers_1.notifyRoles)(['DIRECTOR', 'ADMINISTRATOR', 'SALES_HEAD'], {
            title: 'New portal purchase order awaiting approval',
            message: `${customer.name} placed order ${order.orderNumber} via the customer portal (${b.currency} ${total.toLocaleString('en-IN')}). Please review and approve.`,
            type: 'PORTAL_ORDER',
            metadata: { orderId: order.id },
            sendEmailAlert: true,
            actionUrl: `${STAFF_URL}/orders`,
        });
        res.status(201).json({ success: true, data: { id: order.id, orderNumber: order.orderNumber, subtotal, freight, gst, total } });
    }
    catch (err) {
        next(err);
    }
});
router.get('/quotation-requests', async (req, res, next) => {
    try {
        const rows = await prisma_1.prisma.portalQuotationRequest.findMany({
            where: { customerId: req.portal.customerId },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        res.json({ success: true, data: rows });
    }
    catch (err) {
        next(err);
    }
});
router.post('/quotation-requests', (0, validate_1.validate)(quoteRequestSchema), async (req, res, next) => {
    try {
        const b = req.body;
        const customer = await prisma_1.prisma.customer.findUnique({
            where: { id: req.portal.customerId },
            include: { contacts: { where: { isPrimary: true }, take: 1 } },
        });
        if (!customer || !customer.isActive) {
            res.status(403).json({ success: false, error: 'Account not active' });
            return;
        }
        const ids = [...new Set(b.items.map((i) => i.itemId).filter(Boolean))];
        const dbItems = ids.length ? await prisma_1.prisma.item.findMany({ where: { id: { in: ids } } }) : [];
        const byId = new Map(dbItems.map((i) => [i.id, i]));
        const items = b.items.map((i) => {
            const it = i.itemId ? byId.get(i.itemId) : undefined;
            return {
                itemId: it?.id || null,
                partCode: it?.itemCode || null,
                description: it ? it.productName || it.description : i.description,
                quantity: i.quantity,
            };
        });
        if (items.some((i) => !i.description)) {
            res.status(400).json({ success: false, error: 'Each line needs a product or a description' });
            return;
        }
        const requestNumber = await (0, erp_helpers_1.generateSequentialNumber)('QR', async (prefix) => {
            const last = await prisma_1.prisma.portalQuotationRequest.findFirst({
                where: { requestNumber: { startsWith: prefix } },
                orderBy: { requestNumber: 'desc' },
                select: { requestNumber: true },
            });
            return last?.requestNumber || null;
        });
        const row = await prisma_1.prisma.portalQuotationRequest.create({
            data: { requestNumber, customerId: customer.id, items, message: b.message || null },
        });
        const primary = customer.contacts[0];
        if (primary?.email) {
            mail(primary.email, `Quotation request received — ${requestNumber}`, emailShell('Quotation request received', `<p>Dear ${esc(primary.name)},</p><p>Your request <b>${esc(requestNumber)}</b> for ${items.length} product(s) has been sent to our sales team. We will get back to you with a quotation shortly.</p>`));
        }
        void (0, erp_helpers_1.notifyRoles)(['SALES_HEAD', 'DIRECTOR', 'ADMINISTRATOR'], {
            title: 'New quotation request from customer portal',
            message: `${customer.name} requested a quotation (${requestNumber}) for ${items.length} product(s).`,
            type: 'PORTAL_QUOTATION_REQUEST',
            metadata: { requestId: row.id, customerId: customer.id },
            sendEmailAlert: true,
            actionUrl: `${STAFF_URL}/customers/${customer.id}`,
        });
        res.status(201).json({ success: true, data: { id: row.id, requestNumber } });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
