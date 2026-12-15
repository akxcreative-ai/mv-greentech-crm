import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  IndianRupee,
  Plus,
  Download,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  Upload,
  Eye,
  CreditCard,
  AlertCircle,
  RotateCcw,
  Receipt,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { paymentsApi } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type {
  PaymentRequest,
  CustomerPayment,
  PaymentCategory,
  PaymentMode,
  Column,
} from '../lib/types';
import { GlassCard } from '../components/ui/GlassCard';
import { StatCard } from '../components/ui/StatCard';
import { DataTable } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { SearchBar } from '../components/ui/SearchBar';

type TabKey = 'requests' | 'payables' | 'receipts' | 'audit';

const CATEGORY_LABELS: Record<PaymentCategory, string> = {
  VENDOR_PO: 'Vendor / Purchase Order',
  FREIGHT_LOGISTICS: 'Freight & Logistics',
  UTILITY_RENT: 'Utility / Rent / Facility',
  SALARY_REIMBURSEMENT: 'Salary / Staff Reimbursement',
  CUSTOMER_REFUND: 'Customer Refund',
  GENERAL_EXPENSE: 'General Operational Expense',
};

const readFileAsDataUrl = (
  file: File | undefined,
  onDone: (result: { url: string; name: string }) => void
) => {
  if (!file) return;
  if (file.size > 15 * 1024 * 1024) {
    alert('Please select a file smaller than 15 MB.');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    onDone({ url: String(reader.result || ''), name: file.name });
  };
  reader.readAsDataURL(file);
};

export const AccountsPaymentsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (searchParams.get('tab') as TabKey) || 'requests';
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab') as TabKey | null;
    if (t && ['requests', 'payables', 'receipts', 'audit'].includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  const switchTab = (tab: TabKey) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const isDirector = user?.role === 'DIRECTOR' || user?.role === 'ADMINISTRATOR';
  const isAccountantOrAdmin =
    user?.role === 'ACCOUNTANT' || user?.role === 'ADMINISTRATOR' || user?.role === 'DIRECTOR';

  // Filters
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Create / Edit Request Modal state
  const [isReqModalOpen, setIsReqModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<PaymentRequest | null>(null);
  const [reqCategory, setReqCategory] = useState<PaymentCategory>('VENDOR_PO');
  const [reqVendorId, setReqVendorId] = useState('');
  const [reqPoId, setReqPoId] = useState('');
  const [reqOrderId, setReqOrderId] = useState('');
  const [reqPayeeName, setReqPayeeName] = useState('');
  const [reqBankDetails, setReqBankDetails] = useState('');
  const [reqAmount, setReqAmount] = useState('');
  const [reqMode, setReqMode] = useState<PaymentMode>('NEFT');
  const [reqDueDate, setReqDueDate] = useState('');
  const [reqDescription, setReqDescription] = useState('');
  const [reqRemarks, setReqRemarks] = useState('');
  const [reqDocUrl, setReqDocUrl] = useState('');
  const [reqDocName, setReqDocName] = useState('');
  const [reqTargetDirectorId, setReqTargetDirectorId] = useState('');
  const [reqError, setReqError] = useState<string | null>(null);

  // Director Decision Modal state
  const [decisionTarget, setDecisionTarget] = useState<PaymentRequest | null>(null);
  const [decisionRemarks, setDecisionRemarks] = useState('');
  const [directorDocUrl, setDirectorDocUrl] = useState('');
  const [directorDocName, setDirectorDocName] = useState('');
  const [decisionError, setDecisionError] = useState<string | null>(null);

  // Mark Paid Modal state
  const [payTarget, setPayTarget] = useState<PaymentRequest | null>(null);
  const [utrNumber, setUtrNumber] = useState('');
  const [paidDate, setPaidDate] = useState(new Date().toISOString().split('T')[0]);
  const [paidDocUrl, setPaidDocUrl] = useState('');
  const [paidDocName, setPaidDocName] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  // Customer Receipt Modal state
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [rcptOrderId, setRcptOrderId] = useState('');
  const [rcptAmount, setRcptAmount] = useState('');
  const [rcptMode, setRcptMode] = useState<PaymentMode>('NEFT');
  const [rcptUtr, setRcptUtr] = useState('');
  const [rcptDate, setRcptDate] = useState(new Date().toISOString().split('T')[0]);
  const [rcptNotes, setRcptNotes] = useState('');
  const [rcptProofUrl, setRcptProofUrl] = useState('');
  const [rcptProofName, setRcptProofName] = useState('');
  const [rcptError, setRcptError] = useState<string | null>(null);

  // Document Preview Modal state
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; name: string } | null>(null);

  // Queries
  const { data: dashboardRes, isLoading: dashLoading } = useQuery({
    queryKey: ['payments-dashboard'],
    queryFn: () => paymentsApi.getDashboard(),
    refetchInterval: 15000,
  });

  const { data: refRes } = useQuery({
    queryKey: ['payments-reference'],
    queryFn: () => paymentsApi.getReferenceData(),
  });

  const { data: requestsRes, isLoading: requestsLoading } = useQuery({
    queryKey: ['payment-requests', { page, limit, search, status: statusFilter, category: categoryFilter }],
    queryFn: () =>
      paymentsApi.listRequests({
        page,
        limit,
        search: search || undefined,
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
      }),
    placeholderData: (prev) => prev,
    refetchInterval: 15000,
  });

  const { data: receiptsRes, isLoading: receiptsLoading } = useQuery({
    queryKey: ['customer-receipts'],
    queryFn: () => paymentsApi.listCustomerReceipts(),
    refetchInterval: 15000,
  });

  const kpis = dashboardRes?.data?.kpis || {};
  const recentLogs = dashboardRes?.data?.recentLogs || [];
  const vendors = refRes?.data?.vendors || [];
  const directors = refRes?.data?.directors || [];
  const purchaseOrders = refRes?.data?.purchaseOrders || [];
  const salesOrders = refRes?.data?.salesOrders || [];

  const showNoticeMsg = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 7000);
  };

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['payments-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['payment-requests'] });
    queryClient.invalidateQueries({ queryKey: ['payments-reference'] });
    queryClient.invalidateQueries({ queryKey: ['customer-receipts'] });
  };

  const openNewRequestModal = (prefillPo?: any) => {
    setEditingRequest(null);
    setReqError(null);
    if (prefillPo) {
      setReqCategory('VENDOR_PO');
      setReqVendorId(prefillPo.vendorId || '');
      setReqPoId(prefillPo.id || '');
      setReqOrderId('');
      setReqPayeeName(prefillPo.vendor?.name || '');
      setReqBankDetails('');
      setReqAmount(String(prefillPo.balanceDue ?? prefillPo.totalAmount ?? ''));
      setReqMode('NEFT');
      setReqDueDate('');
      setReqDescription(`Payment against Purchase Order ${prefillPo.poNumber}`);
      setReqRemarks('');
      setReqTargetDirectorId('');
    } else {
      setReqCategory('VENDOR_PO');
      setReqVendorId('');
      setReqPoId('');
      setReqOrderId('');
      setReqPayeeName('');
      setReqBankDetails('');
      setReqAmount('');
      setReqMode('NEFT');
      setReqDueDate('');
      setReqDescription('');
      setReqRemarks('');
      setReqTargetDirectorId('');
    }
    setReqDocUrl('');
    setReqDocName('');
    setIsReqModalOpen(true);
  };

  const openEditRequestModal = (pr: PaymentRequest) => {
    setEditingRequest(pr);
    setReqError(null);
    setReqCategory(pr.category);
    setReqVendorId(pr.vendorId || '');
    setReqPoId(pr.purchaseOrderId || '');
    setReqOrderId(pr.orderId || '');
    setReqPayeeName(pr.payeeName);
    setReqBankDetails(pr.payeeBankDetails || '');
    setReqAmount(String(pr.amount));
    setReqMode(pr.paymentMode);
    setReqDueDate(pr.dueDate ? pr.dueDate.split('T')[0] : '');
    setReqDescription(pr.description);
    setReqRemarks(pr.accountantRemarks || '');
    setReqTargetDirectorId(pr.targetDirectorId || '');
    setReqDocUrl(pr.supportingDocUrl || '');
    setReqDocName(pr.supportingDocName || '');
    setIsReqModalOpen(true);
  };

  // Mutations
  const saveRequestMutation = useMutation({
    mutationFn: async () => {
      if (!reqPayeeName.trim()) throw new Error('Payee / Vendor name is required');
      if (!reqAmount || Number(reqAmount) <= 0) throw new Error('Valid amount > 0 is required');
      if (!reqDescription.trim()) throw new Error('Description / purpose is required');

      const payload = {
        category: reqCategory,
        payeeName: reqPayeeName.trim(),
        payeeBankDetails: reqBankDetails.trim() || null,
        vendorId: reqVendorId || null,
        purchaseOrderId: reqPoId || null,
        orderId: reqOrderId || null,
        amount: Number(reqAmount),
        paymentMode: reqMode,
        dueDate: reqDueDate || null,
        description: reqDescription.trim(),
        accountantRemarks: reqRemarks.trim() || null,
        supportingDocUrl: reqDocUrl || null,
        supportingDocName: reqDocName || null,
        targetDirectorId: reqTargetDirectorId || null,
      };
      if (editingRequest) {
        return paymentsApi.updateRequest(editingRequest.id, payload);
      }
      return paymentsApi.createRequest(payload);
    },
    onSuccess: (res) => {
      invalidateAll();
      setIsReqModalOpen(false);
      showNoticeMsg(res.message || 'Payment request submitted to Director!');
    },
    onError: (err: any) => {
      setReqError(err.response?.data?.error || err.message || 'Failed to save payment request.');
    },
  });

  const decisionMutation = useMutation({
    mutationFn: async (action: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED') => {
      if (!decisionTarget) throw new Error('No request selected');
      if ((action === 'REJECTED' || action === 'REVISION_REQUESTED') && !decisionRemarks.trim()) {
        throw new Error('Please enter remarks for rejection or revision.');
      }
      return paymentsApi.decideRequest(decisionTarget.id, {
        action,
        remarks: decisionRemarks.trim() || undefined,
        directorDocUrl: directorDocUrl || undefined,
        directorDocName: directorDocName || undefined,
      });
    },
    onSuccess: (res) => {
      invalidateAll();
      setDecisionTarget(null);
      setDecisionRemarks('');
      setDirectorDocUrl('');
      setDirectorDocName('');
      setDecisionError(null);
      showNoticeMsg(res.message || 'Decision saved & Accountant notified!');
    },
    onError: (err: any) => {
      setDecisionError(err.response?.data?.error || err.message || 'Failed to record decision.');
    },
  });

  const markPaidMutation = useMutation({
    mutationFn: async () => {
      if (!payTarget) throw new Error('No request selected');
      if (utrNumber.trim().length < 3) throw new Error('Valid UTR / Transaction Reference is required.');
      return paymentsApi.markPaid(payTarget.id, {
        utrNumber: utrNumber.trim(),
        paidAt: paidDate || undefined,
        paymentReceiptUrl: paidDocUrl || undefined,
        paymentReceiptName: paidDocName || undefined,
      });
    },
    onSuccess: (res) => {
      invalidateAll();
      setPayTarget(null);
      setUtrNumber('');
      setPaidDocUrl('');
      setPaidDocName('');
      setPayError(null);
      showNoticeMsg(res.message || 'Payment marked as PAID!');
    },
    onError: (err: any) => {
      setPayError(err.response?.data?.error || err.message || 'Failed to update payment status.');
    },
  });

  const createReceiptMutation = useMutation({
    mutationFn: async () => {
      if (!rcptOrderId) throw new Error('Please select a Sales Order');
      if (!rcptAmount || Number(rcptAmount) <= 0) throw new Error('Valid amount > 0 is required');
      return paymentsApi.createCustomerReceipt({
        orderId: rcptOrderId,
        amount: Number(rcptAmount),
        paymentMode: rcptMode,
        utrNumber: rcptUtr.trim() || null,
        paymentDate: rcptDate || undefined,
        notes: rcptNotes.trim() || null,
        proofUrl: rcptProofUrl || null,
        proofName: rcptProofName || null,
      });
    },
    onSuccess: (res) => {
      invalidateAll();
      setIsReceiptModalOpen(false);
      setRcptOrderId('');
      setRcptAmount('');
      setRcptUtr('');
      setRcptNotes('');
      setRcptProofUrl('');
      setRcptProofName('');
      setRcptError(null);
      showNoticeMsg(res.message || 'Customer payment receipt logged!');
    },
    onError: (err: any) => {
      setRcptError(err.response?.data?.error || err.message || 'Failed to log receipt.');
    },
  });

  const verifyReceiptMutation = useMutation({
    mutationFn: ({ id, action, remarks }: { id: string; action: 'VERIFIED' | 'REJECTED'; remarks?: string }) =>
      paymentsApi.verifyCustomerReceipt(id, { action, remarks }),
    onSuccess: (res) => {
      invalidateAll();
      showNoticeMsg(res.message || 'Receipt verification updated.');
    },
    onError: (err: any) => {
      alert(err.response?.data?.error || err.message || 'Failed to verify receipt');
    },
  });

  const deleteRequestMutation = useMutation({
    mutationFn: (id: string) => paymentsApi.deleteRequest(id),
    onSuccess: (res) => {
      invalidateAll();
      showNoticeMsg(res.message || 'Payment request permanently deleted.');
    },
    onError: (err: any) => {
      alert(err.response?.data?.error || err.message || 'Failed to delete payment request');
    },
  });

  const handleExportCsv = async () => {
    try {
      const blob = await paymentsApi.exportCsv({
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `payment-requests-${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Failed to export payment register.');
    }
  };

  const requestColumns: Column<PaymentRequest>[] = [
    {
      header: 'Request #',
      accessorKey: 'requestNumber',
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-bold text-emerald-700">{r.requestNumber}</span>
          <p className="text-[11px] text-slate-500">{new Date(r.createdAt).toLocaleDateString('en-IN')}</p>
          {r.purchaseOrder && (
            <p className="text-[11px] font-mono text-blue-700">PO: {r.purchaseOrder.poNumber}</p>
          )}
        </div>
      ),
    },
    {
      header: 'Payee & Purpose',
      accessorKey: 'payeeName',
      render: (r) => (
        <div className="max-w-xs">
          <p className="text-sm font-semibold text-slate-900">{r.payeeName}</p>
          <p className="text-[11px] text-slate-500">{CATEGORY_LABELS[r.category] || r.category}</p>
          <p className="text-xs text-slate-700 truncate" title={r.description}>
            {r.description}
          </p>
        </div>
      ),
    },
    {
      header: 'Amount & Mode',
      accessorKey: 'amount',
      render: (r) => (
        <div>
          <p className="text-sm font-bold text-slate-900 font-mono">
            ₹{Number(r.amount).toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-500">{r.paymentMode}</p>
          {r.dueDate && (
            <p className="text-[10px] text-amber-700">Due: {new Date(r.dueDate).toLocaleDateString('en-IN')}</p>
          )}
        </div>
      ),
    },
    {
      header: 'Documents',
      accessorKey: 'supportingDocUrl',
      render: (r) => (
        <div className="flex flex-col gap-1">
          {r.supportingDocUrl ? (
            <button
              onClick={() =>
                setPreviewDoc({
                  title: `Accountant Attachment — ${r.requestNumber}`,
                  url: r.supportingDocUrl!,
                  name: r.supportingDocName || `${r.requestNumber}-bill`,
                })
              }
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" /> Bill / Doc
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">No Bill</span>
          )}
          {r.directorDocUrl && (
            <button
              onClick={() =>
                setPreviewDoc({
                  title: `Director Document — ${r.requestNumber}`,
                  url: r.directorDocUrl!,
                  name: r.directorDocName || `${r.requestNumber}-director`,
                })
              }
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-700 hover:underline cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" /> Director Doc
            </button>
          )}
          {r.paymentReceiptUrl && (
            <button
              onClick={() =>
                setPreviewDoc({
                  title: `Bank Payment Receipt — ${r.requestNumber}`,
                  url: r.paymentReceiptUrl!,
                  name: r.paymentReceiptName || `${r.requestNumber}-receipt`,
                })
              }
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" /> UTR Receipt
            </button>
          )}
        </div>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'status',
      render: (r) => {
        const isPending = r.status === 'PENDING_APPROVAL';
        const directorPerson = isPending ? r.targetDirector : r.approvedBy || r.targetDirector;
        const directorLabel = directorPerson
          ? `${directorPerson.firstName} ${directorPerson.lastName}`
          : 'All Directors';
        return (
          <div className="space-y-1">
            <Badge status={r.status} size="sm" dot />
            <p className="text-[11px] text-slate-600">
              {isPending ? 'To:' : 'By:'}{' '}
              <span className="font-semibold text-slate-800">{directorLabel}</span>
            </p>
            {r.directorRemarks && (
              <p className="text-[11px] text-slate-600 max-w-[180px] truncate" title={r.directorRemarks}>
                Note: {r.directorRemarks}
              </p>
            )}
            {r.utrNumber && (
              <p className="text-[11px] font-mono text-emerald-800">UTR: {r.utrNumber}</p>
            )}
          </div>
        );
      },
    },
    {
      header: 'Actions',
      className: 'text-right',
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          {isDirector && ['PENDING_APPROVAL', 'REVISION_REQUESTED'].includes(r.status) && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setDecisionTarget(r);
                setDecisionRemarks('');
                setDirectorDocUrl('');
                setDirectorDocName('');
                setDecisionError(null);
              }}
            >
              Review / Decide
            </Button>
          )}
          {isAccountantOrAdmin && ['PENDING_APPROVAL', 'REVISION_REQUESTED'].includes(r.status) && (
            <Button size="sm" variant="secondary" onClick={() => openEditRequestModal(r)}>
              {r.status === 'REVISION_REQUESTED' ? 'Revise & Resubmit' : 'Edit'}
            </Button>
          )}
          {isAccountantOrAdmin && r.status === 'APPROVED' && (
            <Button
              size="sm"
              variant="success"
              leftIcon={<CreditCard className="w-3.5 h-3.5" />}
              onClick={() => {
                setPayTarget(r);
                setUtrNumber('');
                setPaidDate(new Date().toISOString().split('T')[0]);
                setPaidDocUrl('');
                setPaidDocName('');
                setPayError(null);
              }}
            >
              Mark Paid
            </Button>
          )}
          {(isDirector || (user?.role === 'ACCOUNTANT' && r.status !== 'PAID')) && (
            <button
              onClick={() => {
                if (
                  window.confirm(
                    `Are you sure you want to PERMANENTLY delete Payment Request ${r.requestNumber} (${r.payeeName} — ₹${Number(r.amount).toLocaleString('en-IN')})?\n\nThis action cannot be undone.`
                  )
                ) {
                  deleteRequestMutation.mutate(r.id);
                }
              }}
              disabled={deleteRequestMutation.isPending}
              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 transition-colors cursor-pointer"
              title="Permanently Delete Payment Request"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const receiptColumns: Column<CustomerPayment>[] = [
    {
      header: 'Receipt #',
      accessorKey: 'receiptNumber',
      render: (c) => (
        <div>
          <span className="font-mono text-xs font-bold text-emerald-700">{c.receiptNumber}</span>
          <p className="text-[11px] text-slate-500">{new Date(c.paymentDate).toLocaleDateString('en-IN')}</p>
        </div>
      ),
    },
    {
      header: 'Customer & Order',
      accessorKey: 'orderId',
      render: (c) => (
        <div>
          <p className="text-sm font-semibold text-slate-900">{c.order?.customer?.name || '—'}</p>
          <p className="text-[11px] font-mono text-blue-700">{c.order?.orderNumber || ''}</p>
        </div>
      ),
    },
    {
      header: 'Amount & UTR',
      accessorKey: 'amount',
      render: (c) => (
        <div>
          <p className="text-sm font-bold text-emerald-700 font-mono">
            ₹{Number(c.amount).toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-600">
            {c.paymentMode} {c.utrNumber ? `| UTR: ${c.utrNumber}` : ''}
          </p>
        </div>
      ),
    },
    {
      header: 'Proof',
      accessorKey: 'proofUrl',
      render: (c) =>
        c.proofUrl ? (
          <button
            onClick={() =>
              setPreviewDoc({
                title: `Customer Payment Proof — ${c.receiptNumber}`,
                url: c.proofUrl!,
                name: c.proofName || `${c.receiptNumber}-proof`,
              })
            }
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" /> View Proof
          </button>
        ) : (
          <span className="text-xs text-slate-400">No file</span>
        ),
    },
    {
      header: 'Status',
      accessorKey: 'status',
      render: (c) => <Badge status={c.status} size="sm" dot />,
    },
    {
      header: 'Actions',
      className: 'text-right',
      render: (c) =>
        c.status === 'PENDING_VERIFICATION' ? (
          <div className="flex items-center justify-end gap-1.5">
            <Button
              size="sm"
              variant="success"
              onClick={() => verifyReceiptMutation.mutate({ id: c.id, action: 'VERIFIED' })}
              isLoading={verifyReceiptMutation.isPending}
            >
              Verify
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                const reason = prompt('Reason for rejecting customer payment receipt:');
                if (reason !== null) {
                  verifyReceiptMutation.mutate({ id: c.id, action: 'REJECTED', remarks: reason });
                }
              }}
              isLoading={verifyReceiptMutation.isPending}
            >
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-500">
            {c.verifiedBy ? `By ${c.verifiedBy.firstName}` : '—'}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <IndianRupee className="w-6 h-6 text-emerald-700" />
            {user?.role === 'DIRECTOR'
              ? 'Payment Approvals & Accounts Desk'
              : 'Accounts & Payment Control Desk'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Accountant-to-Director payment approvals, document verification, UTR release &amp; customer receipts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" leftIcon={<Download className="w-4 h-4" />} onClick={handleExportCsv}>
            Export CSV
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Receipt className="w-4 h-4" />}
            onClick={() => {
              setRcptError(null);
              setIsReceiptModalOpen(true);
            }}
          >
            Log Customer Receipt
          </Button>
          {isAccountantOrAdmin && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => openNewRequestModal()}
            >
              New Payment Request
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-900 font-medium flex justify-between items-center">
          <span>✔ {notice}</span>
          <button onClick={() => setNotice(null)} className="underline text-emerald-700 cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Pending Director Approval"
          value={`₹${Number(kpis.pendingAmount || 0).toLocaleString('en-IN')}`}
          trend={{ value: `${kpis.pendingCount ?? 0} pending`, label: 'awaiting Director' }}
          icon={<Clock className="w-5 h-5" />}
          color="orange"
          isLoading={dashLoading}
        />
        <StatCard
          label="Approved — Ready to Pay"
          value={`₹${Number(kpis.approvedReadyAmount || 0).toLocaleString('en-IN')}`}
          trend={{ value: `${kpis.approvedReadyCount ?? 0} approved`, isPositive: true, label: 'ready for transfer' }}
          icon={<CheckCircle2 className="w-5 h-5" />}
          color="emerald"
          isLoading={dashLoading}
        />
        <StatCard
          label="Paid This Month"
          value={`₹${Number(kpis.paidMonthAmount || 0).toLocaleString('en-IN')}`}
          trend={{ value: `${kpis.paidMonthCount ?? 0} paid`, isPositive: true, label: 'this month' }}
          icon={<CreditCard className="w-5 h-5" />}
          color="teal"
          isLoading={dashLoading}
        />
        <StatCard
          label="Customer Receipts Pending"
          value={`₹${Number(kpis.unverifiedReceiptsAmount || 0).toLocaleString('en-IN')}`}
          trend={{ value: `${kpis.unverifiedReceiptsCount ?? 0} pending`, label: 'bank verification' }}
          icon={<ShieldCheck className="w-5 h-5" />}
          color="purple"
          isLoading={dashLoading}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 gap-6 text-sm">
        {[
          { key: 'requests', label: `Payment Requests (${requestsRes?.pagination?.total ?? 0})` },
          { key: 'payables', label: `Vendor PO Payables (${purchaseOrders.length})` },
          { key: 'receipts', label: `Customer Receipts (${receiptsRes?.data?.length ?? 0})` },
          { key: 'audit', label: `Approval Audit Trail` },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => switchTab(t.key as TabKey)}
            className={`pb-3 font-medium transition-colors cursor-pointer ${
              activeTab === t.key
                ? 'text-emerald-700 border-b-2 border-emerald-700 font-semibold'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PAYMENT REQUESTS */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <GlassCard padding={false} className="p-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <SearchBar
                placeholder="Search request #, payee, UTR..."
                value={search}
                onSearch={(val) => {
                  setSearch(val);
                  setPage(1);
                }}
              />
              <Select
                label="Filter by Status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Statuses</option>
                <option value="PENDING_APPROVAL">Pending Director Approval</option>
                <option value="APPROVED">Approved (Ready to Pay)</option>
                <option value="REVISION_REQUESTED">Revision Requested</option>
                <option value="REJECTED">Rejected</option>
                <option value="PAID">Paid</option>
              </Select>
              <Select
                label="Filter by Category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Categories</option>
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          </GlassCard>

          <GlassCard padding={false} className="p-2 sm:p-4">
            <DataTable
              columns={requestColumns}
              data={requestsRes?.data || []}
              isLoading={requestsLoading}
              pagination={requestsRes?.pagination}
              onPageChange={setPage}
              onLimitChange={(l) => {
                setLimit(l);
                setPage(1);
              }}
              emptyMessage="No payment requests yet. Click 'New Payment Request' to raise one."
            />
          </GlassCard>
        </div>
      )}

      {/* TAB 2: VENDOR PO PAYABLES */}
      {activeTab === 'payables' && (
        <GlassCard title="ERP Purchase Orders — Payables Overview" subtitle="Raise payment requests directly against approved POs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 bg-slate-50">
                  <th className="p-3">PO Number</th>
                  <th className="p-3">Vendor</th>
                  <th className="p-3 text-right">PO Total</th>
                  <th className="p-3 text-right">Requested / Paid</th>
                  <th className="p-3 text-right">Balance Due</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchaseOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      No active Purchase Orders found.
                    </td>
                  </tr>
                ) : (
                  purchaseOrders.map((po: any) => (
                    <tr key={po.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-semibold text-blue-700">{po.poNumber}</td>
                      <td className="p-3 font-medium text-slate-900">{po.vendor?.name}</td>
                      <td className="p-3 text-right font-mono">₹{Number(po.totalAmount).toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right font-mono text-slate-600">
                        ₹{Number(po.committedAmount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-rose-700">
                        ₹{Number(po.balanceDue || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3">
                        <Badge status={po.status} size="sm" />
                      </td>
                      <td className="p-3 text-right">
                        {isAccountantOrAdmin && Number(po.balanceDue || 0) > 0 && (
                          <Button size="sm" variant="primary" onClick={() => openNewRequestModal(po)}>
                            Create Payment Request
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}

      {/* TAB 3: CUSTOMER RECEIPTS */}
      {activeTab === 'receipts' && (
        <div className="space-y-4">
          <GlassCard padding={false} className="p-2 sm:p-4">
            <DataTable
              columns={receiptColumns}
              data={receiptsRes?.data || []}
              isLoading={receiptsLoading}
              emptyMessage="No customer payment receipts logged yet."
            />
          </GlassCard>

          <GlassCard title="Sales Orders — Receivable Summary">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 bg-slate-50">
                    <th className="p-3">Order #</th>
                    <th className="p-3">Customer</th>
                    <th className="p-3 text-right">Order Value</th>
                    <th className="p-3 text-right">Verified Received</th>
                    <th className="p-3 text-right">Balance Pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesOrders.slice(0, 25).map((o: any) => (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-semibold text-emerald-700">{o.orderNumber}</td>
                      <td className="p-3 font-medium text-slate-900">{o.customer?.name}</td>
                      <td className="p-3 text-right font-mono">₹{Number(o.totalAmount).toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right font-mono text-emerald-700">
                        ₹{Number(o.receivedAmount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-amber-700">
                        ₹{Number(o.balancePending || 0).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        </div>
      )}

      {/* TAB 4: APPROVAL AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <GlassCard title="Payment Approval Audit Log" subtitle="Immutable record of submissions, approvals & rejections">
          <div className="space-y-2.5">
            {recentLogs.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">No payment approval actions logged yet.</p>
            ) : (
              recentLogs.map((log: any) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-emerald-700 mr-2">{log.entityNumber}</span>
                    <Badge status={log.action} size="sm" />
                    <span className="ml-2 text-slate-700">
                      by <strong>{log.actedBy?.firstName} {log.actedBy?.lastName}</strong> ({log.actedBy?.role})
                    </span>
                    {log.remarks && <p className="text-slate-600 mt-1">Remarks: {log.remarks}</p>}
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
              ))
            )}
          </div>
        </GlassCard>
      )}

      {/* CREATE / EDIT PAYMENT REQUEST MODAL */}
      <Modal
        isOpen={isReqModalOpen}
        onClose={() => setIsReqModalOpen(false)}
        title={editingRequest ? `Edit & Resubmit ${editingRequest.requestNumber}` : 'New Payment Approval Request'}
        subtitle="Submit payment details & supporting bill for Director approval"
      >
        <div className="space-y-3.5">
          {reqError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{reqError}</span>
            </div>
          )}

          <Select
            label="Send To Director (Approver)"
            value={reqTargetDirectorId}
            onChange={(e) => setReqTargetDirectorId(e.target.value)}
          >
            <option value="">All Directors (Any Director can approve)</option>
            {directors.map((d: any) => (
              <option key={d.id} value={d.id}>
                {d.firstName} {d.lastName} ({d.email})
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Payment Category"
              value={reqCategory}
              onChange={(e) => setReqCategory(e.target.value as PaymentCategory)}
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>

            <Select
              label="Link Purchase Order (Optional)"
              value={reqPoId}
              onChange={(e) => {
                const poId = e.target.value;
                setReqPoId(poId);
                const po = purchaseOrders.find((p: any) => p.id === poId);
                if (po) {
                  setReqVendorId(po.vendorId || '');
                  setReqPayeeName(po.vendor?.name || '');
                  if (!reqAmount) setReqAmount(String(po.balanceDue ?? po.totalAmount));
                  if (!reqDescription) setReqDescription(`Payment against PO ${po.poNumber}`);
                }
              }}
            >
              <option value="">None / General Payment</option>
              {purchaseOrders.map((po: any) => (
                <option key={po.id} value={po.id}>
                  {po.poNumber} — {po.vendor?.name} (Bal: ₹{Number(po.balanceDue || 0).toLocaleString('en-IN')})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Select Vendor (Optional)"
              value={reqVendorId}
              onChange={(e) => {
                const vid = e.target.value;
                setReqVendorId(vid);
                const v = vendors.find((x: any) => x.id === vid);
                if (v) setReqPayeeName(v.name);
              }}
            >
              <option value="">Manual Payee / Other</option>
              {vendors.map((v: any) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.vendorCode})
                </option>
              ))}
            </Select>

            <Input
              label="Payee / Party Name"
              required
              placeholder="e.g. Bharat Electronics / Transport Co."
              value={reqPayeeName}
              onChange={(e) => setReqPayeeName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Amount (INR)"
              type="number"
              required
              placeholder="e.g. 25000"
              value={reqAmount}
              onChange={(e) => setReqAmount(e.target.value)}
            />
            <Select label="Payment Mode" value={reqMode} onChange={(e) => setReqMode(e.target.value as PaymentMode)}>
              <option value="NEFT">NEFT</option>
              <option value="RTGS">RTGS</option>
              <option value="IMPS">IMPS</option>
              <option value="UPI">UPI</option>
              <option value="CHEQUE">Cheque</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CASH">Cash</option>
            </Select>
            <Input
              label="Due Date"
              type="date"
              value={reqDueDate}
              onChange={(e) => setReqDueDate(e.target.value)}
            />
          </div>

          <Input
            label="Purpose / Description"
            required
            placeholder="e.g. Vendor invoice #INV-409 for PCB assembly"
            value={reqDescription}
            onChange={(e) => setReqDescription(e.target.value)}
          />

          <Input
            label="Payee Bank / UPI Details (Optional)"
            placeholder="A/C No, IFSC, Bank Name or UPI ID"
            value={reqBankDetails}
            onChange={(e) => setReqBankDetails(e.target.value)}
          />

          <Input
            label="Accountant Notes (Optional)"
            placeholder="Any note for Director"
            value={reqRemarks}
            onChange={(e) => setReqRemarks(e.target.value)}
          />

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Attach Supporting Bill / Invoice / Voucher (PDF or Image)
            </label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) =>
                readFileAsDataUrl(e.target.files?.[0], ({ url, name }) => {
                  setReqDocUrl(url);
                  setReqDocName(name);
                })
              }
              className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
            />
            {reqDocName && <p className="text-[11px] text-emerald-700 mt-1">✔ Attached: {reqDocName}</p>}
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <Button variant="secondary" onClick={() => setIsReqModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              leftIcon={<Upload className="w-4 h-4" />}
              isLoading={saveRequestMutation.isPending}
              onClick={() => saveRequestMutation.mutate()}
            >
              {editingRequest ? 'Resubmit to Director' : 'Submit for Director Approval'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* DIRECTOR DECISION MODAL (Approve / Revision / Reject + Attach Document) */}
      {decisionTarget && (
        <Modal
          isOpen={!!decisionTarget}
          onClose={() => setDecisionTarget(null)}
          title={`Review Payment ${decisionTarget.requestNumber}`}
          subtitle="Approve, reject, or request revision with optional signed document"
        >
          <div className="space-y-4">
            {decisionError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{decisionError}</span>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Payee / Vendor:</span>
                <span className="font-semibold text-slate-900">{decisionTarget.payeeName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount &amp; Mode:</span>
                <span className="font-bold text-emerald-700 font-mono">
                  ₹{Number(decisionTarget.amount).toLocaleString('en-IN')} ({decisionTarget.paymentMode})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Requested By:</span>
                <span className="text-slate-800">
                  {decisionTarget.requestedBy?.firstName} {decisionTarget.requestedBy?.lastName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Assigned Director:</span>
                <span className="font-semibold text-purple-800">
                  {decisionTarget.targetDirector
                    ? `${decisionTarget.targetDirector.firstName} ${decisionTarget.targetDirector.lastName}`
                    : 'All Directors'}
                </span>
              </div>
              <p className="text-slate-700 pt-1 border-t border-slate-200">
                <strong>Purpose:</strong> {decisionTarget.description}
              </p>
              {decisionTarget.payeeBankDetails && (
                <p className="text-slate-600">
                  <strong>Bank/UPI:</strong> {decisionTarget.payeeBankDetails}
                </p>
              )}
              {decisionTarget.supportingDocUrl && (
                <button
                  onClick={() =>
                    setPreviewDoc({
                      title: `Accountant Attachment — ${decisionTarget.requestNumber}`,
                      url: decisionTarget.supportingDocUrl!,
                      name: decisionTarget.supportingDocName || 'bill',
                    })
                  }
                  className="inline-flex items-center gap-1.5 mt-1 font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" /> View Accountant Bill / Document ({decisionTarget.supportingDocName || 'Attachment'})
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Director Remarks / Reason (Required if rejecting or requesting revision)
              </label>
              <textarea
                rows={3}
                value={decisionRemarks}
                onChange={(e) => {
                  setDecisionRemarks(e.target.value);
                  if (decisionError) setDecisionError(null);
                }}
                placeholder="e.g. Approved for NEFT transfer / Attach GST invoice"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Attach Director Document / Approval Note (Optional PDF or Image)
              </label>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) =>
                  readFileAsDataUrl(e.target.files?.[0], ({ url, name }) => {
                    setDirectorDocUrl(url);
                    setDirectorDocName(name);
                  })
                }
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
              />
              {directorDocName && <p className="text-[11px] text-purple-700 mt-1">✔ Attached: {directorDocName}</p>}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
              <Button variant="secondary" onClick={() => setDecisionTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                leftIcon={<XCircle className="w-4 h-4" />}
                isLoading={decisionMutation.isPending}
                onClick={() => decisionMutation.mutate('REJECTED')}
              >
                Reject
              </Button>
              <Button
                variant="secondary"
                leftIcon={<RotateCcw className="w-4 h-4" />}
                isLoading={decisionMutation.isPending}
                onClick={() => decisionMutation.mutate('REVISION_REQUESTED')}
              >
                Request Revision
              </Button>
              <Button
                variant="success"
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                isLoading={decisionMutation.isPending}
                onClick={() => decisionMutation.mutate('APPROVED')}
              >
                Approve Payment
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* MARK AS PAID MODAL (Accountant enters UTR & Bank Receipt) */}
      {payTarget && (
        <Modal
          isOpen={!!payTarget}
          onClose={() => setPayTarget(null)}
          title={`Mark Payment Released — ${payTarget.requestNumber}`}
          subtitle={`${payTarget.payeeName} — ₹${Number(payTarget.amount).toLocaleString('en-IN')}`}
        >
          <div className="space-y-4">
            {payError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{payError}</span>
              </div>
            )}

            <Input
              label="UTR / Transaction / Cheque Number"
              required
              placeholder="e.g. HDFC520912348901"
              value={utrNumber}
              onChange={(e) => setUtrNumber(e.target.value)}
            />

            <Input
              label="Payment Date"
              type="date"
              value={paidDate}
              onChange={(e) => setPaidDate(e.target.value)}
            />

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Upload Payment Receipt / Bank Transfer Screenshot (PDF or Image)
              </label>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) =>
                  readFileAsDataUrl(e.target.files?.[0], ({ url, name }) => {
                    setPaidDocUrl(url);
                    setPaidDocName(name);
                  })
                }
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
              />
              {paidDocName && <p className="text-[11px] text-emerald-700 mt-1">✔ Attached: {paidDocName}</p>}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <Button variant="secondary" onClick={() => setPayTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="success"
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                isLoading={markPaidMutation.isPending}
                onClick={() => markPaidMutation.mutate()}
              >
                Confirm Paid
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* LOG CUSTOMER PAYMENT RECEIPT MODAL */}
      <Modal
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        title="Log Incoming Customer Payment"
        subtitle="Record customer advance or balance payment against Sales Order"
      >
        <div className="space-y-3.5">
          {rcptError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{rcptError}</span>
            </div>
          )}

          <Select label="Sales Order" value={rcptOrderId} onChange={(e) => setRcptOrderId(e.target.value)} required>
            <option value="">Select Sales Order...</option>
            {salesOrders.map((o: any) => (
              <option key={o.id} value={o.id}>
                {o.orderNumber} — {o.customer?.name} (Pending: ₹{Number(o.balancePending || 0).toLocaleString('en-IN')})
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Amount Received (INR)"
              type="number"
              required
              placeholder="e.g. 50000"
              value={rcptAmount}
              onChange={(e) => setRcptAmount(e.target.value)}
            />
            <Select label="Mode" value={rcptMode} onChange={(e) => setRcptMode(e.target.value as PaymentMode)}>
              <option value="NEFT">NEFT</option>
              <option value="RTGS">RTGS</option>
              <option value="IMPS">IMPS</option>
              <option value="UPI">UPI</option>
              <option value="CHEQUE">Cheque</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CASH">Cash</option>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="UTR / Reference No." placeholder="Optional" value={rcptUtr} onChange={(e) => setRcptUtr(e.target.value)} />
            <Input label="Payment Date" type="date" value={rcptDate} onChange={(e) => setRcptDate(e.target.value)} />
          </div>

          <Input label="Notes" placeholder="e.g. 50% Advance against PO" value={rcptNotes} onChange={(e) => setRcptNotes(e.target.value)} />

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Attach Payment Proof / Screenshot (PDF or Image)
            </label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) =>
                readFileAsDataUrl(e.target.files?.[0], ({ url, name }) => {
                  setRcptProofUrl(url);
                  setRcptProofName(name);
                })
              }
              className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
            />
            {rcptProofName && <p className="text-[11px] text-emerald-700 mt-1">✔ Attached: {rcptProofName}</p>}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button variant="secondary" onClick={() => setIsReceiptModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" isLoading={createReceiptMutation.isPending} onClick={() => createReceiptMutation.mutate()}>
              Save Receipt
            </Button>
          </div>
        </div>
      </Modal>

      {/* DOCUMENT PREVIEW MODAL */}
      {previewDoc && (
        <Modal isOpen={!!previewDoc} onClose={() => setPreviewDoc(null)} title={previewDoc.title}>
          <div className="space-y-4">
            {previewDoc.url.startsWith('data:image/') ? (
              <img src={previewDoc.url} alt={previewDoc.name} className="max-h-[65vh] mx-auto rounded-lg border border-slate-200" />
            ) : previewDoc.url.startsWith('data:application/pdf') ? (
              <iframe src={previewDoc.url} title={previewDoc.name} className="w-full h-[65vh] rounded-lg border border-slate-200" />
            ) : (
              <p className="text-xs text-slate-600">Preview not available inline for this file type. Click Download below.</p>
            )}
            <div className="flex justify-between items-center pt-3 border-t border-slate-200">
              <span className="text-xs text-slate-500 truncate max-w-xs">{previewDoc.name}</span>
              <div className="flex gap-2">
                <a
                  href={previewDoc.url}
                  download={previewDoc.name}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                >
                  <Download className="w-3.5 h-3.5" /> Download File
                </a>
                <Button variant="secondary" size="sm" onClick={() => setPreviewDoc(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
