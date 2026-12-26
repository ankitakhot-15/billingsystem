import { useMemo, useState } from 'react';
import { Download, Printer, FileSpreadsheet } from 'lucide-react';
import type { Customer, Product, Purchase, Sale, ShopSettings } from '../types';
import { formatINR } from '../utils/format';
import { exportToExcel } from '../utils/exportExcel';
import { downloadTableReportPdf } from '../utils/exportPdf';
import { printReportElement } from '../utils/printInvoice';

type ReportType =
  | 'daily_sales'
  | 'monthly_sales'
  | 'product_sales'
  | 'category_sales'
  | 'gst_report'
  | 'profit_loss'
  | 'purchase_report'
  | 'inventory_report'
  | 'low_stock'
  | 'customer_sales'
  | 'payment_method';

const REPORT_OPTIONS: Array<{ id: ReportType; label: string }> = [
  { id: 'daily_sales', label: 'Daily Sales' },
  { id: 'monthly_sales', label: 'Monthly Sales' },
  { id: 'product_sales', label: 'Product-wise Sales' },
  { id: 'category_sales', label: 'Category-wise Sales' },
  { id: 'gst_report', label: 'GST Tax Report' },
  { id: 'profit_loss', label: 'Profit & Loss' },
  { id: 'purchase_report', label: 'Purchase Report' },
  { id: 'inventory_report', label: 'Inventory Valuation' },
  { id: 'low_stock', label: 'Low Stock Report' },
  { id: 'customer_sales', label: 'Customer-wise Sales' },
  { id: 'payment_method', label: 'Payment Methods' },
];

interface ReportsPageProps {
  sales: Sale[];
  purchases: Purchase[];
  products: Product[];
  customers: Customer[];
  settings: ShopSettings;
}

export function ReportsPage({ sales, purchases, products, customers, settings }: ReportsPageProps) {
  const [type, setType] = useState<ReportType>('gst_report');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filteredSales = useMemo(
    () =>
      sales.filter(
        (s) =>
          s.status === 'completed' &&
          (!dateFrom || s.date >= dateFrom) &&
          (!dateTo || s.date <= dateTo)
      ),
    [sales, dateFrom, dateTo]
  );

  const filteredPurchases = useMemo(
    () =>
      purchases.filter(
        (p) =>
          p.status === 'active' &&
          (!dateFrom || p.purchaseDate >= dateFrom) &&
          (!dateTo || p.purchaseDate <= dateTo)
      ),
    [purchases, dateFrom, dateTo]
  );

  const reportData = useMemo((): {
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
    summary?: Array<{ label: string; value: string }>;
  } => {
    const productById = new Map(products.map((p) => [p.id, p]));

    switch (type) {
      case 'daily_sales': {
        const map = new Map<string, { bills: number; taxable: number; gst: number; total: number }>();
        filteredSales.forEach((s) => {
          const cur = map.get(s.date) || { bills: 0, taxable: 0, gst: 0, total: 0 };
          cur.bills++;
          cur.taxable += s.taxableAmount;
          cur.gst += s.totalGst;
          cur.total += s.grandTotal;
          map.set(s.date, cur);
        });
        const rows = Array.from(map.entries())
          .sort((a, b) => b[0].localeCompare(a[0]))
          .map(([d, v]) => [d, v.bills, v.taxable.toFixed(2), v.gst.toFixed(2), v.total.toFixed(2)]);
        return {
          title: 'Daily Sales Report',
          headers: ['Date', 'Bills', 'Taxable (₹)', 'GST (₹)', 'Net Sales (₹)'],
          rows,
          summary: [
            { label: 'Total Bills', value: String(filteredSales.length) },
            { label: 'Total Sales', value: formatINR(filteredSales.reduce((a, s) => a + s.grandTotal, 0)) },
          ],
        };
      }
      case 'monthly_sales': {
        const map = new Map<string, { bills: number; taxable: number; gst: number; total: number }>();
        filteredSales.forEach((s) => {
          const m = s.date.slice(0, 7);
          const cur = map.get(m) || { bills: 0, taxable: 0, gst: 0, total: 0 };
          cur.bills++;
          cur.taxable += s.taxableAmount;
          cur.gst += s.totalGst;
          cur.total += s.grandTotal;
          map.set(m, cur);
        });
        const rows = Array.from(map.entries())
          .sort((a, b) => b[0].localeCompare(a[0]))
          .map(([m, v]) => [m, v.bills, v.taxable.toFixed(2), v.gst.toFixed(2), v.total.toFixed(2)]);
        return {
          title: 'Monthly Sales Report',
          headers: ['Month', 'Bills', 'Taxable (₹)', 'GST (₹)', 'Revenue (₹)'],
          rows,
        };
      }
      case 'product_sales': {
        const map = new Map<string, { sku: string; qty: number; unit: string; taxable: number; total: number }>();
        filteredSales.forEach((s) =>
          s.items.forEach((item) => {
            const cur = map.get(item.productName) || { sku: item.sku, qty: 0, unit: item.unit, taxable: 0, total: 0 };
            cur.qty += item.quantity;
            cur.taxable += item.taxableAmount;
            cur.total += item.totalAmount;
            map.set(item.productName, cur);
          })
        );
        const rows = Array.from(map.entries())
          .sort((a, b) => b[1].total - a[1].total)
          .map(([name, v]) => [name, v.sku, `${v.qty.toFixed(2)} ${v.unit}`, v.taxable.toFixed(2), v.total.toFixed(2)]);
        return {
          title: 'Product-wise Sales Report',
          headers: ['Product', 'SKU', 'Qty Sold', 'Taxable (₹)', 'Revenue (₹)'],
          rows,
        };
      }
      case 'category_sales': {
        const map = new Map<string, { qty: number; total: number }>();
        filteredSales.forEach((s) =>
          s.items.forEach((item) => {
            const cat = productById.get(item.productId)?.category || 'General';
            const cur = map.get(cat) || { qty: 0, total: 0 };
            cur.qty += item.quantity;
            cur.total += item.totalAmount;
            map.set(cat, cur);
          })
        );
        const rows = Array.from(map.entries())
          .sort((a, b) => b[1].total - a[1].total)
          .map(([cat, v]) => [cat, v.qty.toFixed(2), v.total.toFixed(2)]);
        return {
          title: 'Category-wise Sales Report',
          headers: ['Category', 'Units Sold', 'Revenue (₹)'],
          rows,
        };
      }
      case 'gst_report': {
        const rows = filteredSales.map((s) => [
          s.invoiceNo,
          s.date,
          s.customerName,
          s.customerGstin || 'B2C',
          s.taxableAmount.toFixed(2),
          s.cgstAmount.toFixed(2),
          s.sgstAmount.toFixed(2),
          s.igstAmount.toFixed(2),
          s.totalGst.toFixed(2),
          s.grandTotal.toFixed(2),
        ]);
        return {
          title: 'GST Tax Summary Report',
          headers: ['Invoice', 'Date', 'Customer', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST', 'Bill Amt'],
          rows,
          summary: [
            { label: 'Taxable Total', value: formatINR(filteredSales.reduce((a, s) => a + s.taxableAmount, 0)) },
            { label: 'CGST', value: formatINR(filteredSales.reduce((a, s) => a + s.cgstAmount, 0)) },
            { label: 'SGST', value: formatINR(filteredSales.reduce((a, s) => a + s.sgstAmount, 0)) },
            { label: 'IGST', value: formatINR(filteredSales.reduce((a, s) => a + s.igstAmount, 0)) },
          ],
        };
      }
      case 'profit_loss': {
        const revenue = filteredSales.reduce((a, s) => a + s.taxableAmount, 0);
        const grossProfit = filteredSales.reduce((a, s) => a + (s.profit || 0), 0);
        const purchaseSpend = filteredPurchases.reduce((a, p) => a + p.taxableAmount, 0);
        const cogs = revenue - grossProfit;
        return {
          title: 'Profit & Loss Summary',
          headers: ['Metric', 'Amount (₹)'],
          rows: [
            ['Net Sales Revenue (excl. GST)', revenue.toFixed(2)],
            ['Cost of Goods Sold (COGS)', cogs.toFixed(2)],
            ['Gross Profit', grossProfit.toFixed(2)],
            ['Total GST Collected (Output)', filteredSales.reduce((a, s) => a + s.totalGst, 0).toFixed(2)],
            ['Total Purchases (excl. GST)', purchaseSpend.toFixed(2)],
            ['Input GST Paid on Purchases', filteredPurchases.reduce((a, p) => a + p.totalGst, 0).toFixed(2)],
          ],
          summary: [
            { label: 'Revenue (excl. GST)', value: formatINR(revenue) },
            { label: 'Gross Profit', value: formatINR(grossProfit) },
            { label: 'Margin %', value: revenue > 0 ? `${((grossProfit / revenue) * 100).toFixed(1)}%` : '0%' },
          ],
        };
      }
      case 'purchase_report': {
        const rows = filteredPurchases.map((p) => [
          p.purchaseInvoiceNo,
          p.purchaseDate,
          p.supplierName,
          p.taxableAmount.toFixed(2),
          p.totalGst.toFixed(2),
          p.grandTotal.toFixed(2),
          p.paymentStatus.toUpperCase(),
        ]);
        return {
          title: 'Purchase Report',
          headers: ['Invoice', 'Date', 'Supplier', 'Taxable (₹)', 'GST (₹)', 'Total (₹)', 'Status'],
          rows,
        };
      }
      case 'inventory_report': {
        const rows = products.map((p) => [
          p.sku,
          p.name,
          p.category,
          `${p.currentStock} ${p.unit}`,
          p.purchasePrice.toFixed(2),
          (Math.max(0, p.currentStock) * p.purchasePrice).toFixed(2),
        ]);
        return {
          title: 'Inventory Valuation Report',
          headers: ['SKU', 'Product', 'Category', 'Stock', 'Unit Cost (₹)', 'Stock Value (₹)'],
          rows,
          summary: [
            {
              label: 'Total Inventory Value',
              value: formatINR(products.reduce((a, p) => a + Math.max(0, p.currentStock) * p.purchasePrice, 0)),
            },
          ],
        };
      }
      case 'low_stock': {
        const rows = products
          .filter((p) => p.currentStock <= p.minStockAlert)
          .sort((a, b) => a.currentStock - b.currentStock)
          .map((p) => [
            p.sku,
            p.name,
            `${p.currentStock} ${p.unit}`,
            `${p.minStockAlert} ${p.unit}`,
            p.currentStock <= 0 ? 'OUT OF STOCK' : 'LOW STOCK',
          ]);
        return {
          title: 'Low & Out of Stock Report',
          headers: ['SKU', 'Product', 'Available', 'Min Alert', 'State'],
          rows,
        };
      }
      case 'customer_sales': {
        const rows = [...customers]
          .sort((a, b) => (b.totalPurchases || 0) - (a.totalPurchases || 0))
          .map((c) => [c.name, c.mobile || '-', c.gstin || '-', c.visitCount || 0, (c.totalPurchases || 0).toFixed(2)]);
        return {
          title: 'Customer-wise Sales Report',
          headers: ['Customer', 'Mobile', 'GSTIN', 'Visits', 'Total Purchases (₹)'],
          rows,
        };
      }
      case 'payment_method': {
        const map = new Map<string, { count: number; total: number }>();
        filteredSales.forEach((s) => {
          const cur = map.get(s.paymentMethod) || { count: 0, total: 0 };
          cur.count++;
          cur.total += s.grandTotal;
          map.set(s.paymentMethod, cur);
        });
        const rows = Array.from(map.entries()).map(([m, v]) => [m, v.count, v.total.toFixed(2)]);
        return {
          title: 'Payment Method Report',
          headers: ['Payment Method', 'Transactions', 'Amount Collected (₹)'],
          rows,
        };
      }
    }
  }, [type, filteredSales, filteredPurchases, products, customers]);

  const handleExcelExport = () => {
    const objs = reportData.rows.map((r) => {
      const o: Record<string, unknown> = {};
      reportData.headers.forEach((h, i) => {
        o[h] = r[i];
      });
      return o;
    });
    exportToExcel(objs, `${type}-report.xlsx`, reportData.title.slice(0, 30));
  };

  const handlePdfExport = () => {
    const rangeLabel =
      dateFrom || dateTo ? `Period: ${dateFrom || 'Start'} to ${dateTo || 'Today'}` : 'All recorded dates';
    downloadTableReportPdf(
      reportData.title,
      rangeLabel,
      reportData.headers,
      reportData.rows,
      `${type}-report.pdf`,
      settings.shopName
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          {REPORT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setType(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                type === opt.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">From</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-md"
            />
            <span className="text-slate-500">To</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-md"
            />
            {(dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => { setDateFrom(''); setDateTo(''); }}
                className="text-teal-700 hover:underline ml-1"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExcelExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={handlePdfExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => {
                void printReportElement('printable-report', reportData.title, handlePdfExport);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>
      </div>

      <div id="printable-report" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{reportData.title}</h2>
            <p className="text-xs text-slate-500">
              {settings.shopName} ·{' '}
              {dateFrom || dateTo ? `${dateFrom || 'Start'} to ${dateTo || 'Today'}` : 'All dates'}
            </p>
          </div>
          {reportData.summary && (
            <div className="flex flex-wrap gap-6 text-right">
              {reportData.summary.map((s) => (
                <div key={s.label}>
                  <div className="text-[11px] text-slate-500">{s.label}</div>
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                    {s.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                {reportData.headers.map((h) => (
                  <th key={h} className="py-2.5 px-4 text-left font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {reportData.rows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50">
                  {row.map((cell, ci) => (
                    <td key={ci} className="py-2.5 px-4 whitespace-nowrap text-slate-800">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
              {reportData.rows.length === 0 && (
                <tr>
                  <td colSpan={reportData.headers.length} className="py-10 text-center font-sans text-slate-400">
                    No data available for the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
