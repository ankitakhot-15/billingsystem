import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ScanBarcode,
  Plus,
  Minus,
  Trash2,
  Printer,
  Package,
  UserPlus,
  LayoutGrid,
  List,
  ShoppingBag,
  X,
  RotateCcw,
} from 'lucide-react';
import type {
  AppUser,
  Category,
  Customer,
  GstMode,
  PaymentMethod,
  Product,
  Sale,
  ShopSettings,
} from '../types';
import { calculateInvoiceTotals, calculateSaleLine, round3 } from '../utils/gst';
import { formatINR, formatQty } from '../utils/format';
import { resolveProductImage } from '../utils/productImages';
import { createSaleTransaction, saveCustomer } from '../services/firestoreService';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/Modal';

interface CartEntry {
  product: Product;
  quantity: number;
  discountPercent: number;
}

interface PosPageProps {
  products: Product[];
  categories: Category[];
  customers: Customer[];
  settings: ShopSettings;
  actor: AppUser;
  onSaleComplete: (sale: Sale) => void;
  onCustomerCreated: (c: Customer) => void;
}

export function PosPage({
  products,
  categories,
  customers,
  settings,
  actor,
  onSaleComplete,
  onCustomerCreated,
}: PosPageProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [barcode, setBarcode] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [gstMode, setGstMode] = useState<GstMode>(settings.defaultGstMode || 'inclusive');
  const [isInterState, setIsInterState] = useState(false);
  const [billDiscount, setBillDiscount] = useState<string>('0');
  const [cashReceived, setCashReceived] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustMobile, setNewCustMobile] = useState('');
  const [newCustGstin, setNewCustGstin] = useState('');

  const searchRef = useRef<HTMLInputElement>(null);
  const barcodeRef = useRef<HTMLInputElement>(null);

  const isAdmin = actor.role === 'admin';

  const activeProducts = useMemo(
    () => products.filter((p) => p.status !== 'inactive'),
    [products]
  );

  const cartQtyById = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of cart) {
      map.set(entry.product.id, entry.quantity);
    }
    return map;
  }, [cart]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const catOk = selectedCategory === 'All' || p.category === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, search, selectedCategory]);

  const categoryNames = useMemo(() => {
    const set = new Set<string>(categories.map((c) => c.name));
    activeProducts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['All', ...Array.from(set)];
  }, [categories, activeProducts]);

  const addToCart = (product: Product, addQty?: number) => {
    const isWeight = ['KG', 'Litre'].includes(product.unit);
    const delta = addQty ?? (isWeight ? 0.25 : 1);
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        return prev.map((c) =>
          c.product.id === product.id
            ? { ...c, quantity: round3(c.quantity + delta) }
            : c
        );
      }
      return [...prev, { product, quantity: delta, discountPercent: 0 }];
    });
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcode.trim().toLowerCase();
    if (!code) return;
    const match = activeProducts.find(
      (p) => p.barcode.toLowerCase() === code || p.sku.toLowerCase() === code
    );
    if (match) {
      addToCart(match, ['KG', 'Litre'].includes(match.unit) ? 0.5 : 1);
      setBarcode('');
      showToast(`Added ${match.name}`, 'success');
    } else {
      showToast(`No product found for code "${barcode}"`, 'error');
    }
    barcodeRef.current?.focus();
  };

  const updateCartQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((c) => (c.product.id === productId ? { ...c, quantity: round3(qty) } : c))
    );
  };

  const updateCartDiscount = (productId: string, pct: number) => {
    setCart((prev) =>
      prev.map((c) =>
        c.product.id === productId
          ? { ...c, discountPercent: Math.max(0, Math.min(100, pct || 0)) }
          : c
      )
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setBillDiscount('0');
    setCashReceived('');
    setNotes('');
    setShowNotes(false);
  };

  const calculatedLines = useMemo(
    () =>
      cart.map((c) =>
        calculateSaleLine({
          productId: c.product.id,
          productName: c.product.name,
          sku: c.product.sku,
          hsnCode: c.product.hsnCode,
          unit: c.product.unit,
          quantity: c.quantity,
          rate: c.product.sellingPrice,
          purchasePrice: c.product.purchasePrice,
          discountPercent: c.discountPercent,
          gstPercent: c.product.gstPercent,
          gstMode,
          isInterState,
        })
      ),
    [cart, gstMode, isInterState]
  );

  const totals = useMemo(
    () => calculateInvoiceTotals(calculatedLines, Number(billDiscount) || 0, settings.enableRoundOff),
    [calculatedLines, billDiscount, settings.enableRoundOff]
  );

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId) || null;
  const cashNum = parseFloat(cashReceived) || 0;
  const changeDue = cashReceived.trim() !== '' ? cashNum - totals.grandTotal : 0;

  const handleCheckout = async () => {
    if (cart.length === 0) {
      showToast('Add at least one product to the bill.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const sale = await createSaleTransaction({
        items: calculatedLines,
        customer: selectedCustomer,
        isInterState,
        gstMode,
        billDiscount: Number(billDiscount) || 0,
        paymentMethod,
        notes: notes.trim() || undefined,
        allowNegativeStock: isAdmin && allowNegativeStock,
        enableRoundOff: settings.enableRoundOff,
        actor,
      });
      clearCart();
      setSelectedCustomerId('');
      setMobileCartOpen(false);
      showToast(`Invoice ${sale.invoiceNo} generated successfully.`, 'success');
      onSaleComplete(sale);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create invoice.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Counter keyboard shortcuts (F2 Search, F4 Barcode, Escape Drawer, F9 Checkout)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        barcodeRef.current?.focus();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (!quickCustOpen && cart.length > 0 && !submitting) {
          void handleCheckout();
        }
      } else if (e.key === 'Escape' && mobileCartOpen) {
        setMobileCartOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    try {
      const c = await saveCustomer(
        {
          name: newCustName,
          mobile: newCustMobile,
          email: '',
          address: '',
          gstin: newCustGstin,
        },
        actor
      );
      onCustomerCreated(c);
      setSelectedCustomerId(c.id);
      setQuickCustOpen(false);
      setNewCustName('');
      setNewCustMobile('');
      setNewCustGstin('');
      showToast(`Customer "${c.name}" selected.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save customer.', 'error');
    }
  };

  const billPanelContent = (
    <div className="flex flex-col h-full bg-white">
      {/* Bill Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Current Bill</h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {cart.length} {cart.length === 1 ? 'item' : 'items'}
            </span>
          </div>
          {selectedCustomer?.gstin && (
            <div className="text-[11px] text-teal-700 font-mono truncate">
              GSTIN: {selectedCustomer.gstin}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {cart.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
              title="Clear bill"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileCartOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
            aria-label="Close bill panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Customer & Tax Mode Controls */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/60 space-y-2.5 shrink-0">
        <div className="flex items-center gap-2">
          <select
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
            aria-label="Select customer"
            className="flex-1 min-w-0 h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <option value="">Walk-in Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.mobile ? `· ${c.mobile}` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setQuickCustOpen(true)}
            className="h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 text-xs font-medium shrink-0"
            title="Quick add customer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Add</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="grid grid-cols-2 p-0.5 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setGstMode('inclusive')}
              className={`py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                gstMode === 'inclusive'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              GST Incl.
            </button>
            <button
              type="button"
              onClick={() => setGstMode('exclusive')}
              className={`py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                gstMode === 'exclusive'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              GST Excl.
            </button>
          </div>
          <div className="grid grid-cols-2 p-0.5 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setIsInterState(false)}
              className={`py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                !isInterState
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              CGST+SGST
            </button>
            <button
              type="button"
              onClick={() => setIsInterState(true)}
              className={`py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                isInterState
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              IGST
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Cart Line Items */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {cart.length === 0 ? (
          <div className="h-full min-h-[180px] flex flex-col items-center justify-center p-6 text-center">
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-slate-700">No items added yet</p>
            <p className="text-xs text-slate-400 mt-1 max-w-[220px]">
              Tap any product or scan a barcode to start building the GST bill.
            </p>
          </div>
        ) : (
          cart.map((entry, idx) => {
            const line = calculatedLines[idx];
            const isWeight = ['KG', 'Litre'].includes(entry.product.unit);
            const step = isWeight ? 0.25 : 1;
            const overStock = entry.quantity > entry.product.currentStock;

            return (
              <div key={entry.product.id} className="px-4 py-3 space-y-2 hover:bg-slate-50/60">
                {/* Row 1: Item Title & Remove */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-slate-900 leading-snug break-words">
                      {entry.product.name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      {formatINR(entry.product.sellingPrice)}/{entry.product.unit} · GST{' '}
                      {entry.product.gstPercent}% · Tax {formatINR(line.totalGst)}
                    </div>
                    {overStock && (
                      <div className="text-[11px] text-red-600 font-medium mt-0.5">
                        Low stock ({formatQty(entry.product.currentStock, entry.product.unit)} left)
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFromCart(entry.product.id)}
                    className="p-1.5 -mr-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors shrink-0"
                    aria-label={`Remove ${entry.product.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Row 2: Qty Stepper + Disc + Line Total */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateCartQty(entry.product.id, entry.quantity - step)}
                      className="w-8 h-8 flex items-center justify-center border border-slate-300 rounded-md bg-white hover:bg-slate-50 text-slate-700"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      step={isWeight ? '0.05' : '1'}
                      min="0.01"
                      value={entry.quantity}
                      onChange={(e) =>
                        updateCartQty(entry.product.id, parseFloat(e.target.value) || 0)
                      }
                      aria-label="Quantity"
                      className="w-16 h-8 text-center text-xs font-mono font-semibold tabular-nums border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => updateCartQty(entry.product.id, entry.quantity + step)}
                      className="w-8 h-8 flex items-center justify-center border border-slate-300 rounded-md bg-white hover:bg-slate-50 text-slate-700"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] text-slate-500 ml-0.5">{entry.product.unit}</span>
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    <label className="flex items-center gap-1 text-[11px] text-slate-500">
                      <span>Disc%</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={entry.discountPercent || ''}
                        onChange={(e) =>
                          updateCartDiscount(entry.product.id, parseFloat(e.target.value) || 0)
                        }
                        placeholder="0"
                        className="w-12 h-8 text-center font-mono text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </label>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 min-w-[74px] text-right">
                      {formatINR(line.totalAmount)}
                    </div>
                  </div>
                </div>

                {/* Weight Quick Presets */}
                {isWeight && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {[0.25, 0.5, 1, 2].map((w) => {
                      const active = Math.abs(entry.quantity - w) < 0.001;
                      return (
                        <button
                          key={w}
                          type="button"
                          onClick={() => updateCartQty(entry.product.id, w)}
                          className={`px-2 py-1 text-[11px] font-mono rounded-md border transition-colors ${
                            active
                              ? 'border-teal-700 bg-teal-50 text-teal-800 font-semibold'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {w < 1 ? `${w * 1000}${entry.product.unit === 'KG' ? 'g' : 'ml'}` : `${w} ${entry.product.unit}`}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Bill Summary & Checkout Footer */}
      <div className="px-4 py-3.5 border-t border-slate-200 bg-slate-50 space-y-3 shrink-0">
        <div className="space-y-1.5 text-xs font-mono tabular-nums">
          <div className="flex justify-between text-slate-600">
            <span className="font-sans">Taxable Amount</span>
            <span>{formatINR(totals.taxableAmount)}</span>
          </div>
          {isInterState ? (
            <div className="flex justify-between text-slate-600">
              <span className="font-sans">IGST</span>
              <span>{formatINR(totals.igstAmount)}</span>
            </div>
          ) : (
            <div className="flex justify-between text-slate-600">
              <span className="font-sans">CGST + SGST</span>
              <span>
                {formatINR(totals.cgstAmount)} + {formatINR(totals.sgstAmount)}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between text-slate-600 gap-2">
            <span className="font-sans">Bill Discount (₹)</span>
            <input
              type="number"
              min="0"
              value={billDiscount}
              onChange={(e) => setBillDiscount(e.target.value)}
              className="w-24 h-7 px-2 text-right text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          {totals.roundOff !== 0 && (
            <div className="flex justify-between text-slate-500">
              <span className="font-sans">Round Off</span>
              <span>
                {totals.roundOff > 0 ? '+' : ''}
                {totals.roundOff.toFixed(2)}
              </span>
            </div>
          )}
          <div className="flex items-baseline justify-between pt-2 mt-1 border-t border-slate-300">
            <span className="font-sans text-sm font-semibold text-slate-900">Payable Total</span>
            <span className="text-lg font-bold text-slate-900">{formatINR(totals.grandTotal)}</span>
          </div>
        </div>

        {/* Payment Method Selector */}
        <div className="grid grid-cols-4 gap-1.5">
          {(['Cash', 'UPI', 'Card', 'Credit'] as PaymentMethod[]).map((pm) => (
            <button
              key={pm}
              type="button"
              onClick={() => setPaymentMethod(pm)}
              className={`h-9 text-xs font-semibold rounded-lg border transition-colors ${
                paymentMethod === pm
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {pm}
            </button>
          ))}
        </div>

        {/* Cash Tender & Change Calculator */}
        {paymentMethod === 'Cash' && cart.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 font-medium">Cash Received (₹)</span>
              <input
                type="number"
                min="0"
                step="1"
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                placeholder={totals.grandTotal.toFixed(0)}
                className="w-28 h-8 px-2 text-right font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCashReceived(String(Math.ceil(totals.grandTotal)))}
                  className="px-2 py-0.5 text-[10px] font-medium border border-slate-200 rounded bg-slate-50 hover:bg-slate-100 text-slate-700"
                >
                  Exact
                </button>
                {[100, 200, 500, 2000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setCashReceived(String(amt))}
                    className="px-2 py-0.5 text-[10px] font-mono border border-slate-200 rounded bg-slate-50 hover:bg-slate-100 text-slate-700"
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
              {cashReceived.trim() !== '' && (
                <span
                  className={`text-xs font-mono font-semibold tabular-nums ${
                    changeDue >= 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {changeDue >= 0
                    ? `Change ${formatINR(changeDue)}`
                    : `Due ${formatINR(Math.abs(changeDue))}`}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Optional Note & Admin Override */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {isAdmin ? (
            <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={allowNegativeStock}
                onChange={(e) => setAllowNegativeStock(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              Allow low-stock override
            </label>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className="text-teal-700 font-medium hover:underline"
          >
            {showNotes ? 'Hide note' : '+ Add note'}
          </button>
        </div>

        {showNotes && (
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional invoice note (e.g. Gift wrap, Home delivery)"
            className="w-full h-8 px-3 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        )}

        <button
          type="button"
          disabled={submitting || cart.length === 0}
          onClick={handleCheckout}
          className="w-full h-11 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
        >
          <Printer className="w-4 h-4 shrink-0" />
          <span>
            {submitting ? 'Generating Invoice...' : `Generate Bill · ${formatINR(totals.grandTotal)}`}
          </span>
          <span className="hidden xl:inline text-[11px] font-mono opacity-80 ml-1">F9</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row lg:h-full gap-4 lg:gap-0 pb-24 lg:pb-0">
      {/* LEFT: Product Catalog */}
      <div className="flex-1 min-w-0 flex flex-col lg:h-full lg:pr-4">
        {/* Search, Barcode, View Toggle & Category Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 space-y-3 shrink-0 mb-3.5">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, SKU, or HSN... (F2)"
                className="w-full h-10 pl-9 pr-3 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <form onSubmit={handleBarcodeSubmit} className="relative sm:w-56 md:w-64 shrink-0">
              <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={barcodeRef}
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Scan barcode / SKU (F4)"
                className="w-full h-10 pl-9 pr-3 text-sm border border-slate-300 rounded-lg font-mono bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </form>

            <div className="hidden sm:flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-2 rounded-md transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
                aria-label="Grid view"
                title="Grid view"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`p-2 rounded-md transition-colors ${
                  viewMode === 'list'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
                aria-label="List view"
                title="List view"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0 flex-1">
              {categoryNames.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <span className="hidden md:inline text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
              {filteredProducts.length} items
            </span>
          </div>
        </div>

        {/* Scrollable Catalog Body */}
        <div className="flex-1 lg:overflow-y-auto lg:pr-1">
          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-4 text-center">
              <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-600">No matching products found.</p>
              <p className="text-xs text-slate-400 mt-1">
                Try another search term, category, or scan a SKU/barcode.
              </p>
            </div>
          ) : viewMode === 'list' ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              {filteredProducts.map((p) => {
                const outOfStock = p.currentStock <= 0;
                const lowStock = p.currentStock > 0 && p.currentStock <= (p.minStockAlert || 5);
                const inCartQty = cartQtyById.get(p.id) || 0;
                const imgUrl = resolveProductImage(p);

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart(p)}
                    className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors hover:bg-slate-50 ${
                      inCartQty > 0 ? 'bg-teal-50/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                          <Package className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">
                          {p.sku}
                          {p.hsnCode ? ` · HSN ${p.hsnCode}` : ''} · GST {p.gstPercent}%
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 text-right">
                      <div
                        className={`hidden sm:block text-xs font-mono tabular-nums ${
                          outOfStock
                            ? 'text-red-600 font-medium'
                            : lowStock
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-500'
                        }`}
                      >
                        {outOfStock ? 'Out of stock' : formatQty(p.currentStock, p.unit)}
                      </div>
                      <div className="min-w-[84px]">
                        <div className="text-sm font-bold font-mono tabular-nums text-teal-800">
                          {formatINR(p.sellingPrice)}
                        </div>
                        <div className="text-[10px] text-slate-500">per {p.unit}</div>
                      </div>
                      <div
                        className={`w-16 text-right text-xs font-semibold font-mono tabular-nums ${
                          inCartQty > 0 ? 'text-teal-700' : 'text-slate-400'
                        }`}
                      >
                        {inCartQty > 0 ? `${inCartQty} in bill` : '+ Add'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredProducts.map((p) => {
                const outOfStock = p.currentStock <= 0;
                const lowStock = p.currentStock > 0 && p.currentStock <= (p.minStockAlert || 5);
                const inCartQty = cartQtyById.get(p.id) || 0;
                const imgUrl = resolveProductImage(p);

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart(p)}
                    className={`text-left bg-white border rounded-xl overflow-hidden transition-all flex flex-col active:scale-[0.99] ${
                      inCartQty > 0
                        ? 'border-teal-600 ring-1 ring-teal-600/20'
                        : outOfStock
                          ? 'border-red-200 hover:border-red-300'
                          : 'border-slate-200 hover:border-teal-600'
                    }`}
                  >
                    {imgUrl ? (
                      <div className="aspect-[16/10] w-full bg-slate-100 overflow-hidden">
                        <img
                          src={imgUrl}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="h-14 w-full bg-slate-50 border-b border-slate-100 px-3 flex items-center justify-between">
                        <span className="text-[11px] font-mono text-slate-400 truncate">
                          {p.category || 'General'}
                        </span>
                        <Package className="w-4 h-4 text-slate-300 shrink-0" />
                      </div>
                    )}

                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <div className="text-[13px] font-semibold text-slate-900 line-clamp-2 leading-snug">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5 truncate">
                          {p.sku} · GST {p.gstPercent}%
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-end justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="text-sm font-bold font-mono tabular-nums text-teal-800 leading-none">
                            {formatINR(p.sellingPrice)}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">/{p.unit}</div>
                        </div>

                        <div className="text-right shrink-0">
                          {inCartQty > 0 ? (
                            <span className="text-[11px] font-semibold font-mono tabular-nums text-teal-700">
                              {inCartQty} in bill
                            </span>
                          ) : (
                            <span
                              className={`text-[10px] font-medium font-mono tabular-nums ${
                                outOfStock
                                  ? 'text-red-600'
                                  : lowStock
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                              }`}
                            >
                              {outOfStock ? 'Out' : formatQty(p.currentStock, p.unit)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT: Desktop Locked Bill Register */}
      <aside className="hidden lg:flex flex-col w-[390px] xl:w-[440px] 2xl:w-[480px] shrink-0 h-full border border-slate-200 rounded-xl overflow-hidden bg-white">
        {billPanelContent}
      </aside>

      {/* MOBILE/TABLET Sticky Bottom Checkout Bar */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-white border-t border-slate-200 px-4 py-3 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-slate-500">
            {cart.length} {cart.length === 1 ? 'item' : 'items'} in bill
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 leading-tight">
            {formatINR(totals.grandTotal)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="h-11 px-5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-2 shrink-0"
        >
          <ShoppingBag className="w-4 h-4" />
          <span>{cart.length > 0 ? 'View Bill' : 'Open Bill'}</span>
        </button>
      </div>

      {/* MOBILE/TABLET Full-Height Bill Drawer */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileCartOpen(false)}
          />
          <div className="relative z-50 w-full max-w-xl mx-auto h-[90vh] bg-white rounded-t-2xl overflow-hidden shadow-2xl border-t border-slate-200">
            {billPanelContent}
          </div>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      <Modal
        open={quickCustOpen}
        onClose={() => setQuickCustOpen(false)}
        title="Quick Add Customer"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleQuickAddCustomer} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Customer Name *</label>
            <input
              required
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
            <input
              value={newCustMobile}
              onChange={(e) => setNewCustMobile(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN (Optional)</label>
            <input
              value={newCustGstin}
              onChange={(e) => setNewCustGstin(e.target.value.toUpperCase())}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuickCustOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              Save & Select
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
