import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Package,
  AlertTriangle,
  FilePlus,
  Building2,
  ClipboardList,
  Truck,
  CheckCircle,
  XCircle,
  RotateCcw,
  FileDown,
  Plus,
} from 'lucide-react';
import { erpApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { GlassCard } from '../../components/ui/GlassCard';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';

export const PurchaseStoresPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isDirector = ['DIRECTOR', 'ADMINISTRATOR'].includes(user?.role || '');

  const [tab, setTab] = useState<'deficiencies' | 'prs' | 'vendors' | 'pos' | 'grns'>('deficiencies');

  // PR Modal
  const [prModalOpen, setPrModalOpen] = useState(false);
  const [prOrderId, setPrOrderId] = useState('');
  const [prVendorId, setPrVendorId] = useState('');
  const [prRequiredDate, setPrRequiredDate] = useState('');
  const [prReason, setPrReason] = useState('');
  const [prSupportingDoc, setPrSupportingDoc] = useState('');
  const [prItems, setPrItems] = useState<any[]>([]);

  // Vendor Modal
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [vName, setVName] = useState('');
  const [vContact, setVContact] = useState('');
  const [vMobile, setVMobile] = useState('');
  const [vEmail, setVEmail] = useState('');
  const [vGst, setVGst] = useState('');
  const [vAddress, setVAddress] = useState('');
  const [vCategory, setVCategory] = useState('');
  const [vTerms, setVTerms] = useState('');

  // PO Modal
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poPrId, setPoPrId] = useState('');
  const [poVendorId, setPoVendorId] = useState('');
  const [poDeliveryDate, setPoDeliveryDate] = useState('');
  const [poTerms, setPoTerms] = useState('');
  const [poItems, setPoItems] = useState<any[]>([]);

  // GRN Modal
  const [grnModalOpen, setGrnModalOpen] = useState(false);
  const [grnPo, setGrnPo] = useState<any | null>(null);
  const [grnInvoice, setGrnInvoice] = useState('');
  const [grnItems, setGrnItems] = useState<any[]>([]);

  const { data: defRes } = useQuery({ queryKey: ['erp-deficiencies'], queryFn: () => erpApi.listDeficiencies() });
  const { data: prRes } = useQuery({ queryKey: ['erp-prs'], queryFn: () => erpApi.listPurchaseRequests() });
  const { data: vendorRes } = useQuery({ queryKey: ['erp-vendors'], queryFn: () => erpApi.listVendors() });
  const { data: poRes } = useQuery({ queryKey: ['erp-pos'], queryFn: () => erpApi.listPurchaseOrders() });
  const { data: grnRes } = useQuery({ queryKey: ['erp-grns'], queryFn: () => erpApi.listGrns() });

  const createPrMutation = useMutation({
    mutationFn: (payload: any) => erpApi.createPurchaseRequest(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-prs'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setPrModalOpen(false);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to create Purchase Request'),
  });

  const approvePrMutation = useMutation({
    mutationFn: ({ id, action, remarks }: any) => erpApi.approvePurchaseRequest(id, { action, remarks }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-prs'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to process approval'),
  });

  const createVendorMutation = useMutation({
    mutationFn: (payload: any) => erpApi.createVendor(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-vendors'] });
      setVendorModalOpen(false);
      setVName('');
      setVContact('');
      setVMobile('');
      setVEmail('');
      setVGst('');
      setVAddress('');
      setVCategory('');
      setVTerms('');
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to save vendor'),
  });

  const createPoMutation = useMutation({
    mutationFn: (payload: any) => erpApi.createPurchaseOrder(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-pos'] });
      queryClient.invalidateQueries({ queryKey: ['erp-prs'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setPoModalOpen(false);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to issue Purchase Order'),
  });

  const createGrnMutation = useMutation({
    mutationFn: (payload: any) => erpApi.createGrn(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-grns'] });
      queryClient.invalidateQueries({ queryKey: ['erp-pos'] });
      queryClient.invalidateQueries({ queryKey: ['erp-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['erp-deficiencies'] });
      queryClient.invalidateQueries({ queryKey: ['erp-production'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setGrnModalOpen(false);
      setGrnPo(null);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to record GRN'),
  });

  const handleOpenPrFromDeficiency = (def: any) => {
    setPrOrderId(def.orderId || '');
    setPrReason(`Material deficiency for Sales Order ${def.orderNumber} (${def.customerName})`);
    setPrRequiredDate(def.deliveryDate ? String(def.deliveryDate).split('T')[0] : '');
    setPrItems([
      {
        itemId: def.itemId,
        partCode: def.partCode,
        partDescription: def.partDescription,
        requiredQty: Number(def.requiredQty),
        availableQty: Number(def.availableQty),
        deficiencyQty: Number(def.deficiencyQty),
        unit: def.unit || 'PCS',
      },
    ]);
    setPrModalOpen(true);
  };

  const handleOpenPoFromPr = (pr: any) => {
    setPoPrId(pr.id);
    setPoVendorId(pr.preferredVendorId || '');
    setPoDeliveryDate(pr.requiredDate ? String(pr.requiredDate).split('T')[0] : '');
    setPoTerms(pr.preferredVendor?.paymentTerms || '');
    setPoItems(
      (pr.items || []).map((it: any) => ({
        itemId: it.itemId,
        partCode: it.partCode,
        partDescription: it.partDescription,
        quantity: Number(it.deficiencyQty),
        unit: it.unit || 'PCS',
        unitPrice: 0,
        taxRate: 18,
      }))
    );
    setPoModalOpen(true);
  };

  const handleOpenGrn = (po: any) => {
    setGrnPo(po);
    setGrnInvoice('');
    setGrnItems(
      (po.items || [])
        .map((it: any) => {
          const pending = Math.max(0, Number(it.quantity) - Number(it.receivedQty || 0));
          return {
            poItemId: it.id,
            itemId: it.itemId,
            partCode: it.partCode,
            partDescription: it.partDescription,
            orderedQty: Number(it.quantity),
            alreadyReceived: Number(it.receivedQty || 0),
            receivedQty: pending,
            acceptedQty: pending,
            rejectedQty: 0,
            batchNumber: '',
            inspectionRemarks: '',
            unit: it.unit || 'PCS',
          };
        })
        .filter((i: any) => i.receivedQty > 0)
    );
    setGrnModalOpen(true);
  };

  const handleDownloadPoPdf = async (po: any) => {
    try {
      const blob = await erpApi.downloadPoPdf(po.id);
      const url = window.URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch {
      alert('Failed to generate PO PDF');
    }
  };

  const deficiencies = defRes?.data || [];
  const prs = prRes?.data || [];
  const vendors = vendorRes?.data || [];
  const pos = poRes?.data || [];
  const grns = grnRes?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Package className="w-6 h-6 text-emerald-700" />
            Purchase, Vendors & Goods Receipt (GRN)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Material Shortage Resolution, Director Purchase Approvals, Vendor Master, PO PDF & Store Inspection
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={() => setVendorModalOpen(true)}>
            Add Vendor
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<FilePlus className="w-4 h-4" />}
            onClick={() => {
              setPrOrderId('');
              setPrReason('');
              setPrItems([{ itemId: null, partCode: '', partDescription: '', requiredQty: 1, availableQty: 0, deficiencyQty: 1, unit: 'PCS' }]);
              setPrModalOpen(true);
            }}
          >
            New Purchase Request
          </Button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'deficiencies', label: `Deficiencies (${deficiencies.length})`, icon: AlertTriangle },
          { id: 'prs', label: `Purchase Requests (${prs.length})`, icon: ClipboardList },
          { id: 'vendors', label: `Vendors (${vendors.length})`, icon: Building2 },
          { id: 'pos', label: `Purchase Orders (${pos.length})`, icon: FilePlus },
          { id: 'grns', label: `Goods Receipts / GRN (${grns.length})`, icon: Truck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                tab === t.id
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MATERIAL DEFICIENCIES */}
      {tab === 'deficiencies' && (
        <GlassCard title="Active Material Deficiencies Requiring Purchase">
          {deficiencies.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              All approved Sales Orders have sufficient Central Store stock!
            </p>
          ) : (
            <div className="space-y-3">
              {deficiencies.map((d: any, idx: number) => (
                <div
                  key={`${d.productionOrderId}-${d.partCode}-${idx}`}
                  className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">{d.partCode}</span>
                      <Badge variant="warning" size="sm">Short: {d.deficiencyQty} {d.unit}</Badge>
                      <span className="text-xs text-slate-500">SO: {d.orderNumber} ({d.customerName})</span>
                    </div>
                    <p className="text-xs text-slate-700 mt-1">{d.partDescription}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Required: <strong>{d.requiredQty}</strong> | Store Available: <strong>{d.availableQty}</strong> | Prod: {d.productionNumber}
                    </p>
                  </div>
                  <Button variant="primary" size="sm" onClick={() => handleOpenPrFromDeficiency(d)}>
                    Raise Purchase Request
                  </Button>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 2: PURCHASE REQUESTS */}
      {tab === 'prs' && (
        <GlassCard title="Purchase Requests & Director Approval Queue">
          {prs.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No Purchase Requests found.</p>
          ) : (
            <div className="space-y-3">
              {prs.map((pr: any) => (
                <div key={pr.id} className="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-emerald-700">{pr.prNumber}</span>
                      <Badge status={pr.status} size="sm" />
                      {pr.order && <span className="text-xs text-slate-500">SO: {pr.order.orderNumber}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      {isDirector && pr.approvalStatus === 'PENDING' && (
                        <>
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<CheckCircle className="w-3.5 h-3.5" />}
                            onClick={() => approvePrMutation.mutate({ id: pr.id, action: 'APPROVED' })}
                          >
                            Approve PR
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                            onClick={() => {
                              const r = prompt('Revision notes:');
                              if (r !== null) approvePrMutation.mutate({ id: pr.id, action: 'REVISION_REQUESTED', remarks: r });
                            }}
                          >
                            Revision
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            leftIcon={<XCircle className="w-3.5 h-3.5" />}
                            onClick={() => {
                              const r = prompt('Rejection reason:');
                              if (r !== null) approvePrMutation.mutate({ id: pr.id, action: 'REJECTED', remarks: r });
                            }}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                      {pr.approvalStatus === 'APPROVED' && pr.status !== 'PO_CREATED' && (
                        <Button variant="primary" size="sm" onClick={() => handleOpenPoFromPr(pr)}>
                          Create Purchase Order
                        </Button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-700">{pr.reason}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                    {(pr.items || []).map((it: any) => (
                      <div key={it.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                        <span className="font-mono font-bold text-slate-800">{it.partCode}</span> —{' '}
                        <span className="font-semibold text-emerald-700">Deficiency: {Number(it.deficiencyQty)} {it.unit}</span>
                        <p className="text-[11px] text-slate-500 truncate">{it.partDescription}</p>
                      </div>
                    ))}
                  </div>
                  {pr.approvalRemarks && (
                    <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg">Director Remarks: {pr.approvalRemarks}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 3: VENDORS */}
      {tab === 'vendors' && (
        <GlassCard title="Approved Vendor Master">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 uppercase bg-slate-50">
                  <th className="p-3">Vendor Code & Name</th>
                  <th className="p-3">Contact</th>
                  <th className="p-3">GSTIN</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Payment Terms</th>
                  <th className="p-3 text-center">POs</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vendors.map((v: any) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <span className="font-mono font-bold text-emerald-700">{v.vendorCode}</span>
                      <p className="font-semibold text-slate-900">{v.name}</p>
                    </td>
                    <td className="p-3">
                      <p className="text-slate-800">{v.contactPerson || '—'}</p>
                      <p className="text-slate-500">{v.mobile || ''} {v.email ? `| ${v.email}` : ''}</p>
                    </td>
                    <td className="p-3 font-mono text-slate-700">{v.gstNumber || '—'}</td>
                    <td className="p-3 text-slate-700">{v.productCategory || '—'}</td>
                    <td className="p-3 text-slate-600">{v.paymentTerms || '—'}</td>
                    <td className="p-3 text-center font-bold">{v._count?.purchaseOrders ?? 0}</td>
                    <td className="p-3"><Badge status={v.status} size="sm" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}

      {/* TAB 4: PURCHASE ORDERS */}
      {tab === 'pos' && (
        <GlassCard title="Issued Purchase Orders">
          {pos.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No Purchase Orders issued yet.</p>
          ) : (
            <div className="space-y-3">
              {pos.map((po: any) => (
                <div key={po.id} className="p-4 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-emerald-700">{po.poNumber}</span>
                      <Badge status={po.status} size="sm" />
                      {po.purchaseRequest && <span className="text-xs text-slate-500">PR: {po.purchaseRequest.prNumber}</span>}
                    </div>
                    <p className="text-xs font-semibold text-slate-900 mt-1">Vendor: {po.vendor?.name}</p>
                    <p className="text-xs text-slate-500">
                      Total: <strong>{po.currency} {Number(po.totalAmount).toLocaleString('en-IN')}</strong> | Items: {po.items?.length || 0}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" size="sm" leftIcon={<FileDown className="w-3.5 h-3.5" />} onClick={() => handleDownloadPoPdf(po)}>
                      PO PDF
                    </Button>
                    {po.status !== 'RECEIVED' && po.status !== 'CANCELLED' && (
                      <Button variant="primary" size="sm" leftIcon={<Truck className="w-3.5 h-3.5" />} onClick={() => handleOpenGrn(po)}>
                        Receive Material (GRN)
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 5: GRN HISTORY */}
      {tab === 'grns' && (
        <GlassCard title="Goods Receipt Notes (GRN) & Store Inspection History">
          {grns.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No GRNs recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {grns.map((g: any) => (
                <div key={g.id} className="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-emerald-700">{g.grnNumber}</span>
                      <span className="text-xs text-slate-600">PO: {g.purchaseOrder?.poNumber}</span>
                      <span className="text-xs text-slate-500">Invoice: {g.invoiceNumber}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">{new Date(g.receivedDate).toLocaleDateString()}</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<FileDown className="w-3.5 h-3.5" />}
                        onClick={async () => {
                          try {
                            const blob = await erpApi.downloadGrnPdf(g.id);
                            window.open(window.URL.createObjectURL(blob), '_blank');
                          } catch {
                            alert('Failed to generate GRN PDF');
                          }
                        }}
                      >
                        GRN PDF
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700">Vendor: {g.vendor?.name} | Received by: {g.receivedBy?.firstName} {g.receivedBy?.lastName}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(g.items || []).map((it: any) => (
                      <div key={it.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs flex justify-between">
                        <span><strong>{it.partCode}</strong> ({it.partDescription})</span>
                        <span>
                          <span className="text-emerald-700 font-bold">Acc: {Number(it.acceptedQty)}</span>
                          {Number(it.rejectedQty) > 0 && <span className="text-rose-600 font-bold ml-2">Rej: {Number(it.rejectedQty)}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* CREATE PR MODAL */}
      <Modal isOpen={prModalOpen} onClose={() => setPrModalOpen(false)} title="Submit Purchase Request" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select label="Preferred Vendor (Optional)" value={prVendorId} onChange={(e) => setPrVendorId(e.target.value)}>
              <option value="">-- Select Vendor --</option>
              {vendors.map((v: any) => (
                <option key={v.id} value={v.id}>{v.name} ({v.vendorCode})</option>
              ))}
            </Select>
            <Input label="Required By Date" type="date" value={prRequiredDate} onChange={(e) => setPrRequiredDate(e.target.value)} />
          </div>
          <Input label="Purchase Reason" required value={prReason} onChange={(e) => setPrReason(e.target.value)} />
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Supporting Document / Quote Attachment (Optional)</label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setPrSupportingDoc(String(reader.result || file.name));
                reader.readAsDataURL(file);
              }}
              className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
            />
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase text-slate-600">Requested Materials</h4>
            {prItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-4 gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
                <Input
                  label="Part Code"
                  value={it.partCode}
                  onChange={(e) => {
                    const copy = [...prItems];
                    copy[idx].partCode = e.target.value;
                    setPrItems(copy);
                  }}
                />
                <Input
                  label="Description"
                  value={it.partDescription}
                  onChange={(e) => {
                    const copy = [...prItems];
                    copy[idx].partDescription = e.target.value;
                    setPrItems(copy);
                  }}
                />
                <Input
                  label="Deficiency Qty"
                  type="number"
                  value={it.deficiencyQty}
                  onChange={(e) => {
                    const copy = [...prItems];
                    copy[idx].deficiencyQty = Number(e.target.value);
                    copy[idx].requiredQty = Number(e.target.value);
                    setPrItems(copy);
                  }}
                />
                <Input
                  label="Unit"
                  value={it.unit}
                  onChange={(e) => {
                    const copy = [...prItems];
                    copy[idx].unit = e.target.value;
                    setPrItems(copy);
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setPrModalOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={createPrMutation.isPending}
              onClick={() =>
                createPrMutation.mutate({
                  orderId: prOrderId || null,
                  preferredVendorId: prVendorId || null,
                  requiredDate: prRequiredDate || null,
                  reason: prReason,
                  supportingDoc: prSupportingDoc || null,
                  items: prItems,
                })
              }
            >
              Submit to Director for Approval
            </Button>
          </div>
        </div>
      </Modal>

      {/* CREATE VENDOR MODAL */}
      <Modal isOpen={vendorModalOpen} onClose={() => setVendorModalOpen(false)} title="Add Vendor Master">
        <div className="space-y-3">
          <Input label="Vendor Company Name" required value={vName} onChange={(e) => setVName(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Contact Person" value={vContact} onChange={(e) => setVContact(e.target.value)} />
            <Input label="Mobile Number" value={vMobile} onChange={(e) => setVMobile(e.target.value)} />
            <Input label="Email" type="email" value={vEmail} onChange={(e) => setVEmail(e.target.value)} />
            <Input label="GSTIN" value={vGst} onChange={(e) => setVGst(e.target.value)} />
            <Input label="Product Category" value={vCategory} onChange={(e) => setVCategory(e.target.value)} />
            <Input label="Payment Terms" value={vTerms} onChange={(e) => setVTerms(e.target.value)} placeholder="e.g. 30 Days Credit" />
          </div>
          <Input label="Address" value={vAddress} onChange={(e) => setVAddress(e.target.value)} />
          <div className="flex justify-end gap-2 pt-3">
            <Button variant="secondary" onClick={() => setVendorModalOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={createVendorMutation.isPending}
              onClick={() =>
                createVendorMutation.mutate({
                  name: vName,
                  contactPerson: vContact,
                  mobile: vMobile,
                  email: vEmail,
                  gstNumber: vGst,
                  address: vAddress,
                  productCategory: vCategory,
                  paymentTerms: vTerms,
                })
              }
            >
              Save Vendor
            </Button>
          </div>
        </div>
      </Modal>

      {/* CREATE PO MODAL */}
      <Modal isOpen={poModalOpen} onClose={() => setPoModalOpen(false)} title="Issue Purchase Order (PO)" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select label="Vendor" required value={poVendorId} onChange={(e) => setPoVendorId(e.target.value)}>
              <option value="">-- Select Vendor --</option>
              {vendors.map((v: any) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </Select>
            <Input label="Expected Delivery" type="date" value={poDeliveryDate} onChange={(e) => setPoDeliveryDate(e.target.value)} />
            <Input label="Payment Terms" value={poTerms} onChange={(e) => setPoTerms(e.target.value)} />
          </div>

          <div className="space-y-2">
            {poItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-5 gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200 items-end">
                <div className="col-span-2 text-xs">
                  <span className="font-mono font-bold text-slate-900">{it.partCode}</span>
                  <p className="text-slate-600 truncate">{it.partDescription}</p>
                </div>
                <Input
                  label="Qty"
                  type="number"
                  value={it.quantity}
                  onChange={(e) => {
                    const copy = [...poItems];
                    copy[idx].quantity = Number(e.target.value);
                    setPoItems(copy);
                  }}
                />
                <Input
                  label="Unit Price"
                  type="number"
                  value={it.unitPrice}
                  onChange={(e) => {
                    const copy = [...poItems];
                    copy[idx].unitPrice = Number(e.target.value);
                    setPoItems(copy);
                  }}
                />
                <Input
                  label="Tax %"
                  type="number"
                  value={it.taxRate}
                  onChange={(e) => {
                    const copy = [...poItems];
                    copy[idx].taxRate = Number(e.target.value);
                    setPoItems(copy);
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setPoModalOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={createPoMutation.isPending}
              onClick={() => {
                if (!poVendorId) {
                  alert('Please select a Vendor');
                  return;
                }
                createPoMutation.mutate({
                  purchaseRequestId: poPrId || null,
                  vendorId: poVendorId,
                  expectedDeliveryDate: poDeliveryDate || null,
                  paymentTerms: poTerms || null,
                  items: poItems,
                });
              }}
            >
              Issue Official Purchase Order
            </Button>
          </div>
        </div>
      </Modal>

      {/* RECORD GRN MODAL */}
      <Modal
        isOpen={grnModalOpen}
        onClose={() => setGrnModalOpen(false)}
        title={`Goods Receipt Note (GRN) — ${grnPo?.poNumber || ''}`}
        subtitle={`Vendor: ${grnPo?.vendor?.name || ''}`}
        size="xl"
      >
        <div className="space-y-4">
          <Input
            label="Supplier Invoice / Challan Number"
            required
            placeholder="e.g. INV-2026-991"
            value={grnInvoice}
            onChange={(e) => setGrnInvoice(e.target.value)}
          />

          <div className="space-y-3">
            {grnItems.map((it, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="font-mono font-bold text-slate-900">{it.partCode} — {it.partDescription}</span>
                  <span className="text-slate-500">Ordered: {it.orderedQty} | Prev Recv: {it.alreadyReceived}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <Input
                    label="Received Qty"
                    type="number"
                    value={it.receivedQty}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const copy = [...grnItems];
                      copy[idx].receivedQty = val;
                      copy[idx].acceptedQty = Math.max(0, val - copy[idx].rejectedQty);
                      setGrnItems(copy);
                    }}
                  />
                  <Input
                    label="Accepted Qty"
                    type="number"
                    value={it.acceptedQty}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const copy = [...grnItems];
                      copy[idx].acceptedQty = val;
                      copy[idx].rejectedQty = Math.max(0, copy[idx].receivedQty - val);
                      setGrnItems(copy);
                    }}
                  />
                  <Input
                    label="Rejected Qty"
                    type="number"
                    value={it.rejectedQty}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const copy = [...grnItems];
                      copy[idx].rejectedQty = val;
                      copy[idx].acceptedQty = Math.max(0, copy[idx].receivedQty - val);
                      setGrnItems(copy);
                    }}
                  />
                  <Input
                    label="Batch / Lot #"
                    value={it.batchNumber}
                    onChange={(e) => {
                      const copy = [...grnItems];
                      copy[idx].batchNumber = e.target.value;
                      setGrnItems(copy);
                    }}
                  />
                  <Input
                    label="Inspection Note"
                    value={it.inspectionRemarks}
                    onChange={(e) => {
                      const copy = [...grnItems];
                      copy[idx].inspectionRemarks = e.target.value;
                      setGrnItems(copy);
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setGrnModalOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={createGrnMutation.isPending}
              onClick={() => {
                if (!grnInvoice.trim()) {
                  alert('Supplier Invoice Number is required');
                  return;
                }
                createGrnMutation.mutate({
                  purchaseOrderId: grnPo.id,
                  invoiceNumber: grnInvoice.trim(),
                  items: grnItems,
                });
              }}
            >
              Confirm GRN & Update Store Stock
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
