import React, { useState } from 'react';
import { Save, KeyRound } from 'lucide-react';
import type { AppUser, GstMode, ShopSettings } from '../types';
import { updateShopSettings } from '../services/firestoreService';
import { INDIAN_STATES, GST_RATES } from '../utils/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface SettingsPageProps {
  settings: ShopSettings;
  actor: AppUser;
  onSaved: (next: ShopSettings) => void;
}

export function SettingsPage({
  settings,
  actor,
  onSaved,
}: SettingsPageProps) {
  const { showToast } = useToast();
  const { changePassword, updateDisplayName } = useAuth();

  const [form, setForm] = useState<ShopSettings>(settings);
  const [saving, setSaving] = useState(false);

  const [profileName, setProfileName] = useState(actor.displayName);
  const [newPassword, setNewPassword] = useState('');
  const [updatingAuth, setUpdatingAuth] = useState(false);

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateShopSettings(form, actor);
      onSaved(form);
      showToast('Shop settings saved successfully.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingAuth(true);
    try {
      if (profileName.trim() && profileName.trim() !== actor.displayName) {
        await updateDisplayName(profileName.trim());
      }
      if (newPassword) {
        if (newPassword.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        await changePassword(newPassword);
        setNewPassword('');
      }
      showToast('Account settings updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update account.', 'error');
    } finally {
      setUpdatingAuth(false);
    }
  };

  return (
    <div className="space-y-6 w-full max-w-4xl min-w-0">
      {/* Shop & GST Configuration */}
      <form
        onSubmit={handleSaveShop}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 text-xs"
      >
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Shop & GST Invoice Settings</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Printed on 58mm/80mm thermal receipts and A4 GST tax invoices.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Shop Name *</label>
            <input
              required
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Tagline</label>
            <input
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Address</label>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">City & PIN</label>
            <input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Contact Number</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Email</label>
            <input
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
            <input
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">FSSAI License No (Optional)</label>
            <input
              value={form.fssaiNo}
              onChange={(e) => setForm({ ...form, fssaiNo: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">State & Code</label>
            <select
              value={form.state}
              onChange={(e) => {
                const st = INDIAN_STATES.find((s) => s.name === e.target.value);
                setForm({ ...form, state: e.target.value, stateCode: st?.code || form.stateCode });
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.name}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">UPI ID (Optional)</label>
            <input
              value={form.upiId}
              onChange={(e) => setForm({ ...form, upiId: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-slate-200 pt-4">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Invoice Prefix</label>
            <input
              value={form.invoicePrefix}
              onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Next Invoice #</label>
            <input
              type="number"
              min="1"
              value={form.nextInvoiceSeq}
              onChange={(e) =>
                setForm({ ...form, nextInvoiceSeq: Number(e.target.value) || 1001 })
              }
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Default GST Mode</label>
            <select
              value={form.defaultGstMode}
              onChange={(e) => setForm({ ...form, defaultGstMode: e.target.value as GstMode })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="inclusive">Inclusive</option>
              <option value="exclusive">Exclusive</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Default Print Format</label>
            <select
              value={form.thermalWidth}
              onChange={(e) =>
                setForm({ ...form, thermalWidth: e.target.value as ShopSettings['thermalWidth'] })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="58mm">58mm Thermal</option>
              <option value="80mm">80mm Thermal</option>
              <option value="a4">A4 GST Invoice</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Default GST Slab</label>
            <select
              value={form.defaultGstRate}
              onChange={(e) => setForm({ ...form, defaultGstRate: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
            >
              {GST_RATES.map((r) => (
                <option key={r} value={r}>{r}%</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Receipt Footer</label>
            <input
              value={form.receiptFooter}
              onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enableRoundOff}
              onChange={(e) => setForm({ ...form, enableRoundOff: e.target.checked })}
              className="rounded border-slate-300 text-teal-700"
            />
            Auto round-off net invoice total to nearest ₹1
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Account & Password */}
      <form
        onSubmit={handleUpdateAccount}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <KeyRound className="w-4 h-4 text-slate-600" />
          <h2 className="text-base font-semibold text-slate-900">Admin Account & Password</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Display Name</label>
            <input
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              New Password (leave blank to keep current)
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={updatingAuth}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
          >
            {updatingAuth ? 'Updating...' : 'Update Account'}
          </button>
        </div>
      </form>
    </div>
  );
}
