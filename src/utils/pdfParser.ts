import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ImportRow } from '../types';
import {
  findColumnIndex,
  normalizeHeader,
  normalizeUnit,
  parseNumber,
  validateImportRow,
} from './excelParser';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfTextCell {
  str: string;
  x: number;
  y: number;
  width: number;
}

interface PdfLine {
  y: number;
  cells: PdfTextCell[];
}

interface DetectedColumn {
  label: string;
  x: number;
  minX: number;
  maxX: number;
}

const HEADER_KEYWORDS = [
  'productname',
  'itemname',
  'product',
  'item',
  'name',
  'sku',
  'hsn',
  'category',
  'purchase',
  'selling',
  'price',
  'rate',
  'mrp',
  'gst',
  'tax',
  'unit',
  'stock',
  'qty',
  'quantity',
  'barcode',
  'supplier',
  'expiry',
  'minimum',
  'opening',
];

function groupIntoLines(items: PdfTextCell[], yTolerance = 3): PdfLine[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PdfLine[] = [];

  for (const item of sorted) {
    const existing = lines.find((line) => Math.abs(line.y - item.y) <= yTolerance);
    if (existing) {
      existing.cells.push(item);
    } else {
      lines.push({ y: item.y, cells: [item] });
    }
  }

  for (const line of lines) {
    line.cells.sort((a, b) => a.x - b.x);
  }
  return lines;
}

function headerKeywordScore(text: string): number {
  const norm = normalizeHeader(text);
  if (!norm) return 0;
  return HEADER_KEYWORDS.some((kw) => norm === kw || norm.includes(kw)) ? 1 : 0;
}

function detectHeaderBand(lines: PdfLine[]): { startIdx: number; endIdx: number; columns: DetectedColumn[] } | null {
  // Find the line with the most distinct header-like cells (minimum 4 columns)
  let anchorIdx = -1;
  let bestScore = 0;

  for (let i = 0; i < Math.min(lines.length, 40); i++) {
    const line = lines[i];
    if (line.cells.length < 4) continue;
    const score = line.cells.reduce((sum, cell) => sum + headerKeywordScore(cell.str), 0);
    if (score >= 4 && score > bestScore) {
      bestScore = score;
      anchorIdx = i;
    }
  }

  if (anchorIdx === -1) return null;

  // Include closely stacked wrapped header lines above/below the anchor (within ~11pt vertically)
  let startIdx = anchorIdx;
  let endIdx = anchorIdx;
  const anchorY = lines[anchorIdx].y;

  while (startIdx > 0) {
    const prev = lines[startIdx - 1];
    if (anchorY - prev.y > -12 && Math.abs(lines[startIdx].y - prev.y) <= 10) {
      const kw = prev.cells.reduce((sum, c) => sum + headerKeywordScore(c.str), 0);
      if (kw > 0 && prev.cells.length >= 2) {
        startIdx -= 1;
        continue;
      }
    }
    break;
  }

  while (endIdx < lines.length - 1) {
    const next = lines[endIdx + 1];
    if (Math.abs(lines[endIdx].y - next.y) <= 10) {
      const kw = next.cells.reduce((sum, c) => sum + headerKeywordScore(c.str), 0);
      const numericCells = next.cells.filter((c) => /^\d+(\.\d+)?$/.test(c.str)).length;
      if (kw > 0 && numericCells === 0) {
        endIdx += 1;
        continue;
      }
    }
    break;
  }

  // Merge stacked cells that share virtually the same left-edge X coordinate
  const bandCells: PdfTextCell[] = [];
  for (let i = startIdx; i <= endIdx; i++) {
    bandCells.push(...lines[i].cells);
  }
  bandCells.sort((a, b) => a.x - b.x || b.y - a.y);

  const clusters: PdfTextCell[][] = [];
  for (const cell of bandCells) {
    const cluster = clusters.find((grp) => Math.abs(grp[0].x - cell.x) <= 8);
    if (cluster) {
      cluster.push(cell);
    } else {
      clusters.push([cell]);
    }
  }

  const rawColumns = clusters
    .map((grp) => {
      grp.sort((a, b) => b.y - a.y || a.x - b.x);
      return {
        label: grp.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim(),
        x: Math.min(...grp.map((c) => c.x)),
      };
    })
    .filter((c) => c.label)
    .sort((a, b) => a.x - b.x);

  if (rawColumns.length < 4) return null;

  // Build horizontal column boundaries using midpoints between adjacent header starts
  const columns: DetectedColumn[] = rawColumns.map((col, idx) => {
    const minX = idx === 0 ? -Infinity : (rawColumns[idx - 1].x + col.x) / 2 - 4;
    const maxX = idx === rawColumns.length - 1 ? Infinity : (col.x + rawColumns[idx + 1].x) / 2 - 4;
    return {
      label: col.label,
      x: col.x,
      minX,
      maxX,
    };
  });

  return { startIdx, endIdx, columns };
}

function mapLineToColumns(line: PdfLine, columns: DetectedColumn[]): string[] {
  const values = columns.map(() => '');
  for (const cell of line.cells) {
    let colIdx = columns.findIndex((c) => cell.x >= c.minX && cell.x < c.maxX);
    if (colIdx === -1) {
      // Fallback to nearest column start
      let bestDist = Infinity;
      columns.forEach((c, idx) => {
        const d = Math.abs(cell.x - c.x);
        if (d < bestDist) {
          bestDist = d;
          colIdx = idx;
        }
      });
    }
    if (colIdx >= 0) {
      values[colIdx] = values[colIdx] ? `${values[colIdx]} ${cell.str}` : cell.str;
    }
  }
  return values.map((v) => v.trim());
}

export interface ParsedPdfResult {
  fileName: string;
  fileType: string;
  totalRows: number;
  supplier: null;
  rows: ImportRow[];
}

export async function parsePdfFileInBrowser(file: File): Promise<ParsedPdfResult> {
  const arrayBuffer = await file.arrayBuffer();
  const data = new Uint8Array(arrayBuffer);
  const doc = await pdfjsLib.getDocument({ data, useSystemFonts: true }).promise;

  const extractedRows: ImportRow[] = [];
  let activeColumns: DetectedColumn[] | null = null;
  let rowCounter = 0;

  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const content = await page.getTextContent();
    const cells: PdfTextCell[] = [];

    for (const raw of content.items) {
      if ('str' in raw && raw.str && raw.str.trim()) {
        const transform = raw.transform as number[];
        cells.push({
          str: raw.str.trim(),
          x: transform[4] ?? 0,
          y: transform[5] ?? 0,
          width: raw.width ?? 0,
        });
      }
    }

    if (cells.length === 0) continue;

    const lines = groupIntoLines(cells, 3);
    const band = detectHeaderBand(lines);

    let dataStartIdx = 0;
    if (band) {
      activeColumns = band.columns;
      dataStartIdx = band.endIdx + 1;
    } else if (!activeColumns) {
      continue;
    }

    const headers = activeColumns.map((c) => c.label);
    const idxName = findColumnIndex(headers, ['Product Name', 'Item Name', 'Name', 'Product', 'Item', 'Particulars']);
    const idxSku = findColumnIndex(headers, ['SKU', 'Product Code', 'Item Code', 'Code']);
    const idxBarcode = findColumnIndex(headers, ['Barcode', 'EAN', 'UPC', 'Bar Code']);
    const idxHsn = findColumnIndex(headers, ['HSN', 'HSN Code', 'HSN/SAC', 'SAC']);
    const idxCat = findColumnIndex(headers, ['Category', 'Group', 'Department', 'Type']);
    const idxBrand = findColumnIndex(headers, ['Brand', 'Manufacturer', 'Company']);
    const idxUnit = findColumnIndex(headers, ['Unit', 'UOM', 'Unit of Measure']);
    const idxBuy = findColumnIndex(
      headers,
      ['Purchase Price', 'Cost Price', 'Purchase Rate', 'Buy Price', 'Cost', 'CP', 'Rate'],
      ['selling', 'sale', 'mrp', 'retail']
    );
    const idxSell = findColumnIndex(
      headers,
      ['Selling Price', 'Sale Price', 'Sales Price', 'Retail Price', 'SP', 'Price', 'Rate'],
      ['purchase', 'cost', 'buy', 'mrp']
    );
    const idxMrp = findColumnIndex(headers, ['MRP', 'Max Retail Price', 'Maximum Retail Price']);
    const idxGst = findColumnIndex(headers, ['GST', 'GST %', 'GST Percent', 'Tax %', 'Tax Rate', 'Tax']);
    const idxQty = findColumnIndex(headers, ['Opening Stock Qty', 'Opening Stock', 'Current Stock', 'Quantity', 'Qty', 'Stock', 'Count']);
    const idxMin = findColumnIndex(headers, ['Minimum Stock Level', 'Min Stock Alert', 'Min Stock', 'Reorder Level', 'Alert Qty']);

    if (idxName === -1 || (idxSell === -1 && idxBuy === -1 && idxMrp === -1)) {
      continue;
    }

    let previousDataY: number | null = null;

    for (let i = dataStartIdx; i < lines.length; i++) {
      const line = lines[i];

      // Stop if we hit a section heading / narrative instructions paragraph below the table
      if (line.cells.length < 3) {
        const joined = line.cells.map((c) => c.str).join(' ').toLowerCase();
        if (
          joined.includes('instruction') ||
          joined.includes('note') ||
          joined.includes('terms') ||
          joined.includes('sample data') ||
          joined.includes('signature')
        ) {
          break;
        }
        // Large vertical gap + sparse row usually means footer content
        if (previousDataY !== null && previousDataY - line.y > 26) {
          break;
        }
        continue;
      }

      const values = mapLineToColumns(line, activeColumns);
      const get = (idx: number) => (idx >= 0 ? values[idx] || '' : '');

      const name = get(idxName);
      // Skip repeated headers or blank product names
      if (!name || normalizeHeader(name) === 'productname' || normalizeHeader(name) === 'itemname') {
        continue;
      }

      const purchasePrice = parseNumber(get(idxBuy), 0);
      const rawSell = parseNumber(get(idxSell), 0);
      const rawMrp = parseNumber(get(idxMrp), 0);
      const sellingPrice = rawSell > 0 ? rawSell : rawMrp > 0 ? rawMrp : 0;
      const mrp = rawMrp > 0 ? rawMrp : sellingPrice || purchasePrice;
      const gstPercent = parseNumber(get(idxGst), 0);
      const quantity = parseNumber(get(idxQty), 0);
      const minStockAlert = parseNumber(get(idxMin), 5);

      // Ignore non-product prose lines that accidentally have 3+ fragments
      const hasAnyNumericField = purchasePrice > 0 || sellingPrice > 0 || quantity > 0;
      if (!hasAnyNumericField && !get(idxSku)) {
        continue;
      }

      previousDataY = line.y;
      rowCounter += 1;

      const base: ImportRow = {
        rowNumber: rowCounter,
        name,
        sku: get(idxSku).toUpperCase(),
        barcode: get(idxBarcode),
        hsnCode: get(idxHsn),
        category: get(idxCat) || 'General',
        brand: get(idxBrand),
        unit: normalizeUnit(get(idxUnit)),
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
      extractedRows.push(validateImportRow(base));
    }
  }

  return {
    fileName: file.name,
    fileType: 'PDF',
    totalRows: extractedRows.length,
    supplier: null,
    rows: extractedRows.slice(0, 500),
  };
}
