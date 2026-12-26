import type { GstMode, SaleItem } from '../types';

export function round2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function round3(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;
}

export interface LineCalcInput {
  productId: string;
  productName: string;
  sku: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  rate: number;
  purchasePrice: number;
  discountPercent: number;
  gstPercent: number;
  gstMode: GstMode;
  isInterState: boolean;
}

/**
 * Exact Indian GST calculation engine supporting inclusive & exclusive pricing,
 * decimal quantities (e.g. 0.25 KG), CGST+SGST (intra-state), and IGST (inter-state).
 *
 * Example: Kaju Katli 0.25 KG @ ₹1440/KG (5% inclusive)
 *  gross = 360.00
 *  taxable = 360 / 1.05 = 342.86
 *  totalGst = 360 - 342.86 = 17.14
 *  cgst (2.5%) = 8.57, sgst (2.5%) = 8.57
 *  totalAmount = 360.00
 */
export function calculateSaleLine(input: LineCalcInput): SaleItem {
  const qty = Math.max(0, round3(input.quantity));
  const rate = Math.max(0, round2(input.rate));
  const gstPct = Math.max(0, Number(input.gstPercent) || 0);
  const discPct = Math.max(0, Math.min(100, Number(input.discountPercent) || 0));

  const gross = round2(qty * rate);
  const discountAmount = round2((gross * discPct) / 100);
  const netBeforeTaxRule = round2(Math.max(0, gross - discountAmount));

  let taxableAmount = 0;
  let totalGst = 0;
  let totalAmount = 0;

  if (input.gstMode === 'inclusive') {
    totalAmount = netBeforeTaxRule;
    taxableAmount = gstPct > 0 ? round2(totalAmount / (1 + gstPct / 100)) : totalAmount;
    totalGst = round2(totalAmount - taxableAmount);
  } else {
    taxableAmount = netBeforeTaxRule;
    totalGst = round2((taxableAmount * gstPct) / 100);
    totalAmount = round2(taxableAmount + totalGst);
  }

  let cgstPercent = 0;
  let cgstAmount = 0;
  let sgstPercent = 0;
  let sgstAmount = 0;
  let igstPercent = 0;
  let igstAmount = 0;

  if (input.isInterState) {
    igstPercent = gstPct;
    igstAmount = totalGst;
  } else {
    cgstPercent = round2(gstPct / 2);
    sgstPercent = round2(gstPct / 2);
    cgstAmount = round2(totalGst / 2);
    sgstAmount = round2(totalGst - cgstAmount);
  }

  return {
    productId: input.productId,
    productName: input.productName,
    sku: input.sku,
    hsnCode: input.hsnCode,
    unit: input.unit,
    quantity: qty,
    rate,
    purchasePrice: input.purchasePrice,
    discountPercent: discPct,
    discountAmount,
    gstPercent: gstPct,
    gstMode: input.gstMode,
    taxableAmount,
    cgstPercent,
    cgstAmount,
    sgstPercent,
    sgstAmount,
    igstPercent,
    igstAmount,
    totalGst,
    totalAmount,
  };
}

export interface InvoiceTotals {
  subtotal: number;
  itemDiscount: number;
  billDiscount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGst: number;
  preRoundTotal: number;
  roundOff: number;
  grandTotal: number;
  profit: number;
}

export function calculateInvoiceTotals(
  items: SaleItem[],
  billDiscountAmount: number,
  enableRoundOff: boolean
): InvoiceTotals {
  const subtotal = round2(items.reduce((acc, i) => acc + i.quantity * i.rate, 0));
  const itemDiscount = round2(items.reduce((acc, i) => acc + i.discountAmount, 0));
  const rawTotalBeforeBillDisc = round2(items.reduce((acc, i) => acc + i.totalAmount, 0));
  const billDiscount = round2(Math.min(Math.max(0, billDiscountAmount || 0), rawTotalBeforeBillDisc));

  const ratio = rawTotalBeforeBillDisc > 0 ? (rawTotalBeforeBillDisc - billDiscount) / rawTotalBeforeBillDisc : 1;

  const taxableAmount = round2(items.reduce((acc, i) => acc + i.taxableAmount, 0) * ratio);
  const cgstAmount = round2(items.reduce((acc, i) => acc + i.cgstAmount, 0) * ratio);
  const sgstAmount = round2(items.reduce((acc, i) => acc + i.sgstAmount, 0) * ratio);
  const igstAmount = round2(items.reduce((acc, i) => acc + i.igstAmount, 0) * ratio);
  const totalGst = round2(cgstAmount + sgstAmount + igstAmount);

  const preRoundTotal = round2(rawTotalBeforeBillDisc - billDiscount);
  const grandTotal = enableRoundOff ? Math.round(preRoundTotal) : preRoundTotal;
  const roundOff = round2(grandTotal - preRoundTotal);

  const totalCost = items.reduce((acc, i) => acc + i.purchasePrice * i.quantity, 0);
  // Profit = net taxable realization minus cost of goods sold
  const profit = round2(taxableAmount - totalCost);

  return {
    subtotal,
    itemDiscount,
    billDiscount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalGst,
    preRoundTotal,
    roundOff,
    grandTotal,
    profit,
  };
}

export interface HsnSummaryRow {
  hsnCode: string;
  gstPercent: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGst: number;
}

export function buildHsnSummary(items: SaleItem[]): HsnSummaryRow[] {
  const map = new Map<string, HsnSummaryRow>();
  for (const item of items) {
    const key = `${item.hsnCode || 'NA'}::${item.gstPercent}`;
    const existing = map.get(key) || {
      hsnCode: item.hsnCode || '-',
      gstPercent: item.gstPercent,
      taxableAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      totalGst: 0,
    };
    existing.taxableAmount = round2(existing.taxableAmount + item.taxableAmount);
    existing.cgstAmount = round2(existing.cgstAmount + item.cgstAmount);
    existing.sgstAmount = round2(existing.sgstAmount + item.sgstAmount);
    existing.igstAmount = round2(existing.igstAmount + item.igstAmount);
    existing.totalGst = round2(existing.totalGst + item.totalGst);
    map.set(key, existing);
  }
  return Array.from(map.values());
}
