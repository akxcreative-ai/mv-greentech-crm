import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Boxes,
  ShoppingCart,
  AlertTriangle,
  Warehouse,
  Factory,
  Truck,
  CheckCircle2,
  ArrowRight,
  Clock,
  Package,
} from 'lucide-react';
import { erpApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { GlassCard } from '../../components/ui/GlassCard';
import { StatCard } from '../../components/ui/StatCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

export const ErpDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: res, isLoading } = useQuery({
    queryKey: ['erp-dashboard'],
    queryFn: () => erpApi.getDashboard(),
    refetchInterval: 20000,
  });

  const kpis = res?.data?.kpis || {};
  const recentApprovals = res?.data?.recentApprovals || [];
  const recentStockMovements = res?.data?.recentStockMovements || [];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Boxes className="w-6 h-6 text-emerald-700" />
            Supply Chain & ERP Command Center
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Live Operations Monitoring — Central Store, Procurement, Production, Quality & Dispatch ({user?.role?.replace(/_/g, ' ')})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => navigate('/orders')}>
            Sales Orders
          </Button>
          {['DIRECTOR', 'ADMINISTRATOR', 'PURCHASE_STORES'].includes(user?.role || '') && (
            <Button variant="primary" size="sm" onClick={() => navigate('/erp/reports')}>
              ERP Reports
            </Button>
          )}
        </div>
      </div>

      {/* Primary Supply Chain KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Active Sales Orders"
          value={kpis.activeSalesOrders ?? 0}
          icon={<ShoppingCart className="w-5 h-5" />}
          color="emerald"
        />
        <StatCard
          label="Material Shortages"
          value={kpis.materialDeficiencies ?? 0}
          icon={<AlertTriangle className="w-5 h-5" />}
          color="orange"
        />
        <StatCard
          label="Central Store SKUs"
          value={kpis.totalSkus ?? 0}
          icon={<Warehouse className="w-5 h-5" />}
          color="teal"
        />
        <StatCard
          label="Production & QC Active"
          value={kpis.productionActive ?? 0}
          icon={<Factory className="w-5 h-5" />}
          color="purple"
        />
      </div>

      {/* Department Flow Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => navigate('/orders')}
          className="glass-card p-4 cursor-pointer hover:border-emerald-400 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Pending SO Approvals</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{kpis.pendingSoApprovals ?? 0}</p>
          <p className="text-xs text-emerald-700 mt-1 flex items-center gap-1 font-medium">
            Review Orders <ArrowRight className="w-3 h-3" />
          </p>
        </div>

        <div
          onClick={() => navigate('/erp/purchase')}
          className="glass-card p-4 cursor-pointer hover:border-emerald-400 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Active Purchase Orders</span>
            <Package className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{kpis.activePurchaseOrders ?? 0}</p>
          <p className="text-xs text-emerald-700 mt-1 flex items-center gap-1 font-medium">
            Open Purchase & GRN <ArrowRight className="w-3 h-3" />
          </p>
        </div>

        <div
          onClick={() => navigate('/erp/quality')}
          className="glass-card p-4 cursor-pointer hover:border-emerald-400 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Ready For Dispatch</span>
            <Truck className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{kpis.readyForDispatch ?? 0}</p>
          <p className="text-xs text-emerald-700 mt-1 flex items-center gap-1 font-medium">
            Open Dispatch <ArrowRight className="w-3 h-3" />
          </p>
        </div>

        <div
          onClick={() => navigate('/erp/dispatch')}
          className="glass-card p-4 cursor-pointer hover:border-emerald-400 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Delivered & Completed</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{kpis.deliveredOrders ?? 0}</p>
          <p className="text-xs text-slate-500 mt-1">
            Available Stock: {Number(kpis.totalAvailableStock || 0).toLocaleString()} units
          </p>
        </div>
      </div>

      {/* Activity Grids */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GlassCard title="Recent Director & Workflow Approvals">
          {recentApprovals.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No approval history recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {recentApprovals.map((log: any) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {log.entityType} {log.entityNumber || ''}
                      </span>
                      <Badge status={log.action} size="sm" />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      By {log.actedBy ? `${log.actedBy.firstName} ${log.actedBy.lastName}` : 'System'}
                      {log.remarks ? ` — ${log.remarks}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {new Date(log.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard title="Recent Central Store Stock Movements">
          {recentStockMovements.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No stock movements recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {recentStockMovements.map((tx: any) => (
                <div
                  key={tx.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-emerald-700">{tx.item?.itemCode}</span>
                      <Badge status={tx.type} size="sm" />
                    </div>
                    <p className="text-xs text-slate-600 truncate mt-0.5">{tx.remarks || tx.item?.description}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-bold ${
                        Number(tx.quantity) >= 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {Number(tx.quantity) >= 0 ? `+${tx.quantity}` : tx.quantity}
                    </span>
                    <p className="text-[10px] text-slate-400">Bal: {tx.balanceAfter}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
};
