import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, ProtectedRoute } from './contexts/AuthContext';

// Layout
import { AppLayout } from './components/layout/AppLayout';
import { DashboardRedirect } from './components/layout/DashboardRedirect';

// Pages
import { LoginPage } from './pages/LoginPage';
import { AccessDeniedPage } from './pages/AccessDeniedPage';
import { AdminDashboardPage } from './pages/dashboards/AdminDashboardPage';
import { DirectorDashboardPage } from './pages/dashboards/DirectorDashboardPage';
import { SalesHeadDashboardPage } from './pages/dashboards/SalesHeadDashboardPage';
import { SalespersonDashboardPage } from './pages/dashboards/SalespersonDashboardPage';
import { LeadsPage } from './pages/LeadsPage';
import { LeadDetailPage } from './pages/LeadDetailPage';
import { CustomersPage } from './pages/CustomersPage';
import { CustomerDetailPage } from './pages/CustomerDetailPage';
import { FollowUpsPage } from './pages/FollowUpsPage';
import { CustomerVisitsPage } from './pages/CustomerVisitsPage';
import { ItemMasterPage } from './pages/ItemMasterPage';
import { QuotationsPage } from './pages/QuotationsPage';
import { CreateQuotationPage } from './pages/CreateQuotationPage';
import { QuotationDetailPage } from './pages/QuotationDetailPage';
import { OrdersPage } from './pages/OrdersPage';
import { SalesTargetsPage } from './pages/SalesTargetsPage';
import { ReportsPage } from './pages/ReportsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { UserManagementPage } from './pages/UserManagementPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { MastersPage } from './pages/MastersPage';
import { LiveTrackingPage } from './pages/LiveTrackingPage';
import { TrainingMaterialsPage } from './pages/TrainingMaterialsPage';
import { ErpDashboardPage } from './pages/erp/ErpDashboardPage';
import { InventoryPage } from './pages/erp/InventoryPage';
import { PurchaseStoresPage } from './pages/erp/PurchaseStoresPage';
import { ProductionPage } from './pages/erp/ProductionPage';
import { QualityControlPage } from './pages/erp/QualityControlPage';
import { DispatchPage } from './pages/erp/DispatchPage';
import { ErpReportsPage } from './pages/erp/ErpReportsPage';
import { AccountsPaymentsPage } from './pages/AccountsPaymentsPage';
import { portalRoutes, PORTAL_ONLY, PortalOnlyFallback } from './pages/portal/portalRoutes';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 60 * 1000,
    },
  },
});

export function App() {
  // crm.mvgreentech.com: customer portal only. No staff auth provider, no staff routes.
  if (PORTAL_ONLY) {
    return (
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            {portalRoutes}
            <Route path="*" element={<PortalOnlyFallback />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Auth & Access Denied Routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/unauthorized" element={<AccessDeniedPage />} />

            {/* Customer portal (also reachable here for local development) */}
            {portalRoutes}

            {/* Protected CRM App Layout */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              {/* Intelligent Role-Based Redirection */}
              <Route index element={<DashboardRedirect />} />
              <Route path="dashboard" element={<DashboardRedirect />} />

              {/* 4 Dedicated Role-Specific Dashboards */}
              <Route
                path="admin/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['ADMINISTRATOR']}>
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="director/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR']}>
                    <DirectorDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="sales-head/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['SALES_HEAD']}>
                    <SalesHeadDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="salesperson/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['SALESPERSON']}>
                    <SalespersonDashboardPage />
                  </ProtectedRoute>
                }
              />

              {/* Core Business Modules */}
              <Route path="leads" element={<LeadsPage />} />
              <Route path="leads/:id" element={<LeadDetailPage />} />
              <Route path="customers" element={<CustomersPage />} />
              <Route path="customers/:id" element={<CustomerDetailPage />} />
              <Route path="visits" element={<CustomerVisitsPage />} />
              <Route path="follow-ups" element={<FollowUpsPage />} />
              <Route path="items" element={<ItemMasterPage />} />
              <Route path="quotations" element={<QuotationsPage />} />
              <Route path="quotations/create" element={<CreateQuotationPage />} />
              <Route path="quotations/:id" element={<QuotationDetailPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="training" element={<TrainingMaterialsPage />} />

              {/* Supply Chain & ERP Module Routes (Strict Least-Privilege Access) */}
              <Route
                path="erp/dashboard"
                element={
                  <ProtectedRoute
                    allowedRoles={['DIRECTOR', 'ADMINISTRATOR', 'PURCHASE_STORES', 'PRODUCTION', 'QUALITY', 'DISPATCH']}
                  >
                    <ErpDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="erp/inventory"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR', 'ADMINISTRATOR', 'PURCHASE_STORES', 'PRODUCTION', 'QUALITY', 'DISPATCH']}>
                    <InventoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="erp/purchase"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR', 'ADMINISTRATOR', 'PURCHASE_STORES']}>
                    <PurchaseStoresPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="erp/production"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR', 'ADMINISTRATOR', 'PRODUCTION', 'QUALITY', 'PURCHASE_STORES']}>
                    <ProductionPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="erp/quality"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR', 'ADMINISTRATOR', 'QUALITY', 'PRODUCTION', 'DISPATCH']}>
                    <QualityControlPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="erp/dispatch"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR', 'ADMINISTRATOR', 'DISPATCH', 'QUALITY']}>
                    <DispatchPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="erp/reports"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR', 'ADMINISTRATOR', 'PURCHASE_STORES']}>
                    <ErpReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="accounts"
                element={
                  <ProtectedRoute allowedRoles={['ACCOUNTANT', 'DIRECTOR', 'ADMINISTRATOR']}>
                    <AccountsPaymentsPage />
                  </ProtectedRoute>
                }
              />
              <Route path="targets" element={<SalesTargetsPage />} />
              <Route
                path="reports"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR', 'SALES_HEAD', 'ADMINISTRATOR']}>
                    <ReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="tracking"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR', 'SALES_HEAD', 'ADMINISTRATOR']}>
                    <LiveTrackingPage />
                  </ProtectedRoute>
                }
              />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route
                path="users"
                element={
                  <ProtectedRoute allowedRoles={['ADMINISTRATOR']}>
                    <UserManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="masters"
                element={
                  <ProtectedRoute allowedRoles={['ADMINISTRATOR', 'DIRECTOR']}>
                    <MastersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="audit-logs"
                element={
                  <ProtectedRoute allowedRoles={['DIRECTOR', 'ADMINISTRATOR']}>
                    <AuditLogsPage />
                  </ProtectedRoute>
                }
              />
              <Route path="settings" element={<SettingsPage />} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<DashboardRedirect />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
