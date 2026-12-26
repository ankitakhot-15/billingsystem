import { useState } from 'react';
import { Shield, History } from 'lucide-react';
import type { AppUser, AuditLog, UserRole } from '../types';
import { logAudit, saveUserProfile } from '../services/firestoreService';
import { formatDateTimeDisplay } from '../utils/format';
import { useToast } from '../context/ToastContext';

interface StaffPageProps {
  users: AppUser[];
  auditLogs: AuditLog[];
  actor: AppUser;
  onChanged: () => void;
}

export function StaffPage({ users, auditLogs, actor, onChanged }: StaffPageProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'users' | 'audit'>('users');
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleRoleChange = async (user: AppUser, role: UserRole) => {
    setBusyId(user.id);
    try {
      await saveUserProfile({ ...user, role, updatedAt: new Date().toISOString() });
      await logAudit({
        action: 'UPDATE_USER_ROLE',
        entity: 'users',
        entityId: user.id,
        details: `Changed role for ${user.email} to ${role}`,
        userName: actor.displayName,
        userRole: actor.role,
      });
      showToast(`Updated ${user.displayName}'s role to ${role}.`, 'success');
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update role.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (user: AppUser) => {
    if (user.id === actor.id) {
      showToast('You cannot deactivate your own active session.', 'error');
      return;
    }
    setBusyId(user.id);
    try {
      await saveUserProfile({
        ...user,
        active: !user.active,
        updatedAt: new Date().toISOString(),
      });
      await logAudit({
        action: user.active ? 'DEACTIVATE_USER' : 'ACTIVATE_USER',
        entity: 'users',
        entityId: user.id,
        details: `${user.active ? 'Deactivated' : 'Activated'} account ${user.email}`,
        userName: actor.displayName,
        userRole: actor.role,
      });
      showToast(`${user.displayName} ${user.active ? 'deactivated' : 'activated'}.`, 'success');
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Team & Roles ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'audit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Audit Trail ({auditLogs.length})
          </button>
        </div>
      </div>

      {tab === 'users' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 text-xs text-slate-600">
            Staff accounts can sign up on the login screen. Admins control roles, pricing, stock
            adjustments, imports, and settings.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 text-left font-medium">User</th>
                  <th className="py-3 px-3 text-left font-medium">Email</th>
                  <th className="py-3 px-3 text-left font-medium">Role</th>
                  <th className="py-3 px-3 text-left font-medium">Status</th>
                  <th className="py-3 px-4 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {u.displayName}
                      {u.id === actor.id && (
                        <span className="ml-1.5 text-[10px] font-normal text-teal-700">(You)</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-600 font-mono">{u.email}</td>
                    <td className="py-3 px-3">
                      <select
                        value={u.role}
                        disabled={busyId === u.id || u.id === actor.id}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        className="px-2 py-1 border border-slate-300 rounded bg-white text-xs disabled:opacity-60"
                      >
                        <option value="admin">Admin</option>
                        <option value="staff">Staff</option>
                      </select>
                    </td>
                    <td className="py-3 px-3 font-medium">
                      {u.active !== false ? (
                        <span className="text-emerald-700">Active</span>
                      ) : (
                        <span className="text-red-600">Disabled</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {u.id !== actor.id && (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => handleToggleActive(u)}
                          className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                        >
                          {u.active !== false ? 'Disable' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 text-left font-medium">Timestamp</th>
                  <th className="py-3 px-3 text-left font-medium">Action</th>
                  <th className="py-3 px-3 text-left font-medium">Details</th>
                  <th className="py-3 px-4 text-left font-medium">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateTimeDisplay(log.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{log.details}</td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {log.userName} ({log.userRole})
                    </td>
                  </tr>
                ))}
                {auditLogs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-400">
                      No audit trail entries recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
