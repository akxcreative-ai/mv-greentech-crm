import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Lock, User, UserPlus, ShoppingCart, FileText } from 'lucide-react';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { apiError, getPortalToken, portalApi, setPortalToken } from '../../lib/portalApi';
import { PortalPublicFrame } from './PortalLayout';
import { InstallAppButton } from './InstallAppButton';

const linkCls = 'flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-500 hover:bg-emerald-50 text-sm font-medium text-slate-800 transition-colors w-full';

export const PortalLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (getPortalToken()) return <Navigate to="/portal" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await portalApi.login({ loginId: loginId.trim(), password });
      setPortalToken(res.data.token);
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <PortalPublicFrame title="Customer Login" subtitle="Sign in to place orders and request quotations.">
      <form onSubmit={submit} className="space-y-4">
        <Input label="Customer User ID" placeholder="Registered email or customer code" value={loginId} onChange={(e) => setLoginId(e.target.value)} leftIcon={<User className="w-4 h-4" />} required autoComplete="username" />
        <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} leftIcon={<Lock className="w-4 h-4" />} required autoComplete="current-password" />
        {error && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2" role="alert">{error}</p>}
        <Button type="submit" isLoading={loading} className="w-full">Login</Button>
        <div className="text-right">
          <Link to="/portal/forgot-password" className="text-xs font-medium text-emerald-700 hover:underline">Password reset request</Link>
        </div>
      </form>

      <div className="mt-6 pt-5 border-t border-slate-100 space-y-2.5">
        <Link to="/portal/register" className={linkCls}><UserPlus className="w-4 h-4 text-emerald-600" />Customer Registration Form</Link>
        <Link to="/portal/order" className={linkCls}><ShoppingCart className="w-4 h-4 text-emerald-600" />Online Purchase Order Placement</Link>
        <Link to="/portal/quotation" className={linkCls}><FileText className="w-4 h-4 text-emerald-600" />Invite New Quotation</Link>
        <InstallAppButton className={linkCls + ' [&>svg]:text-emerald-600'} />
      </div>
    </PortalPublicFrame>
  );
};
