"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const pdfkit_1 = __importDefault(require("pdfkit"));
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const auth_1 = require("../middleware/auth");
const validate_1 = require("../middleware/validate");
const email_service_1 = require("../lib/email.service");
const erp_helpers_1 = require("../lib/erp.helpers");
const router = (0, express_1.Router)();
router.use(auth_1.verifyToken);
const quotationStatusEnum = zod_1.z.enum([
    'DRAFT',
    'PENDING_APPROVAL',
    'SENT',
    'NEGOTIATION',
    'APPROVED',
    'LOST',
    'EXPIRED',
    'CONVERTED',
]);
const lineItemSchema = zod_1.z.object({
    itemId: zod_1.z.string().optional().nullable(),
    description: zod_1.z.string().min(1, 'Item description is required'),
    quantity: zod_1.z.number().or(zod_1.z.string()).refine((v) => Number(v) > 0, 'Quantity must be greater than 0'),
    unit: zod_1.z.string().optional().default('PCS'),
    unitPrice: zod_1.z.number().or(zod_1.z.string()).refine((v) => Number(v) >= 0, 'Price must be >= 0'),
    discount: zod_1.z.number().or(zod_1.z.string()).optional().default(0),
    taxRate: zod_1.z.number().or(zod_1.z.string()).optional().default(0),
    sortOrder: zod_1.z.number().int().optional(),
});
const createQuotationSchema = zod_1.z.object({
    customerId: zod_1.z.string().optional().nullable(),
    leadId: zod_1.z.string().optional().nullable(),
    validityDate: zod_1.z.string().or(zod_1.z.date()),
    currency: zod_1.z.string().optional().default('INR'),
    paymentTerms: zod_1.z.string().optional().nullable(),
    deliveryTerms: zod_1.z.string().optional().nullable(),
    notes: zod_1.z.string().optional().nullable(),
    specifications: zod_1.z.string().optional().nullable(),
    status: quotationStatusEnum.optional().default('DRAFT'),
    items: zod_1.z.array(lineItemSchema).min(1, 'At least one line item is required'),
});
function canAccessQuotation(user, quotation) {
    if (!user || user.role !== 'SALESPERSON')
        return true;
    return (quotation.userId === user.id ||
        quotation.lead?.accountOwnerId === user.id ||
        quotation.lead?.createdById === user.id ||
        quotation.customer?.accountOwnerId === user.id);
}
const updateQuotationSchema = zod_1.z.object({
    customerId: zod_1.z.string().optional(),
    leadId: zod_1.z.string().optional().nullable(),
    validityDate: zod_1.z.string().or(zod_1.z.date()).optional(),
    currency: zod_1.z.string().optional(),
    paymentTerms: zod_1.z.string().optional().nullable(),
    deliveryTerms: zod_1.z.string().optional().nullable(),
    notes: zod_1.z.string().optional().nullable(),
    specifications: zod_1.z.string().optional().nullable(),
    status: quotationStatusEnum.optional(),
    lostReason: zod_1.z.string().optional().nullable(),
    items: zod_1.z.array(lineItemSchema).optional(),
});
const updateStatusSchema = zod_1.z.object({
    status: quotationStatusEnum,
    lostReason: zod_1.z.string().optional().nullable(),
});
// Helper for generating quotation number
const generateQuotationNumber = async () => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const prefix = `QT-${yyyy}${mm}${dd}`;
    const lastQuotation = await prisma_1.prisma.quotation.findFirst({
        where: {
            quotationNumber: { startsWith: prefix },
        },
        orderBy: { quotationNumber: 'desc' },
    });
    let nextSeq = 1;
    if (lastQuotation) {
        const parts = lastQuotation.quotationNumber.split('-');
        const currentSeq = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(currentSeq)) {
            nextSeq = currentSeq + 1;
        }
    }
    return `${prefix}-${String(nextSeq).padStart(3, '0')}`;
};
// Helper for generating order number
const generateOrderNumber = async () => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const prefix = `ORD-${yyyy}${mm}${dd}`;
    const lastOrder = await prisma_1.prisma.order.findFirst({
        where: {
            orderNumber: { startsWith: prefix },
        },
        orderBy: { orderNumber: 'desc' },
    });
    let nextSeq = 1;
    if (lastOrder) {
        const parts = lastOrder.orderNumber.split('-');
        const currentSeq = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(currentSeq)) {
            nextSeq = currentSeq + 1;
        }
    }
    return `${prefix}-${String(nextSeq).padStart(3, '0')}`;
};
// Helper to compute line item totals and aggregates
const calculateTotals = (items) => {
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    let grandTotal = 0;
    const processedItems = items.map((item, index) => {
        const qty = Number(item.quantity) || 0;
        const price = Number(item.unitPrice) || 0;
        const discPercent = Number(item.discount) || 0;
        const taxPct = Number(item.taxRate) || 0;
        const gross = qty * price;
        const discVal = gross * (discPercent / 100);
        const base = gross - discVal;
        const taxVal = base * (taxPct / 100);
        const lineTotal = base + taxVal;
        subtotal += base;
        totalDiscount += discVal;
        totalTax += taxVal;
        grandTotal += lineTotal;
        return {
            itemId: item.itemId || null,
            description: item.description,
            quantity: new client_1.Prisma.Decimal(qty.toFixed(2)),
            unit: item.unit || 'PCS',
            unitPrice: new client_1.Prisma.Decimal(price.toFixed(2)),
            discount: new client_1.Prisma.Decimal(discPercent.toFixed(2)),
            taxRate: new client_1.Prisma.Decimal(taxPct.toFixed(2)),
            lineTotal: new client_1.Prisma.Decimal(lineTotal.toFixed(2)),
            sortOrder: item.sortOrder ?? index,
        };
    });
    return {
        processedItems,
        subtotal: new client_1.Prisma.Decimal(subtotal.toFixed(2)),
        taxAmount: new client_1.Prisma.Decimal(totalTax.toFixed(2)),
        discountAmount: new client_1.Prisma.Decimal(totalDiscount.toFixed(2)),
        totalAmount: new client_1.Prisma.Decimal(grandTotal.toFixed(2)),
    };
};
// Helper function to build PDF buffer for a quotation with dynamic row heights & clean pagination
function buildQuotationPdfBuffer(quotation, companyData) {
    return new Promise((resolve, reject) => {
        const doc = new pdfkit_1.default({ margin: 40, size: 'A4' });
        const buffers = [];
        doc.on('data', (chunk) => buffers.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', (err) => reject(err));
        const companyName = companyData.companyName || 'MV GREENTECH PVT LTD';
        const companyAddress = companyData.companyAddress || 'Plot No. 42, Green Industrial Park, Pune, Maharashtra 411019';
        const companyGst = companyData.companyGst || '27AAECM1234F1Z5';
        const companyCin = companyData.companyCin || '';
        const bankName = companyData.bankName || 'HDFC Bank Ltd';
        const bankAccount = companyData.bankAccount || '50200067891234';
        const bankIfsc = companyData.bankIfsc || 'HDFC0001234';
        const pageBottomLimit = doc.page.height - 50;
        // Header: Dynamic Company Details
        doc
            .fontSize(20)
            .fillColor('#0f4c3a')
            .text(companyName, 40, 40, { align: 'left', width: 515 });
        doc
            .fontSize(9)
            .fillColor('#555555')
            .text(companyAddress, 40, doc.y + 2, { align: 'left', width: 515 })
            .text(`GSTIN: ${companyGst}${companyCin ? ` | CIN: ${companyCin}` : ''}`, 40, doc.y + 2, { width: 515 });
        const headerDividerY = doc.y + 8;
        doc
            .strokeColor('#0f4c3a')
            .lineWidth(2)
            .moveTo(40, headerDividerY)
            .lineTo(555, headerDividerY)
            .stroke();
        // Document Title & Meta Details
        const titleY = headerDividerY + 12;
        doc
            .fontSize(16)
            .fillColor('#222222')
            .text('COMMERCIAL QUOTATION', 40, titleY, { align: 'left', width: 280 })
            .fontSize(10)
            .fillColor('#64748b')
            .text(`Status: ${String(quotation.status || '').replace(/_/g, ' ')}`, 40, titleY + 22, { width: 280 });
        const qDateStr = new Date(quotation.quotationDate).toISOString().split('T')[0];
        const vDateStr = new Date(quotation.validityDate).toISOString().split('T')[0];
        const repName = quotation.user
            ? `${quotation.user.firstName || ''} ${quotation.user.lastName || ''}`.trim()
            : 'Sales Team';
        doc
            .fontSize(9)
            .fillColor('#333333')
            .text(`Quote No: ${quotation.quotationNumber}`, 325, titleY, { width: 230, align: 'right' })
            .text(`Date: ${qDateStr}`, 325, titleY + 14, { width: 230, align: 'right' })
            .text(`Valid Until: ${vDateStr}`, 325, titleY + 28, { width: 230, align: 'right' })
            .text(`Sales Rep: ${repName}`, 325, titleY + 42, { width: 230, align: 'right' });
        // Customer Info Box (dynamic height to avoid address/name overlap)
        const boxY = titleY + 64;
        const custName = quotation.customer?.name || 'Customer';
        const custAddress = [
            quotation.customer?.address,
            quotation.customer?.city,
            quotation.customer?.state,
            quotation.customer?.country,
        ]
            .filter(Boolean)
            .join(', ');
        doc.fontSize(10);
        const nameH = doc.heightOfString(custName, { width: 290 });
        doc.fontSize(8.5);
        const addrH = custAddress ? doc.heightOfString(custAddress, { width: 290 }) : 0;
        const boxHeight = Math.max(58, Math.ceil(26 + nameH + addrH + 12));
        doc
            .rect(40, boxY, 515, boxHeight)
            .fillColor('#f8f9fa')
            .fill()
            .strokeColor('#e2e8f0')
            .lineWidth(1)
            .stroke();
        doc
            .fillColor('#0f4c3a')
            .fontSize(9.5)
            .text('QUOTATION FOR:', 50, boxY + 8, { width: 290 })
            .fillColor('#111827')
            .fontSize(10)
            .text(custName, 50, boxY + 22, { width: 290 });
        if (custAddress) {
            doc
                .fontSize(8.5)
                .fillColor('#4b5563')
                .text(custAddress, 50, boxY + 24 + nameH, { width: 290 });
        }
        doc
            .fontSize(9)
            .fillColor('#4b5563')
            .text(`GSTIN: ${quotation.customer?.gstNumber || 'N/A'}`, 350, boxY + 22, { width: 195, align: 'right' });
        const drawTableHeader = (y) => {
            doc.rect(40, y, 515, 22).fillColor('#0f4c3a').fill();
            doc
                .fillColor('#ffffff')
                .fontSize(8)
                .text('#', 45, y + 6, { width: 18 })
                .text('Description', 68, y + 6, { width: 197 })
                .text('Qty', 270, y + 6, { width: 32, align: 'right' })
                .text('Unit', 306, y + 6, { width: 34, align: 'center' })
                .text('Unit Price', 344, y + 6, { width: 62, align: 'right' })
                .text('Tax %', 410, y + 6, { width: 40, align: 'right' })
                .text(`Total (${quotation.currency})`, 454, y + 6, { width: 96, align: 'right' });
            return y + 22;
        };
        let currentY = drawTableHeader(boxY + boxHeight + 14);
        // Line Items with dynamic wrapped description height
        (quotation.items || []).forEach((item, index) => {
            const descText = String(item.description || '').trim();
            doc.fontSize(8);
            const descHeight = doc.heightOfString(descText || '—', { width: 197 });
            const rowHeight = Math.max(22, Math.ceil(descHeight) + 10);
            // Page break before row if it won't fit cleanly
            if (currentY + rowHeight > pageBottomLimit - 30) {
                doc.addPage();
                currentY = drawTableHeader(45);
            }
            const isEven = index % 2 === 0;
            doc
                .rect(40, currentY, 515, rowHeight)
                .fillColor(isEven ? '#f8fafc' : '#ffffff')
                .fill();
            const textY = currentY + 5;
            doc
                .fillColor('#333333')
                .fontSize(8)
                .text(String(index + 1), 45, textY, { width: 18 })
                .text(descText || '—', 68, textY, { width: 197 })
                .text(String(item.quantity), 270, textY, { width: 32, align: 'right' })
                .text(item.unit || 'PCS', 306, textY, { width: 34, align: 'center' })
                .text(Number(item.unitPrice).toFixed(2), 344, textY, { width: 62, align: 'right' })
                .text(`${Number(item.taxRate).toFixed(1)}%`, 410, textY, { width: 40, align: 'right' })
                .text(Number(item.lineTotal).toFixed(2), 454, textY, { width: 96, align: 'right' });
            currentY += rowHeight;
            doc
                .strokeColor('#e2e8f0')
                .lineWidth(0.5)
                .moveTo(40, currentY)
                .lineTo(555, currentY)
                .stroke();
        });
        // Ensure enough room for Summary Totals block
        const hasDiscount = Number(quotation.discountAmount) > 0;
        const summaryHeightNeeded = hasDiscount ? 95 : 80;
        if (currentY + summaryHeightNeeded > pageBottomLimit) {
            doc.addPage();
            currentY = 45;
        }
        currentY += 12;
        // Summary Totals on Right
        const summaryX = 350;
        doc
            .fontSize(9)
            .fillColor('#4b5563')
            .text('Subtotal:', summaryX, currentY, { width: 90, align: 'left' })
            .text(`${quotation.currency} ${Number(quotation.subtotal).toFixed(2)}`, 450, currentY, { width: 105, align: 'right' });
        currentY += 15;
        if (hasDiscount) {
            doc
                .text('Discount:', summaryX, currentY, { width: 90, align: 'left' })
                .text(`- ${quotation.currency} ${Number(quotation.discountAmount).toFixed(2)}`, 450, currentY, { width: 105, align: 'right' });
            currentY += 15;
        }
        doc
            .text('Tax Amount:', summaryX, currentY, { width: 90, align: 'left' })
            .text(`${quotation.currency} ${Number(quotation.taxAmount).toFixed(2)}`, 450, currentY, { width: 105, align: 'right' });
        currentY += 18;
        doc.rect(summaryX - 5, currentY - 3, 215, 22).fillColor('#e6f4ea').fill();
        doc
            .fontSize(10)
            .fillColor('#0f4c3a')
            .text('Grand Total:', summaryX, currentY + 3, { width: 90, align: 'left' })
            .text(`${quotation.currency} ${Number(quotation.totalAmount).toFixed(2)}`, 450, currentY + 3, { width: 105, align: 'right' });
        currentY += 36;
        // Terms and Notes (with page break guard based on currentY)
        if (currentY + 120 > pageBottomLimit) {
            doc.addPage();
            currentY = 45;
        }
        doc
            .fontSize(10)
            .fillColor('#0f4c3a')
            .text('Terms & Conditions:', 40, currentY, { width: 515 });
        currentY = doc.y + 4;
        doc
            .fontSize(8)
            .fillColor('#4b5563')
            .text(`1. Payment Terms: ${quotation.paymentTerms || 'Standard Payment Terms apply.'}`, 40, currentY, { width: 515 })
            .text(`2. Delivery Terms: ${quotation.deliveryTerms || 'Subject to dispatch confirmation.'}`, 40, doc.y + 2, { width: 515 })
            .text(`3. Validity: This quotation is valid until ${vDateStr}.`, 40, doc.y + 2, { width: 515 });
        if (bankName && bankAccount) {
            const bankY = doc.y + 8;
            doc
                .fontSize(9)
                .fillColor('#0f4c3a')
                .text('Bank Payment Credentials for RTGS / NEFT / IMPS:', 40, bankY, { width: 515 })
                .fontSize(8)
                .fillColor('#4b5563')
                .text(`Bank Name: ${bankName} | Account No: ${bankAccount} | IFSC Code: ${bankIfsc}`, 40, doc.y + 2, { width: 515 });
        }
        if (quotation.specifications) {
            doc
                .fontSize(8)
                .fillColor('#4b5563')
                .text(`Specifications: ${quotation.specifications}`, 40, doc.y + 6, { width: 515 });
        }
        if (quotation.notes) {
            doc
                .fontSize(8)
                .fillColor('#4b5563')
                .text(`Notes: ${quotation.notes}`, 40, doc.y + 6, { width: 515 });
        }
        doc.end();
    });
}
// GET /:id/pdf - Generate PDF for quotation (Registered before /:id)
router.get('/:id/pdf', async (req, res, next) => {
    try {
        const { id } = req.params;
        const quotation = await prisma_1.prisma.quotation.findUnique({
            where: { id },
            include: {
                customer: true,
                lead: { select: { accountOwnerId: true, createdById: true } },
                user: { select: { firstName: true, lastName: true, email: true, phone: true } },
                items: {
                    orderBy: { sortOrder: 'asc' },
                },
            },
        });
        if (!quotation) {
            res.status(404).json({ success: false, error: 'Quotation not found' });
            return;
        }
        if (!canAccessQuotation(req.user, quotation)) {
            res.status(403).json({ success: false, error: 'Access forbidden: You do not have permission to download this quotation' });
            return;
        }
        const companySetting = await prisma_1.prisma.setting.findUnique({
            where: { key: 'company_profile' },
        });
        const companyData = companySetting?.value || {};
        const pdfBuffer = await buildQuotationPdfBuffer(quotation, companyData);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="Quotation-${quotation.quotationNumber}.pdf"`);
        res.setHeader('Content-Length', pdfBuffer.length);
        res.end(pdfBuffer);
    }
    catch (error) {
        next(error);
    }
});
// POST /:id/send-email - Send quotation PDF to customer via official GoDaddy SMTP
router.post('/:id/send-email', async (req, res, next) => {
    try {
        const { id } = req.params;
        const { recipientEmail, customSubject, customMessage, cc } = req.body;
        const quotation = await prisma_1.prisma.quotation.findUnique({
            where: { id },
            include: {
                customer: {
                    include: {
                        contacts: true,
                    },
                },
                lead: { select: { accountOwnerId: true, createdById: true } },
                user: { select: { firstName: true, lastName: true, email: true, phone: true } },
                items: {
                    orderBy: { sortOrder: 'asc' },
                },
            },
        });
        if (!quotation) {
            res.status(404).json({ success: false, error: 'Quotation not found' });
            return;
        }
        if (!canAccessQuotation(req.user, quotation)) {
            res.status(403).json({ success: false, error: 'Access forbidden: You do not have permission to email this quotation' });
            return;
        }
        // Determine target recipient
        const targetEmail = recipientEmail ||
            quotation.customer.contacts.find((c) => c.isPrimary && c.email)?.email ||
            quotation.customer.contacts.find((c) => c.email)?.email;
        if (!targetEmail || !targetEmail.includes('@')) {
            res.status(400).json({
                success: false,
                error: 'Please provide a valid recipient email address for the customer.',
            });
            return;
        }
        const companySetting = await prisma_1.prisma.setting.findUnique({
            where: { key: 'company_profile' },
        });
        const companyData = companySetting?.value || {};
        const companyName = companyData.companyName || 'MV GREENTECH PVT LTD';
        const pdfBuffer = await buildQuotationPdfBuffer(quotation, companyData);
        const subject = customSubject ||
            `Commercial Quotation #${quotation.quotationNumber} - ${companyName}`;
        const formattedAmount = `${quotation.currency} ${Number(quotation.totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
        const htmlContent = `
      <div style="font-family: Arial, 'Segoe UI', sans-serif; max-width: 650px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
        <div style="border-bottom: 3px solid #0f4c3a; padding-bottom: 16px; margin-bottom: 20px;">
          <h2 style="color: #0f4c3a; margin: 0; font-size: 22px;">${companyName}</h2>
          <p style="color: #64748b; font-size: 13px; margin: 4px 0 0 0;">Industrial Sensors &amp; Process Automation</p>
        </div>

        <p style="font-size: 15px; color: #1e293b;">Dear <strong>${quotation.customer.name}</strong>,</p>

        <p style="font-size: 14px; color: #334155; line-height: 1.6;">
          ${customMessage ? customMessage.replace(/\n/g, '<br/>') : 'Thank you for your enquiry. We are pleased to submit our formal commercial quotation for your requirement.'}
        </p>

        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            <tr>
              <td style="padding: 6px 0; color: #64748b;">Quotation Number:</td>
              <td style="padding: 6px 0; font-weight: bold; color: #0f4c3a; text-align: right;">${quotation.quotationNumber}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #64748b;">Quotation Date:</td>
              <td style="padding: 6px 0; color: #334155; text-align: right;">${quotation.quotationDate.toISOString().split('T')[0]}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #64748b;">Valid Until:</td>
              <td style="padding: 6px 0; color: #334155; text-align: right;">${quotation.validityDate.toISOString().split('T')[0]}</td>
            </tr>
            <tr style="border-top: 1px solid #cbd5e1;">
              <td style="padding: 8px 0; font-weight: bold; color: #1e293b;">Total Amount:</td>
              <td style="padding: 8px 0; font-weight: bold; font-size: 16px; color: #0f4c3a; text-align: right;">${formattedAmount}</td>
            </tr>
          </table>
        </div>

        <p style="font-size: 13px; color: #475569; line-height: 1.5;">
          The detailed official commercial offer is attached as a PDF file with complete specifications, payment terms, and delivery schedules.
        </p>

        <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #475569;">
          <p style="margin: 0; font-weight: bold; color: #1e293b;">Representative Details:</p>
          <p style="margin: 4px 0 0 0;">${quotation.user.firstName} ${quotation.user.lastName}</p>
          ${quotation.user.phone ? `<p style="margin: 2px 0 0 0;">Phone: ${quotation.user.phone}</p>` : ''}
          <p style="margin: 2px 0 0 0;">Email: ${quotation.user.email}</p>
        </div>

        <p style="font-size: 11px; color: #94a3b8; text-align: center; margin-top: 28px; border-top: 1px solid #f1f5f9; padding-top: 12px;">
          This is an automated quotation dispatch from MV GREENTECH PVT LTD CRM.
        </p>
      </div>
    `;
        await (0, email_service_1.sendEmail)({
            to: targetEmail,
            cc: cc || undefined,
            subject,
            html: htmlContent,
            attachments: [
                {
                    filename: `Quotation-${quotation.quotationNumber}.pdf`,
                    content: pdfBuffer,
                    contentType: 'application/pdf',
                },
            ],
        });
        // Automatically transition from DRAFT to SENT
        if (quotation.status === 'DRAFT') {
            await prisma_1.prisma.quotation.update({
                where: { id },
                data: { status: 'SENT' },
            });
        }
        // Log lead activity if lead exists
        if (quotation.leadId) {
            await prisma_1.prisma.leadActivity.create({
                data: {
                    leadId: quotation.leadId,
                    userId: req.user.id,
                    type: 'QUOTATION_EMAILED',
                    description: `Quotation ${quotation.quotationNumber} emailed directly to ${targetEmail}`,
                    metadata: { quotationId: quotation.id, targetEmail },
                },
            });
        }
        res.json({
            success: true,
            message: `Quotation ${quotation.quotationNumber} successfully emailed to ${targetEmail}`,
        });
    }
    catch (error) {
        next(error);
    }
});
// GET / - List quotations with filters & pagination
router.get('/', async (req, res, next) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.max(1, Math.min(500, parseInt(req.query.limit, 10) || 20));
        const skip = (page - 1) * limit;
        const { status, customer, customerId, user, userId, fromDate, toDate } = req.query;
        const where = {};
        if (status && Object.values(client_1.QuotationStatus).includes(status)) {
            where.status = status;
        }
        const targetCustomer = (customerId || customer);
        if (targetCustomer) {
            where.customerId = targetCustomer;
        }
        if (req.user?.role === 'SALESPERSON') {
            where.OR = [
                { userId: req.user.id },
                { lead: { accountOwnerId: req.user.id } },
                { lead: { createdById: req.user.id } },
                { customer: { accountOwnerId: req.user.id } },
            ];
        }
        else {
            const targetUser = (userId || user);
            if (targetUser) {
                where.userId = targetUser;
            }
        }
        if (fromDate || toDate) {
            where.quotationDate = {};
            if (fromDate)
                where.quotationDate.gte = new Date(fromDate);
            if (toDate) {
                const to = new Date(toDate);
                to.setHours(23, 59, 59, 999);
                where.quotationDate.lte = to;
            }
        }
        const [total, quotations] = await Promise.all([
            prisma_1.prisma.quotation.count({ where }),
            prisma_1.prisma.quotation.findMany({
                where,
                include: {
                    customer: { select: { id: true, name: true, city: true } },
                    lead: { select: { id: true, leadNumber: true, customerName: true } },
                    user: { select: { id: true, firstName: true, lastName: true, email: true } },
                    _count: { select: { items: true, orders: true } },
                },
                skip,
                take: limit,
                orderBy: { quotationDate: 'desc' },
            }),
        ]);
        res.json({
            success: true,
            data: quotations,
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
// GET /:id - Get quotation with items and relations
router.get('/:id', async (req, res, next) => {
    try {
        const { id } = req.params;
        const quotation = await prisma_1.prisma.quotation.findUnique({
            where: { id },
            include: {
                customer: true,
                user: { select: { id: true, firstName: true, lastName: true, email: true } },
                lead: { select: { id: true, leadNumber: true, customerName: true, accountOwnerId: true, createdById: true } },
                items: {
                    include: {
                        item: { select: { id: true, itemCode: true, description: true } },
                    },
                    orderBy: { sortOrder: 'asc' },
                },
                orders: { select: { id: true, orderNumber: true, status: true, totalAmount: true } },
            },
        });
        if (!quotation) {
            res.status(404).json({ success: false, error: 'Quotation not found' });
            return;
        }
        // Role-based record authorization: Salesperson can view their own or their lead/customer's quotations
        if (!canAccessQuotation(req.user, quotation)) {
            res.status(403).json({ success: false, error: 'Access forbidden: You do not have permission to view this quotation' });
            return;
        }
        res.json({
            success: true,
            data: quotation,
        });
    }
    catch (error) {
        next(error);
    }
});
// POST / - Create quotation
router.post('/', (0, validate_1.validate)(createQuotationSchema), async (req, res, next) => {
    try {
        const { customerId, leadId, validityDate, currency = 'INR', paymentTerms, deliveryTerms, notes, specifications, status = 'DRAFT', items, } = req.body;
        if (!customerId && !leadId) {
            res.status(400).json({ success: false, error: 'Please select a Customer or a Linked Lead' });
            return;
        }
        const quotationNumber = await generateQuotationNumber();
        const currentUserId = req.user.id;
        const { processedItems, subtotal, taxAmount, discountAmount, totalAmount } = calculateTotals(items);
        const linkedLead = leadId
            ? await prisma_1.prisma.lead.findUnique({
                where: { id: leadId },
            })
            : null;
        let resolvedCustomerId = customerId || linkedLead?.customerId || null;
        let resolvedCustomerOwnerId = null;
        if (!resolvedCustomerId && linkedLead) {
            let existingCustomer = await prisma_1.prisma.customer.findFirst({
                where: { name: { equals: linkedLead.customerName.trim(), mode: 'insensitive' } },
                select: { id: true, accountOwnerId: true },
            });
            if (!existingCustomer) {
                const year = new Date().getFullYear();
                const count = await prisma_1.prisma.customer.count();
                const customerCode = `CUST-${year}-${String(count + 1).padStart(4, '0')}`;
                existingCustomer = await prisma_1.prisma.customer.create({
                    data: {
                        customerCode,
                        name: linkedLead.customerName,
                        industry: linkedLead.industry,
                        customerType: linkedLead.manufacturerOrTrader || 'Direct Client',
                        address: linkedLead.address,
                        city: linkedLead.city,
                        state: linkedLead.state,
                        country: linkedLead.country || 'India',
                        postalCode: linkedLead.postalCode,
                        accountOwnerId: linkedLead.accountOwnerId || linkedLead.createdById || null,
                        notes: `Auto-linked from Lead ${linkedLead.leadNumber}`,
                        contacts: linkedLead.contactPerson
                            ? {
                                create: {
                                    name: linkedLead.contactPerson,
                                    designation: linkedLead.designation || undefined,
                                    mobile: linkedLead.mobile || undefined,
                                    email: linkedLead.email || undefined,
                                    isPrimary: true,
                                },
                            }
                            : undefined,
                    },
                    select: { id: true, accountOwnerId: true },
                });
            }
            resolvedCustomerId = existingCustomer.id;
            resolvedCustomerOwnerId = existingCustomer.accountOwnerId;
            await prisma_1.prisma.lead.update({
                where: { id: linkedLead.id },
                data: { customerId: resolvedCustomerId },
            });
        }
        else if (resolvedCustomerId) {
            const cust = await prisma_1.prisma.customer.findUnique({
                where: { id: resolvedCustomerId },
                select: { accountOwnerId: true },
            });
            resolvedCustomerOwnerId = cust?.accountOwnerId || null;
        }
        if (!resolvedCustomerId) {
            res.status(400).json({ success: false, error: 'Customer could not be resolved for this quotation' });
            return;
        }
        const isDirectorOrAdmin = req.user?.role === 'DIRECTOR' || req.user?.role === 'ADMINISTRATOR';
        const isCustomerSupport = req.user?.role === 'CUSTOMER_SUPPORT';
        const salespersonOwnerId = linkedLead?.accountOwnerId || linkedLead?.createdById || resolvedCustomerOwnerId || currentUserId;
        const effectiveStatus = isCustomerSupport && (status === 'SENT' || status === 'APPROVED')
            ? 'PENDING_APPROVAL'
            : status;
        const effectiveApprovalStatus = effectiveStatus === 'APPROVED' && isDirectorOrAdmin ? 'APPROVED' : 'PENDING';
        const quotation = await prisma_1.prisma.quotation.create({
            data: {
                quotationNumber,
                customerId: resolvedCustomerId,
                leadId: leadId || null,
                userId: isCustomerSupport ? salespersonOwnerId : currentUserId,
                preparedById: isCustomerSupport ? currentUserId : null,
                approvalStatus: effectiveApprovalStatus,
                validityDate: new Date(validityDate),
                currency,
                subtotal,
                taxAmount,
                discountAmount,
                totalAmount,
                paymentTerms: paymentTerms || null,
                deliveryTerms: deliveryTerms || null,
                notes: notes || null,
                specifications: specifications || null,
                status: effectiveStatus,
                items: {
                    create: processedItems,
                },
            },
            include: {
                items: true,
                customer: true,
            },
        });
        if (effectiveStatus === 'PENDING_APPROVAL' || isCustomerSupport) {
            await (0, erp_helpers_1.notifyRoles)(['DIRECTOR'], {
                title: 'Quotation Pending Director Approval',
                message: `Quotation ${quotationNumber} for ${quotation.customer?.name || 'Customer'} prepared by ${req.user?.firstName || 'Customer Support'} and waiting for Director approval.`,
                type: 'QUOTATION_APPROVAL_REQUIRED',
                metadata: { quotationId: quotation.id, quotationNumber, leadId: leadId || null },
                sendEmailAlert: true,
                actionUrl: `https://mvgreentechcrm.in/quotations/${quotation.id}`,
            });
        }
        // If tied to a lead, update lead status to QUOTE_SUBMITTED if general/market
        if (leadId) {
            const lead = await prisma_1.prisma.lead.findUnique({ where: { id: leadId } });
            if (lead && (lead.status === 'GENERAL' || lead.status === 'MARKET')) {
                await prisma_1.prisma.lead.update({
                    where: { id: leadId },
                    data: { status: 'QUOTE_SUBMITTED' },
                });
            }
            await prisma_1.prisma.leadActivity.create({
                data: {
                    leadId,
                    userId: currentUserId,
                    type: 'QUOTATION_CREATED',
                    description: `Quotation ${quotationNumber} created with total value ${currency} ${totalAmount.toString()}`,
                    metadata: { quotationId: quotation.id, totalAmount: totalAmount.toString() },
                },
            });
        }
        res.status(201).json({
            success: true,
            data: quotation,
        });
    }
    catch (error) {
        next(error);
    }
});
// PUT /:id - Update quotation and items
router.put('/:id', (0, validate_1.validate)(updateQuotationSchema), async (req, res, next) => {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.quotation.findUnique({
            where: { id },
            include: {
                items: true,
                lead: { select: { accountOwnerId: true, createdById: true } },
                customer: { select: { accountOwnerId: true } },
            },
        });
        if (!existing) {
            res.status(404).json({ success: false, error: 'Quotation not found' });
            return;
        }
        if (!canAccessQuotation(req.user, existing)) {
            res.status(403).json({ success: false, error: 'Access forbidden: You do not have permission to update this quotation' });
            return;
        }
        const { customerId, leadId, validityDate, currency, paymentTerms, deliveryTerms, notes, specifications, status, lostReason, items, } = req.body;
        const dataToUpdate = {};
        if (customerId !== undefined)
            dataToUpdate.customerId = customerId;
        if (leadId !== undefined)
            dataToUpdate.leadId = leadId;
        if (validityDate !== undefined)
            dataToUpdate.validityDate = new Date(validityDate);
        if (currency !== undefined)
            dataToUpdate.currency = currency;
        if (paymentTerms !== undefined)
            dataToUpdate.paymentTerms = paymentTerms;
        if (deliveryTerms !== undefined)
            dataToUpdate.deliveryTerms = deliveryTerms;
        if (notes !== undefined)
            dataToUpdate.notes = notes;
        if (specifications !== undefined)
            dataToUpdate.specifications = specifications;
        if (status !== undefined)
            dataToUpdate.status = status;
        if (lostReason !== undefined)
            dataToUpdate.lostReason = lostReason;
        let result;
        if (items && items.length > 0) {
            const { processedItems, subtotal, taxAmount, discountAmount, totalAmount } = calculateTotals(items);
            dataToUpdate.subtotal = subtotal;
            dataToUpdate.taxAmount = taxAmount;
            dataToUpdate.discountAmount = discountAmount;
            dataToUpdate.totalAmount = totalAmount;
            result = await prisma_1.prisma.$transaction(async (tx) => {
                // Delete existing items
                await tx.quotationItem.deleteMany({ where: { quotationId: id } });
                // Update quotation with new items
                return tx.quotation.update({
                    where: { id },
                    data: {
                        ...dataToUpdate,
                        items: {
                            create: processedItems,
                        },
                    },
                    include: {
                        items: true,
                        customer: true,
                    },
                });
            });
        }
        else {
            result = await prisma_1.prisma.quotation.update({
                where: { id },
                data: dataToUpdate,
                include: {
                    items: true,
                    customer: true,
                },
            });
        }
        res.json({
            success: true,
            data: result,
        });
    }
    catch (error) {
        next(error);
    }
});
// PUT /:id/status - Change quotation status
router.put('/:id/status', (0, validate_1.validate)(updateStatusSchema), async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, lostReason } = req.body;
        const quotation = await prisma_1.prisma.quotation.findUnique({
            where: { id },
            include: {
                customer: { select: { name: true, accountOwnerId: true } },
                lead: { select: { accountOwnerId: true, createdById: true } },
            },
        });
        if (!quotation) {
            res.status(404).json({ success: false, error: 'Quotation not found' });
            return;
        }
        // Salespersons & Customer Support cannot approve quotations directly
        if (req.user?.role === 'SALESPERSON' || req.user?.role === 'CUSTOMER_SUPPORT') {
            if (status === 'APPROVED') {
                res.status(403).json({ success: false, error: 'Access forbidden: Only Director or Sales Head can approve quotations' });
                return;
            }
            if (!canAccessQuotation(req.user, quotation)) {
                res.status(403).json({ success: false, error: 'Access forbidden: You do not have permission to alter this quotation' });
                return;
            }
        }
        const updated = await prisma_1.prisma.quotation.update({
            where: { id },
            data: {
                status,
                approvalStatus: status === 'APPROVED' ? 'APPROVED' : status === 'PENDING_APPROVAL' ? 'PENDING' : quotation.approvalStatus,
                lostReason: status === 'LOST' ? lostReason || 'No reason specified' : null,
            },
        });
        if (status === 'PENDING_APPROVAL') {
            await (0, erp_helpers_1.notifyRoles)(['DIRECTOR'], {
                title: 'Quotation Submitted for Approval',
                message: `Quotation ${quotation.quotationNumber} (${quotation.customer?.name || 'Customer'}) submitted by ${req.user?.firstName || 'Team'} and requires Director approval.`,
                type: 'QUOTATION_APPROVAL_REQUIRED',
                metadata: { quotationId: id, quotationNumber: quotation.quotationNumber },
                sendEmailAlert: true,
                actionUrl: `https://mvgreentechcrm.in/quotations/${id}`,
            });
        }
        if (quotation.leadId) {
            await prisma_1.prisma.leadActivity.create({
                data: {
                    leadId: quotation.leadId,
                    userId: req.user.id,
                    type: 'QUOTATION_STATUS_CHANGE',
                    description: `Quotation ${quotation.quotationNumber} status updated to ${status}`,
                    metadata: { quotationId: quotation.id, status, lostReason },
                },
            });
        }
        res.json({
            success: true,
            data: updated,
        });
    }
    catch (error) {
        next(error);
    }
});
// PUT /:id/approval - Director Quotation Approval / Rejection / Revision
router.put('/:id/approval', (0, auth_1.requireRole)('DIRECTOR', 'ADMINISTRATOR', 'SALES_HEAD'), async (req, res, next) => {
    try {
        const { id } = req.params;
        const { action, remarks } = req.body; // APPROVED | REJECTED | REVISION_REQUESTED
        if (!['APPROVED', 'REJECTED', 'REVISION_REQUESTED'].includes(action)) {
            res.status(400).json({ success: false, error: 'Invalid approval action' });
            return;
        }
        const quotation = await prisma_1.prisma.quotation.findUnique({
            where: { id },
            include: {
                customer: { select: { name: true, accountOwnerId: true } },
                lead: { select: { accountOwnerId: true, createdById: true, leadNumber: true } },
            },
        });
        if (!quotation) {
            res.status(404).json({ success: false, error: 'Quotation not found' });
            return;
        }
        const updated = await prisma_1.prisma.quotation.update({
            where: { id },
            data: {
                approvalStatus: action,
                approvedById: req.user.id,
                approvedAt: new Date(),
                approvalRemarks: remarks || null,
                status: action === 'APPROVED' ? 'APPROVED' : action === 'REVISION_REQUESTED' ? 'NEGOTIATION' : quotation.status,
            },
        });
        await (0, erp_helpers_1.recordApprovalLog)({
            entityType: 'QUOTATION',
            entityId: id,
            entityNumber: quotation.quotationNumber,
            action,
            remarks,
            actedById: req.user.id,
        });
        const notifyTargets = [
            quotation.userId,
            quotation.preparedById,
            quotation.lead?.accountOwnerId,
            quotation.lead?.createdById,
            quotation.customer?.accountOwnerId,
        ];
        await (0, erp_helpers_1.notifyUsers)(notifyTargets, {
            title: `Quotation ${action.replace(/_/g, ' ')}`,
            message: action === 'APPROVED'
                ? `Quotation ${quotation.quotationNumber} for ${quotation.customer?.name || 'Customer'} has been approved by Director. You can now send it to the customer and upload Customer Offer / PO.`
                : `Quotation ${quotation.quotationNumber} was ${action.toLowerCase().replace(/_/g, ' ')}.${remarks ? ` Remarks: ${remarks}` : ''}`,
            type: action === 'APPROVED' ? 'QUOTATION_APPROVED' : 'QUOTATION_REJECTED',
            metadata: { quotationId: id, quotationNumber: quotation.quotationNumber },
            sendEmailAlert: true,
            actionUrl: `https://mvgreentechcrm.in/quotations/${id}`,
        });
        res.json({ success: true, data: updated, message: `Quotation ${quotation.quotationNumber} ${action.toLowerCase()}` });
    }
    catch (error) {
        next(error);
    }
});
// Helper to create ERP Sales Order atomically from Quotation without duplication
async function createSalesOrderFromQuotation(quotationId, currentUserId, userRole, acceptanceDetails) {
    const quotation = await prisma_1.prisma.quotation.findUnique({
        where: { id: quotationId },
        include: {
            items: { include: { item: { select: { itemCode: true } } } },
            customer: true,
            lead: true,
        },
    });
    if (!quotation) {
        return { statusCode: 404, error: 'Quotation not found' };
    }
    if (!canAccessQuotation({ id: currentUserId, role: userRole }, quotation)) {
        return { statusCode: 403, error: 'Access forbidden: You cannot convert quotations not belonging to you' };
    }
    // Prevent duplicate Sales Order generation
    const existingOrder = await prisma_1.prisma.order.findFirst({
        where: { quotationId: quotation.id },
        select: { id: true, orderNumber: true },
    });
    if (existingOrder || quotation.status === 'CONVERTED') {
        return {
            statusCode: 400,
            error: `Sales Order ${existingOrder?.orderNumber || ''} already exists for this quotation (duplicate order blocked).`,
        };
    }
    const orderNumber = await generateOrderNumber();
    const order = await prisma_1.prisma.$transaction(async (tx) => {
        const newOrder = await tx.order.create({
            data: {
                orderNumber,
                quotationId: quotation.id,
                customerId: quotation.customerId,
                leadId: quotation.leadId,
                customerPoNumber: acceptanceDetails?.customerPoNumber || null,
                deliveryDate: acceptanceDetails?.deliveryDate ? new Date(acceptanceDetails.deliveryDate) : null,
                currency: quotation.currency,
                totalAmount: quotation.totalAmount,
                status: 'PENDING_APPROVAL',
                erpStatus: 'PENDING_APPROVAL',
                approvalStatus: 'PENDING',
                packingInstructions: acceptanceDetails?.packingInstructions || null,
                specialInstructions: acceptanceDetails?.specialInstructions || null,
                paymentTerms: quotation.paymentTerms,
                deliveryTerms: quotation.deliveryTerms,
                notes: acceptanceDetails?.notes || quotation.notes,
                createdById: currentUserId,
                items: {
                    create: quotation.items.map((item) => ({
                        itemId: item.itemId,
                        partCode: item.item?.itemCode || null,
                        description: item.description,
                        quantity: item.quantity,
                        unit: item.unit,
                        unitPrice: item.unitPrice,
                        lineTotal: item.lineTotal,
                    })),
                },
            },
            include: {
                items: true,
                customer: true,
            },
        });
        await tx.quotation.update({
            where: { id: quotation.id },
            data: {
                status: 'CONVERTED',
                customerAcceptedAt: new Date(),
                customerPoNumber: acceptanceDetails?.customerPoNumber || null,
                customerAcceptanceNotes: acceptanceDetails?.notes || null,
                acceptanceProofUrl: acceptanceDetails?.acceptanceProofUrl || null,
            },
        });
        if (quotation.leadId) {
            await tx.lead.update({
                where: { id: quotation.leadId },
                data: {
                    status: 'WON',
                    firstOrderDate: new Date(),
                },
            });
            await tx.leadActivity.create({
                data: {
                    leadId: quotation.leadId,
                    userId: currentUserId,
                    type: 'ORDER_CONVERTED',
                    description: `Customer accepted Quotation ${quotation.quotationNumber}. Sales Order ${orderNumber} generated for Director approval.`,
                    metadata: { orderId: newOrder.id, orderNumber, customerPoNumber: acceptanceDetails?.customerPoNumber },
                },
            });
        }
        return newOrder;
    });
    await (0, erp_helpers_1.recordApprovalLog)({
        entityType: 'SALES_ORDER',
        entityId: order.id,
        entityNumber: order.orderNumber,
        action: 'SUBMITTED',
        remarks: `Auto-generated from Quotation ${quotation.quotationNumber}`,
        actedById: currentUserId,
    });
    await (0, erp_helpers_1.notifyRoles)(['DIRECTOR'], {
        title: 'Sales Order Pending Approval',
        message: `Sales Order ${order.orderNumber} auto-generated from Quotation ${quotation.quotationNumber} (${quotation.customer.name}) with Customer PO/Offer and awaits your approval.`,
        type: 'SALES_ORDER_PENDING_APPROVAL',
        metadata: { orderId: order.id, orderNumber: order.orderNumber, quotationId: quotation.id },
        sendEmailAlert: true,
        actionUrl: `https://mvgreentechcrm.in/orders`,
    });
    return { statusCode: 201, data: order };
}
// POST /:id/customer-accept - Record customer acceptance & auto-generate Sales Order for Director Approval
router.post('/:id/customer-accept', async (req, res, next) => {
    try {
        const result = await createSalesOrderFromQuotation(req.params.id, req.user.id, req.user?.role, req.body);
        if (result.error) {
            res.status(result.statusCode).json({ success: false, error: result.error });
            return;
        }
        res.status(201).json({
            success: true,
            data: result.data,
            message: `Customer acceptance recorded! Sales Order ${result.data.orderNumber} generated & submitted for Director Approval.`,
        });
    }
    catch (error) {
        next(error);
    }
});
// POST /:id/convert-to-order - Convert quotation to order (uses same duplicate-safe Sales Order workflow)
router.post('/:id/convert-to-order', async (req, res, next) => {
    try {
        const result = await createSalesOrderFromQuotation(req.params.id, req.user.id, req.user?.role, req.body);
        if (result.error) {
            res.status(result.statusCode).json({ success: false, error: result.error });
            return;
        }
        res.status(201).json({
            success: true,
            data: result.data,
            message: `Quotation successfully converted to Sales Order ${result.data.orderNumber} (Submitted for Director Approval)`,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.default = router;
