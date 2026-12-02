import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck, CheckCircle2 } from 'lucide-react';
import { erpApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { GlassCard } from '../../components/ui/GlassCard';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';

export const QualityControlPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canInspect = ['ADMINISTRATOR', 'DIRECTOR', 'QUALITY'].includes(user?.role || '');

  const [selectedProd, setSelectedProd] = useState<any | null>(null);
  const [inspectedQty, setInspectedQty] = useState('0');
  const [acceptedQty, setAcceptedQty] = useState('0');
  const [rejectedQty, setRejectedQty] = useState('0');
  const [remarks, setRemarks] = useState('');
  const [reportNotes, setReportNotes] = useState('');

  const { data: qcRes, isLoading } = useQuery({
    queryKey: ['erp-quality'],
    queryFn: () => erpApi.listQuality(),
  });

  const submitMutation = useMutation({
    mutationFn: (payload: any) => erpApi.submitQualityInspection(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-quality'] });
      queryClient.invalidateQueries({ queryKey: ['erp-production'] });
      queryClient.invalidateQueries({ queryKey: ['erp-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['erp-ready-orders'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setSelectedProd(null);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to record QC inspection'),
  });

  const openInspectModal = (po: any) => {
    const qty = Number(po.producedQty) > 0 ? Number(po.producedQty) : Number(po.plannedQty);
    setSelectedProd(po);
    setInspectedQty(String(qty));
    setAcceptedQty(String(qty));
    setRejectedQty('0');
    setRemarks('');
    setReportNotes('');
  };

  const pendingQueue = qcRes?.data?.pendingQueue || [];
  const inspections = qcRes?.data?.inspections || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
          <ClipboardCheck className="w-6 h-6 text-emerald-700" />
          Quality Control & Final Product Inspection
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Only QC-Approved finished goods enter dispatch-ready stock. Rejected items stay quarantined separately.
        </p>
      </div>

      {/* Pending QC Queue */}
      <GlassCard title={`Pending Quality Inspection Queue (${pendingQueue.length})`}>
        {isLoading ? (
          <p className="text-xs text-slate-400 py-6 text-center">Loading queue...</p>
        ) : pendingQueue.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No finished lots waiting for Quality Inspection.</p>
        ) : (
          <div className="space-y-3">
            {pendingQueue.map((po: any) => (
              <div
                key={po.id}
                className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900">{po.productionNumber}</span>
                    <Badge status={po.status} size="sm" />
                    <span className="text-xs text-slate-600">
                      SO: <strong>{po.order?.orderNumber}</strong> ({po.order?.customer?.name})
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-800 mt-1">
                    {po.partCode} — {po.productDescription}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Planned Qty: {Number(po.plannedQty)} | Produced Qty: <strong>{Number(po.producedQty)}</strong>
                  </p>
                </div>
                {canInspect && (
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<CheckCircle2 className="w-4 h-4" />}
                    onClick={() => openInspectModal(po)}
                  >
                    Perform QC Inspection
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Inspection History */}
      <GlassCard title={`Completed Quality Inspection Records (${inspections.length})`}>
        {inspections.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No inspections logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase">
                  <th className="p-3">Inspection ID</th>
                  <th className="p-3">Production & Order</th>
                  <th className="p-3">Part Code</th>
                  <th className="p-3 text-right">Inspected</th>
                  <th className="p-3 text-right">Accepted</th>
                  <th className="p-3 text-right">Rejected</th>
                  <th className="p-3">Inspector</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inspections.map((qc: any) => (
                  <tr key={qc.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-emerald-700">{qc.inspectionNumber}</td>
                    <td className="p-3">
                      <span className="font-semibold text-slate-800">{qc.productionOrder?.productionNumber}</span>
                      <p className="text-[11px] text-slate-500">
                        {qc.productionOrder?.order?.orderNumber} ({qc.productionOrder?.order?.customer?.name})
                      </p>
                    </td>
                    <td className="p-3 font-mono font-semibold">{qc.partCode}</td>
                    <td className="p-3 text-right font-semibold">{Number(qc.inspectedQty)}</td>
                    <td className="p-3 text-right font-bold text-emerald-700">{Number(qc.acceptedQty)}</td>
                    <td className="p-3 text-right font-bold text-rose-600">{Number(qc.rejectedQty)}</td>
                    <td className="p-3 text-slate-700">
                      {qc.inspector?.firstName} {qc.inspector?.lastName}
                    </td>
                    <td className="p-3">
                      <Badge status={qc.status} size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      {/* Inspection Modal */}
      <Modal
        isOpen={Boolean(selectedProd)}
        onClose={() => setSelectedProd(null)}
        title={`Quality Inspection: ${selectedProd?.productionNumber || ''}`}
        subtitle={`${selectedProd?.partCode || ''} — ${selectedProd?.productDescription || ''}`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Inspected Qty"
              type="number"
              value={inspectedQty}
              onChange={(e) => {
                const v = Number(e.target.value);
                setInspectedQty(e.target.value);
                setAcceptedQty(String(Math.max(0, v - Number(rejectedQty))));
              }}
            />
            <Input
              label="Accepted Qty"
              type="number"
              value={acceptedQty}
              onChange={(e) => {
                const v = Number(e.target.value);
                setAcceptedQty(e.target.value);
                setRejectedQty(String(Math.max(0, Number(inspectedQty) - v)));
              }}
            />
            <Input
              label="Rejected Qty"
              type="number"
              value={rejectedQty}
              onChange={(e) => {
                const v = Number(e.target.value);
                setRejectedQty(e.target.value);
                setAcceptedQty(String(Math.max(0, Number(inspectedQty) - v)));
              }}
            />
          </div>

          <Input
            label="Inspection Remarks"
            placeholder="e.g. Dimensional, dielectric & calibration checks passed"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
          <Input
            label="Detailed Test / Report Notes (Optional)"
            placeholder="Test readings / batch reference..."
            value={reportNotes}
            onChange={(e) => setReportNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setSelectedProd(null)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={submitMutation.isPending}
              onClick={() =>
                submitMutation.mutate({
                  productionOrderId: selectedProd.id,
                  inspectedQty: Number(inspectedQty),
                  acceptedQty: Number(acceptedQty),
                  rejectedQty: Number(rejectedQty),
                  remarks,
                  reportNotes,
                })
              }
            >
              Submit Inspection & Release to Dispatch
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
