import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Factory, Play, CheckCircle2, Box, Pause } from 'lucide-react';
import { erpApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { GlassCard } from '../../components/ui/GlassCard';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';

export const ProductionPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canOperate = ['ADMINISTRATOR', 'DIRECTOR', 'PRODUCTION'].includes(user?.role || '');
  const canIssue = ['ADMINISTRATOR', 'DIRECTOR', 'PRODUCTION', 'PURCHASE_STORES'].includes(user?.role || '');

  const [statusFilter, setStatusFilter] = useState('');
  const [selectedProd, setSelectedProd] = useState<any | null>(null);
  const [newStatus, setNewStatus] = useState('IN_PROGRESS');
  const [producedQty, setProducedQty] = useState('0');
  const [rejectedQty, setRejectedQty] = useState('0');
  const [expectedDate, setExpectedDate] = useState('');

  const { data: prodRes, isLoading } = useQuery({
    queryKey: ['erp-production', statusFilter],
    queryFn: () => erpApi.listProductionOrders(statusFilter || undefined),
  });

  const issueMutation = useMutation({
    mutationFn: (id: string) => erpApi.issueProductionMaterials(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-production'] });
      queryClient.invalidateQueries({ queryKey: ['erp-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to issue materials'),
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, payload }: any) => erpApi.updateProductionStatus(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-production'] });
      queryClient.invalidateQueries({ queryKey: ['erp-quality'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setSelectedProd(null);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to update production status'),
  });

  const openProgressModal = (po: any, targetStatus?: string) => {
    setSelectedProd(po);
    setNewStatus(targetStatus || po.status);
    setProducedQty(String(po.producedQty || 0));
    setRejectedQty(String(po.rejectedQty || 0));
    setExpectedDate(po.expectedCompletionDate ? String(po.expectedCompletionDate).split('T')[0] : '');
  };

  const rows = prodRes?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Factory className="w-6 h-6 text-emerald-700" />
            Production Orders & Shop Floor Tracking
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Auto-generated upon Director Sales Order Approval. Production begins only after Central Store material issue.
          </p>
        </div>
        <div className="w-56">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Production Statuses</option>
            <option value="MATERIAL_PENDING">Material Pending</option>
            <option value="PENDING">Pending Issue</option>
            <option value="READY_TO_START">Ready to Start</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="ON_HOLD">On Hold</option>
            <option value="QUALITY_INSPECTION">Quality Inspection</option>
            <option value="COMPLETED">Completed</option>
          </Select>
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-slate-500 text-sm">Loading production queue...</div>
      ) : rows.length === 0 ? (
        <GlassCard>
          <p className="text-sm text-slate-500 text-center py-8">
            No Production Orders yet. Once Director approves a Sales Order, Production Orders generate automatically here.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-4">
          {rows.map((po: any) => (
            <GlassCard key={po.id}>
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-emerald-700">{po.productionNumber}</span>
                    <Badge status={po.status} size="sm" dot />
                    <span className="text-xs font-medium text-slate-600">
                      SO: <strong>{po.order?.orderNumber}</strong> ({po.order?.customer?.name})
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 mt-1">
                    {po.partCode} — {po.productDescription}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Planned: <strong>{Number(po.plannedQty)}</strong> | Produced: <strong className="text-emerald-700">{Number(po.producedQty)}</strong> | Remaining: <strong>{Number(po.remainingQty)}</strong>
                    {po.deliveryDate && ` | Target Delivery: ${new Date(po.deliveryDate).toLocaleDateString()}`}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {!po.materialsIssued && canIssue && (
                    <Button
                      variant={po.isMaterialReady ? 'primary' : 'secondary'}
                      size="sm"
                      leftIcon={<Box className="w-3.5 h-3.5" />}
                      disabled={!po.isMaterialReady}
                      isLoading={issueMutation.isPending}
                      onClick={() => issueMutation.mutate(po.id)}
                    >
                      {po.isMaterialReady ? 'Issue Store Materials' : 'Waiting for Materials'}
                    </Button>
                  )}
                  {canOperate && po.materialsIssued && po.status !== 'COMPLETED' && (
                    <>
                      {po.status === 'READY_TO_START' && (
                        <Button
                          variant="primary"
                          size="sm"
                          leftIcon={<Play className="w-3.5 h-3.5" />}
                          onClick={() => openProgressModal(po, 'IN_PROGRESS')}
                        >
                          Start Production
                        </Button>
                      )}
                      {po.status === 'IN_PROGRESS' && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<Pause className="w-3.5 h-3.5" />}
                            onClick={() => openProgressModal(po, 'ON_HOLD')}
                          >
                            Update / Hold
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                            onClick={() => {
                              setSelectedProd(po);
                              setNewStatus('QUALITY_INSPECTION');
                              setProducedQty(String(po.plannedQty));
                              setRejectedQty(String(po.rejectedQty || 0));
                            }}
                          >
                            Send to Quality Inspection
                          </Button>
                        </>
                      )}
                      {po.status === 'ON_HOLD' && (
                        <Button
                          variant="primary"
                          size="sm"
                          leftIcon={<Play className="w-3.5 h-3.5" />}
                          onClick={() => openProgressModal(po, 'IN_PROGRESS')}
                        >
                          Resume Production
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* BOM / Material Requirements */}
              <div className="pt-3">
                <p className="text-[11px] font-bold uppercase text-slate-500 mb-2">
                  Required Materials & Store Readiness {po.materialsIssued && '— ✔ Issued from Central Store'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {(po.materials || []).map((m: any) => (
                    <div key={m.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex justify-between items-center">
                      <div>
                        <span className="font-mono font-bold text-slate-800">{m.partCode}</span>
                        <p className="text-[11px] text-slate-500 truncate max-w-[180px]">{m.partDescription}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-semibold text-slate-900">Req: {Number(m.requiredQty)} {m.unit}</span>
                        {!po.materialsIssued && (
                          <p className={m.shortageQty > 0 ? 'text-rose-600 font-bold text-[11px]' : 'text-emerald-700 font-semibold text-[11px]'}>
                            {m.shortageQty > 0 ? `Short: ${m.shortageQty}` : 'Ready in Store'}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* Production Update Modal */}
      <Modal
        isOpen={Boolean(selectedProd)}
        onClose={() => setSelectedProd(null)}
        title={`Update Production: ${selectedProd?.productionNumber || ''}`}
      >
        <div className="space-y-4">
          <Select label="Production Status" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="ON_HOLD">On Hold</option>
            <option value="QUALITY_INSPECTION">Send to Quality Inspection</option>
          </Select>

          <div className="grid grid-cols-2 gap-3">
            <Input label="Produced Quantity" type="number" value={producedQty} onChange={(e) => setProducedQty(e.target.value)} />
            <Input label="Rejected Qty (Shop Floor)" type="number" value={rejectedQty} onChange={(e) => setRejectedQty(e.target.value)} />
          </div>

          <Input label="Expected Completion Date" type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setSelectedProd(null)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={updateStatusMutation.isPending}
              onClick={() =>
                updateStatusMutation.mutate({
                  id: selectedProd.id,
                  payload: {
                    status: newStatus,
                    producedQty: Number(producedQty),
                    rejectedQty: Number(rejectedQty),
                    expectedCompletionDate: expectedDate || null,
                  },
                })
              }
            >
              Save Production Progress
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
