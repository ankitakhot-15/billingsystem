import React, { useState } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Tags,
  Boxes,
  FileSpreadsheet,
  Users,
  ClipboardList,
  Receipt,
  BarChart3,
  UserCog,
  Settings,
  LogOut,
  Menu,
  X,
  RefreshCw,
} from 'lucide-react';
import type { AppPage, ShopSettings } from '../types';
import { useAuth } from '../context/AuthContext';

interface NavItem {
  id: AppPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pos', label: 'Billing / POS', icon: ShoppingCart },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'categories', label: 'Categories', icon: Tags, adminOnly: true },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'import', label: 'Import Products', icon: FileSpreadsheet, adminOnly: true },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'purchases', label: 'Purchases', icon: ClipboardList, adminOnly: true },
  { id: 'sales', label: 'Sales / Invoices', icon: Receipt },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'staff', label: 'Staff Management', icon: UserCog, adminOnly: true },
  { id: 'settings', label: 'Settings', icon: Settings, adminOnly: true },
];

interface AppShellProps {
  page: AppPage;
  onNavigate: (page: AppPage) => void;
  settings: ShopSettings;
  onRefresh: () => void;
  refreshing: boolean;
  children: React.ReactNode;
}

export function AppShell({
  page,
  onNavigate,
  settings,
  onRefresh,
  refreshing,
  children,
}: AppShellProps) {
  const { appUser, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdmin = appUser?.role !== 'staff';
  const activeNav = NAV_ITEMS.find((n) => n.id === page);

  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const handleNavClick = (id: AppPage) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200 select-none">
      {/* Brand */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-teal-600 flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4 text-white" />
          </div>
          <span className="text-base font-bold text-white truncate">SmartBill GST</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account footer */}
      <div className="p-3 border-t border-slate-800 shrink-0">
        <div className="px-3 py-2 mb-1">
          <div className="text-xs font-semibold text-white truncate">
            {appUser?.displayName || 'Admin'}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {appUser?.role === 'staff' ? 'Staff' : 'Admin'} · {appUser?.email}
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-dvh w-full max-w-full flex bg-[#F7F8FA] overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 h-full overflow-hidden no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] h-full z-50">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="h-16 shrink-0 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 truncate hidden sm:inline">{settings.shopName}</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {activeNav?.label || 'Dashboard'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {page !== 'pos' && (
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>New Bill</span>
              </button>
            )}
          </div>
        </header>

        <main
          className={
            page === 'pos'
              ? 'flex-1 min-h-0 min-w-0 w-full overflow-y-auto lg:overflow-hidden overflow-x-hidden overscroll-y-contain'
              : 'flex-1 min-h-0 min-w-0 w-full overflow-y-auto overflow-x-hidden overscroll-y-contain'
          }
        >
          <div
            className={
              page === 'pos'
                ? 'w-full max-w-[1680px] mx-auto p-3 sm:p-4 lg:p-5 lg:h-full min-w-0'
                : 'w-full max-w-[1600px] mx-auto p-3 sm:p-5 lg:p-6 min-w-0'
            }
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
