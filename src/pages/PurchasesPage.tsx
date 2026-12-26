import React, { useState } from 'react';
import { Plus, Trash2, IndianRupee } from 'lucide-react';
import type { AppUser, Product, Purchase, PurchaseItem } from '../types';
import { createPurchaseTransaction, recordSupplierPayment } from '../services/firestoreService';
import { formatDateDisplay, formatINR, todayISO } from '../utils/format';
import { round2 } from '../utils/gst';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/Modal';

interface PurchasesPageProps {
  purchases: Purchase[];
  products: Product[];
  actor: AppUser;
  onChanged: () => void;
}

export function PurchasesPage({
  purchases,
  products,
  actor,
  onChanged,
}: PurchasesPageProps) {
  const { showToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState(todayISO());
  const [vendorName, setVendorName] = useState('');
  const [discount, setDiscount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<Array<{ productId: string; quantity: string; rate: string; gstPercent: string }>>([
    { productId: '', quantity: '1', rate: '', gstPercent: '5' },
  ]);
  const [saving, setSaving] = useState(false);

  const [payTarget, setPayTarget] = useState<Purchase | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [paying, setPaying] = useState(false);

  const addRow = () =>
    setRows((r) => [...r, { productId: '', quantity: '1', rate: '', gstPercent: '5' }]);

  const removeRow = (idx: number) => setRows((r) => r.filter((_, i) => i !== idx));

  const updateRow = (idx: number, field: string, val: string) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [field]: val };
        if (field === 'productId') {
          const prod = products.find((p) => p.id === val);
          if (prod) {
            next.rate = String(prod.purchasePrice);
            next.gstPercent = String(prod.gstPercent);
          }
        }
        return next;
      })
    );
  };

  const computedItems: PurchaseItem[] = rows
    .filter((r) => r.productId && Number(r.quantity) > 0)
    .map((r) => {
      const prod = products.find((p) => p.id === r.productId)!;
      const qty = Number(r.quantity) || 0;
      const rate = Number(r.rate) || 0;
      const gstPct = Number(r.gstPercent) || 0;
      const taxable = round2(qty * rate);
      const gstAmt = round2((taxable * gstPct) / 100);
      return {
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        hsnCode: prod.hsnCode,
        unit: prod.unit,
        quantity: qty,
        purchaseRate: rate,
        gstPercent: gstPct,
        discount: 0,
        taxableAmount: taxable,
        gstAmount: gstAmt,
        totalAmount: round2(taxable + gstAmt),
      };
    });

  const estGrandTotal = round2(
    Math.max(
      0,
      computedItems.reduce((a, i) => a + i.totalAmount, 0) - (Number(discount) || 0)
    )
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (computedItems.length === 0) {
      showToast('Select at least one product with valid quantity.', 'error');
      return;
    }
    setSaving(true);
    try {
      await createPurchaseTransaction({
        purchaseInvoiceNo: invoiceNo || `PUR-${Date.now().toString().slice(-6)}`,
        purchaseDate: date,
        supplierId: '',
        supplierName: vendorName.trim() || 'Direct Purchase',
        supplierGstin: '',
        items: computedItems,
        discount: Number(discount) || 0,
        paidAmount: paidAmount === '' ? estGrandTotal : Number(paidAmount) || 0,
        notes,
        actor,
      });
      showToast('Purchase recorded and inventory incremented.', 'success');
      setModalOpen(false);
      setInvoiceNo('');
      setVendorName('');
      setNotes('');
      setPaidAmount('');
      setRows([{ productId: '', quantity: '1', rate: '', gstPercent: '5' }]);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save purchase.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setPaying(true);
    try {
      await recordSupplierPayment(payTarget.id, Number(payAmount) || 0, actor);
      showToast('Purchase payment recorded.', 'success');
      setPayTarget(null);
      setPayAmount('');
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">
          Recording a purchase atomically increments stock and logs inward movement.
        </p>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" />
          Record Purchase
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Invoice No</th>
                <th className="py-3 px-3 text-left font-medium">Date</th>
                <th className="py-3 px-3 text-left font-medium">Vendor / Bill From</th>
                <th className="py-3 px-3 text-right font-medium">Items</th>
                <th className="py-3 px-3 text-right font-medium">GST</th>
                <th className="py-3 px-3 text-right font-medium">Total</th>
                <th className="py-3 px-3 text-right font-medium">Paid</th>
                <th className="py-3 px-3 text-left font-medium">Status</th>
                <th className="py-3 px-4 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {purchases.map((p) => {
                const due = round2(p.grandTotal - p.paidAmount);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                      {p.purchaseInvoiceNo}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">
                      {formatDateDisplay(p.purchaseDate)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800">
                      <div>{p.supplierName}</div>
                      {p.supplierGstin && (
                        <div className="text-[10px] font-mono text-slate-400">{p.supplierGstin}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{p.items.length}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                      {formatINR(p.totalGst)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                      {formatINR(p.grandTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                      {formatINR(p.paidAmount)}
                    </td>
                    <td className="py-2.5 px-3 uppercase text-[10px] font-semibold">
                      <span
                        className={
                          p.paymentStatus === 'paid'
                            ? 'text-emerald-700'
                            : p.paymentStatus === 'partial'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }
                      >
                        {p.paymentStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {due > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(p);
                            setPayAmount(String(due));
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                        >
                          <IndianRupee className="w-3 h-3" />
                          Pay {formatINR(due)}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {purchases.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No purchase entries recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Purchase Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Purchase"
        subtitle="Automatically increases inventory for all line items."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Bill / Invoice No *</label>
              <input
                required
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="e.g. PUR-2026-102"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Date *</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vendor / Bill From</label>
              <input
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="e.g. Direct Purchase"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">Purchase Items</span>
              <button
                type="button"
                onClick={addRow}
                className="text-teal-700 font-medium hover:underline"
              >
                + Add Line Item
              </button>
            </div>
            {rows.map((row, idx) => (
              <div
                key={idx}
                className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center p-2.5 sm:p-0 border sm:border-0 border-slate-200 rounded-lg bg-slate-50/50 sm:bg-transparent"
              >
                <select
                  value={row.productId}
                  onChange={(e) => updateRow(idx, 'productId', e.target.value)}
                  className="col-span-2 sm:col-span-5 px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select Product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={row.quantity}
                  onChange={(e) => updateRow(idx, 'quantity', e.target.value)}
                  placeholder="Qty"
                  className="col-span-1 sm:col-span-2 px-2 py-2 border border-slate-300 rounded-lg font-mono text-right bg-white"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={row.rate}
                  onChange={(e) => updateRow(idx, 'rate', e.target.value)}
                  placeholder="Rate ₹"
                  className="col-span-1 sm:col-span-2 px-2 py-2 border border-slate-300 rounded-lg font-mono text-right bg-white"
                />
                <input
                  type="number"
                  min="0"
                  value={row.gstPercent}
                  onChange={(e) => updateRow(idx, 'gstPercent', e.target.value)}
                  placeholder="GST%"
                  className="col-span-1 sm:col-span-2 px-2 py-2 border border-slate-300 rounded-lg font-mono text-right bg-white"
                />
                <button
                  type="button"
                  onClick={() => removeRow(idx)}
                  disabled={rows.length === 1}
                  className="col-span-1 flex justify-end sm:justify-center text-slate-400 hover:text-red-600 disabled:opacity-30 p-1"
                  aria-label="Remove line item"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 pt-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Bill Discount (₹)</label>
              <input
                type="number"
                min="0"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Paid Now (₹)</label>
              <input
                type="number"
                min="0"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                placeholder={`Default: ${estGrandTotal}`}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex flex-col justify-end text-right font-mono">
              <span className="text-[11px] font-sans text-slate-500">Grand Total (incl. GST)</span>
              <span className="text-lg font-bold text-slate-900">{formatINR(estGrandTotal)}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
            >
              {saving ? 'Recording...' : 'Save Purchase & Update Stock'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Settle Payment — ${payTarget?.purchaseInvoiceNo || ''}`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handlePaySubmit} className="space-y-3 text-xs">
          <div className="text-slate-600">
            Balance Due:{' '}
            <strong className="font-mono text-slate-900">
              {payTarget ? formatINR(payTarget.grandTotal - payTarget.paidAmount) : ''}
            </strong>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Payment Amount (₹) *</label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={paying}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {paying ? 'Saving...' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
