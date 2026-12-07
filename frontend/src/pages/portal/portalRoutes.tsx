import React from 'react';
import { Route, Navigate } from 'react-router-dom';
import { PortalLayout } from './PortalLayout';
import { PortalLoginPage } from './PortalLoginPage';
import { PortalRegisterPage } from './PortalRegisterPage';
import { PortalForgotPasswordPage } from './PortalForgotPasswordPage';
import { PortalHomePage } from './PortalHomePage';
import { PortalOrderPage } from './PortalOrderPage';
import { PortalOrdersPage } from './PortalOrdersPage';
import { PortalQuotationPage } from './PortalQuotationPage';
import { PortalProfilePage } from './PortalProfilePage';
import { PortalRegistrationFormPage } from './PortalRegistrationFormPage';

/** Subdomain labels that serve the customer portal only (e.g. customer-crm.mvgreentechcrm.in, crm.mvgreentech.com). */
const PORTAL_HOST_LABELS = ['crm', 'customer-crm', 'portal', 'customer'];

/** True on a portal subdomain (or when VITE_PORTAL_ONLY=true): only the customer portal is served. */
export const PORTAL_ONLY =
  import.meta.env.VITE_PORTAL_ONLY === 'true' ||
  PORTAL_HOST_LABELS.includes(window.location.hostname.split('.')[0]);

/** Returned as an array of keyed <Route>s so it can be dropped inside any <Routes>. */
export const portalRoutes = [
  <Route key="pl" path="/portal/login" element={<PortalLoginPage />} />,
  <Route key="pr" path="/portal/register" element={<PortalRegisterPage />} />,
  <Route key="pf" path="/portal/forgot-password" element={<PortalForgotPasswordPage />} />,
  <Route key="prs" path="/portal/reset-password" element={<PortalForgotPasswordPage />} />,
  <Route key="pp" path="/portal" element={<PortalLayout />}>
    <Route index element={<PortalHomePage />} />
    <Route path="order" element={<PortalOrderPage />} />
    <Route path="orders" element={<PortalOrdersPage />} />
    <Route path="quotation" element={<PortalQuotationPage />} />
    <Route path="profile" element={<PortalProfilePage />} />
    <Route path="registration" element={<PortalRegistrationFormPage />} />
  </Route>,
];

export const PortalOnlyFallback = () => <Navigate to="/portal" replace />;
