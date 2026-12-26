import React, { useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2, Download, Upload, Package } from 'lucide-react';
import type { AppUser, Category, Product } from '../types';
import { formatINR, formatQty, GST_RATES, PRODUCT_UNITS } from '../utils/format';
import { PRODUCT_IMAGE_GALLERY, resolveProductImage } from '../utils/productImages';
import { deleteProduct, saveProduct } from '../services/firestoreService';
import { exportToExcel } from '../utils/exportExcel';
import { useToast } from '../context/ToastContext';
import { ConfirmDialog, Modal } from '../components/Modal';

interface ProductsPageProps {
  products: Product[];
  categories: Category[];
  actor: AppUser;
  onChanged: () => void;
  onOpenImport?: () => void;
}

const EMPTY_FORM = {
  id: '',
  name: '',
  sku: '',
  barcode: '',
  hsnCode: '',
  category: 'Sweets',
  brand: '',
  description: '',
  purchasePrice: '',
  sellingPrice: '',
  mrp: '',
  gstPercent: '5',
  unit: 'KG',
  openingStock: '0',
  currentStock: '0',
  minStockAlert: '5',
  expiryDate: '',
  imageUrl: '',
  status: 'active' as 'active' | 'inactive',
};

export function ProductsPage({ products, categories, actor, onChanged, onOpenImport }: ProductsPageProps) {
  const { showToast } = useToast();
  const isAdmin = actor.role === 'admin';

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [brandFilter, setBrandFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'low' | 'out'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'price_asc' | 'price_desc' | 'stock'>('name');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const brands = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => { if (p.brand) set.add(p.brand); });
    return Array.from(set).sort();
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (catFilter !== 'All' && p.category !== catFilter) return false;
      if (brandFilter !== 'All' && p.brand !== brandFilter) return false;
      if (stockFilter === 'out' && p.currentStock > 0) return false;
      if (stockFilter === 'low' && !(p.currentStock > 0 && p.currentStock <= p.minStockAlert)) return false;
      if (stockFilter === 'in' && p.currentStock <= p.minStockAlert) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.sellingPrice - b.sellingPrice;
      if (sortBy === 'price_desc') return b.sellingPrice - a.sellingPrice;
      if (sortBy === 'stock') return a.currentStock - b.currentStock;
      return a.name.localeCompare(b.name);
    });
  }, [products, search, catFilter, brandFilter, stockFilter, sortBy]);

  const openAdd = () => {
    setForm({
      ...EMPTY_FORM,
      category: categories[0]?.name || 'General',
    });
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setForm({
      id: p.id,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      hsnCode: p.hsnCode,
      category: p.category,
      brand: p.brand,
      description: p.description,
      purchasePrice: String(p.purchasePrice),
      sellingPrice: String(p.sellingPrice),
      mrp: String(p.mrp),
      gstPercent: String(p.gstPercent),
      unit: p.unit,
      openingStock: String(p.openingStock),
      currentStock: String(p.currentStock),
      minStockAlert: String(p.minStockAlert),
      expiryDate: p.expiryDate || '',
      imageUrl: p.imageUrl || '',
      status: p.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const opening = parseFloat(form.openingStock) || 0;
      const current = form.id ? parseFloat(form.currentStock) || 0 : opening;
      await saveProduct(
        {
          id: form.id || undefined,
          name: form.name,
          sku: form.sku,
          barcode: form.barcode,
          hsnCode: form.hsnCode,
          category: form.category,
          brand: form.brand,
          description: form.description,
          purchasePrice: parseFloat(form.purchasePrice) || 0,
          sellingPrice: parseFloat(form.sellingPrice) || 0,
          mrp: parseFloat(form.mrp) || parseFloat(form.sellingPrice) || 0,
          gstPercent: parseFloat(form.gstPercent) || 0,
          unit: form.unit,
          openingStock: opening,
          currentStock: current,
          minStockAlert: parseFloat(form.minStockAlert) || 0,
          expiryDate: form.expiryDate,
          imageUrl: form.imageUrl,
          status: form.status,
        },
        actor
      );
      showToast(form.id ? 'Product updated.' : 'Product added.', 'success');
      setModalOpen(false);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save product.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProduct(deleteTarget.id, deleteTarget.name, actor);
      showToast(`Deleted "${deleteTarget.name}".`, 'success');
      setDeleteTarget(null);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete product.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = () => {
    exportToExcel(
      filtered.map((p) => ({
        'Product Name': p.name,
        SKU: p.sku,
        Barcode: p.barcode,
        HSN: p.hsnCode,
        Category: p.category,
        Brand: p.brand,
        Unit: p.unit,
        'Purchase Price': p.purchasePrice,
        'Selling Price': p.sellingPrice,
        MRP: p.mrp,
        'GST %': p.gstPercent,
        'Current Stock': p.currentStock,
        'Min Stock Alert': p.minStockAlert,
        Status: p.status,
      })),
      'products-catalog.xlsx',
      'Products'
    );
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, SKU, barcode, HSN..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && onOpenImport && (
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Excel
              </button>
            )}
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Product
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
          >
            <option value="All">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
          >
            <option value="All">All Brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
          >
            <option value="all">All Stock States</option>
            <option value="in">Healthy Stock</option>
            <option value="low">Low Stock</option>
            <option value="out">Out of Stock</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
          >
            <option value="name">Sort: Name</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="stock">Stock: Low to High</option>
          </select>
          <span className="ml-auto text-slate-500 font-mono tabular-nums">
            {filtered.length} products
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Product</th>
                <th className="py-3 px-3 text-left font-medium">SKU / HSN</th>
                <th className="py-3 px-3 text-left font-medium">Category</th>
                <th className="py-3 px-3 text-right font-medium">Purchase</th>
                <th className="py-3 px-3 text-right font-medium">Selling</th>
                <th className="py-3 px-3 text-right font-medium">GST</th>
                <th className="py-3 px-3 text-right font-medium">Stock</th>
                {isAdmin && <th className="py-3 px-4 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {filtered.map((p) => {
                const isOut = p.currentStock <= 0;
                const isLow = p.currentStock > 0 && p.currentStock <= p.minStockAlert;
                const imgUrl = resolveProductImage(p);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center border border-slate-200/70">
                          {imgUrl ? (
                            <img
                              src={imgUrl}
                              alt={p.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {p.brand || 'Unbranded'}
                            {p.barcode ? ` · ${p.barcode}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">
                      <div>{p.sku}</div>
                      <div className="text-[10px] text-slate-400">HSN {p.hsnCode || '-'}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{p.category}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                      {formatINR(p.purchasePrice)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                      {formatINR(p.sellingPrice)}
                      <span className="text-[10px] font-normal text-slate-400">/{p.unit}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                      {p.gstPercent}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <span
                        className={`font-semibold ${
                          isOut ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatQty(p.currentStock, p.unit)}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="p-1.5 text-slate-500 hover:text-teal-700 rounded"
                          title="Edit product"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="p-1.5 text-slate-500 hover:text-red-600 rounded"
                          title="Delete product"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="py-10 text-center text-slate-400">
                    No products match your search criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Product Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Product' : 'Add New Product'}
        subtitle="Unique SKU is enforced across your inventory."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Product Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Kaju Katli"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Product Code / SKU *</label>
              <input
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })}
                placeholder="e.g. SWE001"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Barcode</label>
              <input
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                placeholder="e.g. 8901234000011"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">HSN Code</label>
              <input
                value={form.hsnCode}
                onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
                placeholder="e.g. 210690"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Category *</label>
              <input
                list="product-categories"
                required
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="product-categories">
                {categories.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Brand</label>
              <input
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                placeholder="e.g. Jodhpur Misthan"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Unit *</label>
              <select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 pt-2 border-t border-slate-200">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Purchase Price (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.purchasePrice}
                onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Selling Price (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">MRP (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.mrp}
                onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">GST %</label>
              <select
                value={form.gstPercent}
                onChange={(e) => setForm({ ...form, gstPercent: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
              >
                {GST_RATES.map((r) => (
                  <option key={r} value={r}>{r}%</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            {!form.id ? (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Opening Stock</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.openingStock}
                  onChange={(e) => setForm({ ...form, openingStock: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            ) : (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Current Stock</label>
                <input
                  type="number"
                  step="0.01"
                  disabled
                  value={form.currentStock}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 bg-slate-50 rounded-lg text-slate-500"
                />
              </div>
            )}
            <div>
              <label className="block font-medium text-slate-700 mb-1">Min Stock Alert</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.minStockAlert}
                onChange={(e) => setForm({ ...form, minStockAlert: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Expiry Date</label>
              <input
                type="date"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <label className="block font-medium text-slate-700">
                Quick Bakery & Sweets Gallery
              </label>
              {form.imageUrl && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, imageUrl: '' })}
                  className="text-[11px] font-medium text-slate-500 hover:text-red-600"
                >
                  Clear photo
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {PRODUCT_IMAGE_GALLERY.map((asset) => {
                const selected = form.imageUrl === asset.url;
                return (
                  <button
                    key={asset.url}
                    type="button"
                    onClick={() => setForm({ ...form, imageUrl: asset.url })}
                    title={`${asset.label} (${asset.category})`}
                    className={`group rounded-lg overflow-hidden border text-left transition-all ${
                      selected
                        ? 'border-teal-700 ring-2 ring-teal-600/30'
                        : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <div className="aspect-square bg-slate-100 overflow-hidden">
                      <img
                        src={asset.url}
                        alt={asset.label}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="px-1 py-1 text-[10px] leading-tight text-slate-600 truncate bg-white">
                      {asset.label.split(' ')[0]}
                    </div>
                  </button>
                );
              })}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Or Custom Image URL</label>
              <input
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                placeholder="https://... (leave empty to auto-match bakery/sweets photo by name)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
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
              {saving ? 'Saving...' : form.id ? 'Update Product' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Product"
        description={`Are you sure you want to delete "${deleteTarget?.name}" (${deleteTarget?.sku})? Historical invoices will retain their snapshot.`}
        confirmLabel="Delete"
        danger
        busy={deleting}
      />
    </div>
  );
}
