import React, { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import type { AppUser, Category, Product } from '../types';
import { removeCategory, saveCategory } from '../services/firestoreService';
import { GST_RATES } from '../utils/format';
import { useToast } from '../context/ToastContext';
import { ConfirmDialog, Modal } from '../components/Modal';

interface CategoriesPageProps {
  categories: Category[];
  products: Product[];
  actor: AppUser;
  onChanged: () => void;
}

export function CategoriesPage({ categories, products, actor, onChanged }: CategoriesPageProps) {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultHsn, setDefaultHsn] = useState('');
  const [defaultGstPercent, setDefaultGstPercent] = useState('5');
  const [saving, setSaving] = useState(false);
  const [delTarget, setDelTarget] = useState<Category | null>(null);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setDefaultHsn('');
    setDefaultGstPercent('5');
    setModalOpen(true);
  };

  const openEdit = (c: Category) => {
    setEditing(c);
    setName(c.name);
    setDescription(c.description || '');
    setDefaultHsn(c.defaultHsn || '');
    setDefaultGstPercent(String(c.defaultGstPercent ?? 5));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await saveCategory(
        {
          id: editing?.id,
          name,
          description,
          defaultHsn,
          defaultGstPercent: Number(defaultGstPercent),
        },
        actor
      );
      showToast(editing ? 'Category updated.' : 'Category created.', 'success');
      setModalOpen(false);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save category.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!delTarget) return;
    try {
      await removeCategory(delTarget.id, delTarget.name, actor);
      showToast(`Deleted "${delTarget.name}".`, 'success');
      setDelTarget(null);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete category.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">
          Organize products with default HSN codes and GST slabs.
        </p>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Category
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <th className="py-3 px-4 text-left font-medium">Category</th>
              <th className="py-3 px-3 text-left font-medium">Description</th>
              <th className="py-3 px-3 text-left font-medium">Default HSN</th>
              <th className="py-3 px-3 text-right font-medium">Default GST</th>
              <th className="py-3 px-3 text-right font-medium">Products</th>
              <th className="py-3 px-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {categories.map((c) => {
              const count = products.filter((p) => p.category === c.name).length;
              return (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-semibold text-slate-900">{c.name}</td>
                  <td className="py-3 px-3 text-slate-600">{c.description || '-'}</td>
                  <td className="py-3 px-3 font-mono text-slate-600">{c.defaultHsn || '-'}</td>
                  <td className="py-3 px-3 text-right font-mono text-slate-700">
                    {c.defaultGstPercent ?? 0}%
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-900">{count}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="p-1.5 text-slate-500 hover:text-teal-700"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDelTarget(c)}
                      className="p-1.5 text-slate-500 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {categories.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-400">
                  No categories created yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Category' : 'Add Category'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Category Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Default HSN</label>
              <input
                value={defaultHsn}
                onChange={(e) => setDefaultHsn(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Default GST %</label>
              <select
                value={defaultGstPercent}
                onChange={(e) => setDefaultGstPercent(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
              >
                {GST_RATES.map((r) => (
                  <option key={r} value={r}>{r}%</option>
                ))}
              </select>
            </div>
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

      <ConfirmDialog
        open={Boolean(delTarget)}
        onClose={() => setDelTarget(null)}
        onConfirm={handleDelete}
        title="Delete Category"
        description={`Delete category "${delTarget?.name}"? Existing products keep their category text.`}
        confirmLabel="Delete"
        danger
      />
    </div>
  );
}
