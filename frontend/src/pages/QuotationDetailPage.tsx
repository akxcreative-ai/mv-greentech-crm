import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Download,
  ShoppingCart,
  XCircle,
  Mail,
  Send,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';
import { quotationsApi } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { QuotationStatus } from '../lib/types';
import { GlassCard } from '../components/ui/GlassCard';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';

export const QuotationDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isDirector = ['DIRECTOR', 'ADMINISTRATOR', 'SALES_HEAD'].includes(user?.role || '');

  const [isLostModalOpen, setIsLostModalOpen] = useState(false);
  const [lostReason, setLostReason] = useState('');

  // Customer Acceptance -> Auto Sales Order Modal
  const [isAcceptModalOpen, setIsAcceptModalOpen] = useState(false);
  const [customerPoNumber, setCustomerPoNumber] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [packingInstructions, setPackingInstructions] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [acceptanceNotes, setAcceptanceNotes] = useState('');
  const [acceptanceProofUrl, setAcceptanceProofUrl] = useState('');

  // Email state
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [emailFeedback, setEmailFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const openEmailModal = () => {
    if (!quotation) return;
    setRecipientEmail(quotation.customer?.contacts?.find((c: any) => c.isPrimary && c.email)?.email || quotation.customer?.contacts?.[0]?.email || '');
    setEmailSubject(`Commercial Quotation #${quotation.quotationNumber} - MV GREENTECH PVT LTD`);
    setEmailMessage('Dear Customer,\n\nPlease find attached our official commercial quotation for your requirement. Let us know if you need any technical clarifications.\n\nRegards,\nMV GREENTECH PVT LTD');
    setEmailFeedback(null);
    setIsEmailModalOpen(true);
  };

  const sendEmailMutation = useMutation({
    mutationFn: () => {
      if (!quotation) throw new Error('No quotation found');
      return quotationsApi.sendEmail(quotation.id, {
        recipientEmail,
        customSubject: emailSubject,
        customMessage: emailMessage,
      });
    },
    onSuccess: (res: any) => {
      setEmailFeedback({ type: 'success', message: res.message || 'Quotation successfully emailed!' });
      queryClient.invalidateQueries({ queryKey: ['quotation', id] });
      setTimeout(() => {
        setIsEmailModalOpen(false);
      }, 2000);
    },
    onError: (err: any) => {
      setEmailFeedback({ type: 'error', message: err.response?.data?.error || err.message || 'Failed to send email.' });
    },
  });

  // Fetch quotation
  const { data: quotationResponse, isLoading } = useQuery({
    queryKey: ['quotation', id],
    queryFn: () => quotationsApi.get(id!),
    enabled: !!id,
  });

  const quotation = quotationResponse?.data;

  // Status mutation
  const updateStatusMutation = useMutation({
    mutationFn: ({ status, reason }: { status: QuotationStatus; reason?: string }) =>
      quotationsApi.updateStatus(id!, status, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotation', id] });
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      setIsLostModalOpen(false);
    },
  });

  // Director Approval mutation
  const approveQuotationMutation = useMutation({
    mutationFn: ({ action, remarks }: { action: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED'; remarks?: string }) =>
      quotationsApi.approve(id!, { action, remarks }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotation', id] });
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to update approval'),
  });

  // Customer Acceptance -> Auto-Generate Sales Order
  const customerAcceptMutation = useMutation({
    mutationFn: () =>
      quotationsApi.customerAccept(id!, {
        customerPoNumber: customerPoNumber || undefined,
        deliveryDate: deliveryDate || undefined,
        packingInstructions: packingInstructions || undefined,
        specialInstructions: specialInstructions || undefined,
        acceptanceProofUrl: acceptanceProofUrl || undefined,
        notes: acceptanceNotes || undefined,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['quotation', id] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setIsAcceptModalOpen(false);
      if (res.data?.id) {
        navigate('/orders');
      }
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to generate Sales Order'),
  });

  const handleDownloadPdf = async () => {
    if (!quotation) return;
    try {
      const blob = await quotationsApi.downloadPdf(quotation.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${quotation.quotationNumber}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Failed to download quotation PDF.');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!quotation) {
    return (
      <div className="text-center py-16">
        <p className="text-white/60">Quotation not found</p>
        <Button variant="secondary" className="mt-4" onClick={() => navigate('/quotations')}>
          Back to Quotations
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/quotations')}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-white tracking-tight font-mono">
                {quotation.quotationNumber}
              </h1>
              <Badge status={quotation.status} />
              <span className="text-xs text-white/40">Rev {quotation.revision}</span>
            </div>
            <p className="text-xs text-white/50 mt-0.5">
              Customer: <span className="text-white font-medium">{quotation.customer?.name}</span>
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="w-4 h-4" />}
            onClick={handleDownloadPdf}
          >
            Download PDF
          </Button>

          <Button
            variant="primary"
            size="sm"
            leftIcon={<Mail className="w-4 h-4" />}
            onClick={openEmailModal}
          >
            Email to Client
          </Button>

          {quotation.status !== 'CONVERTED' && quotation.status !== 'LOST' && (
            <>
              {(quotation.status === 'DRAFT' || quotation.status === 'NEGOTIATION') && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => updateStatusMutation.mutate({ status: 'PENDING_APPROVAL' })}
                >
                  Submit for Approval
                </Button>
              )}

              {isDirector && quotation.status !== 'APPROVED' && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<CheckCircle className="w-4 h-4" />}
                  isLoading={approveQuotationMutation.isPending}
                  onClick={() => approveQuotationMutation.mutate({ action: 'APPROVED' })}
                >
                  Approve Quotation
                </Button>
              )}

              <Button
                variant="danger"
                size="sm"
                leftIcon={<XCircle className="w-4 h-4" />}
                onClick={() => setIsLostModalOpen(true)}
              >
                Mark Lost
              </Button>
              <Button
                variant="success"
                size="sm"
                leftIcon={<ShoppingCart className="w-4 h-4" />}
                onClick={() => setIsAcceptModalOpen(true)}
              >
                Upload Customer Offer / PO &amp; Order
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Director Approval Workflow Status Banner */}
      {quotation.status === 'PENDING_APPROVAL' && (
        <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-300" />
          <span>
            <strong>Pending Director Approval:</strong> Director has been notified via CRM &amp; Email. Once approved, the Salesperson will be notified to send the quotation &amp; upload customer offer/PO.
          </span>
        </div>
      )}
      {(quotation.status === 'APPROVED' || quotation.approvalStatus === 'APPROVED') && quotation.status !== 'CONVERTED' && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-xs flex items-center gap-2.5">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-300" />
          <span>
            <strong>Director Approved:</strong> Ready to email to <strong>{quotation.customer?.name}</strong> and click <strong>Upload Customer Offer / PO &amp; Order</strong> once customer accepts.
          </span>
        </div>
      )}

      {/* Overview Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard padding={false} className="p-4">
          <p className="text-[11px] text-white/40 uppercase tracking-wider font-semibold">
            Quotation Date
          </p>
          <p className="text-base font-semibold text-white mt-1">
            {new Date(quotation.quotationDate).toLocaleDateString()}
          </p>
        </GlassCard>

        <GlassCard padding={false} className="p-4">
          <p className="text-[11px] text-white/40 uppercase tracking-wider font-semibold">
            Valid Until
          </p>
          <p className="text-base font-semibold text-amber-400 mt-1">
            {new Date(quotation.validityDate).toLocaleDateString()}
          </p>
        </GlassCard>

        <GlassCard padding={false} className="p-4">
          <p className="text-[11px] text-white/40 uppercase tracking-wider font-semibold">
            Payment Terms
          </p>
          <p className="text-xs font-medium text-white/90 mt-1 truncate">
            {quotation.paymentTerms || 'Standard Terms'}
          </p>
        </GlassCard>

        <GlassCard padding={false} className="p-4">
          <p className="text-[11px] text-white/40 uppercase tracking-wider font-semibold">
            Representative
          </p>
          <p className="text-sm font-semibold text-white mt-1">
            {quotation.user ? `${quotation.user.firstName} ${quotation.user.lastName}` : 'Direct'}
          </p>
        </GlassCard>
      </div>

      {/* Line Items Table */}
      <GlassCard title="Quotation Items Breakdown">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-white/50 bg-white/[0.02]">
                <th className="p-3">#</th>
                <th className="p-3">Description / Specification</th>
                <th className="p-3 text-right">Quantity</th>
                <th className="p-3">Unit</th>
                <th className="p-3 text-right">Unit Price</th>
                <th className="p-3 text-right">Disc %</th>
                <th className="p-3 text-right">GST %</th>
                <th className="p-3 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {quotation.items && quotation.items.length > 0 ? (
                quotation.items.map((item, idx) => (
                  <tr key={item.id || idx} className="hover:bg-white/[0.02]">
                    <td className="p-3 text-white/40">{idx + 1}</td>
                    <td className="p-3 font-medium text-white max-w-sm">
                      <p>{item.description}</p>
                      {item.item && (
                        <p className="text-[11px] text-blue-400 font-mono mt-0.5">
                          SKU: {item.item.itemCode}
                        </p>
                      )}
                    </td>
                    <td className="p-3 text-right text-white font-mono">{Number(item.quantity)}</td>
                    <td className="p-3 text-white/70">{item.unit || 'PCS'}</td>
                    <td className="p-3 text-right font-mono text-white/80">
                      ₹{Number(item.unitPrice).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 text-right font-mono text-rose-300">
                      {Number(item.discount)}%
                    </td>
                    <td className="p-3 text-right font-mono text-teal-300">
                      {Number(item.taxRate)}%
                    </td>
                    <td className="p-3 text-right font-mono font-semibold text-emerald-400">
                      ₹{Number(item.lineTotal).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-white/40">
                    No items in this quotation.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Financial Totals */}
        <div className="mt-6 pt-4 border-t border-white/10 flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
          <div className="space-y-2 text-xs text-white/60 max-w-md">
            {quotation.deliveryTerms && (
              <p>
                <span className="font-semibold text-white/80">Delivery:</span>{' '}
                {quotation.deliveryTerms}
              </p>
            )}
            {quotation.notes && (
              <p>
                <span className="font-semibold text-white/80">Terms & Warranty:</span>{' '}
                {quotation.notes}
              </p>
            )}
            {quotation.specifications && (
              <p>
                <span className="font-semibold text-white/80">Specifications:</span>{' '}
                {quotation.specifications}
              </p>
            )}
          </div>

          <div className="w-full md:w-80 p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2 text-xs">
            <div className="flex justify-between text-white/70">
              <span>Subtotal:</span>
              <span className="font-mono text-white">
                ₹{Number(quotation.subtotal).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex justify-between text-white/70">
              <span>Discount:</span>
              <span className="font-mono text-rose-400">
                -₹{Number(quotation.discountAmount).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex justify-between text-white/70">
              <span>GST / Taxes:</span>
              <span className="font-mono text-teal-300">
                +₹{Number(quotation.taxAmount).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="pt-2 border-t border-white/10 flex justify-between text-sm font-bold">
              <span className="text-white">Total Amount:</span>
              <span className="font-mono text-emerald-400">
                ₹{Number(quotation.totalAmount).toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>
      </GlassCard>

{/* EMAIL QUOTATION MODAL */}
      <Modal
        isOpen={isEmailModalOpen}
        onClose={() => setIsEmailModalOpen(false)}
        title={`Email Quotation ${quotation?.quotationNumber || ''}`}
      >
        <div className="space-y-4 text-slate-800">
          {emailFeedback && (
            <div
              className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
                emailFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-rose-50 text-rose-800 border-rose-300'
              }`}
            >
              {emailFeedback.type === 'success' ? (
                <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              )}
              <span>{emailFeedback.message}</span>
            </div>
          )}

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
            <p><strong>Customer:</strong> {quotation?.customer?.name}</p>
            <p><strong>Sender:</strong> sales@mvgreentechcrm.in (GoDaddy Verified SMTP)</p>
            <p><strong>Attachment:</strong> Quotation-{quotation?.quotationNumber}.pdf (Automatic)</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Recipient Email *
            </label>
            <Input
              placeholder="e.g. procurement@customercompany.com"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Subject *
            </label>
            <Input
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Custom Message / Note (Optional)
            </label>
            <textarea
              rows={4}
              value={emailMessage}
              onChange={(e) => setEmailMessage(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button variant="ghost" onClick={() => setIsEmailModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              leftIcon={<Send className="w-4 h-4" />}
              isLoading={sendEmailMutation.isPending}
              disabled={!recipientEmail || !recipientEmail.includes('@')}
              onClick={() => sendEmailMutation.mutate()}
            >
              Send PDF Email
            </Button>
          </div>
        </div>
      </Modal>

      {/* Customer Acceptance -> Auto-Generate ERP Sales Order Modal */}
      <Modal
        isOpen={isAcceptModalOpen}
        onClose={() => setIsAcceptModalOpen(false)}
        title="Record Customer Acceptance & Generate Sales Order"
        subtitle={`Quotation ${quotation.quotationNumber} — ${quotation.customer?.name || ''}`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Customer PO Number"
              placeholder="e.g. PO-CUST-2026-105"
              value={customerPoNumber}
              onChange={(e) => setCustomerPoNumber(e.target.value)}
            />
            <Input
              label="Requested Delivery Date"
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
            />
          </div>
          <Input
            label="Packing Instructions (Optional)"
            placeholder="e.g. Export wooden crate with anti-static wrap"
            value={packingInstructions}
            onChange={(e) => setPackingInstructions(e.target.value)}
          />
          <Input
            label="Special Production / Calibration Instructions (Optional)"
            placeholder="e.g. 24V DC calibrated, test certificate required"
            value={specialInstructions}
            onChange={(e) => setSpecialInstructions(e.target.value)}
          />
          <Input
            label="Customer Confirmation / Acceptance Notes"
            placeholder="e.g. PO confirmation received via email"
            value={acceptanceNotes}
            onChange={(e) => setAcceptanceNotes(e.target.value)}
          />
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Upload Customer Signed Offer / PO Proof (PDF / Image) — {quotation.customer?.name}
            </label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setAcceptanceProofUrl(String(reader.result || file.name));
                reader.readAsDataURL(file);
              }}
              className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setIsAcceptModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="success"
              leftIcon={<ShoppingCart className="w-4 h-4" />}
              isLoading={customerAcceptMutation.isPending}
              onClick={() => customerAcceptMutation.mutate()}
            >
              Confirm Acceptance &amp; Generate Sales Order
            </Button>
          </div>
        </div>
      </Modal>

      {/* Lost Reason Modal */}
      <Modal
        isOpen={isLostModalOpen}
        onClose={() => setIsLostModalOpen(false)}
        title="Mark Quotation as Lost"
        subtitle="Record reason for competitor win or client drop"
      >
        <div className="space-y-4">
          <Input
            label="Reason for Loss"
            placeholder="e.g. Price too high, competitor selected, project shelved"
            required
            value={lostReason}
            onChange={(e) => setLostReason(e.target.value)}
          />
          <div className="flex justify-end gap-3 pt-3">
            <Button variant="secondary" onClick={() => setIsLostModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!lostReason.trim()}
              isLoading={updateStatusMutation.isPending}
              onClick={() =>
                updateStatusMutation.mutate({
                  status: 'LOST',
                  reason: lostReason,
                })
              }
            >
              Confirm Lost
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
