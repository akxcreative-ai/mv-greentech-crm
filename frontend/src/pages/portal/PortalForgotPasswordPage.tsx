import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { apiError, portalApi } from '../../lib/portalApi';
import { PortalPublicFrame } from './PortalLayout';

/** Request a reset link (no token in URL) or set a new password (token in URL). */
export const PortalForgotPasswordPage: React.FC = () => {
  const [params] = useSearchParams();
  const token = params.get('token');
  const navigate = useNavigate();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const requestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await portalApi.forgot(loginId.trim());
      setMsg(res.message);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  const setNew = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setLoading(true);
    try {
      await portalApi.reset(token!, password);
      setMsg('Password updated. Redirecting to login…');
      setTimeout(() => navigate('/portal/login', { replace: true }), 1500);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <PortalPublicFrame title={token ? 'Set a new password' : 'Password reset request'} subtitle={token ? undefined : 'Enter your user ID. We will email a reset link to your registered email.'}>
      <form onSubmit={token ? setNew : requestLink} className="space-y-4">
        {token ? (
          <>
            <Input label="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" />
            <Input label="Confirm new password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
          </>
        ) : (
          <Input label="Customer User ID" placeholder="Registered email or customer code" value={loginId} onChange={(e) => setLoginId(e.target.value)} required />
        )}
        {error && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2" role="alert">{error}</p>}
        {msg && <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2">{msg}</p>}
        <Button type="submit" isLoading={loading} disabled={Boolean(msg)} className="w-full">{token ? 'Update password' : 'Send reset link'}</Button>
        <div className="text-center"><Link to="/portal/login" className="text-xs font-medium text-emerald-700 hover:underline">Back to login</Link></div>
      </form>
    </PortalPublicFrame>
  );
};
