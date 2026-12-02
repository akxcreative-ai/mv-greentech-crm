import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Truck, PackageCheck, CheckCircle2, FileDown } from 'lucide-react';
import { erpApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { GlassCard } from '../../components/ui/GlassCard';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';

export const DispatchPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canDispatch = ['ADMINISTRATOR', 'DIRECTOR', 'DISPATCH'].includes(user?.role || '');

  // Create Dispatch Modal
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [transporter, setTransporter] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [ewayBillNumber, setEwayBillNumber] = useState('');
  const [deliveryChallanNumber, setDeliveryChallanNumber] = useState('');
  const [trackingDetails, setTrackingDetails] = useState('');
  const [packingInstructions, setPackingInstructions] = useState('');
  const [dispatchItems, setDispatchItems] = useState<any[]>([]);

  // Delivery Confirmation Modal
  const [deliverDispatch, setDeliverDispatch] = useState<any | null>(null);
  const [receivedByName, setReceivedByName] = useState('');
  const [proofOfDelivery, setProofOfDelivery] = useState('');
  const [deliverRemarks, setDeliverRemarks] = useState('');

  const { data: readyRes } = useQuery({
    queryKey: ['erp-ready-orders'],
    queryFn: () => erpApi.listReadyToDispatchOrders(),
  });

  const { data: dispRes } = useQuery({
    queryKey: ['erp-dispatches'],
    queryFn: () => erpApi.listDispatches(),
  });

  const createDispatchMutation = useMutation({
    mutationFn: (payload: any) => erpApi.createDispatch(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-ready-orders'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dispatches'] });
      queryClient.invalidateQueries({ queryKey: ['erp-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setSelectedOrder(null);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to create dispatch'),
  });

  const deliverMutation = useMutation({
    mutationFn: ({ id, payload }: any) => erpApi.confirmDelivery(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-dispatches'] });
      queryClient.invalidateQueries({ queryKey: ['erp-ready-orders'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setDeliverDispatch(null);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to confirm delivery'),
  });

  const openDispatchModal = (order: any) => {
    setSelectedOrder(order);
    setTransporter('');
    setVehicleNumber('');
    setEwayBillNumber('');
    setDeliveryChallanNumber('');
    setTrackingDetails('');
    setPackingInstructions(order.packingInstructions || '');
    setDispatchItems(
      (order.items || [])
        .map((oi: any) => {
          const remaining = Math.max(0, Number(oi.quantity) - Number(oi.dispatchedQty || 0));
          return {
            orderItemId: oi.id,
            itemId: oi.itemId,
            partCode: oi.partCode || oi.item?.itemCode || 'PART',
            description: oi.description,
            orderedQty: Number(oi.quantity),
            dispatchedQty: Number(oi.dispatchedQty || 0),
            quantity: remaining,
            unit: oi.unit || 'PCS',
          };
        })
        .filter((i: any) => i.quantity > 0)
    );
  };

  const readyOrders = readyRes?.data || [];
  const dispatches = dispRes?.data || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
          <Truck className="w-6 h-6 text-emerald-700" />
          Packing, Dispatch & Delivery Tracking
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Process Quality-cleared orders, E-Way Bill, Delivery Challans, Partial Dispatches & Proof of Delivery
        </p>
      </div>

      {/* Orders Ready For Dispatch */}
      <GlassCard title={`Orders Cleared for Packing & Dispatch (${readyOrders.length})`}>
        {readyOrders.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No Quality-cleared Sales Orders waiting for dispatch.</p>
        ) : (
          <div className="space-y-3">
            {readyOrders.map((order: any) => {
              const hasRemaining = (order.items || []).some((oi: any) => Number(oi.dispatchedQty || 0) < Number(oi.quantity));
              return (
                <div
                  key={order.id}
                  className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-emerald-700">{order.orderNumber}</span>
                      <Badge status={order.erpStatus || order.status} size="sm" />
                      {order.customerPoNumber && <span className="text-xs text-slate-500">PO: {order.customerPoNumber}</span>}
                    </div>
                    <p className="text-xs font-bold text-slate-900 mt-1">
                      {order.customer?.name} — {order.customer?.city || ''}
                    </p>
                    {order.packingInstructions && (
                      <p className="text-xs text-amber-800 bg-amber-50 px-2 py-1 rounded mt-1">
                        Packing: {order.packingInstructions}
                      </p>
                    )}
                  </div>
                  {canDispatch && hasRemaining && (
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<PackageCheck className="w-4 h-4" />}
                      onClick={() => openDispatchModal(order)}
                    >
                      Pack & Dispatch
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Dispatches & Delivery Tracking */}
      <GlassCard title={`Dispatches & Customer Deliveries (${dispatches.length})`}>
        {dispatches.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No dispatches created yet.</p>
        ) : (
          <div className="space-y-3">
            {dispatches.map((d: any) => (
              <div key={d.id} className="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-emerald-700">{d.dispatchNumber}</span>
                    <Badge status={d.status} size="sm" />
                    <span className="text-xs text-slate-600">
                      SO: <strong>{d.order?.orderNumber}</strong> | {d.customer?.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<FileDown className="w-3.5 h-3.5" />}
                      onClick={async () => {
                        try {
                          const blob = await erpApi.downloadDispatchPdf(d.id);
                          window.open(window.URL.createObjectURL(blob), '_blank');
                        } catch {
                          alert('Failed to open Delivery Challan PDF');
                        }
                      }}
                    >
                      Challan PDF
                    </Button>
                    {canDispatch && d.status !== 'DELIVERED' && (
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                        onClick={() => {
                          setDeliverDispatch(d);
                          setReceivedByName('');
                          setProofOfDelivery('');
                          setDeliverRemarks('');
                        }}
                      >
                        Confirm Delivery (POD)
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-600">
                  <div>Transporter: <strong>{d.transporter || '—'}</strong></div>
                  <div>Vehicle #: <strong>{d.vehicleNumber || '—'}</strong></div>
                  <div>Challan #: <strong>{d.deliveryChallanNumber || '—'}</strong></div>
                  <div>E-Way Bill: <strong>{d.ewayBillNumber || '—'}</strong></div>
                </div>

                {d.deliveryConfirmation && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    ✔ Delivered on {new Date(d.deliveryConfirmation.deliveredAt).toLocaleString()}
                    {d.deliveryConfirmation.receivedByName && ` | Received By: ${d.deliveryConfirmation.receivedByName}`}
                    {d.deliveryConfirmation.proofOfDelivery && ` | POD: ${d.deliveryConfirmation.proofOfDelivery}`}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Pack & Dispatch Modal */}
      <Modal
        isOpen={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={`Create Packing & Dispatch — ${selectedOrder?.orderNumber || ''}`}
        subtitle={selectedOrder?.customer?.name}
        size="xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input label="Transporter Name" value={transporter} onChange={(e) => setTransporter(e.target.value)} placeholder="e.g. BlueDart / Delhivery" />
            <Input label="Vehicle Number" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="e.g. HR55AB1234" />
            <Input label="Delivery Challan #" value={deliveryChallanNumber} onChange={(e) => setDeliveryChallanNumber(e.target.value)} />
            <Input label="E-Way Bill Number" value={ewayBillNumber} onChange={(e) => setEwayBillNumber(e.target.value)} />
            <Input label="Tracking / LR Details" value={trackingDetails} onChange={(e) => setTrackingDetails(e.target.value)} />
            <Input label="Packing Instructions" value={packingInstructions} onChange={(e) => setPackingInstructions(e.target.value)} />
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase text-slate-600">Items to Dispatch (Partial Dispatch Supported)</h4>
            {dispatchItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-4 gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200 items-center text-xs">
                <div className="col-span-2">
                  <span className="font-mono font-bold text-slate-900">{it.partCode}</span>
                  <p className="text-slate-600 truncate">{it.description}</p>
                </div>
                <div className="text-slate-500">
                  Ordered: {it.orderedQty} | Already Sent: {it.dispatchedQty}
                </div>
                <Input
                  label={`Dispatch Qty (${it.unit})`}
                  type="number"
                  value={it.quantity}
                  onChange={(e) => {
                    const copy = [...dispatchItems];
                    copy[idx].quantity = Number(e.target.value);
                    setDispatchItems(copy);
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setSelectedOrder(null)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={createDispatchMutation.isPending}
              onClick={() =>
                createDispatchMutation.mutate({
                  orderId: selectedOrder.id,
                  transporter,
                  vehicleNumber,
                  ewayBillNumber,
                  deliveryChallanNumber,
                  trackingDetails,
                  packingInstructions,
                  items: dispatchItems.filter((i) => Number(i.quantity) > 0),
                })
              }
            >
              Confirm Packing & Dispatch
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delivery POD Modal */}
      <Modal
        isOpen={Boolean(deliverDispatch)}
        onClose={() => setDeliverDispatch(null)}
        title={`Confirm Delivery: ${deliverDispatch?.dispatchNumber || ''}`}
      >
        <div className="space-y-4">
          <Input label="Received By (Customer Representative)" value={receivedByName} onChange={(e) => setReceivedByName(e.target.value)} />
          <Input label="Proof of Delivery (POD Reference / LR Receipt #)" value={proofOfDelivery} onChange={(e) => setProofOfDelivery(e.target.value)} />
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Attach Signed POD File (Optional)</label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setProofOfDelivery(String(reader.result || file.name));
                reader.readAsDataURL(file);
              }}
              className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
            />
          </div>
          <Input label="Delivery Remarks" value={deliverRemarks} onChange={(e) => setDeliverRemarks(e.target.value)} />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setDeliverDispatch(null)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={deliverMutation.isPending}
              onClick={() =>
                deliverMutation.mutate({
                  id: deliverDispatch.id,
                  payload: { receivedByName, proofOfDelivery, remarks: deliverRemarks },
                })
              }
            >
              Mark Order Delivered
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
