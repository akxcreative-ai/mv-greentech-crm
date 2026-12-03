import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { settingsApi } from '../../lib/api';
import {
  LayoutDashboard,
  Target,
  Users,
  MapPin,
  Clock,
  Package,
  FileText,
  ShoppingCart,
  TrendingUp,
  BarChart3,
  Bell,
  UserCog,
  Settings,
  ChevronLeft,
  ChevronRight,
  Shield,
  Globe,
  ShieldCheck,
  Navigation,
  GraduationCap,
  Boxes,
  Factory,
  ClipboardCheck,
  Truck,
  Warehouse,
  FileSpreadsheet,
  IndianRupee,
  Receipt,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '../../contexts/AuthContext';
import { Badge } from '../ui/Badge';

interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavSection {
  title?: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({ isCollapsed, onToggleCollapse }) => {
  const { user } = useAuth();

  const { data: settingsData } = useQuery({
    queryKey: ['settings-all'],
    queryFn: () => settingsApi.getAll(),
    staleTime: 30000,
  });

  const [companyName, setCompanyName] = useState<string>(
    () => localStorage.getItem('mv_company_name') || 'MV GREENTECH'
  );

  useEffect(() => {
    const handleUpdated = () => {
      const stored = localStorage.getItem('mv_company_name');
      if (stored) setCompanyName(stored);
    };
    window.addEventListener('company_settings_updated', handleUpdated);
    return () => window.removeEventListener('company_settings_updated', handleUpdated);
  }, []);

  useEffect(() => {
    const profile =
      (settingsData as any)?.settings?.company_profile ||
      (settingsData as any)?.data?.find((s: any) => s.key === 'company_profile')?.value;
    if (profile?.companyName) {
      setCompanyName(profile.companyName);
      localStorage.setItem('mv_company_name', profile.companyName);
    }
  }, [settingsData]);

  const erpFullSection: NavSection = {
    title: 'Supply Chain & ERP',
    items: [
      { label: 'ERP Dashboard', to: '/erp/dashboard', icon: Boxes },
      { label: 'Sales Orders', to: '/orders', icon: ShoppingCart },
      { label: 'Central Inventory', to: '/erp/inventory', icon: Warehouse },
      { label: 'Purchase & Stores', to: '/erp/purchase', icon: Package },
      { label: 'Production & BOM', to: '/erp/production', icon: Factory },
      { label: 'Quality Control', to: '/erp/quality', icon: ClipboardCheck },
      { label: 'Packing & Dispatch', to: '/erp/dispatch', icon: Truck },
      { label: 'ERP Reports', to: '/erp/reports', icon: FileSpreadsheet },
    ],
  };

  const getNavSections = (): NavSection[] => {
    switch (user?.role) {
      case 'ADMINISTRATOR':
        return [
          {
            title: 'Administration & CRM',
            items: [
              { label: 'Admin Console', to: '/admin/dashboard', icon: LayoutDashboard },
              { label: 'Payment Approvals', to: '/accounts', icon: IndianRupee },
              { label: 'Live Field Tracking', to: '/tracking', icon: Navigation },
              { label: 'Training Portal', to: '/training', icon: GraduationCap },
              { label: 'Employee Accounts', to: '/users', icon: UserCog },
              { label: 'Master Data & Forex', to: '/masters', icon: Globe },
              { label: 'Audit & Security Logs', to: '/audit-logs', icon: ShieldCheck },
              { label: 'Item Master', to: '/items', icon: Package },
              { label: 'Company Settings', to: '/settings', icon: Settings },
              { label: 'Notifications', to: '/notifications', icon: Bell },
            ],
          },
          erpFullSection,
        ];
      case 'DIRECTOR':
        return [
          {
            title: 'CRM Module',
            items: [
              { label: 'Executive Dashboard', to: '/director/dashboard', icon: LayoutDashboard },
              { label: 'Payment Approvals', to: '/accounts', icon: IndianRupee },
              { label: 'Live Field Tracking', to: '/tracking', icon: Navigation },
              { label: 'Sales Training & Portal', to: '/training', icon: GraduationCap },
              { label: 'Lead Pipeline', to: '/leads', icon: Target },
              { label: 'Quotations', to: '/quotations', icon: FileText },
              { label: 'Financial Reports', to: '/reports', icon: BarChart3 },
              { label: 'Sales Targets', to: '/targets', icon: TrendingUp },
              { label: 'Client Accounts', to: '/customers', icon: Users },
              { label: 'Customer Visits', to: '/visits', icon: MapPin },
              { label: 'Follow-ups', to: '/follow-ups', icon: Clock },
              { label: 'Item Master', to: '/items', icon: Package },
              { label: 'Audit Logs', to: '/audit-logs', icon: ShieldCheck },
              { label: 'Forex & Currencies', to: '/masters', icon: Globe },
              { label: 'Settings', to: '/settings', icon: Settings },
            ],
          },
          erpFullSection,
        ];
      case 'SALES_HEAD':
        return [
          {
            title: 'CRM Sales Management',
            items: [
              { label: 'Sales Head Desk', to: '/sales-head/dashboard', icon: LayoutDashboard },
              { label: 'Live Field Tracking', to: '/tracking', icon: Navigation },
              { label: 'Sales Training & Portal', to: '/training', icon: GraduationCap },
              { label: 'Team Leads', to: '/leads', icon: Target },
              { label: 'Quotations Review', to: '/quotations', icon: FileText },
              { label: 'Sales Orders', to: '/orders', icon: ShoppingCart },
              { label: 'Team Targets', to: '/targets', icon: TrendingUp },
              { label: 'Team Performance', to: '/reports', icon: BarChart3 },
              { label: 'Customers', to: '/customers', icon: Users },
              { label: 'Client Visits', to: '/visits', icon: MapPin },
              { label: 'Follow-ups', to: '/follow-ups', icon: Clock },
              { label: 'Item Master', to: '/items', icon: Package },
              { label: 'Notifications', to: '/notifications', icon: Bell },
              { label: 'Settings', to: '/settings', icon: Settings },
            ],
          },
        ];
      case 'CUSTOMER_SUPPORT':
        return [
          {
            title: 'CRM Customer Support',
            items: [
              { label: 'Quotations Desk', to: '/quotations', icon: FileText },
              { label: 'Approved Leads', to: '/leads', icon: Target },
              { label: 'Customer Accounts', to: '/customers', icon: Users },
              { label: 'Item Master', to: '/items', icon: Package },
              { label: 'Training Portal', to: '/training', icon: GraduationCap },
              { label: 'Notifications', to: '/notifications', icon: Bell },
              { label: 'Settings', to: '/settings', icon: Settings },
            ],
          },
        ];
      case 'PURCHASE_STORES':
        return [
          {
            title: 'Purchase & Central Store',
            items: [
              { label: 'Supply Chain Desk', to: '/erp/dashboard', icon: Boxes },
              { label: 'Central Inventory', to: '/erp/inventory', icon: Warehouse },
              { label: 'Purchase & Vendors', to: '/erp/purchase', icon: Package },
              { label: 'Sales Orders', to: '/orders', icon: ShoppingCart },
              { label: 'Item Master', to: '/items', icon: Package },
              { label: 'ERP Reports', to: '/erp/reports', icon: FileSpreadsheet },
              { label: 'Notifications', to: '/notifications', icon: Bell },
              { label: 'Settings', to: '/settings', icon: Settings },
            ],
          },
        ];
      case 'PRODUCTION':
        return [
          {
            title: 'Production & BOM',
            items: [
              { label: 'Supply Chain Desk', to: '/erp/dashboard', icon: Boxes },
              { label: 'Production & BOM', to: '/erp/production', icon: Factory },
              { label: 'Central Inventory', to: '/erp/inventory', icon: Warehouse },
              { label: 'Sales Orders', to: '/orders', icon: ShoppingCart },
              { label: 'Item Master', to: '/items', icon: Package },
              { label: 'Notifications', to: '/notifications', icon: Bell },
              { label: 'Settings', to: '/settings', icon: Settings },
            ],
          },
        ];
      case 'QUALITY':
        return [
          {
            title: 'Quality Assurance',
            items: [
              { label: 'Supply Chain Desk', to: '/erp/dashboard', icon: Boxes },
              { label: 'Quality Control', to: '/erp/quality', icon: ClipboardCheck },
              { label: 'Production Queue', to: '/erp/production', icon: Factory },
              { label: 'Notifications', to: '/notifications', icon: Bell },
              { label: 'Settings', to: '/settings', icon: Settings },
            ],
          },
        ];
      case 'DISPATCH':
        return [
          {
            title: 'Packing & Dispatch',
            items: [
              { label: 'Supply Chain Desk', to: '/erp/dashboard', icon: Boxes },
              { label: 'Packing & Dispatch', to: '/erp/dispatch', icon: Truck },
              { label: 'Sales Orders', to: '/orders', icon: ShoppingCart },
              { label: 'Notifications', to: '/notifications', icon: Bell },
              { label: 'Settings', to: '/settings', icon: Settings },
            ],
          },
        ];
      case 'ACCOUNTANT':
        return [
          {
            title: 'Accounts & Payments',
            items: [
              { label: 'Accounts Dashboard', to: '/accounts', icon: IndianRupee },
              { label: 'Payment Requests', to: '/accounts?tab=requests', icon: FileText },
              { label: 'Vendor PO Payables', to: '/accounts?tab=payables', icon: Package },
              { label: 'Customer Receipts', to: '/accounts?tab=receipts', icon: Receipt },
              { label: 'Approval Audit Log', to: '/accounts?tab=audit', icon: ShieldCheck },
              { label: 'Notifications', to: '/notifications', icon: Bell },
              { label: 'Settings', to: '/settings', icon: Settings },
            ],
          },
        ];
      case 'SALESPERSON':
      default:
        return [
          {
            title: 'CRM Sales Desk',
            items: [
              { label: 'My Sales Desk', to: '/salesperson/dashboard', icon: LayoutDashboard },
              { label: 'Sales Training & Docs', to: '/training', icon: GraduationCap },
              { label: 'My Leads', to: '/leads', icon: Target },
              { label: 'Quotations', to: '/quotations', icon: FileText },
              { label: 'Order Status', to: '/orders', icon: ShoppingCart },
              { label: 'My Customers', to: '/customers', icon: Users },
              { label: 'Client Visits', to: '/visits', icon: MapPin },
              { label: 'Follow-ups', to: '/follow-ups', icon: Clock },
              { label: 'Item Master', to: '/items', icon: Package },
              { label: 'My Targets', to: '/targets', icon: TrendingUp },
              { label: 'Notifications', to: '/notifications', icon: Bell },
              { label: 'Settings', to: '/settings', icon: Settings },
            ],
          },
        ];
    }
  };

  const navSections = getNavSections();

  return (
    <aside
      className={clsx(
        'glass-sidebar fixed top-0 left-0 bottom-0 z-40 flex flex-col transition-all duration-300 ease-in-out',
        isCollapsed ? 'w-20' : 'w-64'
      )}
    >
      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-emerald-700/40 shrink-0">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-950/40 border border-emerald-200">
            <img src="/logo.png" alt="MV Greentech Logo" className="w-full h-full object-contain" />
          </div>
          {!isCollapsed && (
            <div className="flex flex-col truncate">
              <span className="font-bold text-white text-sm tracking-wide truncate max-w-[135px]" title={companyName}>
                {companyName}
              </span>
              <span className="text-[10px] text-emerald-300 font-semibold tracking-widest uppercase">
                {user?.role?.replace(/_/g, ' ') || 'CRM Portal'}
              </span>
            </div>
          )}
        </div>

        <button
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg text-emerald-100/60 hover:text-white hover:bg-emerald-800/40 transition-colors"
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Nav List with Separated CRM & Supply Chain Sections */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navSections.map((section, sIdx) => (
          <div key={sIdx} className="space-y-1">
            {section.title && !isCollapsed && (
              <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-emerald-300/80 border-b border-emerald-800/40 mb-1.5">
                {section.title}
              </div>
            )}
            {section.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={isCollapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    clsx(
                      'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 group relative',
                      isActive
                        ? 'bg-emerald-500/25 text-white border-l-4 border-emerald-400 font-semibold shadow-inner shadow-emerald-900/20'
                        : 'text-emerald-100/75 hover:text-white hover:bg-emerald-800/40'
                    )
                  }
                >
                  <Icon className="w-5 h-5 shrink-0 transition-transform group-hover:scale-110" />
                  {!isCollapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>

      {/* User Info Footer */}
      {user && (
        <div className="p-3 border-t border-emerald-700/40 shrink-0 bg-emerald-950/30">
          <div
            className={clsx(
              'flex items-center gap-3 p-2 rounded-xl transition-colors',
              isCollapsed ? 'justify-center' : 'justify-start'
            )}
          >
            <div className="w-9 h-9 rounded-full bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 flex items-center justify-center font-bold text-sm shrink-0">
              {user.firstName ? user.firstName.charAt(0).toUpperCase() : <Shield className="w-4 h-4" />}
            </div>
            {!isCollapsed && (
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-sm font-semibold text-white truncate">
                  {user.firstName} {user.lastName}
                </span>
                <div className="mt-0.5">
                  <Badge status={user.role} size="sm" />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
