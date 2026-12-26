import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2, History } from 'lucide-react';
import type { AppUser, Customer, Sale } from '../types';
import { deleteCustomer, saveCustomer } from '../services/firestoreService';
import { formatDateDisplay, formatINR } from '../utils/format';
import { useToast } from '../context/ToastContext';
import { ConfirmDialog, Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';

interface CustomersPageProps {
  customers: Customer[];
  sales: Sale[];
  actor: AppUser;
  onChanged: () => void;
  onViewInvoice: (sale: Sale) => void;
}

export function CustomersPage({
  customers,
  sales,
  actor,
  onChanged,
  onViewInvoice,
}: CustomersPageProps) {
  const { showToast } = useToast();
  const isAdmin = actor.role === 'admin';

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [saving, setSaving] = useState(false);
  const [delTarget, setDelTarget] = useState<Customer | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Customer | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [historyPage, setHistoryPage] = useState(1);
  const historyPageSize = 8;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q)
    );
  }, [customers, search]);

  useEffect(() => {
    setPage(1);
  }, [search, pageSize]);

  useEffect(() => {
    setHistoryPage(1);
  }, [historyTarget]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedCustomers = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const customerBills = useMemo(() => {
    if (!historyTarget) return [];
    return sales.filter((s) => s.customerId === historyTarget.id);
  }, [sales, historyTarget]);

  const historyTotalPages = Math.max(1, Math.ceil(customerBills.length / historyPageSize));
  const safeHistoryPage = Math.min(historyPage, historyTotalPages);
  const paginatedBills = useMemo(() => {
    const start = (safeHistoryPage - 1) * historyPageSize;
    return customerBills.slice(start, start + historyPageSize);
  }, [customerBills, safeHistoryPage]);

  const customerPaidSummary = useMemo(() => {
    let paid = 0;
    let pending = 0;
    for (const b of customerBills) {
      if (b.status !== 'completed') continue;
      if (b.paymentMethod === 'Credit' || b.paymentStatus === 'pending') pending += b.grandTotal || 0;
      else paid += b.grandTotal || 0;
    }
    return { paid, pending };
  }, [customerBills]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setMobile('');
    setEmail('');
    setAddress('');
    setGstin('');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setMobile(c.mobile);
    setEmail(c.email);
    setAddress(c.address);
    setGstin(c.gstin);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveCustomer(
        {
          id: editing?.id,
          name,
          mobile,
          email,
          address,
          gstin,
          totalPurchases: editing?.totalPurchases,
          visitCount: editing?.visitCount,
        },
        actor
      );
      showToast(editing ? 'Customer updated.' : 'Customer added.', 'success');
      setModalOpen(false);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save customer.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!delTarget) return;
    try {
      await deleteCustomer(delTarget.id, delTarget.name, actor);
      showToast(`Deleted "${delTarget.name}".`, 'success');
      setDelTarget(null);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete customer.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer name, mobile, GSTIN..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Customer
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Customer</th>
                <th className="py-3 px-3 text-left font-medium">Mobile</th>
                <th className="py-3 px-3 text-left font-medium">GSTIN</th>
                <th className="py-3 px-3 text-right font-medium">Visits</th>
                <th className="py-3 px-3 text-right font-medium">Total Purchases</th>
                <th className="py-3 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {paginatedCustomers.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900">{c.name}</div>
                    <div className="text-[11px] text-slate-400">{c.address || c.email || '-'}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-700">{c.mobile || '-'}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600">{c.gstin || '-'}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{c.visitCount || 0}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                    {formatINR(c.totalPurchases || 0)}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setHistoryTarget(c)}
                      className="p-1.5 text-slate-500 hover:text-teal-700"
                      title="Purchase history"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="p-1.5 text-slate-500 hover:text-teal-700"
                      title="Edit customer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDelTarget(c)}
                        className="p-1.5 text-slate-500 hover:text-red-600"
                        title="Delete customer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {paginatedCustomers.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No customers found. Walk-in customers can be billed directly from POS.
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
          pageSizeOptions={[10, 25, 50]}
          itemLabel="customers"
        />
      </div>

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Add Customer'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Mobile</label>
              <input
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Address</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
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
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {/* History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={`Payment & Bill History — ${historyTarget?.name || ''}`}
        subtitle={`${customerBills.length} total bills`}
        maxWidth="max-w-xl"
      >
        {customerBills.length > 0 && (
          <div className="grid grid-cols-2 gap-3 mb-3 pb-3 border-b border-slate-200 text-xs">
            <div>
              <div className="text-slate-500">Total Paid</div>
              <div className="font-mono font-bold text-sm text-emerald-700 tabular-nums">
                {formatINR(customerPaidSummary.paid)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-slate-500">Pending Credit</div>
              <div className="font-mono font-bold text-sm text-amber-700 tabular-nums">
                {formatINR(customerPaidSummary.pending)}
              </div>
            </div>
          </div>
        )}
        <div className="divide-y divide-slate-100 text-xs">
          {paginatedBills.map((b) => {
            const isPending = b.status === 'completed' && (b.paymentMethod === 'Credit' || b.paymentStatus === 'pending');
            const label =
              b.status === 'cancelled'
                ? 'Cancelled'
                : b.status === 'returned'
                  ? 'Returned'
                  : isPending
                    ? 'Pending'
                    : 'Paid';
            const color =
              label === 'Paid'
                ? 'text-emerald-700'
                : label === 'Cancelled'
                  ? 'text-red-700'
                  : 'text-amber-700';

            return (
              <div
                key={b.id}
                onClick={() => { setHistoryTarget(null); onViewInvoice(b); }}
                className="py-3 flex items-center justify-between hover:bg-slate-50 px-2 rounded cursor-pointer"
              >
                <div>
                  <div className="font-mono font-semibold text-teal-700">{b.invoiceNo}</div>
                  <div className="text-slate-500">
                    {formatDateDisplay(b.date)} · {b.paymentMethod} · {b.items.length} items
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold text-slate-900">{formatINR(b.grandTotal)}</div>
                  <div className={`text-[10px] font-semibold uppercase ${color}`}>{label}</div>
                </div>
              </div>
            );
          })}
          {customerBills.length === 0 && (
            <p className="py-8 text-center text-slate-400">No invoices found for this customer.</p>
          )}
        </div>
        {customerBills.length > historyPageSize && (
          <div className="mt-3 -mx-5 -mb-4">
            <Pagination
              currentPage={safeHistoryPage}
              totalItems={customerBills.length}
              pageSize={historyPageSize}
              onPageChange={setHistoryPage}
              itemLabel="bills"
            />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(delTarget)}
        onClose={() => setDelTarget(null)}
        onConfirm={handleDelete}
        title="Delete Customer"
        description={`Delete "${delTarget?.name}"? Existing invoices will retain their customer name snapshot.`}
        confirmLabel="Delete"
        danger
      />
    </div>
  );
}
