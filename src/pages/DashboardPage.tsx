import { useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Database, ArrowRight, AlertTriangle } from 'lucide-react';
import type { AppPage, Category, Product, Purchase, Sale } from '../types';
import { formatDateDisplay, formatINR, formatQty, todayISO } from '../utils/format';

interface DashboardPageProps {
  products: Product[];
  categories: Category[];
  sales: Sale[];
  purchases: Purchase[];
  loading: boolean;
  onNavigate: (page: AppPage) => void;
  onViewInvoice: (sale: Sale) => void;
  onSeedSampleData: () => void;
  seeding: boolean;
  isAdmin: boolean;
}

const STOCK_COLORS = ['#0F766E', '#D97706', '#DC2626'];

export function DashboardPage({
  products,
  categories,
  sales,
  purchases,
  loading,
  onNavigate,
  onViewInvoice,
  onSeedSampleData,
  seeding,
  isAdmin,
}: DashboardPageProps) {
  const today = todayISO();
  const currentMonth = today.slice(0, 7);

  const metrics = useMemo(() => {
    const activeSales = sales.filter((s) => s.status === 'completed');
    const activePurchases = purchases.filter((p) => p.status === 'active');

    const totalProducts = products.length;
    const totalCategories = categories.length;
    const totalInventoryItems = products.reduce((a, p) => a + Math.max(0, p.currentStock || 0), 0);
    const totalStockValue = products.reduce(
      (a, p) => a + Math.max(0, p.currentStock || 0) * (p.purchasePrice || 0),
      0
    );

    const todaySalesList = activeSales.filter((s) => s.date === today);
    const todaySales = todaySalesList.reduce((a, s) => a + s.grandTotal, 0);
    const todayProfit = todaySalesList.reduce((a, s) => a + (s.profit || 0), 0);

    const monthlySales = activeSales
      .filter((s) => s.date.startsWith(currentMonth))
      .reduce((a, s) => a + s.grandTotal, 0);

    const lowStockProducts = products.filter(
      (p) => p.currentStock > 0 && p.currentStock <= (p.minStockAlert || 5)
    );
    const outOfStockProducts = products.filter((p) => p.currentStock <= 0);
    const healthyStockCount = products.filter(
      (p) => p.currentStock > (p.minStockAlert || 5)
    ).length;

    const totalPurchaseAmount = activePurchases.reduce((a, p) => a + p.grandTotal, 0);
    const totalGstCollected = activeSales.reduce((a, s) => a + s.totalGst, 0);

    return {
      totalProducts,
      totalCategories,
      totalInventoryItems,
      totalStockValue,
      todaySales,
      monthlySales,
      todayProfit,
      lowStockProducts,
      outOfStockProducts,
      healthyStockCount,
      totalPurchaseAmount,
      totalGstCollected,
      activeSales,
      activePurchases,
    };
  }, [products, categories, sales, purchases, today, currentMonth]);

  // Daily Sales (last 14 days)
  const dailySalesData = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      map.set(iso, 0);
    }
    for (const s of metrics.activeSales) {
      if (map.has(s.date)) {
        map.set(s.date, (map.get(s.date) || 0) + s.grandTotal);
      }
    }
    return Array.from(map.entries()).map(([iso, amount]) => ({
      date: iso.slice(5),
      sales: Number(amount.toFixed(2)),
    }));
  }, [metrics.activeSales]);

  // Monthly Revenue & Purchase vs Sales (last 6 months)
  const monthlyChartData = useMemo(() => {
    const months: Array<{ key: string; label: string; sales: number; purchases: number }> = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short' });
      months.push({ key, label, sales: 0, purchases: 0 });
    }
    const byKey = new Map(months.map((m) => [m.key, m]));
    for (const s of metrics.activeSales) {
      const m = byKey.get(s.date.slice(0, 7));
      if (m) m.sales = Number((m.sales + s.grandTotal).toFixed(2));
    }
    for (const p of metrics.activePurchases) {
      const m = byKey.get(p.purchaseDate.slice(0, 7));
      if (m) m.purchases = Number((m.purchases + p.grandTotal).toFixed(2));
    }
    return months;
  }, [metrics.activeSales, metrics.activePurchases]);

  // Product-wise Sales (top 6)
  const productSalesData = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of metrics.activeSales) {
      for (const item of s.items) {
        map.set(item.productName, (map.get(item.productName) || 0) + item.totalAmount);
      }
    }
    return Array.from(map.entries())
      .map(([name, revenue]) => ({
        name: name.length > 18 ? `${name.slice(0, 16)}..` : name,
        revenue: Number(revenue.toFixed(2)),
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [metrics.activeSales]);

  // Stock overview pie
  const stockPieData = [
    { name: 'Healthy Stock', value: metrics.healthyStockCount },
    { name: 'Low Stock', value: metrics.lowStockProducts.length },
    { name: 'Out of Stock', value: metrics.outOfStockProducts.length },
  ].filter((d) => d.value > 0);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (products.length === 0 && sales.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto mt-10">
        <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto mb-4">
          <Database className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">Your store catalog is empty</h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Start by adding your products manually, importing an Excel/CSV or PDF product sheet, or
          loading a ready-made sample catalog to try billing right away.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
          {isAdmin && (
            <button
              type="button"
              onClick={onSeedSampleData}
              disabled={seeding}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {seeding ? 'Loading Sample Data...' : 'Load Sample Catalog'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
          >
            Add First Product
          </button>
        </div>
      </div>
    );
  }

  const kpis = [
    { label: "Today's Sales", value: formatINR(metrics.todaySales), note: `${metrics.activeSales.filter((s) => s.date === today).length} bills today`, accent: 'text-teal-700' },
    { label: 'Monthly Sales', value: formatINR(metrics.monthlySales), note: currentMonth, accent: 'text-slate-900' },
    { label: "Today's Profit", value: formatINR(metrics.todayProfit), note: 'Taxable minus cost', accent: 'text-emerald-700' },
    { label: 'Total GST Collected', value: formatINR(metrics.totalGstCollected), note: 'All completed bills', accent: 'text-slate-900' },
    { label: 'Total Stock Value', value: formatINR(metrics.totalStockValue), note: 'At purchase cost', accent: 'text-slate-900' },
    { label: 'Total Purchases', value: formatINR(metrics.totalPurchaseAmount), note: `${metrics.activePurchases.length} invoices`, accent: 'text-slate-900' },
    { label: 'Total Products', value: String(metrics.totalProducts), note: `${metrics.totalCategories} categories`, accent: 'text-slate-900' },
    { label: 'Inventory Units', value: metrics.totalInventoryItems.toFixed(2).replace(/\.00$/, ''), note: 'Combined quantity', accent: 'text-slate-900' },
    { label: 'Low Stock Alerts', value: String(metrics.lowStockProducts.length), note: 'Below reorder level', accent: metrics.lowStockProducts.length > 0 ? 'text-amber-700' : 'text-slate-900' },
    { label: 'Out of Stock', value: String(metrics.outOfStockProducts.length), note: 'Needs restocking', accent: metrics.outOfStockProducts.length > 0 ? 'text-red-700' : 'text-slate-900' },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-3.5">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between min-w-0"
          >
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">
              {kpi.label}
            </div>
            <div className={`text-base sm:text-xl font-bold tracking-tight mt-1.5 sm:mt-2 font-mono tabular-nums truncate ${kpi.accent}`}>
              {kpi.value}
            </div>
            <div className="text-[10px] sm:text-[11px] text-slate-400 mt-1 truncate">{kpi.note}</div>
          </div>
        ))}
      </div>

      {/* Primary Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Daily Sales (Last 14 Days)</h2>
              <p className="text-xs text-slate-500">Completed GST invoice totals</p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySalesData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  formatter={(v: unknown) => [formatINR(Number(v || 0)), 'Sales']}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#CBD5E1' }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#0F766E"
                  strokeWidth={2}
                  fill="#CCFBF1"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Purchase vs Sales (6 Months)</h2>
            <p className="text-xs text-slate-500">Monthly revenue compared against inward purchases</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  formatter={(v: unknown) => formatINR(Number(v || 0))}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#CBD5E1' }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="sales" name="Sales" fill="#0F766E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="purchases" name="Purchases" fill="#64748B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Secondary Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 lg:col-span-2">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Top Product-wise Sales</h2>
            <p className="text-xs text-slate-500">Revenue contribution across highest selling items</p>
          </div>
          {productSalesData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400">
              No sales data recorded yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={productSalesData} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis type="category" dataKey="name" width={125} tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip
                    formatter={(v: unknown) => [formatINR(Number(v || 0)), 'Revenue']}
                    contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#CBD5E1' }}
                  />
                  <Bar dataKey="revenue" fill="#0F172A" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Inventory Health</h2>
            <p className="text-xs text-slate-500">Distribution by stock threshold</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stockPieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={76}
                  paddingAngle={2}
                >
                  {stockPieData.map((_, idx) => (
                    <Cell key={idx} fill={STOCK_COLORS[idx % STOCK_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Transactions */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Transactions</h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 text-left font-medium">Invoice</th>
                  <th className="py-2.5 px-3 text-left font-medium">Customer</th>
                  <th className="py-2.5 px-3 text-left font-medium">Pay</th>
                  <th className="py-2.5 px-4 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {sales.slice(0, 6).map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => onViewInvoice(s)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono font-medium text-teal-700">
                      {s.invoiceNo}
                      <span className="block text-[10px] text-slate-400 font-sans">
                        {formatDateDisplay(s.date)} · {s.time}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-800">{s.customerName}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {s.paymentMethod}
                      {s.status !== 'completed' && (
                        <span className="ml-1.5 text-red-600 uppercase text-[10px] font-medium">
                          {s.status}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                      {formatINR(s.grandTotal)}
                    </td>
                  </tr>
                ))}
                {sales.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      No invoices generated yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low & Out of Stock */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h2 className="text-sm font-semibold text-slate-900">Low & Out of Stock Items</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              Manage stock <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 text-left font-medium">Product</th>
                  <th className="py-2.5 px-3 text-right font-medium">Available</th>
                  <th className="py-2.5 px-3 text-right font-medium">Alert At</th>
                  <th className="py-2.5 px-4 text-right font-medium">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {[...metrics.outOfStockProducts, ...metrics.lowStockProducts].slice(0, 6).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{p.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {p.sku} · {p.category}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                      {formatQty(p.currentStock, p.unit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                      {formatQty(p.minStockAlert, p.unit)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-medium">
                      {p.currentStock <= 0 ? (
                        <span className="text-red-700">Out of stock</span>
                      ) : (
                        <span className="text-amber-700">Low stock</span>
                      )}
                    </td>
                  </tr>
                ))}
                {metrics.outOfStockProducts.length === 0 && metrics.lowStockProducts.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      All products are above minimum stock levels.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
