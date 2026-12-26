import type { Sale, ShopSettings } from '../types';
import { buildHsnSummary } from './gst';
import { formatDateDisplay, formatINR, numberToIndianWords } from './format';
import { downloadInvoicePdf } from './exportPdf';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildA4InvoiceHtml(sale: Sale, settings: ShopSettings): string {
  const hsnSummary = buildHsnSummary(sale.items);
  const itemRows = sale.items
    .map(
      (item, idx) => `
      <tr>
        <td class="c">${idx + 1}</td>
        <td><strong>${esc(item.productName)}</strong></td>
        <td class="mono">${esc(item.hsnCode || '-')}</td>
        <td class="r mono">${esc(item.quantity)} ${esc(item.unit)}</td>
        <td class="r mono">${item.rate.toFixed(2)}</td>
        <td class="r mono">${item.discountAmount.toFixed(2)}</td>
        <td class="r mono">${item.taxableAmount.toFixed(2)}</td>
        <td class="r mono">${item.gstPercent}%</td>
        <td class="r mono"><strong>${item.totalAmount.toFixed(2)}</strong></td>
      </tr>`
    )
    .join('');

  const hsnRows = hsnSummary
    .map(
      (h) => `
      <tr>
        <td class="mono">${esc(h.hsnCode)}</td>
        <td class="r mono">${h.gstPercent}%</td>
        <td class="r mono">${h.taxableAmount.toFixed(2)}</td>
        ${
          sale.isInterState
            ? `<td class="r mono">${h.igstAmount.toFixed(2)}</td>`
            : `<td class="r mono">${h.cgstAmount.toFixed(2)}</td><td class="r mono">${h.sgstAmount.toFixed(2)}</td>`
        }
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Invoice ${esc(sale.invoiceNo)}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.4; background: #fff; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
  .r { text-align: right; }
  .c { text-align: center; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; gap: 16px; }
  .shop-name { font-size: 20px; font-weight: 800; letter-spacing: 0.02em; text-transform: uppercase; margin: 0; }
  .muted { color: #475569; font-size: 10.5px; }
  .tax-badge { font-size: 15px; font-weight: 800; color: #0f766e; text-align: right; }
  .meta-grid { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 14px; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th, td { padding: 6px 6px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  thead th { background: #f1f5f9; border-top: 1px solid #0f172a; border-bottom: 1px solid #0f172a; font-size: 10px; text-transform: uppercase; letter-spacing: 0.03em; text-align: left; }
  thead th.r { text-align: right; }
  thead th.c { text-align: center; }
  .bottom-grid { display: flex; justify-content: space-between; gap: 20px; margin-top: 8px; page-break-inside: avoid; }
  .hsn-box { flex: 1.15; }
  .totals-box { flex: 0.85; font-size: 11.5px; }
  .tot-row { display: flex; justify-content: space-between; padding: 3px 0; }
  .tot-grand { display: flex; justify-content: space-between; border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 6px; font-size: 15px; font-weight: 800; }
  .words { margin-top: 8px; font-style: italic; color: #334155; font-size: 10.5px; }
  .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #cbd5e1; text-align: center; font-size: 10.5px; color: #475569; page-break-inside: avoid; }
  .footer strong { color: #0f172a; font-size: 11.5px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="shop-name">${esc(settings.shopName)}</h1>
      ${settings.tagline ? `<div class="muted">${esc(settings.tagline)}</div>` : ''}
      <div class="muted" style="margin-top:4px;">${esc(settings.address)}${settings.city ? `, ${esc(settings.city)}` : ''}</div>
      <div class="muted">Phone: ${esc(settings.phone)}${settings.email ? ` &middot; ${esc(settings.email)}` : ''}</div>
      <div class="mono" style="margin-top:4px;font-weight:600;font-size:10.5px;">GSTIN: ${esc(settings.gstin || 'N/A')}${settings.fssaiNo ? ` &middot; FSSAI: ${esc(settings.fssaiNo)}` : ''}</div>
    </div>
    <div>
      <div class="tax-badge">TAX INVOICE</div>
      <div class="mono r" style="margin-top:6px;font-size:10.5px;">
        <div><strong>Bill No:</strong> ${esc(sale.invoiceNo)}</div>
        <div><strong>Date:</strong> ${esc(formatDateDisplay(sale.date))}</div>
        <div><strong>Time:</strong> ${esc(sale.time)}</div>
        <div><strong>Status:</strong> ${esc(sale.status.toUpperCase())}</div>
      </div>
    </div>
  </div>

  <div class="meta-grid">
    <div>
      <div class="muted" style="font-weight:600;margin-bottom:2px;">Billed To</div>
      <div style="font-weight:700;font-size:12px;">${esc(sale.customerName)}</div>
      ${sale.customerMobile ? `<div>Mobile: ${esc(sale.customerMobile)}</div>` : ''}
      ${sale.customerGstin ? `<div class="mono">GSTIN: ${esc(sale.customerGstin)}</div>` : ''}
    </div>
    <div class="r">
      <div class="muted" style="font-weight:600;margin-bottom:2px;">Transaction Details</div>
      <div>Payment: <strong>${esc(sale.paymentMethod)}</strong></div>
      <div>Cashier: ${esc(sale.cashierName)}</div>
      <div>Tax Mode: ${sale.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST/SGST)'} &middot; ${sale.gstMode === 'inclusive' ? 'GST Inclusive' : 'GST Exclusive'}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th class="c" style="width:28px;">#</th>
        <th>Item Description</th>
        <th>HSN</th>
        <th class="r">Qty</th>
        <th class="r">Rate</th>
        <th class="r">Disc</th>
        <th class="r">Taxable</th>
        <th class="r">GST</th>
        <th class="r">Amount</th>
      </tr>
    </thead>
    <tbody>${itemRows}</tbody>
  </table>

  <div class="bottom-grid">
    <div class="hsn-box">
      <div style="font-weight:700;margin-bottom:4px;font-size:11px;">GST Summary</div>
      <table style="font-size:10px;border:1px solid #cbd5e1;">
        <thead>
          <tr>
            <th>HSN</th>
            <th class="r">Rate</th>
            <th class="r">Taxable</th>
            ${sale.isInterState ? '<th class="r">IGST</th>' : '<th class="r">CGST</th><th class="r">SGST</th>'}
          </tr>
        </thead>
        <tbody>${hsnRows}</tbody>
      </table>
      <div class="words">${esc(numberToIndianWords(sale.grandTotal))}</div>
    </div>
    <div class="totals-box">
      <div class="tot-row"><span>Subtotal</span><span class="mono">${esc(formatINR(sale.subtotal))}</span></div>
      ${
        sale.itemDiscount + sale.billDiscount > 0
          ? `<div class="tot-row"><span>Discount</span><span class="mono">-${esc(formatINR(sale.itemDiscount + sale.billDiscount))}</span></div>`
          : ''
      }
      <div class="tot-row"><span>Taxable Amount</span><span class="mono">${esc(formatINR(sale.taxableAmount))}</span></div>
      ${
        sale.isInterState
          ? `<div class="tot-row"><span>IGST</span><span class="mono">${esc(formatINR(sale.igstAmount))}</span></div>`
          : `<div class="tot-row"><span>CGST</span><span class="mono">${esc(formatINR(sale.cgstAmount))}</span></div>
             <div class="tot-row"><span>SGST</span><span class="mono">${esc(formatINR(sale.sgstAmount))}</span></div>`
      }
      ${
        sale.roundOff !== 0
          ? `<div class="tot-row"><span>Round Off</span><span class="mono">${sale.roundOff > 0 ? '+' : ''}${sale.roundOff.toFixed(2)}</span></div>`
          : ''
      }
      <div class="tot-grand"><span>Grand Total</span><span class="mono">${esc(formatINR(sale.grandTotal))}</span></div>
    </div>
  </div>

  <div class="footer">
    <strong>${esc(settings.receiptFooter || 'Thank You!! Visit Again!!')}</strong>
    <div style="margin-top:3px;">This is a computer-generated GST invoice.</div>
  </div>
</body>
</html>`;
}

function buildThermalInvoiceHtml(
  sale: Sale,
  settings: ShopSettings,
  width: '58mm' | '80mm'
): string {
  const hsnSummary = buildHsnSummary(sale.items);
  const pageWidth = width === '58mm' ? '58mm' : '80mm';
  const bodyPad = width === '58mm' ? '2mm' : '3mm';
  const baseFont = width === '58mm' ? '9.5px' : '11px';

  const itemRows = sale.items
    .map(
      (item) => `
      <tr>
        <td class="item-name">
          <strong>${esc(item.productName)}</strong>
          <div class="sub">HSN:${esc(item.hsnCode || '-')} GST:${item.gstPercent}%</div>
        </td>
        <td class="r nw">${esc(item.quantity)}<span class="unit">${esc(item.unit)}</span></td>
        <td class="r">${item.rate.toFixed(0)}</td>
        <td class="r"><strong>${item.totalAmount.toFixed(2)}</strong></td>
      </tr>`
    )
    .join('');

  const gstBreakup = hsnSummary
    .map(
      (h) => `
      <div class="row">
        <span>${h.gstPercent}% (${esc(h.hsnCode)})</span>
        <span>Taxable ${h.taxableAmount.toFixed(2)} &middot; Tax ${h.totalGst.toFixed(2)}</span>
      </div>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Receipt ${esc(sale.invoiceNo)}</title>
<style>
  @page { size: ${pageWidth} auto; margin: 0; }
  * { box-sizing: border-box; }
  body {
    margin: 0 auto;
    width: ${pageWidth};
    padding: ${bodyPad};
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: ${baseFont};
    line-height: 1.3;
    color: #000;
    background: #fff;
    font-variant-numeric: tabular-nums;
  }
  .center { text-align: center; }
  .dashed { border-bottom: 1px dashed #333; padding-bottom: 5px; margin-bottom: 5px; }
  .shop { font-size: ${width === '58mm' ? '12px' : '14px'}; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; }
  .small { font-size: ${width === '58mm' ? '8px' : '9.5px'}; color: #222; }
  .row { display: flex; justify-content: space-between; gap: 4px; margin: 1.5px 0; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0; font-size: ${width === '58mm' ? '8.5px' : '10px'}; }
  th { border-bottom: 1px dashed #333; padding: 3px 1px; text-align: left; }
  td { padding: 3px 1px; vertical-align: top; }
  .r { text-align: right; }
  .nw { white-space: nowrap; }
  .unit { font-size: 7.5px; margin-left: 1px; }
  .sub { font-size: ${width === '58mm' ? '7.5px' : '8.5px'}; color: #333; }
  .net { border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 5px 0; margin: 5px 0; display: flex; justify-content: space-between; font-weight: 800; font-size: ${width === '58mm' ? '11.5px' : '13px'}; }
  .footer { text-align: center; padding-top: 5px; }
</style>
</head>
<body>
  <div class="center dashed">
    <div class="shop">${esc(settings.shopName)}</div>
    ${settings.tagline ? `<div class="small">${esc(settings.tagline)}</div>` : ''}
    <div class="small" style="margin-top:2px;">${esc(settings.address)}</div>
    ${settings.city ? `<div class="small">${esc(settings.city)}</div>` : ''}
    <div class="small">Ph: ${esc(settings.phone)}</div>
    ${settings.gstin ? `<div class="small" style="font-weight:700;">GSTIN: ${esc(settings.gstin)}</div>` : ''}
    ${settings.fssaiNo ? `<div class="small">FSSAI: ${esc(settings.fssaiNo)}</div>` : ''}
  </div>

  <div class="center dashed" style="font-weight:700;letter-spacing:0.06em;">
    TAX INVOICE
    ${sale.status !== 'completed' ? `<div style="color:#b91c1c;">[${esc(sale.status.toUpperCase())}]</div>` : ''}
  </div>

  <div class="dashed small">
    <div class="row"><span>Bill No: ${esc(sale.invoiceNo)}</span><span>${esc(formatDateDisplay(sale.date))}</span></div>
    <div class="row"><span>Time: ${esc(sale.time)}</span><span>Pay: ${esc(sale.paymentMethod)}</span></div>
    <div class="row"><span>Cust: ${esc(sale.customerName)}</span><span>Cashier: ${esc(sale.cashierName.split(' ')[0])}</span></div>
    ${sale.customerMobile ? `<div>Mob: ${esc(sale.customerMobile)}</div>` : ''}
    ${sale.customerGstin ? `<div>Cust GSTIN: ${esc(sale.customerGstin)}</div>` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th>Item</th>
        <th class="r">Qty</th>
        <th class="r">Rate</th>
        <th class="r">Amt</th>
      </tr>
    </thead>
    <tbody>${itemRows}</tbody>
  </table>

  <div class="dashed small" style="border-top:1px dashed #333;padding-top:4px;margin-top:4px;">
    <div class="row"><span>Items: ${sale.items.length}</span><span>Sub Total: ${sale.subtotal.toFixed(2)}</span></div>
    ${
      sale.itemDiscount + sale.billDiscount > 0
        ? `<div class="row"><span>Discount:</span><span>-${(sale.itemDiscount + sale.billDiscount).toFixed(2)}</span></div>`
        : ''
    }
    <div class="row"><span>Taxable Value:</span><span>${sale.taxableAmount.toFixed(2)}</span></div>
    ${
      sale.isInterState
        ? `<div class="row"><span>IGST Total:</span><span>${sale.igstAmount.toFixed(2)}</span></div>`
        : `<div class="row"><span>CGST Total:</span><span>${sale.cgstAmount.toFixed(2)}</span></div>
           <div class="row"><span>SGST Total:</span><span>${sale.sgstAmount.toFixed(2)}</span></div>`
    }
    ${sale.roundOff !== 0 ? `<div class="row"><span>Round Off:</span><span>${sale.roundOff.toFixed(2)}</span></div>` : ''}
  </div>

  <div class="net">
    <span>NET TOTAL</span>
    <span>&#8377;${sale.grandTotal.toFixed(2)}</span>
  </div>

  <div class="dashed small">
    <div style="font-weight:700;margin-bottom:2px;">GST Breakup (${sale.gstMode === 'inclusive' ? 'Incl.' : 'Excl.'})</div>
    ${gstBreakup}
  </div>

  <div class="footer">
    <div style="font-weight:700;">${esc(settings.receiptFooter || 'Thank You!! Visit Again!!')}</div>
    <div class="small">State: ${esc(settings.state)} (${esc(settings.stateCode)})</div>
  </div>
</body>
</html>`;
}

function triggerHiddenIframePrint(html: string): Promise<boolean> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';

    let settled = false;
    const cleanup = () => {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    };
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        finish(false);
        return;
      }

      let printStarted = false;
      const onBeforePrint = () => {
        printStarted = true;
        finish(true);
      };
      const onAfterPrint = () => {
        cleanup();
      };

      try {
        win.addEventListener('beforeprint', onBeforePrint, { once: true });
        win.addEventListener('afterprint', onAfterPrint, { once: true });
        win.focus();
        win.print();
      } catch {
        cleanup();
        finish(false);
        return;
      }

      // If browser silently blocks print() inside a sandboxed iframe, beforeprint never fires.
      window.setTimeout(() => {
        if (!printStarted) {
          cleanup();
          finish(false);
        }
      }, 650);
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}

export async function printInvoice(
  sale: Sale,
  settings: ShopSettings,
  format: '58mm' | '80mm' | 'a4'
): Promise<'printed' | 'pdf_fallback'> {
  const html =
    format === 'a4'
      ? buildA4InvoiceHtml(sale, settings)
      : buildThermalInvoiceHtml(sale, settings, format);

  const ok = await triggerHiddenIframePrint(html);
  if (ok) return 'printed';

  // Automatic fallback: download exact matching print-ready PDF when browser/iframe blocks print()
  downloadInvoicePdf(sale, settings, format);
  return 'pdf_fallback';
}

export async function printReportElement(
  elementId: string,
  title: string,
  onFallback?: () => void
): Promise<'printed' | 'fallback'> {
  const el = document.getElementById(elementId);
  if (!el) return 'fallback';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; font-size: 11px; background: #fff; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; }
  th, td { border-bottom: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-weight: 600; }
  h2 { margin: 0 0 4px 0; font-size: 16px; }
  .no-print { display: none !important; }
</style>
</head>
<body>${el.innerHTML}</body>
</html>`;

  const ok = await triggerHiddenIframePrint(html);
  if (ok) return 'printed';
  onFallback?.();
  return 'fallback';
}
