import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Warehouse, SlidersHorizontal, History, AlertTriangle, Calculator, Plus, Trash2 } from 'lucide-react';
import { erpApi, itemsApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { GlassCard } from '../../components/ui/GlassCard';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { SearchBar } from '../../components/ui/SearchBar';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';

export const InventoryPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canEditStock = ['ADMINISTRATOR', 'DIRECTOR', 'PURCHASE_STORES'].includes(user?.role || '');
  const canEditBom = ['ADMINISTRATOR', 'DIRECTOR', 'PRODUCTION', 'PURCHASE_STORES'].includes(user?.role || '');

  const [tab, setTab] = useState<'store' | 'bom'>('store');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');

  // Adjust stock modal
  const [adjustItem, setAdjustItem] = useState<any | null>(null);
  const [adjustType, setAdjustType] = useState<'OPENING' | 'ADJUSTMENT'>('ADJUSTMENT');
  const [adjustQty, setAdjustQty] = useState('0');
  const [minStock, setMinStock] = useState('0');
  const [adjustRemarks, setAdjustRemarks] = useState('');

  // History modal
  const [historyItem, setHistoryItem] = useState<any | null>(null);

  // BOM form state
  const [finishedItemId, setFinishedItemId] = useState('');
  const [componentItemId, setComponentItemId] = useState('');
  const [requiredQty, setRequiredQty] = useState('1');
  const [wastagePercent, setWastagePercent] = useState('0');
  const [calcQty, setCalcQty] = useState('10');
  const [calcResults, setCalcResults] = useState<any[] | null>(null);

  const { data: invRes, isLoading } = useQuery({
    queryKey: ['erp-inventory', { search, filter }],
    queryFn: () => erpApi.listInventory({ search: search || undefined, filter: filter || undefined }),
  });

  const { data: itemsRes } = useQuery({
    queryKey: ['items-all-for-bom'],
    queryFn: () => itemsApi.list({ limit: 500 }),
  });

  const { data: bomRes } = useQuery({
    queryKey: ['erp-bom', finishedItemId],
    queryFn: () => erpApi.listBom(finishedItemId || undefined),
  });

  const { data: txRes } = useQuery({
    queryKey: ['erp-inv-tx', historyItem?.itemId],
    queryFn: () => erpApi.getInventoryTransactions(historyItem.itemId),
    enabled: Boolean(historyItem?.itemId),
  });

  const adjustMutation = useMutation({
    mutationFn: (payload: any) => erpApi.adjustStock(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['erp-dashboard'] });
      setAdjustItem(null);
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to adjust stock'),
  });

  const saveBomMutation = useMutation({
    mutationFn: (payload: any) => erpApi.saveBomLine(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-bom'] });
      setComponentItemId('');
      setRequiredQty('1');
      setWastagePercent('0');
    },
    onError: (err: any) => alert(err.response?.data?.error || 'Failed to save BOM component'),
  });

  const deleteBomMutation = useMutation({
    mutationFn: (id: string) => erpApi.deleteBomLine(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['erp-bom'] }),
  });

  const handleCalculateBom = async () => {
    if (!finishedItemId) {
      alert('Please select a Finished Product first.');
      return;
    }
    try {
      const res = await erpApi.calculateBom(finishedItemId, Number(calcQty) || 1);
      setCalcResults(res.data || []);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Calculation failed');
    }
  };

  const inventoryRows = invRes?.data || [];
  const allItems = itemsRes?.data || [];
  const bomRows = bomRes?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Warehouse className="w-6 h-6 text-emerald-700" />
            Central Store Inventory & BOM
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Single Central Store Ledger: Available = Physical Stock - Reserved - Quarantined
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={tab === 'store' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setTab('store')}
          >
            Central Store Stock
          </Button>
          <Button
            variant={tab === 'bom' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setTab('bom')}
          >
            Bill of Materials (BOM)
          </Button>
        </div>
      </div>

      {tab === 'store' && (
        <>
          <GlassCard padding={false} className="p-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <SearchBar
                placeholder="Search part code, product name, category..."
                value={search}
                onSearch={setSearch}
              />
              <Select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">All Stock Items</option>
                <option value="low_stock">Low Stock / Below Min Level</option>
                <option value="reserved">Items with Active Reservations</option>
                <option value="quarantined">Items with Rejected / Quarantined Stock</option>
              </Select>
              <div className="flex items-center justify-end text-xs text-slate-500 font-medium">
                Total SKUs Displayed: <strong className="ml-1 text-slate-900">{inventoryRows.length}</strong>
              </div>
            </div>
          </GlassCard>

          <GlassCard padding={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-600">
                    <th className="p-3.5">Part Code & Description</th>
                    <th className="p-3.5 text-right">Opening</th>
                    <th className="p-3.5 text-right">Received</th>
                    <th className="p-3.5 text-right">Issued</th>
                    <th className="p-3.5 text-right">Reserved</th>
                    <th className="p-3.5 text-right">Quarantined</th>
                    <th className="p-3.5 text-right">Physical</th>
                    <th className="p-3.5 text-right">Available</th>
                    <th className="p-3.5 text-right">Min Level</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {isLoading ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-400">
                        Loading central store inventory...
                      </td>
                    </tr>
                  ) : inventoryRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-400">
                        No inventory records found. Add items in Item Master first.
                      </td>
                    </tr>
                  ) : (
                    inventoryRows.map((row: any) => {
                      const avail = Number(row.availableStock);
                      const minLvl = Number(row.minStockLevel);
                      const isLow = minLvl > 0 && avail <= minLvl;
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="p-3.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-emerald-700">{row.item?.itemCode}</span>
                              {row.item?.hasBom && <Badge variant="info" size="sm">BOM</Badge>}
                              {isLow && (
                                <span title="Below minimum stock level" className="text-amber-600">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </div>
                            <p className="text-slate-600 mt-0.5 truncate max-w-[260px]">{row.item?.description}</p>
                          </td>
                          <td className="p-3.5 text-right text-slate-600">{Number(row.openingStock)}</td>
                          <td className="p-3.5 text-right text-emerald-700 font-medium">{Number(row.receivedQty)}</td>
                          <td className="p-3.5 text-right text-slate-700">{Number(row.issuedQty)}</td>
                          <td className="p-3.5 text-right text-amber-700 font-semibold">{Number(row.reservedQty)}</td>
                          <td className="p-3.5 text-right text-rose-600 font-semibold">{Number(row.quarantinedQty)}</td>
                          <td className="p-3.5 text-right font-semibold text-slate-800">{Number(row.physicalStock)}</td>
                          <td className="p-3.5 text-right">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                isLow ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'
                              }`}
                            >
                              {avail} {row.unit}
                            </span>
                          </td>
                          <td className="p-3.5 text-right text-slate-500">{minLvl}</td>
                          <td className="p-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => setHistoryItem(row)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                title="View Stock Ledger & Reservations"
                              >
                                <History className="w-3.5 h-3.5" />
                              </button>
                              {canEditStock && (
                                <button
                                  onClick={() => {
                                    setAdjustItem(row);
                                    setAdjustType('ADJUSTMENT');
                                    setAdjustQty('0');
                                    setMinStock(String(row.minStockLevel || 0));
                                    setAdjustRemarks('');
                                  }}
                                  className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 cursor-pointer"
                                  title="Adjust Stock / Set Opening & Min Level"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </GlassCard>
        </>
      )}

      {tab === 'bom' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <GlassCard title="Configure Product BOM" className="lg:col-span-1">
              <div className="space-y-4">
                <Select
                  label="Finished Product (Part Code)"
                  value={finishedItemId}
                  onChange={(e) => {
                    setFinishedItemId(e.target.value);
                    setCalcResults(null);
                  }}
                >
                  <option value="">-- Select Finished Product --</option>
                  {allItems.map((it: any) => (
                    <option key={it.id} value={it.id}>
                      {it.itemCode} — {it.description}
                    </option>
                  ))}
                </Select>

                {canEditBom && (
                  <>
                    <Select
                      label="Raw Material / Component"
                      value={componentItemId}
                      onChange={(e) => setComponentItemId(e.target.value)}
                    >
                      <option value="">-- Select Component --</option>
                      {allItems
                        .filter((it: any) => it.id !== finishedItemId)
                        .map((it: any) => (
                          <option key={it.id} value={it.id}>
                            {it.itemCode} — {it.description}
                          </option>
                        ))}
                    </Select>

                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="Qty Per Unit"
                        type="number"
                        value={requiredQty}
                        onChange={(e) => setRequiredQty(e.target.value)}
                      />
                      <Input
                        label="Wastage %"
                        type="number"
                        value={wastagePercent}
                        onChange={(e) => setWastagePercent(e.target.value)}
                      />
                    </div>

                    <Button
                      variant="primary"
                      className="w-full"
                      leftIcon={<Plus className="w-4 h-4" />}
                      isLoading={saveBomMutation.isPending}
                      onClick={() => {
                        if (!finishedItemId || !componentItemId) {
                          alert('Select both Finished Product and Component.');
                          return;
                        }
                        const comp = allItems.find((i: any) => i.id === componentItemId);
                        saveBomMutation.mutate({
                          finishedItemId,
                          componentItemId,
                          requiredQty: Number(requiredQty) || 1,
                          unit: comp?.unit || 'PCS',
                          wastagePercent: Number(wastagePercent) || 0,
                        });
                      }}
                    >
                      Add Component to BOM
                    </Button>
                  </>
                )}

                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <h4 className="text-xs font-bold uppercase text-emerald-800 flex items-center gap-1.5">
                    <Calculator className="w-4 h-4" />
                    BOM Requirement Calculator
                  </h4>
                  <div className="flex gap-2 items-end">
                    <Input
                      label="Production Qty"
                      type="number"
                      value={calcQty}
                      onChange={(e) => setCalcQty(e.target.value)}
                    />
                    <Button variant="secondary" size="sm" onClick={handleCalculateBom}>
                      Calculate
                    </Button>
                  </div>

                  {calcResults && (
                    <div className="space-y-1.5 pt-2">
                      {calcResults.length === 0 ? (
                        <p className="text-xs text-slate-500">No BOM components defined for this product.</p>
                      ) : (
                        calcResults.map((c: any) => (
                          <div
                            key={c.componentItemId}
                            className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs flex justify-between"
                          >
                            <div>
                              <span className="font-mono font-bold text-slate-800">{c.partCode}</span>
                              <p className="text-[11px] text-slate-500">
                                Req: {c.totalRequired} {c.unit} | Avail: {c.availableStock}
                              </p>
                            </div>
                            <span className={c.deficiencyQty > 0 ? 'text-rose-600 font-bold' : 'text-emerald-700 font-bold'}>
                              {c.deficiencyQty > 0 ? `Short: ${c.deficiencyQty}` : 'Ready'}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </GlassCard>

            <GlassCard title="Defined Bill of Materials (BOM)" className="lg:col-span-2">
              {bomRows.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No BOM lines defined yet. Select a finished product on the left to build its raw material BOM.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-600 uppercase">
                        <th className="p-2.5">Finished Product</th>
                        <th className="p-2.5">Raw Material</th>
                        <th className="p-2.5 text-right">Qty / Unit</th>
                        <th className="p-2.5 text-right">Wastage %</th>
                        <th className="p-2.5 text-right">Store Avail</th>
                        {canEditBom && <th className="p-2.5 text-right">Remove</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bomRows.map((b: any) => (
                        <tr key={b.id}>
                          <td className="p-2.5">
                            <span className="font-mono font-bold text-slate-800">{b.finishedItem?.itemCode}</span>
                            <p className="text-[11px] text-slate-500">{b.finishedItem?.description}</p>
                          </td>
                          <td className="p-2.5">
                            <span className="font-mono font-semibold text-emerald-700">{b.componentItem?.itemCode}</span>
                            <p className="text-[11px] text-slate-500">{b.componentItem?.description}</p>
                          </td>
                          <td className="p-2.5 text-right font-semibold">
                            {Number(b.requiredQty)} {b.unit}
                          </td>
                          <td className="p-2.5 text-right">{Number(b.wastagePercent)}%</td>
                          <td className="p-2.5 text-right font-bold text-slate-700">
                            {Number(b.componentItem?.inventory?.availableStock ?? 0)}
                          </td>
                          {canEditBom && (
                            <td className="p-2.5 text-right">
                              <button
                                onClick={() => deleteBomMutation.mutate(b.id)}
                                className="p-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </GlassCard>
          </div>
        </div>
      )}

      {/* Adjust Stock Modal */}
      <Modal
        isOpen={Boolean(adjustItem)}
        onClose={() => setAdjustItem(null)}
        title={`Adjust Stock: ${adjustItem?.item?.itemCode || ''}`}
        subtitle={adjustItem?.item?.description}
      >
        <div className="space-y-4">
          <Select label="Transaction Type" value={adjustType} onChange={(e) => setAdjustType(e.target.value as any)}>
            <option value="ADJUSTMENT">Stock Adjustment (+/- Quantity)</option>
            <option value="OPENING">Set Opening Stock Baseline</option>
          </Select>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label={adjustType === 'OPENING' ? 'Opening Stock Qty' : 'Quantity (+/-)'}
              type="number"
              value={adjustQty}
              onChange={(e) => setAdjustQty(e.target.value)}
            />
            <Input
              label="Minimum Stock Alert Level"
              type="number"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
            />
          </div>

          <Input
            label="Remarks / Reason"
            placeholder="e.g. Initial store audit count"
            value={adjustRemarks}
            onChange={(e) => setAdjustRemarks(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => setAdjustItem(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={adjustMutation.isPending}
              onClick={() =>
                adjustMutation.mutate({
                  itemId: adjustItem.itemId,
                  type: adjustType,
                  quantity: Number(adjustQty) || 0,
                  minStockLevel: Number(minStock) || 0,
                  remarks: adjustRemarks,
                })
              }
            >
              Save Stock Update
            </Button>
          </div>
        </div>
      </Modal>

      {/* Stock Ledger Modal */}
      <Modal
        isOpen={Boolean(historyItem)}
        onClose={() => setHistoryItem(null)}
        title={`Stock Movements: ${historyItem?.item?.itemCode || ''}`}
        size="xl"
      >
        <div className="space-y-5">
          {txRes?.data?.reservations?.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase text-amber-700 mb-2">Active Order Reservations</h4>
              <div className="space-y-1.5">
                {txRes?.data?.reservations?.map((r: any) => (
                  <div key={r.id} className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs flex justify-between">
                    <span>
                      SO <strong>{r.order?.orderNumber}</strong> ({r.order?.customer?.name})
                    </span>
                    <span className="font-bold text-amber-800">{Number(r.quantity)} reserved</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <h4 className="text-xs font-bold uppercase text-slate-600 mb-2">Complete Movement History</h4>
            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {(txRes?.data?.transactions || []).length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">No transactions logged yet.</p>
              ) : (
                (txRes?.data?.transactions || []).map((t: any) => (
                  <div key={t.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex justify-between items-center">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge status={t.type} size="sm" />
                        <span className="text-slate-500">{new Date(t.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="text-slate-700 mt-1">{t.remarks}</p>
                    </div>
                    <div className="text-right">
                      <span className={`font-bold ${Number(t.quantity) >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {Number(t.quantity) >= 0 ? `+${t.quantity}` : t.quantity}
                      </span>
                      <p className="text-[11px] text-slate-400">Avail: {t.balanceAfter}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
