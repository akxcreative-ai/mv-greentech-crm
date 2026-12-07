import React, { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Paperclip, Plus, Trash2 } from 'lucide-react';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { apiError, portalApi, type PortalItem, type PortalMe } from '../../lib/portalApi';
import { ProductPicker } from './ProductPicker';

type Line = { item: PortalItem | null; quantity: string; deliveryDate: string; unitPrice: string };
const emptyLine = (): Line => ({ item: null, quantity: '', deliveryDate: '', unitPrice: '' });
const MAX_FILE = 5 * 1024 * 1024;

const fmt = (n: number, cur: string) =>
  `${cur === 'USD' ? '$' : '₹'} ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const PortalOrderPage: React.FC = () => {
  const me = useOutletContext<PortalMe>();
  const qc = useQueryClient();
  const c = me.customer;
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [deliveryTerms, setDeliveryTerms] = useState<'Ex works' | 'Freight Paid'>('Ex works');
  const [poNumber, setPoNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [file, setFile] = useState<{ name: string; type: string; data: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<{ orderNumber: string; total: number } | null>(null);

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const priceOf = (l: Line) => {
    if (l.unitPrice !== '') return Number(l.unitPrice);
    if (me.config.showPrices && l.item?.standardPrice != null && l.item.currency === currency) return l.item.standardPrice;
    return NaN;
  };
  const lineTotal = (l: Line) => (Number(l.quantity) > 0 && !isNaN(priceOf(l)) ? Number(l.quantity) * priceOf(l) : 0);

  const subtotal = useMemo(() => lines.reduce((s, l) => s + lineTotal(l), 0), [lines, currency]); // eslint-disable-line react-hooks/exhaustive-deps
  const gst = (subtotal * me.config.gstRate) / 100;
  const grand = subtotal + gst;

  const onFile = (f: File | undefined) => {
    setError(null);
    if (!f) return setFile(null);
    if (f.size > MAX_FILE) { setError('Attachment must be under 5 MB.'); return; }
    const r = new FileReader();
    r.onload = () => setFile({ name: f.name, type: f.type, data: String(r.result) });
    r.readAsDataURL(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    for (const [i, l] of lines.entries()) {
      if (!l.item) return setError(`Line ${i + 1}: select a product code.`);
      if (!(Number(l.quantity) > 0)) return setError(`Line ${i + 1}: enter a quantity.`);
      if (!l.deliveryDate) return setError(`Line ${i + 1}: choose a delivery date.`);
      if (isNaN(priceOf(l))) return setError(`Line ${i + 1}: enter the price per piece.`);
    }
    setLoading(true);
    try {
      const res = await portalApi.createOrder({
        customerPoNumber: poNumber, currency, deliveryTerms, notes,
        items: lines.map((l) => ({ itemId: l.item!.id, quantity: Number(l.quantity), deliveryDate: l.deliveryDate, unitPrice: priceOf(l) })),
        attachment: file || undefined,
      });
      qc.invalidateQueries({ queryKey: ['portal-orders'] });
      setDone({ orderNumber: res.orderNumber, total: res.total });
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="glass-card p-8 max-w-lg mx-auto text-center space-y-3">
        <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
        <h1 className="text-xl font-bold text-slate-900">Order placed</h1>
        <p className="text-sm text-slate-600">
          Your order <b>{done.orderNumber}</b> ({fmt(done.total, currency)}) has been submitted for approval.
          A confirmation email is on its way.
        </p>
        <div className="flex gap-2 justify-center pt-2">
          <Link to="/portal/orders"><Button variant="secondary">View my orders</Button></Link>
          <Button onClick={() => { setDone(null); setLines([emptyLine()]); setFile(null); setPoNumber(''); setNotes(''); }}>Place another</Button>
        </div>
      </div>
    );
  }

  if (!me.profileCompleted) {
    return (
      <div className="glass-card p-6 max-w-xl mx-auto text-center space-y-3">
        <h1 className="text-lg font-bold text-slate-900">Complete your registration first</h1>
        <p className="text-sm text-slate-600">Please fill in the Customer Registration Form (company, address, GSTIN/PAN) before placing a purchase order.</p>
        <Link to="/portal/registration" className="inline-block rounded-lg bg-emerald-600 text-white text-sm font-semibold px-4 py-2 hover:bg-emerald-700">Open Registration Form</Link>
      </div>
    );
  }

  const billTo = [c.address, c.city, c.district, c.state, c.postalCode, c.country].filter(Boolean).join(', ');

  return (
    <form onSubmit={submit} className="space-y-6">
      <h1 className="text-xl font-bold text-slate-900">Purchase Order</h1>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="glass-card p-5 space-y-1.5 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Customer</div>
          <div className="font-semibold text-slate-900">{c.name}</div>
          <div className="text-slate-600"><span className="text-slate-500">Address: </span>{billTo || '—'}</div>
          <div className="text-slate-600"><span className="text-slate-500">GST No: </span>{c.gstNumber || '—'}</div>
          <div className="text-slate-600"><span className="text-slate-500">PAN No: </span>{c.panNumber || '—'}</div>
        </div>
        <div className="glass-card p-5 space-y-1.5 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill From</div>
          <div className="font-semibold text-slate-900">{me.config.billFrom.name}</div>
          <div className="text-slate-600">{me.config.billFrom.address}</div>
          <div className="text-slate-600"><span className="text-slate-500">GST No. </span>{me.config.billFrom.gstin}</div>
        </div>
      </div>

      <div className="glass-card p-5 grid sm:grid-cols-3 gap-4">
        <Input label="Your PO number (optional)" value={poNumber} onChange={(e) => setPoNumber(e.target.value)} />
        <div className="space-y-1.5">
          <label htmlFor="po-cur" className="block text-xs font-medium text-slate-700">Currency (INR/USD)</label>
          <select id="po-cur" className="glass-input" value={currency} onChange={(e) => setCurrency(e.target.value as 'INR' | 'USD')}>
            <option value="INR">INR</option><option value="USD">USD</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="po-terms" className="block text-xs font-medium text-slate-700">Delivery Terms</label>
          <select id="po-terms" className="glass-input" value={deliveryTerms} onChange={(e) => setDeliveryTerms(e.target.value as 'Ex works' | 'Freight Paid')}>
            <option value="Ex works">Ex works</option><option value="Freight Paid">Freight Paid</option>
          </select>
        </div>
      </div>

      <div className="glass-card p-5 space-y-3">
        <div className="hidden md:grid grid-cols-[2rem_1.4fr_2fr_6rem_9rem_8rem_8rem_2rem] gap-2 text-xs font-semibold text-slate-500 px-1">
          <span>S.no</span><span>Product Code</span><span>Product Description</span><span>Qty.</span><span>Delivery Date</span><span>Price / Piece</span><span className="text-right">Sub Total</span><span />
        </div>
        {lines.map((l, i) => (
          <div key={i} className="grid md:grid-cols-[2rem_1.4fr_2fr_6rem_9rem_8rem_8rem_2rem] gap-2 items-start border-t border-slate-100 pt-3 md:border-0 md:pt-0">
            <span className="text-sm text-slate-500 pt-2.5">{i + 1}</span>
            <ProductPicker selected={l.item} onSelect={(item) => setLine(i, { item })} />
            <div className="text-sm text-slate-700 pt-2 min-h-[2.25rem]">{l.item ? (l.item.productName ? `${l.item.productName} — ${l.item.description}` : l.item.description) : <span className="text-slate-400">Auto fetched from CRM</span>}</div>
            <input className="glass-input" type="number" min="0" step="any" placeholder="Qty" aria-label="Quantity" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
            <input className="glass-input" type="date" min={tomorrow} aria-label="Delivery date" value={l.deliveryDate} onChange={(e) => setLine(i, { deliveryDate: e.target.value })} />
            <input className="glass-input" type="number" min="0" step="any" placeholder={me.config.showPrices && l.item?.standardPrice != null ? String(l.item.standardPrice) : 'Price'} aria-label="Price per piece" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value })} />
            <div className="text-sm font-medium text-slate-900 text-right pt-2">{fmt(lineTotal(l), currency)}</div>
            <button type="button" onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))} disabled={lines.length === 1} className="h-9 w-8 flex items-center justify-center text-slate-400 hover:text-rose-600 disabled:opacity-30" aria-label={`Remove line ${i + 1}`}>
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        {lines.length < 50 && (
          <button type="button" onClick={() => setLines((ls) => [...ls, emptyLine()])} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
            <Plus className="w-3.5 h-3.5" />Add product
          </button>
        )}

        <div className="border-t border-slate-100 pt-3 ml-auto w-full sm:w-72 space-y-1.5 text-sm">
          <div className="flex justify-between"><span className="text-slate-500">Total</span><span>{fmt(subtotal, currency)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500">Freight</span><span className="text-slate-500">{deliveryTerms === 'Freight Paid' ? 'Confirmed on approval' : 'Ex works'}</span></div>
          <div className="flex justify-between"><span className="text-slate-500">GST ({me.config.gstRate}%)</span><span>{fmt(gst, currency)}</span></div>
          <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1.5"><span>Grand Total</span><span>{fmt(grand, currency)}</span></div>
        </div>
      </div>

      <div className="glass-card p-5 grid sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="po-file" className="block text-xs font-medium text-slate-700">Upload Document, If Any</label>
          <label htmlFor="po-file" className="flex items-center gap-2 glass-input cursor-pointer !text-slate-600">
            <Paperclip className="w-4 h-4" />{file ? file.name : 'Choose file (PDF, image, Word, Excel · max 5 MB)'}
          </label>
          <input id="po-file" type="file" className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        <Input label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      {error && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2" role="alert">{error}</p>}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <Button type="submit" size="lg" isLoading={loading}>Place Order</Button>
        <p className="text-xs text-slate-500">You will receive an auto generated email/message regarding order confirmation. Orders are confirmed after review by our team.</p>
      </div>
    </form>
  );
};
