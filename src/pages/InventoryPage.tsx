import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Download, Search } from 'lucide-react';
import type { AppUser, Product, StockMovement, StockMovementType } from '../types';
import { formatDateTimeDisplay, formatINR, formatQty } from '../utils/format';
import { adjustProductStock } from '../services/firestoreService';
import { exportToExcel } from '../utils/exportExcel';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';

interface InventoryPageProps {
  products: Product[];
  movements: StockMovement[];
  actor: AppUser;
  onChanged: () => void;
}

export function InventoryPage({ products, movements, actor, onChanged }: InventoryPageProps) {
  const { showToast } = useToast();
  const isAdmin = actor.role === 'admin';

  const [tab, setTab] = useState<'levels' | 'history'>('levels');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low' | 'out'>('all');
  const [levelsPage, setLevelsPage] = useState(1);
  const [levelsPageSize, setLevelsPageSize] = useState(10);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);

  const [adjTarget, setAdjTarget] = useState<Product | null>(null);
  const [adjType, setAdjType] = useState<StockMovementType>('adjustment');
  const [adjDir, setAdjDir] = useState<'in' | 'out' | 'set'>('in');
  const [adjQty, setAdjQty] = useState('');
  const [adjRef, setAdjRef] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [saving, setSaving] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filter === 'low' && !(p.currentStock > 0 && p.currentStock <= p.minStockAlert)) return false;
      if (filter === 'out' && p.currentStock > 0) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
    });
  }, [products, search, filter]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return movements;
    return movements.filter(
      (m) =>
        m.productName.toLowerCase().includes(q) ||
        m.sku.toLowerCase().includes(q) ||
        m.referenceNo.toLowerCase().includes(q) ||
        m.type.toLowerCase().includes(q)
    );
  }, [movements, search]);

  useEffect(() => {
    setLevelsPage(1);
  }, [search, filter, levelsPageSize]);

  useEffect(() => {
    setHistoryPage(1);
  }, [search, historyPageSize]);

  const levelsTotalPages = Math.max(1, Math.ceil(filteredProducts.length / levelsPageSize));
  const safeLevelsPage = Math.min(levelsPage, levelsTotalPages);
  const paginatedProducts = useMemo(() => {
    const start = (safeLevelsPage - 1) * levelsPageSize;
    return filteredProducts.slice(start, start + levelsPageSize);
  }, [filteredProducts, safeLevelsPage, levelsPageSize]);

  const historyTotalPages = Math.max(1, Math.ceil(filteredMovements.length / historyPageSize));
  const safeHistoryPage = Math.min(historyPage, historyTotalPages);
  const paginatedMovements = useMemo(() => {
    const start = (safeHistoryPage - 1) * historyPageSize;
    return filteredMovements.slice(start, start + historyPageSize);
  }, [filteredMovements, safeHistoryPage, historyPageSize]);

  const openAdjust = (p: Product) => {
    setAdjTarget(p);
    setAdjType('adjustment');
    setAdjDir('in');
    setAdjQty('');
    setAdjRef('');
    setAdjReason('');
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjTarget) return;
    const qty = parseFloat(adjQty);
    if (Number.isNaN(qty) || qty < 0) {
      showToast('Enter a valid non-negative quantity.', 'error');
      return;
    }
    setSaving(true);
    try {
      await adjustProductStock({
        productId: adjTarget.id,
        type: adjType,
        quantity: qty,
        direction: adjDir,
        referenceNo: adjRef,
        reason: adjReason,
        actor,
      });
      showToast(`Stock updated for ${adjTarget.name}.`, 'success');
      setAdjTarget(null);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Stock adjustment failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    if (tab === 'levels') {
      exportToExcel(
        filteredProducts.map((p) => ({
          SKU: p.sku,
          Product: p.name,
          Category: p.category,
          'Opening Stock': p.openingStock,
          'Current Stock': p.currentStock,
          Unit: p.unit,
          'Min Alert': p.minStockAlert,
          'Stock Value (INR)': Number((p.currentStock * p.purchasePrice).toFixed(2)),
        })),
        'inventory-stock-report.xlsx',
        'Stock'
      );
    } else {
      exportToExcel(
        filteredMovements.map((m) => ({
          Date: formatDateTimeDisplay(m.createdAt),
          SKU: m.sku,
          Product: m.productName,
          Type: m.type,
          Previous: m.previousQty,
          Added: m.addedQty,
          Deducted: m.deductedQty,
          New: m.newQty,
          Reference: m.referenceNo,
          Reason: m.reason,
          By: m.createdBy,
        })),
        'stock-movement-history.xlsx',
        'Movements'
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('levels')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === 'levels' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Stock Levels
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Movement History ({movements.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, product, ref..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-full sm:w-52"
            />
          </div>
          {tab === 'levels' && (
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as typeof filter)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Stock</option>
              <option value="low">Low Stock</option>
              <option value="out">Out of Stock</option>
            </select>
          )}
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {tab === 'levels' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 text-left font-medium">Product</th>
                  <th className="py-3 px-3 text-right font-medium">Opening</th>
                  <th className="py-3 px-3 text-right font-medium">Current</th>
                  <th className="py-3 px-3 text-right font-medium">Min Alert</th>
                  <th className="py-3 px-3 text-right font-medium">Value (Cost)</th>
                  <th className="py-3 px-3 text-left font-medium">Status</th>
                  {isAdmin && <th className="py-3 px-4 text-right font-medium">Adjust</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {paginatedProducts.map((p) => {
                  const isOut = p.currentStock <= 0;
                  const isLow = p.currentStock > 0 && p.currentStock <= p.minStockAlert;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {p.sku} · {p.category}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                        {formatQty(p.openingStock, p.unit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        {formatQty(p.currentStock, p.unit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                        {formatQty(p.minStockAlert, p.unit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-800">
                        {formatINR(Math.max(0, p.currentStock) * p.purchasePrice)}
                      </td>
                      <td className="py-2.5 px-3 font-medium">
                        {isOut ? (
                          <span className="text-red-700">Out of stock</span>
                        ) : isLow ? (
                          <span className="text-amber-700">Low stock</span>
                        ) : (
                          <span className="text-emerald-700">In stock</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openAdjust(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 border border-teal-200 bg-teal-50 hover:bg-teal-100 rounded-md"
                          >
                            <ArrowUpDown className="w-3 h-3" />
                            Adjust
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {paginatedProducts.length === 0 && (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} className="py-10 text-center text-slate-400">
                      No inventory records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={safeLevelsPage}
            totalItems={filteredProducts.length}
            pageSize={levelsPageSize}
            onPageChange={setLevelsPage}
            onPageSizeChange={(size) => {
              setLevelsPageSize(size);
              setLevelsPage(1);
            }}
            itemLabel="items"
          />
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 text-left font-medium">Date & Time</th>
                  <th className="py-3 px-3 text-left font-medium">Product</th>
                  <th className="py-3 px-3 text-left font-medium">Type</th>
                  <th className="py-3 px-3 text-right font-medium">Prev</th>
                  <th className="py-3 px-3 text-right font-medium">Added</th>
                  <th className="py-3 px-3 text-right font-medium">Deducted</th>
                  <th className="py-3 px-3 text-right font-medium">New</th>
                  <th className="py-3 px-3 text-left font-medium">Ref / Reason</th>
                  <th className="py-3 px-4 text-left font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {paginatedMovements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap font-mono text-[11px]">
                      {formatDateTimeDisplay(m.createdAt)}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{m.productName}</div>
                      <div className="text-[10px] font-mono text-slate-400">{m.sku}</div>
                    </td>
                    <td className="py-2.5 px-3 uppercase text-[10px] font-semibold text-slate-700">
                      {m.type.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600">{m.previousQty}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                      {m.addedQty > 0 ? `+${m.addedQty}` : '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-red-600">
                      {m.deductedQty > 0 ? `-${m.deductedQty}` : '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                      {m.newQty}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 max-w-[200px] truncate">
                      <span className="font-mono text-slate-800">{m.referenceNo}</span>
                      {m.reason ? ` · ${m.reason}` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{m.createdBy}</td>
                  </tr>
                ))}
                {paginatedMovements.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      No stock movement history recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={safeHistoryPage}
            totalItems={filteredMovements.length}
            pageSize={historyPageSize}
            onPageChange={setHistoryPage}
            onPageSizeChange={(size) => {
              setHistoryPageSize(size);
              setHistoryPage(1);
            }}
            itemLabel="movements"
          />
        </div>
      )}

      {/* Adjust Stock Modal */}
      <Modal
        open={Boolean(adjTarget)}
        onClose={() => setAdjTarget(null)}
        title={`Adjust Stock — ${adjTarget?.name || ''}`}
        subtitle={`Current available: ${adjTarget ? formatQty(adjTarget.currentStock, adjTarget.unit) : ''}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAdjust} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Transaction Type</label>
              <select
                value={adjType}
                onChange={(e) => {
                  const val = e.target.value as StockMovementType;
                  setAdjType(val);
                  if (val === 'damaged') setAdjDir('out');
                  if (val === 'purchase' || val === 'sale_return') setAdjDir('in');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="adjustment">Stock Adjustment</option>
                <option value="purchase">Stock In (Manual)</option>
                <option value="damaged">Damaged / Wastage</option>
                <option value="sale_return">Returned Stock</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Direction</label>
              <select
                value={adjDir}
                onChange={(e) => setAdjDir(e.target.value as typeof adjDir)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="in">Add Stock (+)</option>
                <option value="out">Deduct Stock (-)</option>
                <option value="set">Set Exact Count (=)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Quantity ({adjTarget?.unit}) *
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={adjQty}
              onChange={(e) => setAdjQty(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Reference Number</label>
            <input
              value={adjRef}
              onChange={(e) => setAdjRef(e.target.value)}
              placeholder="e.g. DMG-004 or AUD-JAN"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Reason / Notes *</label>
            <input
              required
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="Explain why stock was adjusted"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
            >
              {saving ? 'Updating...' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
