import React from 'react';
import { Link, NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Home, ShoppingCart, FileText, ClipboardList, UserCircle, ClipboardCheck, LogOut, Loader2 } from 'lucide-react';
import { clearPortalToken, getPortalToken, portalApi } from '../../lib/portalApi';

export const PORTAL_WEBSITE_URL = 'https://mvgreentech.com';

/** Public pages (login / register / reset) share this frame. */
export const PortalPublicFrame: React.FC<{ title: string; subtitle?: string; wide?: boolean; children: React.ReactNode }> = ({ title, subtitle, wide, children }) => (
  <div className="min-h-screen bg-[#F8FAF9] flex flex-col items-center px-4 py-8">
    <a href={PORTAL_WEBSITE_URL} className="flex items-center gap-3 mb-6">
      <img src="/logo.png" alt="MV Greentech" className="h-10 w-10 rounded-lg object-contain" />
      <span className="text-lg font-bold text-emerald-900">MV GREENTECH PVT LTD</span>
    </a>
    <div className={`glass-card w-full p-6 sm:p-8 ${wide ? 'max-w-3xl' : 'max-w-md'}`}>
      <h1 className="text-xl font-bold text-slate-900">{title}</h1>
      {subtitle && <p className="text-sm text-slate-500 mt-1 mb-5">{subtitle}</p>}
      {!subtitle && <div className="mb-5" />}
      {children}
    </div>
    <a href={PORTAL_WEBSITE_URL} className="text-xs text-slate-500 hover:text-emerald-700 mt-5">← Back to mvgreentech.com</a>
  </div>
);

const navCls = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
    isActive ? 'bg-emerald-600 text-white' : 'text-slate-700 hover:bg-emerald-50'
  }`;

/** Logged-in frame; redirects to login when there is no valid portal session. */
export const PortalLayout: React.FC = () => {
  const navigate = useNavigate();
  const hasToken = Boolean(getPortalToken());
  const { data: me, isLoading } = useQuery({ queryKey: ['portal-me'], queryFn: portalApi.me, enabled: hasToken });

  if (!hasToken) return <Navigate to="/portal/login" replace />;
  if (isLoading || !me) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
      </div>
    );
  }

  const logout = () => {
    clearPortalToken();
    navigate('/portal/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#F8FAF9]">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/portal" className="flex items-center gap-2.5">
            <img src="/logo.png" alt="" className="h-8 w-8 object-contain" />
            <span className="font-bold text-emerald-900 hidden sm:inline">MV GREENTECH</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <div className="text-right leading-tight">
              <div className="font-semibold text-slate-900 max-w-[180px] truncate">{me.customer.name}</div>
              <div className="text-xs text-slate-500">{me.customer.customerCode}</div>
            </div>
            <button onClick={logout} className="p-2 rounded-lg hover:bg-slate-100 text-slate-600" title="Log out" aria-label="Log out">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
        <nav className="max-w-6xl mx-auto px-4 pb-2 flex gap-1 overflow-x-auto">
          <NavLink to="/portal" end className={navCls}><Home className="w-4 h-4" />Home</NavLink>
          <NavLink to="/portal/order" className={navCls}><ShoppingCart className="w-4 h-4" />Place Order</NavLink>
          <NavLink to="/portal/orders" className={navCls}><ClipboardList className="w-4 h-4" />My Orders</NavLink>
          <NavLink to="/portal/quotation" className={navCls}><FileText className="w-4 h-4" />Request Quotation</NavLink>
          <NavLink to="/portal/registration" className={navCls}><ClipboardCheck className="w-4 h-4" />Registration Form{!me.profileCompleted && <span className="w-2 h-2 rounded-full bg-amber-500" aria-label="incomplete" />}</NavLink>
          <NavLink to="/portal/profile" className={navCls}><UserCircle className="w-4 h-4" />Profile</NavLink>
        </nav>
      </header>
      <main className="max-w-6xl mx-auto px-4 py-6">
        <Outlet context={me} />
      </main>
    </div>
  );
};
