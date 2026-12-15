import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { verifyToken, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  generateSequentialNumber,
  notifyRoles,
  notifyUsers,
  recordApprovalLog,
  resolveValidUserId,
} from '../lib/erp.helpers';

const router = Router();
router.use(verifyToken);

const ACCOUNTS_VIEW_ROLES = ['ADMINISTRATOR', 'DIRECTOR', 'ACCOUNTANT'];
const DIRECTOR_APPROVAL_ROLES = ['ADMINISTRATOR', 'DIRECTOR'];
const ACCOUNTANT_ACTION_ROLES = ['ADMINISTRATOR', 'ACCOUNTANT', 'DIRECTOR'];
const CUSTOMER_RECEIPT_SUBMIT_ROLES = [
  'ADMINISTRATOR',
  'DIRECTOR',
  'ACCOUNTANT',
  'SALESPERSON',
  'SALES_HEAD',
  'CUSTOMER_SUPPORT',
];

const categoryEnum = z.enum([
  'VENDOR_PO',
  'FREIGHT_LOGISTICS',
  'UTILITY_RENT',
  'SALARY_REIMBURSEMENT',
  'CUSTOMER_REFUND',
  'GENERAL_EXPENSE',
]);

const paymentModeEnum = z.enum([
  'NEFT',
  'RTGS',
  'IMPS',
  'UPI',
  'CHEQUE',
  'CASH',
  'BANK_TRANSFER',
]);

const createPaymentRequestSchema = z.object({
  category: categoryEnum.default('VENDOR_PO'),
  payeeName: z.string().trim().min(2, 'Payee / Vendor name is required'),
  payeeBankDetails: z.string().optional().nullable(),
  vendorId: z.string().optional().nullable(),
  purchaseOrderId: z.string().optional().nullable(),
  orderId: z.string().optional().nullable(),
  amount: z.coerce.number().positive('Payment amount must be greater than 0'),
  currency: z.string().optional().default('INR'),
  paymentMode: paymentModeEnum.default('NEFT'),
  dueDate: z.string().optional().nullable(),
  description: z.string().trim().min(3, 'Payment purpose / description is required'),
  accountantRemarks: z.string().optional().nullable(),
  supportingDocUrl: z.string().optional().nullable(),
  supportingDocName: z.string().optional().nullable(),
  targetDirectorId: z.string().optional().nullable(),
});

const updatePaymentRequestSchema = createPaymentRequestSchema.partial();

const decisionSchema = z.object({
  action: z.enum(['APPROVED', 'REJECTED', 'REVISION_REQUESTED']),
  remarks: z.string().optional().nullable(),
  directorDocUrl: z.string().optional().nullable(),
  directorDocName: z.string().optional().nullable(),
});

const markPaidSchema = z.object({
  utrNumber: z.string().trim().min(3, 'UTR / Transaction Reference Number is required'),
  paidAt: z.string().optional().nullable(),
  paymentReceiptUrl: z.string().optional().nullable(),
  paymentReceiptName: z.string().optional().nullable(),
  accountantRemarks: z.string().optional().nullable(),
});

const createCustomerReceiptSchema = z.object({
  orderId: z.string().min(1, 'Sales Order is required'),
  amount: z.coerce.number().positive('Receipt amount must be greater than 0'),
  currency: z.string().optional().default('INR'),
  paymentMode: paymentModeEnum.default('NEFT'),
  utrNumber: z.string().optional().nullable(),
  paymentDate: z.string().optional().nullable(),
  proofUrl: z.string().optional().nullable(),
  proofName: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const verifyReceiptSchema = z.object({
  action: z.enum(['VERIFIED', 'REJECTED']),
  remarks: z.string().optional().nullable(),
});

const paymentRequestInclude = {
  vendor: { select: { id: true, vendorCode: true, name: true, gstNumber: true } },
  purchaseOrder: { select: { id: true, poNumber: true, totalAmount: true, currency: true, status: true } },
  order: { select: { id: true, orderNumber: true, customer: { select: { id: true, name: true } } } },
  requestedBy: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
  targetDirector: { select: { id: true, firstName: true, lastName: true, email: true } },
  approvedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
  paidBy: { select: { id: true, firstName: true, lastName: true, email: true } },
};

function getDirectorScopeFilter(req: Request) {
  if (req.user?.role !== 'DIRECTOR') return {};
  return {
    OR: [
      { targetDirectorId: null },
      { targetDirectorId: req.user.id },
      { approvedById: req.user.id },
    ],
  };
}

async function notifyTargetDirectorOrAll(
  targetDirectorId: string | null | undefined,
  payload: {
    title: string;
    message: string;
    type: string;
    metadata?: Record<string, unknown>;
    sendEmailAlert?: boolean;
    actionUrl?: string;
  }
) {
  if (targetDirectorId) {
    await notifyUsers([targetDirectorId], payload);
  } else {
    await notifyRoles(['DIRECTOR'], payload);
  }
}

// GET /dashboard - Live KPIs & queues for Accountant and Director
router.get(
  '/dashboard',
  requireRole(...ACCOUNTS_VIEW_ROLES),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);
      const directorScope = getDirectorScopeFilter(req);

      const [
        pendingAgg,
        approvedAgg,
        revisionCount,
        paidMonthAgg,
        totalPaidAgg,
        unverifiedReceiptsAgg,
        verifiedMonthAgg,
        pendingApprovals,
        readyToPay,
        recentLogs,
      ] = await Promise.all([
        prisma.paymentRequest.aggregate({
          where: { ...directorScope, status: 'PENDING_APPROVAL' },
          _count: true,
          _sum: { amount: true },
        }),
        prisma.paymentRequest.aggregate({
          where: { ...directorScope, status: 'APPROVED' },
          _count: true,
          _sum: { amount: true },
        }),
        prisma.paymentRequest.count({ where: { ...directorScope, status: 'REVISION_REQUESTED' } }),
        prisma.paymentRequest.aggregate({
          where: { ...directorScope, status: 'PAID', paidAt: { gte: startOfMonth } },
          _count: true,
          _sum: { amount: true },
        }),
        prisma.paymentRequest.aggregate({
          where: { ...directorScope, status: 'PAID' },
          _count: true,
          _sum: { amount: true },
        }),
        prisma.customerPayment.aggregate({
          where: { status: 'PENDING_VERIFICATION' },
          _count: true,
          _sum: { amount: true },
        }),
        prisma.customerPayment.aggregate({
          where: { status: 'VERIFIED', verifiedAt: { gte: startOfMonth } },
          _count: true,
          _sum: { amount: true },
        }),
        prisma.paymentRequest.findMany({
          where: { ...directorScope, status: 'PENDING_APPROVAL' },
          include: paymentRequestInclude,
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        prisma.paymentRequest.findMany({
          where: { ...directorScope, status: 'APPROVED' },
          include: paymentRequestInclude,
          orderBy: { approvedAt: 'desc' },
          take: 10,
        }),
        prisma.approvalLog.findMany({
          where: { entityType: 'PAYMENT_REQUEST' },
          include: { actedBy: { select: { firstName: true, lastName: true, role: true } } },
          orderBy: { createdAt: 'desc' },
          take: 12,
        }),
      ]);

      res.json({
        success: true,
        data: {
          kpis: {
            pendingCount: pendingAgg._count,
            pendingAmount: Number(pendingAgg._sum.amount || 0),
            approvedReadyCount: approvedAgg._count,
            approvedReadyAmount: Number(approvedAgg._sum.amount || 0),
            revisionCount,
            paidMonthCount: paidMonthAgg._count,
            paidMonthAmount: Number(paidMonthAgg._sum.amount || 0),
            totalPaidCount: totalPaidAgg._count,
            totalPaidAmount: Number(totalPaidAgg._sum.amount || 0),
            unverifiedReceiptsCount: unverifiedReceiptsAgg._count,
            unverifiedReceiptsAmount: Number(unverifiedReceiptsAgg._sum.amount || 0),
            verifiedReceiptsMonthAmount: Number(verifiedMonthAgg._sum.amount || 0),
          },
          pendingApprovals,
          readyToPay,
          recentLogs,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /reference-data - Active vendors, POs with remaining balance, and Sales Orders with receipts balance
router.get(
  '/reference-data',
  requireRole(...ACCOUNTS_VIEW_ROLES),
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const [vendors, directors, purchaseOrders, salesOrders, poCommitments, orderReceipts] = await Promise.all([
        prisma.vendor.findMany({
          where: { status: 'ACTIVE' },
          select: { id: true, vendorCode: true, name: true, gstNumber: true, paymentTerms: true, mobile: true, email: true },
          orderBy: { name: 'asc' },
          take: 200,
        }),
        prisma.user.findMany({
          where: { role: 'DIRECTOR', isActive: true },
          select: { id: true, firstName: true, lastName: true, email: true },
          orderBy: { firstName: 'asc' },
        }),
        prisma.purchaseOrder.findMany({
          where: { status: { not: 'CANCELLED' } },
          include: {
            vendor: { select: { id: true, name: true, vendorCode: true } },
          },
          orderBy: { orderDate: 'desc' },
          take: 100,
        }),
        prisma.order.findMany({
          where: { status: { not: 'CANCELLED' } },
          include: {
            customer: { select: { id: true, name: true } },
          },
          orderBy: { orderDate: 'desc' },
          take: 100,
        }),
        prisma.paymentRequest.groupBy({
          by: ['purchaseOrderId'],
          where: {
            purchaseOrderId: { not: null },
            status: { notIn: ['REJECTED', 'CANCELLED'] },
          },
          _sum: { amount: true },
        }),
        prisma.customerPayment.groupBy({
          by: ['orderId'],
          where: { status: 'VERIFIED' },
          _sum: { amount: true },
        }),
      ]);

      const poPaidMap = new Map(poCommitments.map((c) => [c.purchaseOrderId, Number(c._sum.amount || 0)]));
      const orderRecvMap = new Map(orderReceipts.map((r) => [r.orderId, Number(r._sum.amount || 0)]));

      res.json({
        success: true,
        data: {
          vendors,
          directors,
          purchaseOrders: purchaseOrders.map((po) => {
            const committed = poPaidMap.get(po.id) || 0;
            const total = Number(po.totalAmount);
            return {
              ...po,
              committedAmount: committed,
              balanceDue: Math.max(0, total - committed),
            };
          }),
          salesOrders: salesOrders.map((o) => {
            const received = orderRecvMap.get(o.id) || 0;
            const total = Number(o.totalAmount);
            return {
              ...o,
              receivedAmount: received,
              balancePending: Math.max(0, total - received),
            };
          }),
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

const VALID_STATUSES = ['PENDING_APPROVAL', 'APPROVED', 'REVISION_REQUESTED', 'REJECTED', 'PAID', 'CANCELLED'];
const VALID_CATEGORIES = ['VENDOR_PO', 'FREIGHT_LOGISTICS', 'UTILITY_RENT', 'SALARY_REIMBURSEMENT', 'CUSTOMER_REFUND', 'GENERAL_EXPENSE'];

// GET /requests/export/csv - Export payment requests register
router.get(
  '/requests/export/csv',
  requireRole(...ACCOUNTS_VIEW_ROLES),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { status, category } = req.query;
      const where: any = {};
      if (status && VALID_STATUSES.includes(String(status))) where.status = status;
      if (category && VALID_CATEGORIES.includes(String(category))) where.category = category;

      const rows = await prisma.paymentRequest.findMany({
        where,
        include: paymentRequestInclude,
        orderBy: { createdAt: 'desc' },
        take: 1000,
      });

      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = [
        'Request #',
        'Created Date',
        'Category',
        'Payee / Vendor',
        'Linked PO / Order',
        'Amount',
        'Currency',
        'Mode',
        'Status',
        'Requested By',
        'Approved By',
        'Director Remarks',
        'UTR Number',
        'Paid Date',
      ];
      const csvLines = rows.map((r) =>
        [
          esc(r.requestNumber),
          esc(r.createdAt.toISOString().split('T')[0]),
          esc(r.category),
          esc(r.payeeName),
          esc(r.purchaseOrder?.poNumber || r.order?.orderNumber || ''),
          esc(r.amount.toString()),
          esc(r.currency),
          esc(r.paymentMode),
          esc(r.status),
          esc(`${r.requestedBy.firstName} ${r.requestedBy.lastName}`),
          esc(r.approvedBy ? `${r.approvedBy.firstName} ${r.approvedBy.lastName}` : ''),
          esc(r.directorRemarks || ''),
          esc(r.utrNumber || ''),
          esc(r.paidAt ? r.paidAt.toISOString().split('T')[0] : ''),
        ].join(',')
      );

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="payment-requests-${new Date().toISOString().split('T')[0]}.csv"`
      );
      res.status(200).send([header.join(','), ...csvLines].join('\r\n'));
    } catch (error) {
      next(error);
    }
  }
);

// GET /requests - List payment requests with filters & pagination
router.get(
  '/requests',
  requireRole(...ACCOUNTS_VIEW_ROLES),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.max(1, Math.min(200, parseInt(req.query.limit as string, 10) || 20));
      const skip = (page - 1) * limit;
      const { status, category, search } = req.query;

      const where: any = { ...getDirectorScopeFilter(req) };
      if (status && VALID_STATUSES.includes(String(status))) where.status = status;
      if (category && VALID_CATEGORIES.includes(String(category))) where.category = category;
      if (search) {
        const q = String(search).trim();
        where.AND = [
          {
            OR: [
              { requestNumber: { contains: q, mode: 'insensitive' } },
              { payeeName: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { utrNumber: { contains: q, mode: 'insensitive' } },
            ],
          },
        ];
      }

      const [total, requests] = await Promise.all([
        prisma.paymentRequest.count({ where }),
        prisma.paymentRequest.findMany({
          where,
          include: paymentRequestInclude,
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit,
        }),
      ]);

      res.json({
        success: true,
        data: requests,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /requests - Accountant raises a payment approval request for Director
router.post(
  '/requests',
  requireRole(...ACCOUNTANT_ACTION_ROLES),
  validate(createPaymentRequestSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const {
        category,
        payeeName,
        payeeBankDetails,
        vendorId,
        purchaseOrderId,
        orderId,
        amount,
        currency,
        paymentMode,
        dueDate,
        description,
        accountantRemarks,
        supportingDocUrl,
        supportingDocName,
        targetDirectorId,
      } = req.body;

      const requestNumber = await generateSequentialNumber('PAY', async (prefix) => {
        const latest = await prisma.paymentRequest.findFirst({
          where: { requestNumber: { startsWith: prefix } },
          orderBy: { requestNumber: 'desc' },
          select: { requestNumber: true },
        });
        return latest?.requestNumber || null;
      });

      const created = await prisma.paymentRequest.create({
        data: {
          requestNumber,
          category,
          payeeName,
          payeeBankDetails: payeeBankDetails || null,
          vendorId: vendorId || null,
          purchaseOrderId: purchaseOrderId || null,
          orderId: orderId || null,
          amount: new Prisma.Decimal(Number(amount).toFixed(2)),
          currency: currency || 'INR',
          paymentMode,
          dueDate: dueDate ? new Date(dueDate) : null,
          description,
          accountantRemarks: accountantRemarks || null,
          supportingDocUrl: supportingDocUrl || null,
          supportingDocName: supportingDocName || null,
          status: 'PENDING_APPROVAL',
          approvalStatus: 'PENDING',
          requestedById: req.user!.id,
          targetDirectorId: targetDirectorId || null,
        },
        include: paymentRequestInclude,
      });

      await recordApprovalLog({
        entityType: 'PAYMENT_REQUEST',
        entityId: created.id,
        entityNumber: created.requestNumber,
        action: 'SUBMITTED',
        remarks: `${payeeName} — ${currency || 'INR'} ${Number(amount).toLocaleString('en-IN')}${created.targetDirector ? ` (To: ${created.targetDirector.firstName} ${created.targetDirector.lastName})` : ''}`,
        actedById: req.user!.id,
      });

      await notifyTargetDirectorOrAll(targetDirectorId, {
        title: `Payment Approval Required: ${requestNumber}`,
        message: `${req.user?.firstName || 'Accountant'} requested payment approval of ${currency || 'INR'} ${Number(amount).toLocaleString('en-IN')} for ${payeeName} (${description}).`,
        type: 'PAYMENT_APPROVAL_REQUIRED',
        metadata: { paymentRequestId: created.id, requestNumber, targetDirectorId: targetDirectorId || null },
        sendEmailAlert: true,
        actionUrl: 'https://mvgreentechcrm.in/accounts',
      });

      const sentToLabel = created.targetDirector
        ? `${created.targetDirector.firstName} ${created.targetDirector.lastName}`
        : 'Director';

      res.status(201).json({
        success: true,
        data: created,
        message: `Payment Request ${requestNumber} submitted for ${sentToLabel} approval.`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PUT /requests/:id - Accountant edits & resubmits a pending / revision-requested payment
router.put(
  '/requests/:id',
  requireRole(...ACCOUNTANT_ACTION_ROLES),
  validate(updatePaymentRequestSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const existing = await prisma.paymentRequest.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, error: 'Payment request not found' });
        return;
      }

      if (!['PENDING_APPROVAL', 'REVISION_REQUESTED'].includes(existing.status)) {
        res.status(400).json({
          success: false,
          error: `Cannot edit a payment request in ${existing.status} status.`,
        });
        return;
      }

      const {
        category,
        payeeName,
        payeeBankDetails,
        vendorId,
        purchaseOrderId,
        orderId,
        amount,
        currency,
        paymentMode,
        dueDate,
        description,
        accountantRemarks,
        supportingDocUrl,
        supportingDocName,
        targetDirectorId,
      } = req.body;

      const resolvedTargetDirectorId =
        targetDirectorId !== undefined ? targetDirectorId || null : existing.targetDirectorId;

      const updated = await prisma.paymentRequest.update({
        where: { id },
        data: {
          category: category ?? existing.category,
          payeeName: payeeName ?? existing.payeeName,
          payeeBankDetails: payeeBankDetails !== undefined ? payeeBankDetails : existing.payeeBankDetails,
          vendorId: vendorId !== undefined ? vendorId || null : existing.vendorId,
          purchaseOrderId: purchaseOrderId !== undefined ? purchaseOrderId || null : existing.purchaseOrderId,
          orderId: orderId !== undefined ? orderId || null : existing.orderId,
          amount: amount !== undefined ? new Prisma.Decimal(Number(amount).toFixed(2)) : existing.amount,
          currency: currency ?? existing.currency,
          paymentMode: paymentMode ?? existing.paymentMode,
          dueDate: dueDate !== undefined ? (dueDate ? new Date(dueDate) : null) : existing.dueDate,
          description: description ?? existing.description,
          accountantRemarks: accountantRemarks !== undefined ? accountantRemarks : existing.accountantRemarks,
          supportingDocUrl: supportingDocUrl !== undefined ? supportingDocUrl : existing.supportingDocUrl,
          supportingDocName: supportingDocName !== undefined ? supportingDocName : existing.supportingDocName,
          targetDirectorId: resolvedTargetDirectorId,
          status: 'PENDING_APPROVAL',
          approvalStatus: 'PENDING',
        },
        include: paymentRequestInclude,
      });

      await recordApprovalLog({
        entityType: 'PAYMENT_REQUEST',
        entityId: updated.id,
        entityNumber: updated.requestNumber,
        action: 'SUBMITTED',
        remarks: `Resubmitted: ${updated.payeeName} (${updated.currency} ${Number(updated.amount).toLocaleString('en-IN')})`,
        actedById: req.user!.id,
      });

      await notifyTargetDirectorOrAll(resolvedTargetDirectorId, {
        title: `Payment Request Resubmitted: ${updated.requestNumber}`,
        message: `${req.user?.firstName || 'Accountant'} updated and resubmitted ${updated.requestNumber} for ${updated.payeeName} (${updated.currency} ${Number(updated.amount).toLocaleString('en-IN')}).`,
        type: 'PAYMENT_APPROVAL_REQUIRED',
        metadata: { paymentRequestId: updated.id, requestNumber: updated.requestNumber, targetDirectorId: resolvedTargetDirectorId },
        sendEmailAlert: true,
        actionUrl: 'https://mvgreentechcrm.in/accounts',
      });

      res.json({
        success: true,
        data: updated,
        message: `Payment Request ${updated.requestNumber} resubmitted for Director approval.`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PUT /requests/:id/decision - Director approves, rejects, or requests revision (with optional Director document attachment)
router.put(
  '/requests/:id/decision',
  requireRole(...DIRECTOR_APPROVAL_ROLES),
  validate(decisionSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { action, remarks, directorDocUrl, directorDocName } = req.body;

      const existing = await prisma.paymentRequest.findUnique({
        where: { id },
        include: { targetDirector: { select: { firstName: true, lastName: true } } },
      });
      if (!existing) {
        res.status(404).json({ success: false, error: 'Payment request not found' });
        return;
      }

      if (
        req.user?.role === 'DIRECTOR' &&
        existing.targetDirectorId &&
        existing.targetDirectorId !== req.user.id
      ) {
        res.status(403).json({
          success: false,
          error: `This payment request is assigned to ${existing.targetDirector?.firstName || 'another'} ${existing.targetDirector?.lastName || 'Director'} for approval.`,
        });
        return;
      }

      if (existing.status === 'PAID' || existing.status === 'CANCELLED') {
        res.status(400).json({ success: false, error: `Payment request is already ${existing.status}.` });
        return;
      }

      if ((action === 'REJECTED' || action === 'REVISION_REQUESTED') && !remarks?.trim()) {
        res.status(400).json({ success: false, error: 'Please provide remarks explaining the rejection or revision.' });
        return;
      }

      const nextStatus =
        action === 'APPROVED'
          ? 'APPROVED'
          : action === 'REJECTED'
            ? 'REJECTED'
            : 'REVISION_REQUESTED';

      const updated = await prisma.paymentRequest.update({
        where: { id },
        data: {
          status: nextStatus,
          approvalStatus: action,
          approvedById: req.user!.id,
          approvedAt: new Date(),
          directorRemarks: remarks?.trim() || null,
          directorDocUrl: directorDocUrl || existing.directorDocUrl,
          directorDocName: directorDocName || existing.directorDocName,
        },
        include: paymentRequestInclude,
      });

      await recordApprovalLog({
        entityType: 'PAYMENT_REQUEST',
        entityId: updated.id,
        entityNumber: updated.requestNumber,
        action,
        remarks: remarks?.trim() || null,
        actedById: req.user!.id,
      });

      const statusLabel = action === 'APPROVED' ? 'Approved — Ready to Pay' : action.replace(/_/g, ' ');
      const notifyMsg = `Payment Request ${updated.requestNumber} (${updated.payeeName} — ${updated.currency} ${Number(updated.amount).toLocaleString('en-IN')}) was ${action.toLowerCase().replace(/_/g, ' ')} by Director.${remarks ? ` Remarks: ${remarks}` : ''}`;

      await notifyUsers([updated.requestedById], {
        title: `Payment ${statusLabel}: ${updated.requestNumber}`,
        message: notifyMsg,
        type: action === 'APPROVED' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
        metadata: { paymentRequestId: updated.id, requestNumber: updated.requestNumber },
        sendEmailAlert: true,
        actionUrl: 'https://mvgreentechcrm.in/accounts',
      });

      await notifyRoles(['ACCOUNTANT'], {
        title: `Payment ${statusLabel}: ${updated.requestNumber}`,
        message: notifyMsg,
        type: action === 'APPROVED' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
        metadata: { paymentRequestId: updated.id, requestNumber: updated.requestNumber },
        sendEmailAlert: true,
        actionUrl: 'https://mvgreentechcrm.in/accounts',
      });

      res.json({
        success: true,
        data: updated,
        message: `Payment Request ${updated.requestNumber} marked as ${action.toLowerCase().replace(/_/g, ' ')}.`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PUT /requests/:id/mark-paid - Accountant records UTR & payment receipt after Director approval
router.put(
  '/requests/:id/mark-paid',
  requireRole(...ACCOUNTANT_ACTION_ROLES),
  validate(markPaidSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { utrNumber, paidAt, paymentReceiptUrl, paymentReceiptName, accountantRemarks } = req.body;

      const existing = await prisma.paymentRequest.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, error: 'Payment request not found' });
        return;
      }

      if (existing.status !== 'APPROVED') {
        res.status(400).json({
          success: false,
          error: 'Only Director-approved payment requests can be marked as PAID.',
        });
        return;
      }

      const updated = await prisma.paymentRequest.update({
        where: { id },
        data: {
          status: 'PAID',
          utrNumber: utrNumber.trim(),
          paidAt: paidAt ? new Date(paidAt) : new Date(),
          paymentReceiptUrl: paymentReceiptUrl || null,
          paymentReceiptName: paymentReceiptName || null,
          accountantRemarks: accountantRemarks !== undefined ? accountantRemarks : existing.accountantRemarks,
          paidById: req.user!.id,
        },
        include: paymentRequestInclude,
      });

      await notifyRoles(['DIRECTOR'], {
        title: `Payment Released: ${updated.requestNumber}`,
        message: `${updated.payeeName} paid ${updated.currency} ${Number(updated.amount).toLocaleString('en-IN')} by ${req.user?.firstName || 'Accountant'} (UTR: ${updated.utrNumber}).`,
        type: 'PAYMENT_PAID',
        metadata: { paymentRequestId: updated.id, requestNumber: updated.requestNumber, utrNumber: updated.utrNumber },
        sendEmailAlert: true,
        actionUrl: 'https://mvgreentechcrm.in/accounts',
      });

      res.json({
        success: true,
        data: updated,
        message: `Payment Request ${updated.requestNumber} marked as PAID (UTR: ${updated.utrNumber}).`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /requests/:id - Permanently delete a payment request
router.delete(
  '/requests/:id',
  requireRole('ADMINISTRATOR', 'DIRECTOR', 'ACCOUNTANT'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const existing = await prisma.paymentRequest.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ success: false, error: 'Payment request not found' });
        return;
      }

      if (req.user?.role === 'ACCOUNTANT' && existing.status === 'PAID') {
        res.status(403).json({
          success: false,
          error: 'Only Director or Administrator can delete an already PAID payment request.',
        });
        return;
      }

      const auditUserId = await resolveValidUserId(req.user?.id);

      await prisma.$transaction([
        prisma.approvalLog.deleteMany({
          where: { entityType: 'PAYMENT_REQUEST', entityId: id },
        }),
        prisma.paymentRequest.delete({ where: { id } }),
        prisma.auditLog.create({
          data: {
            userId: auditUserId,
            action: 'DELETE',
            entity: 'PaymentRequest',
            entityId: id,
            changes: {
              requestNumber: existing.requestNumber,
              payeeName: existing.payeeName,
              amount: existing.amount.toString(),
              status: existing.status,
              deletedAt: new Date().toISOString(),
            },
          },
        }),
      ]);

      res.json({
        success: true,
        message: `Payment Request ${existing.requestNumber} permanently deleted.`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ─── INCOMING CUSTOMER PAYMENT RECEIPTS ─────────────────────

router.get(
  '/customer-receipts',
  requireRole(...CUSTOMER_RECEIPT_SUBMIT_ROLES),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const where: any = {};
      if (req.user?.role === 'SALESPERSON') {
        where.OR = [
          { submittedById: req.user.id },
          { order: { createdById: req.user.id } },
          { order: { lead: { accountOwnerId: req.user.id } } },
        ];
      }
      if (req.query.status) {
        where.status = req.query.status;
      }

      const receipts = await prisma.customerPayment.findMany({
        where,
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              totalAmount: true,
              currency: true,
              customer: { select: { id: true, name: true } },
            },
          },
          submittedBy: { select: { id: true, firstName: true, lastName: true, role: true } },
          verifiedBy: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });

      res.json({ success: true, data: receipts });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/customer-receipts',
  requireRole(...CUSTOMER_RECEIPT_SUBMIT_ROLES),
  validate(createCustomerReceiptSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId, amount, currency, paymentMode, utrNumber, paymentDate, proofUrl, proofName, notes } = req.body;

      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { customer: { select: { name: true } } },
      });
      if (!order) {
        res.status(404).json({ success: false, error: 'Sales Order not found' });
        return;
      }

      const receiptNumber = await generateSequentialNumber('RCPT', async (prefix) => {
        const latest = await prisma.customerPayment.findFirst({
          where: { receiptNumber: { startsWith: prefix } },
          orderBy: { receiptNumber: 'desc' },
          select: { receiptNumber: true },
        });
        return latest?.receiptNumber || null;
      });

      const created = await prisma.customerPayment.create({
        data: {
          receiptNumber,
          orderId,
          amount: new Prisma.Decimal(Number(amount).toFixed(2)),
          currency: currency || order.currency || 'INR',
          paymentMode,
          utrNumber: utrNumber || null,
          paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
          proofUrl: proofUrl || null,
          proofName: proofName || null,
          notes: notes || null,
          status: 'PENDING_VERIFICATION',
          submittedById: req.user!.id,
        },
        include: {
          order: { select: { id: true, orderNumber: true, customer: { select: { name: true } } } },
          submittedBy: { select: { id: true, firstName: true, lastName: true } },
        },
      });

      await notifyRoles(['ACCOUNTANT', 'DIRECTOR'], {
        title: `Customer Payment Receipt Logged: ${receiptNumber}`,
        message: `${order.customer.name} (${order.orderNumber}): ${currency || order.currency} ${Number(amount).toLocaleString('en-IN')} logged for bank verification.`,
        type: 'CUSTOMER_PAYMENT_PENDING',
        metadata: { receiptId: created.id, receiptNumber, orderId },
        sendEmailAlert: true,
        actionUrl: 'https://mvgreentechcrm.in/accounts',
      });

      res.status(201).json({
        success: true,
        data: created,
        message: `Customer payment receipt ${receiptNumber} submitted for verification.`,
      });
    } catch (error) {
      next(error);
    }
  }
);

router.put(
  '/customer-receipts/:id/verify',
  requireRole('ADMINISTRATOR', 'DIRECTOR', 'ACCOUNTANT'),
  validate(verifyReceiptSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { action, remarks } = req.body;

      const existing = await prisma.customerPayment.findUnique({
        where: { id },
        include: { order: { select: { orderNumber: true, customer: { select: { name: true } } } } },
      });
      if (!existing) {
        res.status(404).json({ success: false, error: 'Customer payment receipt not found' });
        return;
      }

      const updated = await prisma.customerPayment.update({
        where: { id },
        data: {
          status: action,
          verifiedById: req.user!.id,
          verifiedAt: new Date(),
          verifyRemarks: remarks || null,
        },
        include: {
          order: { select: { id: true, orderNumber: true, customer: { select: { name: true } } } },
          submittedBy: { select: { id: true, firstName: true, lastName: true } },
          verifiedBy: { select: { id: true, firstName: true, lastName: true } },
        },
      });

      await notifyUsers([existing.submittedById], {
        title: `Customer Receipt ${action}: ${existing.receiptNumber}`,
        message: `Receipt ${existing.receiptNumber} (${existing.order.customer.name} — ${existing.order.orderNumber}) was marked ${action}.${remarks ? ` Remarks: ${remarks}` : ''}`,
        type: 'CUSTOMER_PAYMENT_VERIFIED',
        metadata: { receiptId: id, receiptNumber: existing.receiptNumber },
      });

      res.json({
        success: true,
        data: updated,
        message: `Customer receipt ${existing.receiptNumber} marked as ${action}.`,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
