import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Sale, ShopSettings } from '../types';
import { buildHsnSummary } from './gst';
import { formatDateDisplay, numberToIndianWords } from './format';

export function downloadInvoicePdf(
  sale: Sale,
  settings: ShopSettings,
  format: '58mm' | '80mm' | 'a4' = 'a4'
): void {
  if (format === 'a4') {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();

    // Header
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 30, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(17);
    doc.setFont('helvetica', 'bold');
    doc.text(settings.shopName.toUpperCase(), 14, 13);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(settings.address + (settings.city ? `, ${settings.city}` : ''), 14, 19);
    doc.text(`Ph: ${settings.phone}  |  GSTIN: ${settings.gstin || 'N/A'}`, 14, 24);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('TAX INVOICE', pageW - 14, 14, { align: 'right' });
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`Bill No: ${sale.invoiceNo}`, pageW - 14, 20, { align: 'right' });
    doc.text(`Date: ${formatDateDisplay(sale.date)} ${sale.time}`, pageW - 14, 25, { align: 'right' });

    // Customer & Meta
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Billed To:', 14, 40);
    doc.setFont('helvetica', 'normal');
    doc.text(sale.customerName || 'Walk-in Customer', 14, 45);
    if (sale.customerMobile) doc.text(`Mobile: ${sale.customerMobile}`, 14, 50);
    if (sale.customerGstin) doc.text(`GSTIN: ${sale.customerGstin}`, 14, 55);

    doc.text(`Payment Method: ${sale.paymentMethod}`, pageW - 14, 45, { align: 'right' });
    doc.text(`Cashier: ${sale.cashierName}`, pageW - 14, 50, { align: 'right' });
    doc.text(
      `Tax Type: ${sale.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'} (${sale.gstMode})`,
      pageW - 14,
      55,
      { align: 'right' }
    );

    // Line items table
    autoTable(doc, {
      startY: 62,
      head: [['#', 'Item', 'HSN', 'Qty', 'Rate', 'Disc', 'Taxable', 'GST %', 'Amount']],
      body: sale.items.map((item, idx) => [
        String(idx + 1),
        item.productName,
        item.hsnCode || '-',
        `${item.quantity} ${item.unit}`,
        item.rate.toFixed(2),
        item.discountAmount.toFixed(2),
        item.taxableAmount.toFixed(2),
        `${item.gstPercent}%`,
        item.totalAmount.toFixed(2),
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fillColor: [15, 118, 110], textColor: 255 },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold' },
      },
    });

    const afterItemsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120;

    // HSN GST Summary
    const hsnRows = buildHsnSummary(sale.items);
    autoTable(doc, {
      startY: afterItemsY + 6,
      margin: { right: 95 },
      head: [['HSN', 'GST', 'Taxable', 'CGST', 'SGST', 'IGST']],
      body: hsnRows.map((h) => [
        h.hsnCode,
        `${h.gstPercent}%`,
        h.taxableAmount.toFixed(2),
        h.cgstAmount.toFixed(2),
        h.sgstAmount.toFixed(2),
        h.igstAmount.toFixed(2),
      ]),
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [71, 85, 105], textColor: 255 },
    });

    // Totals block on the right
    let ty = afterItemsY + 10;
    const rx = pageW - 14;
    const lx = pageW - 76;
    doc.setFontSize(9);
    const addTotalRow = (label: string, val: string, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.text(label, lx, ty);
      doc.text(val, rx, ty, { align: 'right' });
      ty += 5.5;
    };

    addTotalRow('Subtotal:', `Rs. ${sale.subtotal.toFixed(2)}`);
    if (sale.itemDiscount + sale.billDiscount > 0) {
      addTotalRow('Discount:', `-Rs. ${(sale.itemDiscount + sale.billDiscount).toFixed(2)}`);
    }
    addTotalRow('Taxable Amount:', `Rs. ${sale.taxableAmount.toFixed(2)}`);
    if (sale.isInterState) {
      addTotalRow('IGST:', `Rs. ${sale.igstAmount.toFixed(2)}`);
    } else {
      addTotalRow('CGST:', `Rs. ${sale.cgstAmount.toFixed(2)}`);
      addTotalRow('SGST:', `Rs. ${sale.sgstAmount.toFixed(2)}`);
    }
    if (sale.roundOff !== 0) {
      addTotalRow('Round Off:', `Rs. ${sale.roundOff.toFixed(2)}`);
    }
    doc.setDrawColor(15, 23, 42);
    doc.line(lx, ty - 2, rx, ty - 2);
    ty += 2;
    doc.setFontSize(11);
    addTotalRow('NET TOTAL:', `Rs. ${sale.grandTotal.toFixed(2)}`, true);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'italic');
    doc.text(numberToIndianWords(sale.grandTotal), 14, Math.max(ty + 10, afterItemsY + 38));

    doc.setFont('helvetica', 'bold');
    doc.text(settings.receiptFooter || 'Thank You!! Visit Again!!', pageW / 2, 280, { align: 'center' });
    doc.save(`${sale.invoiceNo}.pdf`);
    return;
  }

  // Thermal receipt PDF (58mm or 80mm) — full GST-compliant layout
  const widthMm = format === '58mm' ? 58 : 80;
  const hsnRows = buildHsnSummary(sale.items);
  const estHeight = Math.max(
    145,
    115 + sale.items.length * 11 + hsnRows.length * 5
  );
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [widthMm, estHeight] });
  const cx = widthMm / 2;
  const lx = 3;
  const rx = widthMm - 3;
  const rule = '-'.repeat(format === '58mm' ? 32 : 44);
  let y = 7;

  doc.setFont('courier', 'bold');
  doc.setFontSize(format === '58mm' ? 9 : 11);
  doc.text(settings.shopName.toUpperCase(), cx, y, { align: 'center', maxWidth: widthMm - 4 });
  y += 4;
  doc.setFont('courier', 'normal');
  doc.setFontSize(format === '58mm' ? 6 : 7);
  if (settings.tagline) {
    doc.text(settings.tagline, cx, y, { align: 'center', maxWidth: widthMm - 5 });
    y += 3.2;
  }
  const addrLines = doc.splitTextToSize(
    settings.address + (settings.city ? `, ${settings.city}` : ''),
    widthMm - 6
  ) as string[];
  doc.text(addrLines, cx, y, { align: 'center' });
  y += addrLines.length * 3;
  doc.text(`Ph: ${settings.phone}`, cx, y, { align: 'center' });
  y += 3.2;
  if (settings.gstin) {
    doc.setFont('courier', 'bold');
    doc.text(`GSTIN: ${settings.gstin}`, cx, y, { align: 'center' });
    doc.setFont('courier', 'normal');
    y += 3.2;
  }
  if (settings.fssaiNo) {
    doc.text(`FSSAI: ${settings.fssaiNo}`, cx, y, { align: 'center' });
    y += 3.2;
  }
  doc.text(rule, cx, y, { align: 'center' });
  y += 3.6;
  doc.setFont('courier', 'bold');
  doc.text('TAX INVOICE', cx, y, { align: 'center' });
  if (sale.status !== 'completed') {
    y += 3.2;
    doc.text(`[${sale.status.toUpperCase()}]`, cx, y, { align: 'center' });
  }
  y += 3.6;
  doc.setFont('courier', 'normal');
  doc.text(`Bill: ${sale.invoiceNo}`, lx, y);
  doc.text(formatDateDisplay(sale.date), rx, y, { align: 'right' });
  y += 3.2;
  doc.text(`Time: ${sale.time}`, lx, y);
  doc.text(`Pay: ${sale.paymentMethod}`, rx, y, { align: 'right' });
  y += 3.2;
  doc.text(`Cust: ${(sale.customerName || 'Walk-in').slice(0, format === '58mm' ? 16 : 24)}`, lx, y);
  doc.text(`By: ${sale.cashierName.split(' ')[0]}`, rx, y, { align: 'right' });
  y += 3.2;
  if (sale.customerMobile) {
    doc.text(`Mob: ${sale.customerMobile}`, lx, y);
    y += 3.2;
  }
  if (sale.customerGstin) {
    doc.text(`Cust GSTIN: ${sale.customerGstin}`, lx, y);
    y += 3.2;
  }
  doc.text(rule, cx, y, { align: 'center' });
  y += 3.4;

  for (const item of sale.items) {
    doc.setFont('courier', 'bold');
    doc.text(item.productName.slice(0, format === '58mm' ? 24 : 34), lx, y);
    y += 3;
    doc.setFont('courier', 'normal');
    doc.text(
      `${item.quantity} ${item.unit} x ${item.rate.toFixed(0)} | GST:${item.gstPercent}%`,
      lx,
      y
    );
    doc.text(item.totalAmount.toFixed(2), rx, y, { align: 'right' });
    y += 3.8;
  }

  doc.text(rule, cx, y, { align: 'center' });
  y += 3.4;
  doc.text(`Items: ${sale.items.length}`, lx, y);
  doc.text(`Sub Total: ${sale.subtotal.toFixed(2)}`, rx, y, { align: 'right' });
  y += 3.2;
  if (sale.itemDiscount + sale.billDiscount > 0) {
    doc.text('Discount:', lx, y);
    doc.text(`-${(sale.itemDiscount + sale.billDiscount).toFixed(2)}`, rx, y, { align: 'right' });
    y += 3.2;
  }
  doc.text('Taxable Value:', lx, y);
  doc.text(sale.taxableAmount.toFixed(2), rx, y, { align: 'right' });
  y += 3.2;
  if (sale.isInterState) {
    doc.text('IGST Total:', lx, y);
    doc.text(sale.igstAmount.toFixed(2), rx, y, { align: 'right' });
    y += 3.2;
  } else {
    doc.text('CGST Total:', lx, y);
    doc.text(sale.cgstAmount.toFixed(2), rx, y, { align: 'right' });
    y += 3.2;
    doc.text('SGST Total:', lx, y);
    doc.text(sale.sgstAmount.toFixed(2), rx, y, { align: 'right' });
    y += 3.2;
  }
  if (sale.roundOff !== 0) {
    doc.text('Round Off:', lx, y);
    doc.text(sale.roundOff.toFixed(2), rx, y, { align: 'right' });
    y += 3.2;
  }
  doc.text(rule, cx, y, { align: 'center' });
  y += 3.8;
  doc.setFont('courier', 'bold');
  doc.setFontSize(format === '58mm' ? 8.5 : 10);
  doc.text('NET TOTAL:', lx, y);
  doc.text(`Rs.${sale.grandTotal.toFixed(2)}`, rx, y, { align: 'right' });
  y += 4;
  doc.setFont('courier', 'normal');
  doc.setFontSize(format === '58mm' ? 5.8 : 6.6);
  doc.text(rule, cx, y, { align: 'center' });
  y += 3.2;
  doc.setFont('courier', 'bold');
  doc.text(`GST Breakup (${sale.gstMode === 'inclusive' ? 'Incl.' : 'Excl.'}):`, lx, y);
  doc.setFont('courier', 'normal');
  y += 3;
  for (const h of hsnRows) {
    doc.text(`${h.gstPercent}% (${h.hsnCode})`, lx, y);
    doc.text(`Taxable ${h.taxableAmount.toFixed(2)} Tax ${h.totalGst.toFixed(2)}`, rx, y, {
      align: 'right',
    });
    y += 3;
  }
  doc.text(rule, cx, y, { align: 'center' });
  y += 4;
  doc.setFont('courier', 'bold');
  doc.setFontSize(format === '58mm' ? 6.5 : 7.5);
  doc.text(settings.receiptFooter || 'Thank You!! Visit Again!!', cx, y, { align: 'center' });
  y += 3.2;
  doc.setFont('courier', 'normal');
  doc.setFontSize(format === '58mm' ? 5.8 : 6.6);
  doc.text(`State: ${settings.state} (${settings.stateCode})`, cx, y, { align: 'center' });
  doc.save(`${sale.invoiceNo}-${format}.pdf`);
}

export function downloadTableReportPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  fileName: string,
  shopName = 'SmartBill GST'
): void {
  const doc = new jsPDF({ orientation: headers.length > 7 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(`${shopName} — ${title}`, 14, 15);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 14, 21);

  autoTable(doc, {
    startY: 27,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c))),
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
  });

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}
