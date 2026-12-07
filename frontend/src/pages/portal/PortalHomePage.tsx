import React from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ShoppingCart, FileText, ClipboardList } from 'lucide-react';
import type { PortalMe } from '../../lib/portalApi';
import { InstallAppButton } from './InstallAppButton';

const tile = 'glass-card glass-card-hover p-5 flex flex-col gap-2 text-left';

export const PortalHomePage: React.FC = () => {
  const me = useOutletContext<PortalMe>();
  const primary = me.customer.contacts.find((c) => c.isPrimary) || me.customer.contacts[0];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Welcome{primary ? `, ${primary.name}` : ''}</h1>
        <p className="text-sm text-slate-500">{me.customer.name} · Customer code {me.customer.customerCode}</p>
      </div>
      {!me.profileCompleted && (
        <Link to="/portal/registration" className="block rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
          <strong>Complete your Customer Registration Form</strong> — add your company, address, GSTIN/PAN details to start placing purchase orders.
        </Link>
      )}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link to="/portal/order" className={tile}>
          <ShoppingCart className="w-6 h-6 text-emerald-600" />
          <span className="font-semibold text-slate-900">Online Purchase Order</span>
          <span className="text-xs text-slate-500">Select products and place your PO.</span>
        </Link>
        <Link to="/portal/orders" className={tile}>
          <ClipboardList className="w-6 h-6 text-emerald-600" />
          <span className="font-semibold text-slate-900">My Orders</span>
          <span className="text-xs text-slate-500">Track approval and status of your orders.</span>
        </Link>
        <Link to="/portal/quotation" className={tile}>
          <FileText className="w-6 h-6 text-emerald-600" />
          <span className="font-semibold text-slate-900">Invite New Quotation</span>
          <span className="text-xs text-slate-500">Ask our team to quote for your requirement.</span>
        </Link>
        <div className={tile}>
          <InstallAppButton className="inline-flex items-center gap-2 font-semibold text-slate-900 [&>svg]:w-6 [&>svg]:h-6 [&>svg]:text-emerald-600" />
          <span className="text-xs text-slate-500">Add this portal to your phone's home screen.</span>
        </div>
      </div>
    </div>
  );
};
