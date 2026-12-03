import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { portalApi } from '../../lib/portalApi';

const label = (o: { approvalStatus: string; status: string }) => {
  if (o.approvalStatus === 'PENDING') return { text: 'Awaiting approval', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  if (o.approvalStatus === 'REJECTED') return { text: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
  if (o.approvalStatus === 'REVISION_REQUESTED') return { text: 'Revision requested', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  return { text: o.status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
};

export const PortalOrdersPage: React.FC = () => {
  const { data = [], isLoading } = useQuery({ queryKey: ['portal-orders'], queryFn: portalApi.orders });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">My Orders</h1>
        <Link to="/portal/order" className="text-sm font-semibold text-emerald-700 hover:underline">+ New order</Link>
      </div>
      {isLoading ? <p className="text-sm text-slate-500">Loading…</p> : data.length === 0 ? (
        <div className="glass-card p-8 text-center text-sm text-slate-500">No orders yet.</div>
      ) : (
        <div className="space-y-3">
          {data.map((o) => {
            const s = label(o);
            return (
              <div key={o.id} className="glass-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{o.orderNumber}{o.customerPoNumber ? <span className="text-slate-500 font-normal"> · PO {o.customerPoNumber}</span> : null}</div>
                    <div className="text-xs text-slate-500">{new Date(o.orderDate).toLocaleDateString('en-IN')} · {o.items.length} item(s) · {o.deliveryTerms}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold">{o.currency} {Number(o.totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    <span className={`text-xs font-medium px-2 py-1 rounded-full border ${s.cls}`}>{s.text}</span>
                  </div>
                </div>
                <ul className="mt-3 text-xs text-slate-600 space-y-1">
                  {o.items.map((it, i) => (
                    <li key={i} className="flex justify-between gap-3"><span className="truncate">{it.partCode} — {it.description}</span><span className="shrink-0">× {Number(it.quantity)}</span></li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
