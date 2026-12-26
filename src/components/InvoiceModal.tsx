import { useState } from 'react';
import { Printer, Download, Share2, X } from 'lucide-react';
import type { Sale, ShopSettings } from '../types';
import { buildHsnSummary } from '../utils/gst';
import { formatDateDisplay, formatINR, numberToIndianWords } from '../utils/format';
import { downloadInvoicePdf } from '../utils/exportPdf';
import { printInvoice } from '../utils/printInvoice';
import { useToast } from '../context/ToastContext';

interface InvoiceModalProps {
  sale: Sale | null;
  settings: ShopSettings;
  onClose: () => void;
}

export function InvoiceModal({ sale, settings, onClose }: InvoiceModalProps) {
  const [format, setFormat] = useState<'58mm' | '80mm' | 'a4'>(settings.thermalWidth || '80mm');
  const [printing, setPrinting] = useState(false);
  const { showToast } = useToast();

  if (!sale) return null;

  const hsnSummary = buildHsnSummary(sale.items);

  const handlePrint = async () => {
    setPrinting(true);
    try {
      const result = await printInvoice(sale, settings, format);
      if (result === 'pdf_fallback') {
        showToast(
          `Printing is restricted in this browser frame. Downloaded print-ready ${format.toUpperCase()} PDF — open it to print.`,
          'info'
        );
      }
    } catch {
      downloadInvoicePdf(sale, settings, format);
      showToast('Downloaded print-ready PDF invoice.', 'info');
    } finally {
      setPrinting(false);
    }
  };

  const handleShare = async () => {
    const text = `${settings.shopName}\nTax Invoice: ${sale.invoiceNo}\nDate: ${formatDateDisplay(sale.date)} ${sale.time}\nCustomer: ${sale.customerName}\nItems: ${sale.items.length}\nTotal GST: ${formatINR(sale.totalGst)}\nNet Payable: ${formatINR(sale.grandTotal)}\n${settings.receiptFooter}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Invoice ${sale.invoiceNo}`, text });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Invoice summary copied to clipboard for sharing.', 'success');
    } catch {
      showToast('Unable to copy invoice summary.', 'error');
    }
  };

  const widthClass =
    format === '58mm' ? 'w-[260px] text-[11px]' : format === '80mm' ? 'w-[340px] text-xs' : 'w-full max-w-[780px] text-sm';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 sm:p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[95vh] flex flex-col bg-slate-100 rounded-xl border border-slate-300 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toolbar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 bg-white border-b border-slate-200 no-print">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
            <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
              Invoice {sale.invoiceNo}
            </span>
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
              {(['58mm', '80mm', 'a4'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(f)}
                  className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    format === f
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f === 'a4' ? 'A4 GST' : `${f}`}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={printing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap disabled:opacity-60"
            >
              <Printer className="w-3.5 h-3.5" />
              {printing ? 'Printing...' : 'Print'}
            </button>
            <button
              type="button"
              onClick={() => downloadInvoicePdf(sale, settings, format)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Close invoice preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable invoice area */}
        <div className="flex-1 overflow-auto p-3 sm:p-6 flex justify-center">
          <div
            id="printable-invoice"
            className={`${widthClass} shrink-0 bg-white border border-slate-200 shadow-sm ${
              format === 'a4' ? 'p-4 sm:p-8 font-sans min-w-[640px] md:min-w-0' : 'p-4 font-mono'
            } text-slate-900 h-fit`}
          >
            {format === 'a4' ? (
              /* A4 GST Tax Invoice */
              <div>
                <div className="flex items-start justify-between gap-6 border-b border-slate-900 pb-4 mb-5">
                  <div>
                    <h1 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
                      {settings.shopName}
                    </h1>
                    {settings.tagline && (
                      <p className="text-xs text-slate-500 mt-0.5">{settings.tagline}</p>
                    )}
                    <p className="text-xs text-slate-700 mt-2">
                      {settings.address}
                      {settings.city ? `, ${settings.city}` : ''}
                    </p>
                    <p className="text-xs text-slate-700">
                      Phone: {settings.phone}
                      {settings.email ? ` · ${settings.email}` : ''}
                    </p>
                    <p className="text-xs font-medium text-slate-900 mt-1 font-mono">
                      GSTIN: {settings.gstin || 'N/A'}
                      {settings.fssaiNo ? ` · FSSAI: ${settings.fssaiNo}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-bold text-teal-800">TAX INVOICE</div>
                    <div className="mt-2 space-y-0.5 text-xs font-mono tabular-nums">
                      <div>Bill No: {sale.invoiceNo}</div>
                      <div>Date: {formatDateDisplay(sale.date)}</div>
                      <div>Time: {sale.time}</div>
                      <div>
                        Status:{' '}
                        <span className="uppercase font-semibold">{sale.status}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-5 text-xs">
                  <div>
                    <div className="text-slate-500 font-medium mb-1">Billed To</div>
                    <div className="font-semibold text-slate-900">{sale.customerName}</div>
                    {sale.customerMobile && <div>Mobile: {sale.customerMobile}</div>}
                    {sale.customerGstin && (
                      <div className="font-mono">GSTIN: {sale.customerGstin}</div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500 font-medium mb-1">Transaction Details</div>
                    <div>Payment: {sale.paymentMethod}</div>
                    <div>Cashier: {sale.cashierName}</div>
                    <div>
                      Tax Mode: {sale.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST/SGST)'} ·{' '}
                      {sale.gstMode === 'inclusive' ? 'GST Inclusive' : 'GST Exclusive'}
                    </div>
                  </div>
                </div>

                <table className="w-full text-xs border-collapse mb-5">
                  <thead>
                    <tr className="border-y border-slate-900 text-slate-900 bg-slate-50">
                      <th className="py-2 px-2 text-left font-semibold">#</th>
                      <th className="py-2 px-2 text-left font-semibold">Item Description</th>
                      <th className="py-2 px-2 text-left font-semibold">HSN</th>
                      <th className="py-2 px-2 text-right font-semibold">Qty</th>
                      <th className="py-2 px-2 text-right font-semibold">Rate</th>
                      <th className="py-2 px-2 text-right font-semibold">Disc</th>
                      <th className="py-2 px-2 text-right font-semibold">Taxable</th>
                      <th className="py-2 px-2 text-right font-semibold">GST</th>
                      <th className="py-2 px-2 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                    {sale.items.map((item, idx) => (
                      <tr key={`${item.productId}-${idx}`}>
                        <td className="py-2 px-2 text-left">{idx + 1}</td>
                        <td className="py-2 px-2 text-left font-sans font-medium">
                          {item.productName}
                        </td>
                        <td className="py-2 px-2 text-left">{item.hsnCode || '-'}</td>
                        <td className="py-2 px-2 text-right">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-2 px-2 text-right">{item.rate.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right">{item.discountAmount.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right">{item.taxableAmount.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right">{item.gstPercent}%</td>
                        <td className="py-2 px-2 text-right font-semibold">
                          {item.totalAmount.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 mb-2">GST Summary</div>
                    <table className="w-full text-[11px] border border-slate-200 font-mono tabular-nums">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="py-1.5 px-2 text-left">HSN</th>
                          <th className="py-1.5 px-2 text-right">Rate</th>
                          <th className="py-1.5 px-2 text-right">Taxable</th>
                          {sale.isInterState ? (
                            <th className="py-1.5 px-2 text-right">IGST</th>
                          ) : (
                            <>
                              <th className="py-1.5 px-2 text-right">CGST</th>
                              <th className="py-1.5 px-2 text-right">SGST</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {hsnSummary.map((h) => (
                          <tr key={`${h.hsnCode}-${h.gstPercent}`}>
                            <td className="py-1.5 px-2">{h.hsnCode}</td>
                            <td className="py-1.5 px-2 text-right">{h.gstPercent}%</td>
                            <td className="py-1.5 px-2 text-right">{h.taxableAmount.toFixed(2)}</td>
                            {sale.isInterState ? (
                              <td className="py-1.5 px-2 text-right">{h.igstAmount.toFixed(2)}</td>
                            ) : (
                              <>
                                <td className="py-1.5 px-2 text-right">{h.cgstAmount.toFixed(2)}</td>
                                <td className="py-1.5 px-2 text-right">{h.sgstAmount.toFixed(2)}</td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="text-xs text-slate-600 mt-3 italic">
                      {numberToIndianWords(sale.grandTotal)}
                    </p>
                  </div>

                  <div className="space-y-1.5 text-xs font-mono tabular-nums border-t md:border-t-0 pt-3 md:pt-0">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-600">Subtotal</span>
                      <span>{formatINR(sale.subtotal)}</span>
                    </div>
                    {sale.itemDiscount + sale.billDiscount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span className="font-sans">Discount</span>
                        <span>-{formatINR(sale.itemDiscount + sale.billDiscount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-600">Taxable Amount</span>
                      <span>{formatINR(sale.taxableAmount)}</span>
                    </div>
                    {sale.isInterState ? (
                      <div className="flex justify-between">
                        <span className="font-sans text-slate-600">IGST</span>
                        <span>{formatINR(sale.igstAmount)}</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span className="font-sans text-slate-600">CGST</span>
                          <span>{formatINR(sale.cgstAmount)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-slate-600">SGST</span>
                          <span>{formatINR(sale.sgstAmount)}</span>
                        </div>
                      </>
                    )}
                    {sale.roundOff !== 0 && (
                      <div className="flex justify-between">
                        <span className="font-sans text-slate-600">Round Off</span>
                        <span>{sale.roundOff > 0 ? '+' : ''}{sale.roundOff.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-bold border-t border-slate-900 pt-2 mt-2 text-slate-900">
                      <span className="font-sans">Grand Total</span>
                      <span>{formatINR(sale.grandTotal)}</span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-200 mt-8 pt-4 text-center text-xs text-slate-600">
                  <p className="font-semibold text-slate-900">
                    {settings.receiptFooter || 'Thank You!! Visit Again!!'}
                  </p>
                  <p className="mt-1">This is a computer-generated GST invoice.</p>
                </div>
              </div>
            ) : (
              /* Authentic Indian Thermal Receipt (58mm / 80mm — Jodhpur Misthan Style) */
              <div className="leading-snug tabular-nums">
                <div className="text-center pb-2 border-b border-dashed border-slate-500">
                  <div className={`font-bold tracking-wide uppercase ${format === '58mm' ? 'text-sm' : 'text-base'}`}>
                    {settings.shopName}
                  </div>
                  {settings.tagline && (
                    <div className="text-[10px] text-slate-600">{settings.tagline}</div>
                  )}
                  <div className="mt-1 text-[10px] text-slate-700">{settings.address}</div>
                  {settings.city && <div className="text-[10px] text-slate-700">{settings.city}</div>}
                  <div className="text-[10px] text-slate-800 mt-0.5">Ph: {settings.phone}</div>
                  {settings.gstin && (
                    <div className="text-[10px] font-semibold mt-0.5">GSTIN: {settings.gstin}</div>
                  )}
                  {settings.fssaiNo && (
                    <div className="text-[10px]">FSSAI: {settings.fssaiNo}</div>
                  )}
                </div>

                <div className="text-center font-bold py-1.5 border-b border-dashed border-slate-500 tracking-wider">
                  TAX INVOICE
                  {sale.status !== 'completed' && (
                    <span className="block text-red-700 uppercase">[{sale.status}]</span>
                  )}
                </div>

                <div className="py-1.5 border-b border-dashed border-slate-500 space-y-0.5 text-[10.5px]">
                  <div className="flex justify-between">
                    <span>Bill No: {sale.invoiceNo}</span>
                    <span>{formatDateDisplay(sale.date)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Time: {sale.time}</span>
                    <span>Pay: {sale.paymentMethod}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="truncate max-w-[65%]">Cust: {sale.customerName}</span>
                    <span>Cashier: {sale.cashierName.split(' ')[0]}</span>
                  </div>
                  {sale.customerGstin && <div>Cust GSTIN: {sale.customerGstin}</div>}
                </div>

                <table className="w-full mt-1.5 text-[10.5px]">
                  <thead>
                    <tr className="border-b border-dashed border-slate-500">
                      <th className="py-1 text-left">Item</th>
                      <th className="py-1 text-right">Qty</th>
                      <th className="py-1 text-right">Rate</th>
                      <th className="py-1 text-right">Amt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sale.items.map((item, idx) => (
                      <tr key={`${item.productId}-${idx}`} className="align-top">
                        <td className="py-1 pr-1">
                          <div className="font-semibold">{item.productName}</div>
                          <div className="text-[9.5px] text-slate-600">
                            HSN:{item.hsnCode || '-'} GST:{item.gstPercent}%
                          </div>
                        </td>
                        <td className="py-1 text-right whitespace-nowrap">
                          {item.quantity}
                          <span className="text-[9px] ml-0.5">{item.unit}</span>
                        </td>
                        <td className="py-1 text-right">{item.rate.toFixed(0)}</td>
                        <td className="py-1 text-right font-semibold">
                          {item.totalAmount.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="border-t border-dashed border-slate-500 mt-1.5 pt-1.5 space-y-0.5 text-[10.5px]">
                  <div className="flex justify-between">
                    <span>Items: {sale.items.length}</span>
                    <span>Sub Total: {sale.subtotal.toFixed(2)}</span>
                  </div>
                  {sale.itemDiscount + sale.billDiscount > 0 && (
                    <div className="flex justify-between">
                      <span>Discount:</span>
                      <span>-{(sale.itemDiscount + sale.billDiscount).toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Taxable Value:</span>
                    <span>{sale.taxableAmount.toFixed(2)}</span>
                  </div>
                  {sale.isInterState ? (
                    <div className="flex justify-between">
                      <span>IGST Total:</span>
                      <span>{sale.igstAmount.toFixed(2)}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span>CGST Total:</span>
                        <span>{sale.cgstAmount.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>SGST Total:</span>
                        <span>{sale.sgstAmount.toFixed(2)}</span>
                      </div>
                    </>
                  )}
                  {sale.roundOff !== 0 && (
                    <div className="flex justify-between">
                      <span>Round Off:</span>
                      <span>{sale.roundOff.toFixed(2)}</span>
                    </div>
                  )}
                </div>

                <div className="border-y border-dashed border-slate-700 my-1.5 py-1.5 flex justify-between font-bold text-sm">
                  <span>NET TOTAL</span>
                  <span>₹{sale.grandTotal.toFixed(2)}</span>
                </div>

                {/* Mini GST Breakup */}
                <div className="text-[9.5px] text-slate-700 pb-2 border-b border-dashed border-slate-500">
                  <div className="font-semibold mb-0.5">
                    GST Breakup ({sale.gstMode === 'inclusive' ? 'Incl.' : 'Excl.'})
                  </div>
                  {hsnSummary.map((h) => (
                    <div key={`${h.hsnCode}-${h.gstPercent}`} className="flex justify-between">
                      <span>
                        {h.gstPercent}% ({h.hsnCode})
                      </span>
                      <span>
                        Taxable {h.taxableAmount.toFixed(2)} · Tax {h.totalGst.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="text-center pt-2 space-y-0.5">
                  <div className="font-bold text-xs">
                    {settings.receiptFooter || 'Thank You!! Visit Again!!'}
                  </div>
                  <div className="text-[9.5px] text-slate-600">
                    State: {settings.state} ({settings.stateCode})
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
