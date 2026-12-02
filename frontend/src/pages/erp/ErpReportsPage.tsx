import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, Download, FileDown } from 'lucide-react';
import { erpApi } from '../../lib/api';
import { GlassCard } from '../../components/ui/GlassCard';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';

const REPORT_TYPES = [
  { value: 'sales-orders', label: 'Sales Orders Report' },
  { value: 'inventory', label: 'Central Store Inventory Report' },
  { value: 'stock-movements', label: 'Stock Movement Ledger' },
  { value: 'deficiencies', label: 'Material Deficiency Report' },
  { value: 'purchase', label: 'Purchase Orders Report' },
  { value: 'vendors', label: 'Vendor Performance & Master' },
  { value: 'grns', label: 'Goods Receipt (GRN) Report' },
  { value: 'production', label: 'Production Orders Report' },
  { value: 'quality', label: 'Quality Inspection Report' },
  { value: 'dispatches', label: 'Dispatch Report' },
  { value: 'deliveries', label: 'Delivery Confirmation Report' },
];

export const ErpReportsPage: React.FC = () => {
  const [reportType, setReportType] = useState('sales-orders');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [partCode, setPartCode] = useState('');

  const { data: repRes, isLoading } = useQuery({
    queryKey: ['erp-report', reportType, fromDate, toDate, partCode],
    queryFn: () =>
      erpApi.getReport(reportType, {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        partCode: partCode || undefined,
      }),
  });

  const handleExportCsv = async () => {
    try {
      const blob = await erpApi.exportReportCsv(reportType, {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        partCode: partCode || undefined,
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `erp_${reportType}_${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Failed to export report');
    }
  };

  const handleExportPdf = async () => {
    try {
      const blob = await erpApi.exportReportPdf(reportType, {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        partCode: partCode || undefined,
      });
      const url = window.URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch {
      alert('Failed to export PDF report');
    }
  };

  const rows = repRes?.data || [];
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <FileSpreadsheet className="w-6 h-6 text-emerald-700" />
            Supply Chain & ERP Reports
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time operational analytics with Date, Part Code filters & PDF / Excel export
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" leftIcon={<FileDown className="w-4 h-4" />} onClick={handleExportPdf}>
            Export PDF
          </Button>
          <Button variant="primary" size="sm" leftIcon={<Download className="w-4 h-4" />} onClick={handleExportCsv}>
            Export Excel / CSV
          </Button>
        </div>
      </div>

      <GlassCard padding={false} className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <Select label="Report Module" value={reportType} onChange={(e) => setReportType(e.target.value)}>
            {REPORT_TYPES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </Select>
          <Input label="From Date" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          <Input label="To Date" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          <Input label="Filter Part Code" placeholder="e.g. MVS-" value={partCode} onChange={(e) => setPartCode(e.target.value)} />
        </div>
      </GlassCard>

      <GlassCard padding={false}>
        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="p-8 text-center text-xs text-slate-500">Loading report records...</p>
          ) : rows.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No records matched the selected filters.</p>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase font-bold">
                  {columns.map((col) => (
                    <th key={col} className="p-3 whitespace-nowrap">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row: any, rIdx: number) => (
                  <tr key={rIdx} className="hover:bg-slate-50">
                    {columns.map((col) => (
                      <td key={col} className="p-3 whitespace-nowrap text-slate-800">
                        {String(row[col] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </GlassCard>
    </div>
  );
};
