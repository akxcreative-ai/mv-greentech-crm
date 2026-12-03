import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { apiError, portalApi, type PortalItem } from '../../lib/portalApi';
import { ProductPicker } from './ProductPicker';

type Line = { item: PortalItem | null; description: string; quantity: string };
const emptyLine = (): Line => ({ item: null, description: '', quantity: '' });

export const PortalQuotationPage: React.FC = () => {
  const qc = useQueryClient();
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const { data: past = [] } = useQuery({ queryKey: ['portal-qr'], queryFn: portalApi.quotationRequests });

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    for (const [i, l] of lines.entries()) {
      if (!l.item && !l.description.trim()) return setError(`Line ${i + 1}: pick a product or describe what you need.`);
      if (!(Number(l.quantity) > 0)) return setError(`Line ${i + 1}: enter a quantity.`);
    }
    setLoading(true);
    try {
      const res = await portalApi.createQuotationRequest({
        message,
        items: lines.map((l) => ({ itemId: l.item?.id, description: l.description, quantity: Number(l.quantity) })),
      });
      qc.invalidateQueries({ queryKey: ['portal-qr'] });
      setDone(res.requestNumber);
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
        <h1 className="text-xl font-bold text-slate-900">Request sent</h1>
        <p className="text-sm text-slate-600">Your quotation request <b>{done}</b> has been sent to our sales team. We will get back to you shortly.</p>
        <div className="flex gap-2 justify-center pt-2">
          <Link to="/portal"><Button variant="secondary">Home</Button></Link>
          <Button onClick={() => { setDone(null); setLines([emptyLine()]); setMessage(''); }}>New request</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-5">
        <h1 className="text-xl font-bold text-slate-900">Invite New Quotation</h1>
        <div className="glass-card p-5 space-y-3">
          {lines.map((l, i) => (
            <div key={i} className="grid md:grid-cols-[1.4fr_2fr_6rem_2rem] gap-2 items-start">
              <ProductPicker selected={l.item} onSelect={(item) => setLine(i, { item })} />
              <input className="glass-input" aria-label="Description" placeholder={l.item ? l.item.description : 'Or describe the product you need'} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
              <input className="glass-input" type="number" min="0" step="any" placeholder="Qty" aria-label="Quantity" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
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
          <div className="space-y-1.5 pt-2">
            <label htmlFor="qr-msg" className="block text-xs font-medium text-slate-700">Message / requirements (optional)</label>
            <textarea id="qr-msg" rows={3} className="glass-input" value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
        </div>
        {error && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2" role="alert">{error}</p>}
        <Button type="submit" size="lg" isLoading={loading}>Send request</Button>
      </form>

      {past.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-900">Previous requests</h2>
          {past.map((r: any) => (
            <div key={r.id} className="glass-card p-3 flex justify-between text-sm">
              <span className="font-medium">{r.requestNumber}</span>
              <span className="text-slate-500">{new Date(r.createdAt).toLocaleDateString('en-IN')} · {String(r.status).replace(/_/g, ' ')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
