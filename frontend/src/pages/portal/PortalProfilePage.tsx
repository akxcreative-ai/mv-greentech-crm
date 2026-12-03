import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { apiError, portalApi } from '../../lib/portalApi';

const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const fmtMoney = (n: string | number, cur: string) => `${cur} ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

const orderLabel = (o: { approvalStatus: string; status: string }) => {
  if (o.approvalStatus === 'PENDING') return 'Awaiting approval';
  if (o.approvalStatus === 'REJECTED') return 'Rejected';
  if (o.approvalStatus === 'REVISION_REQUESTED') return 'Revision requested';
  return o.status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
};

const Field: React.FC<{ label: string; value?: React.ReactNode }> = ({ label, value }) => (
  <div>
    <div className="text-xs text-slate-500">{label}</div>
    <div className="text-sm font-medium text-slate-900 break-words">{value || '—'}</div>
  </div>
);

const ChangePasswordCard: React.FC = () => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (next.length < 8) return setError('New password must be at least 8 characters');
    if (next !== confirm) return setError('New password and confirmation do not match');
    setLoading(true);
    try {
      const res = await portalApi.changePassword({ currentPassword: current, newPassword: next });
      setMsg(res.message || 'Password updated successfully.');
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="glass-card p-5 space-y-4">
      <h2 className="font-semibold text-slate-900">Change password</h2>
      <Input label="Current password" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
      <Input label="New password" type="password" value={next} onChange={(e) => setNext(e.target.value)} required autoComplete="new-password" />
      <Input label="Confirm new password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
      <p className="text-xs text-slate-500 -mt-2">At least 8 characters.</p>
      {error && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2" role="alert">{error}</p>}
      {msg && <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2">{msg}</p>}
      <Button type="submit" isLoading={loading} className="w-full sm:w-auto">Update password</Button>
    </form>
  );
};

export const PortalProfilePage: React.FC = () => {
  const { data: me } = useQuery({ queryKey: ['portal-me'], queryFn: portalApi.me });
  const { data: orders = [], isLoading: ordersLoading } = useQuery({ queryKey: ['portal-orders'], queryFn: portalApi.orders });
  const { data: quotes = [], isLoading: quotesLoading } = useQuery({ queryKey: ['portal-qr'], queryFn: portalApi.quotationRequests });

  if (!me) return null;
  const c = me.customer;
  const address = [c.address, c.city, c.district, c.state, c.country, c.postalCode].filter(Boolean).join(', ');

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-slate-900">My Profile</h1>

      <section className="glass-card p-5 space-y-4">
        <h2 className="font-semibold text-slate-900">Company details</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Customer name" value={c.name} />
          <Field label="Customer code" value={c.customerCode} />
          <Field label="Login user ID" value={me.loginId} />
          <Field label="Registered on" value={fmtDate(me.account?.createdAt)} />
          <Field label="Last login" value={fmtDate(me.account?.lastLogin)} />
          <Field label="GSTIN" value={c.gstNumber} />
          <Field label="PAN" value={c.panNumber} />
        </div>
        <Field label="Billing address" value={address} />
      </section>

      <section className="glass-card p-5 space-y-3">
        <h2 className="font-semibold text-slate-900">Contact persons</h2>
        {c.contacts.length === 0 ? (
          <p className="text-sm text-slate-500">No contacts on file.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {c.contacts.map((ct, i) => (
              <div key={ct.id ?? i} className="rounded-lg border border-slate-100 p-3 text-sm">
                <div className="font-medium text-slate-900">{ct.name}{ct.isPrimary ? <span className="ml-2 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">Primary</span> : null}</div>
                <div className="text-xs text-slate-500">{ct.designation || '—'}</div>
                <div className="text-xs text-slate-600 mt-1">{ct.mobile || '—'}</div>
                <div className="text-xs text-slate-600 break-all">{ct.email || '—'}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {c.turnovers.length > 0 && (
        <section className="glass-card p-5 space-y-3">
          <h2 className="font-semibold text-slate-900">Declared turnover</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {c.turnovers.map((t, i) => (
              <Field key={i} label={t.year} value={fmtMoney(t.amount, t.currency)} />
            ))}
          </div>
        </section>
      )}

      <p className="text-xs text-slate-500">To correct any of these details, please contact our sales team.</p>

      <ChangePasswordCard />

      <section className="glass-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Past orders</h2>
          <Link to="/portal/orders" className="text-xs font-semibold text-emerald-700 hover:underline">View all</Link>
        </div>
        {ordersLoading ? <p className="text-sm text-slate-500">Loading…</p> : orders.length === 0 ? (
          <p className="text-sm text-slate-500">No orders yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {orders.slice(0, 10).map((o) => (
              <div key={o.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <div className="font-medium text-slate-900">{o.orderNumber}{o.customerPoNumber ? <span className="text-slate-500 font-normal"> · PO {o.customerPoNumber}</span> : null}</div>
                  <div className="text-xs text-slate-500">{fmtDate(o.orderDate)} · {o.items.length} item(s)</div>
                </div>
                <div className="text-right">
                  <div className="font-semibold">{fmtMoney(o.totalAmount, o.currency)}</div>
                  <div className="text-xs text-slate-500">{orderLabel(o)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="glass-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Past quotation requests</h2>
          <Link to="/portal/quotation" className="text-xs font-semibold text-emerald-700 hover:underline">New request</Link>
        </div>
        {quotesLoading ? <p className="text-sm text-slate-500">Loading…</p> : quotes.length === 0 ? (
          <p className="text-sm text-slate-500">No quotation requests yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {quotes.slice(0, 10).map((r: any) => (
              <div key={r.id} className="py-2 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-900">{r.requestNumber}</span>
                <span className="text-xs text-slate-500">{fmtDate(r.createdAt)} · {String(r.status).replace(/_/g, ' ')}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
