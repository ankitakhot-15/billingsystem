import * as XLSX from 'xlsx';
import type { ImportRow } from '../types';

const VALID_UNITS = ['KG', 'Gram', 'Piece', 'Litre', 'ML', 'Packet', 'Box', 'Dozen', 'Tin', 'Jar'];

export function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function parseNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (val === undefined || val === null) return fallback;
  const cleaned = String(val).replace(/[₹,%$,\s]/g, '').trim();
  if (!cleaned) return fallback;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function normalizeUnit(val: unknown): string {
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return 'Piece';
  if (s === 'kg' || s === 'kgs' || s === 'kilogram' || s === 'kilo') return 'KG';
  if (s === 'g' || s === 'gm' || s === 'gms' || s === 'gram' || s === 'grams') return 'Gram';
  if (s === 'l' || s === 'lt' || s === 'ltr' || s === 'litre' || s === 'liter') return 'Litre';
  if (s === 'ml') return 'ML';
  if (s.startsWith('pkt') || s.startsWith('pack')) return 'Packet';
  if (s.startsWith('box')) return 'Box';
  if (s.startsWith('doz')) return 'Dozen';
  if (s.startsWith('tin')) return 'Tin';
  if (s.startsWith('jar')) return 'Jar';
  if (s.startsWith('pc') || s.startsWith('nos') || s.startsWith('unit') || s === 'ea' || s === 'piece') return 'Piece';
  const match = VALID_UNITS.find((u) => u.toLowerCase() === s);
  return match || 'Piece';
}

export function findColumnIndex(
  headers: string[],
  aliases: string[],
  excludeSubstrings: string[] = []
): number {
  const normHeaders = headers.map(normalizeHeader);
  // 1. Exact match
  for (const alias of aliases) {
    const na = normalizeHeader(alias);
    const idx = normHeaders.findIndex(
      (h) => h === na && !excludeSubstrings.some((ex) => h.includes(ex))
    );
    if (idx !== -1) return idx;
  }
  // 2. Partial match
  for (const alias of aliases) {
    const na = normalizeHeader(alias);
    const idx = normHeaders.findIndex(
      (h) => h.includes(na) && !excludeSubstrings.some((ex) => h.includes(ex))
    );
    if (idx !== -1) return idx;
  }
  return -1;
}

export function validateImportRow(row: ImportRow): ImportRow {
  const warnings: string[] = [];
  const errors: string[] = [];
  const name = row.name.trim();

  if (!name) errors.push('Product name is required');
  if (!row.sku.trim()) warnings.push('Missing SKU (auto-generated on save)');
  if (row.sellingPrice <= 0) errors.push('Selling price must be greater than 0');
  if (row.purchasePrice < 0) errors.push('Purchase price cannot be negative');
  if (row.quantity < 0) errors.push('Quantity cannot be negative');
  if (![0, 5, 12, 18, 28].includes(row.gstPercent) && row.gstPercent > 0) {
    warnings.push(`Non-standard GST rate (${row.gstPercent}%)`);
  }
  if (row.isDuplicate && row.existingProductId) {
    warnings.push(`Duplicate SKU/Barcode matches existing product`);
  }

  return {
    ...row,
    warnings,
    errors,
    confidence: errors.length > 0 ? 45 : warnings.length > 0 ? 85 : 100,
  };
}

export interface ParsedExcelResult {
  fileName: string;
  fileType: string;
  sheetName: string;
  totalRows: number;
  truncated: boolean;
  supplier: null;
  rows: ImportRow[];
}

export async function parseExcelFileInBrowser(file: File): Promise<ParsedExcelResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    throw new Error('The uploaded spreadsheet contains no sheets.');
  }
  const sheet = workbook.Sheets[firstSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

  if (matrix.length === 0) {
    throw new Error('The uploaded spreadsheet is empty.');
  }

  // Detect the real header row in the first 10 rows (handles title rows above table)
  const headerKeywords = [
    'productname', 'itemname', 'name', 'product', 'item',
    'sku', 'hsn', 'price', 'sellingprice', 'rate', 'mrp', 'gst', 'quantity', 'qty', 'stock',
  ];
  let headerRowIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < Math.min(10, matrix.length); i++) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    const score = row.reduce<number>((acc, cell) => {
      const n = normalizeHeader(cell);
      if (!n) return acc;
      return acc + (headerKeywords.some((k) => n === k || n.includes(k)) ? 1 : 0);
    }, 0);
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }

  const headerCells = (matrix[headerRowIdx] || []).map((c) => String(c ?? '').trim());
  const dataRows = matrix.slice(headerRowIdx + 1).filter((r) => {
    if (!Array.isArray(r)) return false;
    return r.some((cell) => String(cell ?? '').trim() !== '');
  });

  if (dataRows.length === 0) {
    throw new Error('No product rows were found below the header row.');
  }

  const idxName = findColumnIndex(headerCells, ['Product Name', 'Item Name', 'Name', 'Product', 'Item', 'Particulars', 'Description']);
  const idxSku = findColumnIndex(headerCells, ['SKU', 'Product Code', 'Item Code', 'Code', 'ProductCode']);
  const idxBarcode = findColumnIndex(headerCells, ['Barcode', 'EAN', 'UPC', 'Bar Code']);
  const idxHsn = findColumnIndex(headerCells, ['HSN', 'HSN Code', 'HSN/SAC', 'SAC']);
  const idxCat = findColumnIndex(headerCells, ['Category', 'Group', 'Department', 'Type']);
  const idxBrand = findColumnIndex(headerCells, ['Brand', 'Manufacturer', 'Company']);
  const idxUnit = findColumnIndex(headerCells, ['Unit', 'UOM', 'Unit of Measure']);
  const idxBuy = findColumnIndex(headerCells, ['Purchase Price', 'Cost Price', 'Purchase Rate', 'Buy Price', 'Cost', 'CP', 'Rate'], ['selling', 'sale', 'mrp', 'retail']);
  const idxSell = findColumnIndex(headerCells, ['Selling Price', 'Sale Price', 'Sales Price', 'Retail Price', 'SP', 'Price', 'Rate'], ['purchase', 'cost', 'buy', 'mrp']);
  const idxMrp = findColumnIndex(headerCells, ['MRP', 'Max Retail Price', 'Maximum Retail Price']);
  const idxGst = findColumnIndex(headerCells, ['GST', 'GST %', 'GST Percent', 'Tax %', 'Tax Rate', 'Tax']);
  const idxQty = findColumnIndex(headerCells, ['Quantity', 'Qty', 'Opening Stock', 'Current Stock', 'Stock', 'Count']);
  const idxMin = findColumnIndex(headerCells, ['Min Stock Alert', 'Min Stock', 'Reorder Level', 'Alert Qty']);

  const extracted: ImportRow[] = dataRows.slice(0, 500).map((row, index) => {
    const get = (col: number) => (col >= 0 ? row[col] : undefined);
    const name = String(get(idxName) ?? '').trim();
    const rawSku = String(get(idxSku) ?? '').trim();
    const barcode = String(get(idxBarcode) ?? '').trim();
    const hsnCode = String(get(idxHsn) ?? '').trim();
    const category = String(get(idxCat) ?? '').trim() || 'General';
    const brand = String(get(idxBrand) ?? '').trim();
    const unit = normalizeUnit(get(idxUnit));
    const purchasePrice = parseNumber(get(idxBuy), 0);
    const rawSell = parseNumber(get(idxSell), 0);
    const rawMrp = parseNumber(get(idxMrp), 0);
    const sellingPrice = rawSell > 0 ? rawSell : rawMrp > 0 ? rawMrp : 0;
    const mrp = rawMrp > 0 ? rawMrp : sellingPrice || purchasePrice;

    const gstRaw = get(idxGst);
    let gstPercent = parseNumber(gstRaw, 0);
    if (gstPercent > 0 && gstPercent < 1 && !String(gstRaw ?? '').includes('%')) {
      gstPercent = Math.round(gstPercent * 100);
    }

    const quantity = parseNumber(get(idxQty), 0);
    const minStockAlert = parseNumber(get(idxMin), 5);

    const base: ImportRow = {
      rowNumber: headerRowIdx + index + 2,
      name,
      sku: rawSku.toUpperCase(),
      barcode,
      hsnCode,
      category,
      brand,
      unit,
      purchasePrice: Number(purchasePrice.toFixed(2)),
      sellingPrice: Number(sellingPrice.toFixed(2)),
      mrp: Number(mrp.toFixed(2)),
      gstPercent: Number(gstPercent.toFixed(2)),
      quantity: Number(quantity.toFixed(3)),
      minStockAlert: Number(minStockAlert.toFixed(3)),
      totalAmount: Number((quantity * purchasePrice).toFixed(2)),
      confidence: 100,
      warnings: [],
      errors: [],
    };
    return validateImportRow(base);
  });

  const ext = file.name.split('.').pop()?.toUpperCase() || 'XLSX';
  return {
    fileName: file.name,
    fileType: ext,
    sheetName: firstSheet,
    totalRows: dataRows.length,
    truncated: dataRows.length > 500,
    supplier: null,
    rows: extracted,
  };
}

export function downloadSampleExcelTemplate(): void {
  const sampleRows = [
    {
      'Product Name': 'Kaju Katli',
      SKU: 'SWE001',
      Barcode: '8901234000011',
      HSN: '210690',
      Category: 'Sweets',
      Brand: 'Jodhpur Misthan',
      Unit: 'KG',
      'Purchase Price': 1000,
      'Selling Price': 1440,
      MRP: 1500,
      GST: 5,
      Quantity: 20,
      'Min Stock Alert': 5,
    },
    {
      'Product Name': 'Kesar Peda',
      SKU: 'SWE002',
      Barcode: '8901234000028',
      HSN: '210690',
      Category: 'Sweets',
      Brand: 'Jodhpur Misthan',
      Unit: 'KG',
      'Purchase Price': 400,
      'Selling Price': 550,
      MRP: 600,
      GST: 5,
      Quantity: 15,
      'Min Stock Alert': 4,
    },
    {
      'Product Name': 'Bikaneri Bhujia',
      SKU: 'NAM001',
      Barcode: '8901234000035',
      HSN: '21069099',
      Category: 'Namkeen',
      Brand: 'Jodhpur Misthan',
      Unit: 'Packet',
      'Purchase Price': 85,
      'Selling Price': 120,
      MRP: 130,
      GST: 12,
      Quantity: 50,
      'Min Stock Alert': 10,
    },
    {
      'Product Name': 'Pure Cow Ghee 1L',
      SKU: 'DAI001',
      Barcode: '8901234000042',
      HSN: '04059020',
      Category: 'Dairy & Ghee',
      Brand: 'Marwar Gold',
      Unit: 'Litre',
      'Purchase Price': 540,
      'Selling Price': 680,
      MRP: 720,
      GST: 12,
      Quantity: 12,
      'Min Stock Alert': 3,
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  XLSX.writeFile(wb, 'smartbill-product-template.xlsx');
}
