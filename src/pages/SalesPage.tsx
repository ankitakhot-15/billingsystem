import React, { useEffect, useMemo, useState } from 'react';
import { Search, Printer, Download, RotateCcw, Ban } from 'lucide-react';
import type { AppUser, Sale, ShopSettings } from '../types';
import { formatDateDisplay, formatINR } from '../utils/format';
import { downloadInvoicePdf } from '../utils/exportPdf';
import { exportToExcel } from '../utils/exportExcel';
import { reverseSaleTransaction } from '../services/firestoreService';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';

interface SalesPageProps {
  sales: Sale[];
  settings: ShopSettings;
  actor: AppUser;
  onViewInvoice: (sale: Sale) => void;
  onChanged: () => void;
}

function getPaymentLabel(sale: Sale): { label: string; className: string } {
  if (sale.status === 'cancelled') {
    return { label: 'Cancelled', className: 'text-red-700' };
  }
  if (sale.status === 'returned') {
    return { label: 'Returned', className: 'text-amber-700' };
  }
  if (sale.paymentMethod === 'Credit' || sale.paymentStatus === 'pending') {
    return { label: 'Pending', className: 'text-amber-700' };
  }
  return { label: 'Paid', className: 'text-emerald-700' };
}

export function SalesPage({ sales, settings, actor, onViewInvoice, onChanged }: SalesPageProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [payFilter, setPayFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [revTarget, setRevTarget] = useState<{ sale: Sale; action: 'cancelled' | 'returned' } | null>(null);
  const [revReason, setRevReason] = useState('');
  const [processing, setProcessing] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (payFilter !== 'All' && s.paymentMethod !== payFilter) return false;
      if (statusFilter === 'paid') {
        if (s.status !== 'completed' || s.paymentMethod === 'Credit' || s.paymentStatus === 'pending') return false;
      } else if (statusFilter === 'pending') {
        if (s.status !== 'completed' || (s.paymentMethod !== 'Credit' && s.paymentStatus !== 'pending')) return false;
      } else if (statusFilter !== 'All' && s.status !== statusFilter) {
        return false;
      }
      if (dateFrom && s.date < dateFrom) return false;
      if (dateTo && s.date > dateTo) return false;
      if (!q) return true;
      return (
        s.invoiceNo.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.customerMobile.toLowerCase().includes(q) ||
        (s.cashierName || '').toLowerCase().includes(q)
      );
    });
  }, [sales, search, payFilter, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    setPage(1);
  }, [search, payFilter, statusFilter, dateFrom, dateTo, pageSize]);

  const summary = useMemo(() => {
    let totalPaid = 0;
    let totalPending = 0;
    let totalGst = 0;
    for (const s of filtered) {
      if (s.status !== 'completed') continue;
      totalGst += s.totalGst || 0;
      if (s.paymentMethod === 'Credit' || s.paymentStatus === 'pending') {
        totalPending += s.grandTotal || 0;
      } else {
        totalPaid += s.grandTotal || 0;
      }
    }
    return {
      totalBills: filtered.length,
      totalPaid,
      totalPending,
      totalGst,
    };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedSales = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTarget) return;
    setProcessing(true);
    try {
      await reverseSaleTransaction({
        saleId: revTarget.sale.id,
        action: revTarget.action,
        reason: revReason || `Invoice ${revTarget.action}`,
        actor,
      });
      showToast(
        `Invoice ${revTarget.sale.invoiceNo} ${revTarget.action} and stock reversed.`,
        'success'
      );
      setRevTarget(null);
      setRevReason('');
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const handleExport = () => {
    exportToExcel(
      filtered.map((s) => ({
        'Invoice No': s.invoiceNo,
        Date: s.date,
        Time: s.time,
        Customer: s.customerName,
        Mobile: s.customerMobile,
        'Taxable Value': s.taxableAmount,
        CGST: s.cgstAmount,
        SGST: s.sgstAmount,
        IGST: s.igstAmount,
        'Total GST': s.totalGst,
        'Grand Total': s.grandTotal,
        'Payment Method': s.paymentMethod,
        'Payment State': getPaymentLabel(s).label,
        Status: s.status,
        Cashier: s.cashierName,
      })),
      'sales-invoices-report.xlsx',
      'Sales'
    );
  };

  return (
    <div className="space-y-4">
      {/* Payment History Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Bills</div>
          <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900">
            {summary.totalBills}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Matching current filters</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Customer Paid</div>
          <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-700 truncate">
            {formatINR(summary.totalPaid)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Cash, UPI & Card settled</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Pending Credit</div>
          <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-amber-700 truncate">
            {formatINR(summary.totalPending)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Awaiting customer payment</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">GST Collected</div>
          <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 truncate">
            {formatINR(summary.totalGst)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Completed invoices only</div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice no, customer, mobile, cashier..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-md"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-md"
          />
          <select
            value={payFilter}
            onChange={(e) => setPayFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
          >
            <option value="All">All Methods</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
            <option value="Credit">Credit</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
          >
            <option value="All">All Bills</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending Credit</option>
            <option value="returned">Returned</option>
            <option value="cancelled">Cancelled</option>
          </select>
          {(search || payFilter !== 'All' || statusFilter !== 'All' || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPayFilter('All');
                setStatusFilter('All');
                setDateFrom('');
                setDateTo('');
              }}
              className="text-teal-700 font-medium hover:underline px-1.5"
            >
              Reset filters
            </button>
          )}
          <span className="ml-auto font-mono text-slate-500 tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'bill' : 'bills'}
          </span>
        </div>
      </div>

      {/* Bills & Payment History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Invoice No</th>
                <th className="py-3 px-3 text-left font-medium">Date & Time</th>
                <th className="py-3 px-3 text-left font-medium">Customer</th>
                <th className="py-3 px-3 text-left font-medium">Method</th>
                <th className="py-3 px-3 text-left font-medium hidden xl:table-cell">Cashier</th>
                <th className="py-3 px-3 text-right font-medium hidden md:table-cell">Taxable</th>
                <th className="py-3 px-3 text-right font-medium hidden sm:table-cell">GST</th>
                <th className="py-3 px-3 text-right font-medium">Bill Amount</th>
                <th className="py-3 px-3 text-left font-medium">Payment</th>
                <th className="py-3 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {paginatedSales.map((s) => {
                const payState = getPaymentLabel(s);
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-teal-700 whitespace-nowrap">
                      <button type="button" onClick={() => onViewInvoice(s)} className="hover:underline">
                        {s.invoiceNo}
                      </button>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-500 whitespace-nowrap">
                      {formatDateDisplay(s.date)} · {s.time}
                    </td>
                    <td className="py-3 px-3 text-slate-800">
                      <div className="font-medium text-slate-900">{s.customerName}</div>
                      {s.customerMobile && (
                        <div className="text-[11px] font-mono text-slate-400">{s.customerMobile}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">{s.paymentMethod}</td>
                    <td className="py-3 px-3 text-slate-500 hidden xl:table-cell whitespace-nowrap">
                      {s.cashierName || '-'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-600 hidden md:table-cell">
                      {formatINR(s.taxableAmount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-600 hidden sm:table-cell">
                      {formatINR(s.totalGst)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {formatINR(s.grandTotal)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={`text-[11px] font-semibold uppercase tracking-wide ${payState.className}`}>
                        {payState.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onViewInvoice(s)}
                        className="p-1.5 text-slate-500 hover:text-teal-700"
                        title="Print / Reprint"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadInvoicePdf(s, settings, 'a4')}
                        className="p-1.5 text-slate-500 hover:text-teal-700"
                        title="Download PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {s.status === 'completed' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setRevTarget({ sale: s, action: 'returned' })}
                            className="p-1.5 text-slate-500 hover:text-amber-700"
                            title="Sales Return"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRevTarget({ sale: s, action: 'cancelled' })}
                            className="p-1.5 text-slate-500 hover:text-red-600"
                            title="Cancel Invoice"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {paginatedSales.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    No customer bills found for the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={safePage}
          totalItems={filtered.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          itemLabel="bills"
        />
      </div>

      <Modal
        open={Boolean(revTarget)}
        onClose={() => setRevTarget(null)}
        title={
          revTarget?.action === 'cancelled'
            ? `Cancel Invoice ${revTarget.sale.invoiceNo}`
            : `Sales Return — ${revTarget?.sale.invoiceNo}`
        }
        subtitle="Inventory will be restored automatically via a stock reversal entry."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleReverse} className="space-y-3 text-xs">
          <p className="text-slate-600">
            Financial records are never permanently deleted. This invoice will be marked{' '}
            <strong>{revTarget?.action}</strong> and all sold quantities will be added back to
            stock.
          </p>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Reason *</label>
            <input
              required
              value={revReason}
              onChange={(e) => setRevReason(e.target.value)}
              placeholder="e.g. Customer returned unopened box"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRevTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={processing}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-60"
            >
              {processing ? 'Processing...' : `Confirm ${revTarget?.action === 'cancelled' ? 'Cancel' : 'Return'}`}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
