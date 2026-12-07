import React, { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { apiError, portalApi, type PortalMe } from '../../lib/portalApi';

type Contact = { name: string; designation: string; mobile: string; email: string };
const emptyContact = (): Contact => ({ name: '', designation: '', mobile: '', email: '' });

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const fyLabel = (startYear: number) => `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;

export const PortalRegistrationFormPage: React.FC = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useOutletContext<PortalMe>();
  const c0 = me.customer;
  const done = Boolean(me.profileCompleted);
  const today = new Date();
  // Indian financial year: Apr–Mar. The last two *completed* years are the useful ones.
  const fyStart = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;

  const [name, setName] = useState(done ? c0.name ?? '' : '');
  const [contacts, setContacts] = useState<Contact[]>(
    c0.contacts?.length
      ? c0.contacts.map((c) => ({ name: c.name ?? '', designation: c.designation ?? '', mobile: c.mobile ?? '', email: c.email ?? '' }))
      : [{ ...emptyContact(), email: me.loginId ?? '' }]
  );
  const [billingAddress, setBillingAddress] = useState(c0.address ?? '');
  const [city, setCity] = useState(c0.city ?? '');
  const [district, setDistrict] = useState(c0.district ?? '');
  const [state, setState] = useState(c0.state ?? '');
  const [country, setCountry] = useState(c0.country || 'India');
  const [postalCode, setPostalCode] = useState(c0.postalCode ?? '');
  const [gstin, setGstin] = useState(c0.gstNumber ?? '');
  const [pan, setPan] = useState(c0.panNumber ?? '');
  const [turnovers, setTurnovers] = useState(
    c0.turnovers?.length
      ? c0.turnovers.map((t) => ({ year: t.year, amount: String(Number(t.amount)), currency: t.currency }))
      : [
          { year: fyLabel(fyStart - 2), amount: '', currency: 'INR' },
          { year: fyLabel(fyStart - 1), amount: '', currency: 'INR' },
        ]
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const india = country.trim().toLowerCase() === 'india';
  const setContact = (i: number, k: keyof Contact, v: string) =>
    setContacts((cs) => cs.map((c, idx) => (idx === i ? { ...c, [k]: v } : c)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const g = gstin.trim().toUpperCase();
    const p = pan.trim().toUpperCase();
    if (india && (!g || !p)) return setError('GSTIN and PAN are required for Indian customers.');
    if (g && !GSTIN_RE.test(g)) return setError('GSTIN format looks incorrect (15 characters, e.g. 06AARCM3315J1ZA).');
    if (p && !PAN_RE.test(p)) return setError('PAN format looks incorrect (e.g. AARCM3315J).');

    setLoading(true);
    try {
      await portalApi.completeRegistration({
        name, contacts, billingAddress, city, district, state, country, postalCode,
        gstin: g, pan: p,
        turnovers: turnovers.filter((t) => t.amount !== '').map((t) => ({ ...t, amount: Number(t.amount) })),
      });
      await qc.invalidateQueries({ queryKey: ['portal-me'] });
      navigate(done ? '/portal/profile' : '/portal', { replace: true });
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass-card p-5 sm:p-8 max-w-3xl mx-auto">
      <h1 className="text-xl font-bold text-slate-900">Customer Registration Form</h1>
      <p className="text-sm text-slate-500 mt-1 mb-5">{done ? 'Review or update your company details.' : 'Complete your company details to start placing purchase orders and requesting quotations.'}</p>
      <form onSubmit={submit} className="space-y-6">
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label="Date" value={today.toLocaleDateString('en-IN')} readOnly disabled />
          <Input label="Name of Customer" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 mb-2">Contact persons</h2>
          <div className="space-y-3">
            {contacts.map((c, i) => (
              <div key={i} className="grid sm:grid-cols-[1fr_1fr_1fr_1.3fr_auto] gap-2 items-end">
                <Input label={i === 0 ? 'Contact Person' : undefined} placeholder="Contact Person" value={c.name} onChange={(e) => setContact(i, 'name', e.target.value)} required aria-label="Contact person" />
                <Input label={i === 0 ? 'Designation' : undefined} placeholder="Designation" value={c.designation} onChange={(e) => setContact(i, 'designation', e.target.value)} aria-label="Designation" />
                <Input label={i === 0 ? 'Contact No.' : undefined} placeholder="Contact No." value={c.mobile} onChange={(e) => setContact(i, 'mobile', e.target.value)} required aria-label="Contact number" />
                <Input label={i === 0 ? 'Email' : undefined} type="email" placeholder="Email" value={i === 0 ? me.loginId ?? c.email : c.email} onChange={(e) => setContact(i, 'email', e.target.value)} required readOnly={i === 0} aria-label="Email" />
                <button type="button" onClick={() => setContacts((cs) => cs.filter((_, idx) => idx !== i))} disabled={contacts.length === 1 || i === 0} className="h-10 w-10 flex items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30" aria-label="Remove contact">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-2">The first contact is you; this email is your login User ID and cannot be changed here.</p>
          {contacts.length < 10 && (
            <button type="button" onClick={() => setContacts((cs) => [...cs, emptyContact()])} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
              <Plus className="w-3.5 h-3.5" />Add another contact
            </button>
          )}
        </section>

        <section className="space-y-4">
          <Input label="Billing Address" value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} required />
          <div className="grid sm:grid-cols-3 gap-4">
            <Input label="City" value={city} onChange={(e) => setCity(e.target.value)} required />
            <Input label="District" value={district} onChange={(e) => setDistrict(e.target.value)} required />
            <Input label="State / Province" value={state} onChange={(e) => setState(e.target.value)} required />
            <Input label="Country" value={country} onChange={(e) => setCountry(e.target.value)} required />
            <Input label="PIN / ZIP Code" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} required />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="GSTIN" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} maxLength={15} required={india} helperText={india ? undefined : 'Optional outside India'} />
            <Input label="PAN No" value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} maxLength={10} required={india} />
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 mb-2">Last two year turnovers</h2>
          <div className="space-y-2">
            {turnovers.map((t, i) => (
              <div key={i} className="grid grid-cols-[1fr_1.4fr_1fr] gap-2">
                <Input aria-label="Year" value={t.year} onChange={(e) => setTurnovers((ts) => ts.map((x, idx) => (idx === i ? { ...x, year: e.target.value } : x)))} />
                <Input aria-label="Turnover" type="number" min="0" step="any" placeholder="Turnover" value={t.amount} onChange={(e) => setTurnovers((ts) => ts.map((x, idx) => (idx === i ? { ...x, amount: e.target.value } : x)))} />
                <select aria-label="Currency" className="glass-input" value={t.currency} onChange={(e) => setTurnovers((ts) => ts.map((x, idx) => (idx === i ? { ...x, currency: e.target.value } : x)))}>
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            ))}
          </div>
        </section>

        {error && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2" role="alert">{error}</p>}
        <Button type="submit" isLoading={loading} className="w-full">{done ? 'Save changes' : 'Submit registration'}</Button>
      </form>
    </div>
  );
};
