import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ShoppingCart, CheckCircle, XCircle, Eye, Trash2 } from 'lucide-react';
import { ordersApi } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { Order, Column, OrderStatus } from '../lib/types';
import { DataTable } from '../components/ui/DataTable';
import { GlassCard } from '../components/ui/GlassCard';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { SearchBar } from '../components/ui/SearchBar';
import { Select } from '../components/ui/Select';
import { Modal } from '../components/ui/Modal';

export const OrdersPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isDirector = ['DIRECTOR', 'ADMINISTRATOR'].includes(user?.role || '');
  const canManualUpdate = ['DIRECTOR', 'ADMINISTRATOR', 'DISPATCH', 'PRODUCTION'].includes(user?.role || '');

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [targetOrder, setTargetOrder] = useState<Order | null>(null);
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [newStatus, setNewStatus] = useState<OrderStatus>('CONFIRMED');
  const [approvalMessage, setApprovalMessage] = useState<string | null>(null);

  const { data: ordersResponse, isLoading } = useQuery({
    queryKey: ['orders', { page, limit, search, status: statusFilter }],
    queryFn: () =>
      ordersApi.list({
        page,
        limit,
        search: search || undefined,
        status: statusFilter || undefined,
      }),
    placeholderData: (previousData) => previousData,
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      ordersApi.updateStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setTargetOrder(null);
    },
  });

  const approveMutation = useMutation({
    mutationFn: ({ id, action, remarks }: { id: string; action: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED'; remarks?: string }) =>
      ordersApi.approve(id, { action, remarks }),
    onSuccess: (res: any) => {
      setApprovalMessage(res.message || 'Sales Order processed successfully.');
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['erp-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['erp-production'] });
      queryClient.invalidateQueries({ queryKey: ['erp-deficiencies'] });
      setDetailOrder(null);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to process Sales Order approval'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => ordersApi.delete(id),
    onSuccess: (res: any) => {
      setApprovalMessage(res.message || 'Sales Order permanently deleted.');
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['director-stats'] });
      queryClient.invalidateQueries({ queryKey: ['sales-head-stats'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setDetailOrder(null);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to permanently delete Sales Order'),
  });

  const columns: Column<Order>[] = [
    {
      header: 'Order & PO #',
      accessorKey: 'orderNumber',
      render: (o) => (
        <div>
          <span className="font-mono text-xs font-bold text-emerald-700">{o.orderNumber}</span>
          {o.customerPoNumber && (
            <p className="text-[11px] text-slate-500 font-mono">PO: {o.customerPoNumber}</p>
          )}
          {o.quotation && (
            <p className="text-[11px] text-slate-400 font-mono">QT: {o.quotation.quotationNumber}</p>
          )}
        </div>
      ),
    },
    {
      header: 'Customer',
      accessorKey: 'customer',
      render: (o) => (
        <div>
          <p className="text-sm font-semibold text-slate-900">{o.customer?.name || '—'}</p>
          {o.lead && (
            <p className="text-[11px] text-slate-500 font-mono">Lead: {o.lead.leadNumber}</p>
          )}
        </div>
      ),
    },
    {
      header: 'Order / Delivery Date',
      accessorKey: 'orderDate',
      render: (o) => (
        <div className="text-xs text-slate-700">
          <p>{new Date(o.orderDate).toLocaleDateString()}</p>
          {o.deliveryDate && (
            <p className="text-[11px] text-amber-700 font-medium">
              Due: {new Date(o.deliveryDate).toLocaleDateString()}
            </p>
          )}
        </div>
      ),
    },
    {
      header: 'Total Value',
      accessorKey: 'totalAmount',
      render: (o) => (
        <span className="text-xs font-bold text-emerald-700">
          {o.currency} {Number(o.totalAmount).toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      header: 'ERP Execution Stage',
      accessorKey: 'erpStatus',
      render: (o) => (
        <div className="space-y-1">
          <Badge status={o.erpStatus || o.status} size="sm" dot />
          {o.approvalStatus === 'PENDING' && (
            <p className="text-[10px] font-bold text-amber-700 uppercase">Awaiting Director Approval</p>
          )}
        </div>
      ),
    },
    {
      header: 'Action',
      className: 'text-right',
      render: (o) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setDetailOrder(o)}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="View Order & Fulfillment Progress"
          >
            <Eye className="w-4 h-4" />
          </button>

          {isDirector && o.approvalStatus === 'PENDING' && (
            <>
              <Button
                size="sm"
                variant="primary"
                leftIcon={<CheckCircle className="w-3.5 h-3.5" />}
                isLoading={approveMutation.isPending}
                onClick={() => {
                  if (window.confirm(`Approve Sales Order ${o.orderNumber}?\nThis will automatically check Central Inventory, reserve stock, and generate Production Orders.`)) {
                    approveMutation.mutate({ id: o.id, action: 'APPROVED' });
                  }
                }}
              >
                Approve
              </Button>
              <button
                onClick={() => {
                  const r = prompt('Rejection reason:');
                  if (r !== null) approveMutation.mutate({ id: o.id, action: 'REJECTED', remarks: r });
                }}
                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer"
                title="Reject Sales Order"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </>
          )}

          {canManualUpdate && o.approvalStatus !== 'PENDING' && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setTargetOrder(o);
                setNewStatus(o.status);
              }}
            >
              Update Status
            </Button>
          )}

          {isDirector && (
            <button
              onClick={() => {
                if (
                  window.confirm(
                    `Are you sure you want to PERMANENTLY delete Sales Order ${o.orderNumber} (${o.customer?.name || 'Customer'})?\n\nThis action cannot be undone.`
                  )
                ) {
                  deleteMutation.mutate(o.id);
                }
              }}
              disabled={deleteMutation.isPending}
              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 transition-colors cursor-pointer"
              title="Permanently Delete Sales Order"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <ShoppingCart className="w-6 h-6 text-emerald-700" />
            Sales Orders & Execution Tracking
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Director Approvals, Automatic Inventory & Production Triggers, and Live Customer Delivery Progress
          </p>
        </div>
      </div>

      {approvalMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-900 font-medium flex justify-between items-center">
          <span>✔ {approvalMessage}</span>
          <button onClick={() => setApprovalMessage(null)} className="text-emerald-700 underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Row */}
      <GlassCard padding={false} className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <SearchBar
              placeholder="Search by Order#, Customer PO#, Customer Name..."
              value={search}
              onSearch={(val) => {
                if (val !== search) {
                  setSearch(val);
                  setPage(1);
                }
              }}
            />
          </div>

          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Fulfillment Stages</option>
            <option value="PENDING_APPROVAL">Pending Director Approval</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="IN_PRODUCTION">In Production</option>
            <option value="SHIPPED">Shipped</option>
            <option value="DELIVERED">Delivered</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
        </div>
      </GlassCard>

      {/* Table */}
      <GlassCard padding={false} className="p-2 sm:p-4">
        <DataTable
          columns={columns}
          data={ordersResponse?.data || []}
          isLoading={isLoading}
          pagination={ordersResponse?.pagination}
          onPageChange={setPage}
          onLimitChange={(newLimit) => {
            setLimit(newLimit);
            setPage(1);
          }}
          pageSizeOptions={[10, 20, 25, 50, 100, 200, 500]}
          exportTitle="Sales Orders"
          emptyMessage="No sales orders found."
        />
      </GlassCard>

      {/* Order Detail & Live Tracking Modal */}
      <Modal
        isOpen={!!detailOrder}
        onClose={() => setDetailOrder(null)}
        title={`Sales Order: ${detailOrder?.orderNumber || ''}`}
        subtitle={`${detailOrder?.customer?.name || ''} ${detailOrder?.customerPoNumber ? `• PO: ${detailOrder.customerPoNumber}` : ''}`}
        size="xl"
      >
        {detailOrder && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2 items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-2">
                <span className="text-slate-500">Execution Stage:</span>
                <Badge status={detailOrder.erpStatus || detailOrder.status} />
              </div>
              <div>
                Total Value: <strong className="text-emerald-700 text-sm">{detailOrder.currency} {Number(detailOrder.totalAmount).toLocaleString('en-IN')}</strong>
              </div>
            </div>

            {(detailOrder.packingInstructions || detailOrder.specialInstructions) && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1 text-amber-900">
                {detailOrder.packingInstructions && <p><strong>Packing Instructions:</strong> {detailOrder.packingInstructions}</p>}
                {detailOrder.specialInstructions && <p><strong>Special Instructions:</strong> {detailOrder.specialInstructions}</p>}
              </div>
            )}

            <div>
              <h4 className="font-bold uppercase text-slate-600 mb-2">Ordered Line Items</h4>
              <div className="space-y-1.5">
                {(detailOrder.items || []).map((it: any, idx: number) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-white border border-slate-200 flex justify-between">
                    <div>
                      <span className="font-mono font-bold text-slate-900">{it.partCode || it.item?.itemCode || 'ITEM'}</span>
                      <p className="text-slate-600">{it.description}</p>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-slate-900">{Number(it.quantity)} {it.unit}</span>
                      {Number(it.dispatchedQty || 0) > 0 && (
                        <p className="text-emerald-700 font-semibold">Dispatched: {Number(it.dispatchedQty)}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {detailOrder.dispatches && detailOrder.dispatches.length > 0 && (
              <div>
                <h4 className="font-bold uppercase text-slate-600 mb-2">Dispatch & Delivery Tracking</h4>
                <div className="space-y-1.5">
                  {detailOrder.dispatches.map((d: any) => (
                    <div key={d.id} className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 flex justify-between items-center">
                      <div>
                        <span className="font-mono font-bold text-emerald-800">{d.dispatchNumber}</span>
                        <span className="ml-2 text-slate-600">Date: {new Date(d.dispatchDate).toLocaleDateString()}</span>
                        {d.deliveryConfirmation && (
                          <p className="text-emerald-900 font-semibold mt-0.5">
                            Delivered {new Date(d.deliveryConfirmation.deliveredAt).toLocaleDateString()}
                            {d.deliveryConfirmation.receivedByName ? ` — Received by ${d.deliveryConfirmation.receivedByName}` : ''}
                          </p>
                        )}
                      </div>
                      <Badge status={d.status} size="sm" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Update Status Modal */}
      <Modal
        isOpen={!!targetOrder}
        onClose={() => setTargetOrder(null)}
        title="Update Order Status"
        subtitle={`Order ${targetOrder?.orderNumber}`}
      >
        <div className="space-y-4">
          <Select
            label="Fulfillment Stage"
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value as OrderStatus)}
          >
            <option value="CONFIRMED">Confirmed (Pending Factory Production)</option>
            <option value="IN_PRODUCTION">In Production / Assembly</option>
            <option value="SHIPPED">Shipped / In Transit</option>
            <option value="DELIVERED">Delivered & Accepted</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>

          <div className="flex justify-end gap-3 pt-3">
            <Button variant="secondary" onClick={() => setTargetOrder(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={updateStatusMutation.isPending}
              onClick={() => {
                if (targetOrder) {
                  updateStatusMutation.mutate({
                    id: targetOrder.id,
                    status: newStatus,
                  });
                }
              }}
            >
              Save Status
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
