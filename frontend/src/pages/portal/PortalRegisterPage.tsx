import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Mail, Phone, User } from 'lucide-react';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { apiError, portalApi, setPortalToken } from '../../lib/portalApi';
import { PortalPublicFrame } from './PortalLayout';

/** Step 1: quick sign-up. Company details are collected after login in the Customer Registration Form. */
export const PortalRegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setLoading(true);
    try {
      const res = await portalApi.register({ firstName, lastName, email, phone, password });
      setPortalToken(res.data.token);
      navigate('/portal/registration', { replace: true });
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <PortalPublicFrame title="Create your account" subtitle="Sign up in a minute. You will fill in your company details after logging in.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Input label="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} leftIcon={<User className="w-4 h-4" />} required autoComplete="given-name" />
          <Input label="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} required autoComplete="family-name" />
        </div>
        <Input label="Email (your login ID)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} leftIcon={<Mail className="w-4 h-4" />} required autoComplete="email" />
        <Input label="Phone number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} leftIcon={<Phone className="w-4 h-4" />} required autoComplete="tel" />
        <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} leftIcon={<Lock className="w-4 h-4" />} required autoComplete="new-password" minLength={8} />
        <Input label="Confirm password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} leftIcon={<Lock className="w-4 h-4" />} required autoComplete="new-password" />
        {error && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2" role="alert">{error}</p>}
        <Button type="submit" isLoading={loading} className="w-full">Create account</Button>
        <p className="text-center text-xs text-slate-500">Already registered? <Link to="/portal/login" className="font-semibold text-emerald-700 hover:underline">Login</Link></p>
      </form>
    </PortalPublicFrame>
  );
};
