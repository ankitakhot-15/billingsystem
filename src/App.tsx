import { useCallback, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { AppShell } from './components/AppShell';
import { InvoiceModal } from './components/InvoiceModal';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { PosPage } from './pages/PosPage';
import { ProductsPage } from './pages/ProductsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { InventoryPage } from './pages/InventoryPage';
import { ImportPage } from './pages/ImportPage';
import { CustomersPage } from './pages/CustomersPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { SalesPage } from './pages/SalesPage';
import { ReportsPage } from './pages/ReportsPage';
import { StaffPage } from './pages/StaffPage';
import { SettingsPage } from './pages/SettingsPage';
import {
  DEFAULT_SHOP_SETTINGS,
  fetchAllUsers,
  fetchAuditLogs,
  fetchCategories,
  fetchCustomers,
  fetchImportHistory,
  fetchProducts,
  fetchPurchases,
  fetchSales,
  fetchShopSettings,
  fetchStockMovements,
  seedSampleStoreData,
} from './services/firestoreService';
import { parseFirestoreErrorMessage } from './lib/firebase';
import type {
  AppPage,
  AppUser,
  AuditLog,
  Category,
  Customer,
  ImportHistoryRecord,
  Product,
  Purchase,
  Sale,
  ShopSettings,
  StockMovement,
} from './types';

function Workspace() {
  const { appUser, authReady } = useAuth();
  const { showToast } = useToast();

  const [page, setPage] = useState<AppPage>('dashboard');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [permissionBanner, setPermissionBanner] = useState<string | null>(null);

  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SHOP_SETTINGS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [importHistory, setImportHistory] = useState<ImportHistoryRecord[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<Sale | null>(null);

  const loadAllData = useCallback(async (isRefresh = false) => {
    if (!appUser) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setPermissionBanner(null);

    try {
      const [
        sSettings,
        sCats,
        sProds,
        sMovs,
        sCusts,
        sPurs,
        sSales,
      ] = await Promise.all([
        fetchShopSettings(),
        fetchCategories(),
        fetchProducts(),
        fetchStockMovements(250),
        fetchCustomers(),
        fetchPurchases(200),
        fetchSales(1000),
      ]);

      setSettings(sSettings);
      setCategories(sCats);
      setProducts(sProds);
      setMovements(sMovs);
      setCustomers(sCusts);
      setPurchases(sPurs);
      setSales(sSales);

      if (appUser.role === 'admin') {
        const [sImports, sUsers, sAudits] = await Promise.all([
          fetchImportHistory().catch(() => []),
          fetchAllUsers().catch(() => []),
          fetchAuditLogs(100).catch(() => []),
        ]);
        setImportHistory(sImports);
        setUsers(sUsers);
        setAuditLogs(sAudits);
      }
    } catch (err) {
      const parsed = parseFirestoreErrorMessage(err);
      if (parsed.isPermissionDenied) {
        setPermissionBanner(
          'Firestore denied access. Open Firebase Console -> Firestore Database -> Rules and publish rules allowing authenticated users (copy snippet from Settings).'
        );
      } else if (parsed.message.toLowerCase().includes('offline')) {
        setPermissionBanner(
          'Cannot reach the database right now. Check your internet connection and click Refresh.'
        );
      } else {
        showToast(parsed.message || 'Failed to load data from Firestore.', 'error');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [appUser, showToast]);

  useEffect(() => {
    if (authReady && appUser) {
      loadAllData(false);
    }
  }, [authReady, appUser, loadAllData]);

  const handleSeedSampleData = async () => {
    if (!appUser) return;
    setSeeding(true);
    try {
      await seedSampleStoreData(appUser);
      showToast('Sample Jodhpur Misthan Bhandar store data loaded.', 'success');
      await loadAllData(true);
    } catch (err) {
      const parsed = parseFirestoreErrorMessage(err);
      if (parsed.isPermissionDenied) {
        setPermissionBanner(
          'Firestore denied writes. Publish rules in Firebase Console (copy snippet from Settings).'
        );
      }
      showToast(parsed.message || 'Failed to load sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] text-sm text-slate-500">
        Loading SmartBill GST...
      </div>
    );
  }

  if (!appUser) {
    return <LoginPage />;
  }

  const isAdmin = appUser.role !== 'staff';

  return (
    <AppShell
      page={page}
      onNavigate={setPage}
      settings={settings}
      onRefresh={() => loadAllData(true)}
      refreshing={refreshing}
    >
      {permissionBanner && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 no-print">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>{permissionBanner}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setPage('settings')}
              className="font-semibold underline whitespace-nowrap"
            >
              Open Settings
            </button>
          </div>
        </div>
      )}

      {page === 'dashboard' && (
        <DashboardPage
          products={products}
          categories={categories}
          sales={sales}
          purchases={purchases}
          loading={loading}
          onNavigate={setPage}
          onViewInvoice={setActiveInvoice}
          onSeedSampleData={handleSeedSampleData}
          seeding={seeding}
          isAdmin={isAdmin}
        />
      )}

      {page === 'pos' && (
        <PosPage
          products={products}
          categories={categories}
          customers={customers}
          settings={settings}
          actor={appUser}
          onSaleComplete={(sale) => {
            setActiveInvoice(sale);
            loadAllData(true);
          }}
          onCustomerCreated={(c) => setCustomers((prev) => [...prev, c])}
        />
      )}

      {page === 'products' && (
        <ProductsPage
          products={products}
          categories={categories}
          actor={appUser}
          onChanged={() => loadAllData(true)}
          onOpenImport={() => setPage('import')}
        />
      )}

      {page === 'categories' && isAdmin && (
        <CategoriesPage
          categories={categories}
          products={products}
          actor={appUser}
          onChanged={() => loadAllData(true)}
        />
      )}

      {page === 'inventory' && (
        <InventoryPage
          products={products}
          movements={movements}
          actor={appUser}
          onChanged={() => loadAllData(true)}
        />
      )}

      {page === 'import' && isAdmin && (
        <ImportPage
          products={products}
          history={importHistory}
          actor={appUser}
          onChanged={() => loadAllData(true)}
        />
      )}

      {page === 'customers' && (
        <CustomersPage
          customers={customers}
          sales={sales}
          actor={appUser}
          onChanged={() => loadAllData(true)}
          onViewInvoice={setActiveInvoice}
        />
      )}

      {page === 'purchases' && isAdmin && (
        <PurchasesPage
          purchases={purchases}
          products={products}
          actor={appUser}
          onChanged={() => loadAllData(true)}
        />
      )}

      {page === 'sales' && (
        <SalesPage
          sales={sales}
          settings={settings}
          actor={appUser}
          onViewInvoice={setActiveInvoice}
          onChanged={() => loadAllData(true)}
        />
      )}

      {page === 'reports' && (
        <ReportsPage
          sales={sales}
          purchases={purchases}
          products={products}
          customers={customers}
          settings={settings}
        />
      )}

      {page === 'staff' && isAdmin && (
        <StaffPage
          users={users}
          auditLogs={auditLogs}
          actor={appUser}
          onChanged={() => loadAllData(true)}
        />
      )}

      {page === 'settings' && isAdmin && (
        <SettingsPage
          settings={settings}
          actor={appUser}
          onSaved={setSettings}
        />
      )}

      <InvoiceModal
        sale={activeInvoice}
        settings={settings}
        onClose={() => setActiveInvoice(null)}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Workspace />
      </AuthProvider>
    </ToastProvider>
  );
}
