import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Configure memory storage for file uploads (Excel / CSV / PDF / Images)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExts = ['.xlsx', '.xls', '.csv', '.pdf', '.png', '.jpg', '.jpeg', '.webp'];
    if (allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}. Upload .xlsx, .xls, .csv, .pdf, .png, or .jpg`));
    }
  },
});

const VALID_UNITS = ['KG', 'Gram', 'Piece', 'Litre', 'ML', 'Packet', 'Box', 'Dozen', 'Tin', 'Jar'];

function normalizeHeader(h: string): string {
  return String(h || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function findColumnValue(row: Record<string, unknown>, aliases: string[]): unknown {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const normAlias = normalizeHeader(alias);
    const exact = entries.find(([key]) => normalizeHeader(key) === normAlias);
    if (exact && exact[1] !== undefined && exact[1] !== null && String(exact[1]).trim() !== '') {
      return exact[1];
    }
  }
  for (const alias of aliases) {
    const normAlias = normalizeHeader(alias);
    const partial = entries.find(([key]) => normalizeHeader(key).includes(normAlias));
    if (partial && partial[1] !== undefined && partial[1] !== null && String(partial[1]).trim() !== '') {
      return partial[1];
    }
  }
  return undefined;
}

function parseNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (val === undefined || val === null) return fallback;
  const cleaned = String(val).replace(/[₹,%$,\s]/g, '').trim();
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeUnit(val: unknown): string {
  const s = String(val || '').trim().toLowerCase();
  if (!s) return 'Piece';
  if (s === 'kg' || s === 'kgs' || s === 'kilogram') return 'KG';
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

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'SmartBill GST Backend API',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

// Download sample Excel import template
app.get('/api/import/excel-template', (_req: Request, res: Response) => {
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
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="smartbill-product-template.xlsx"');
  res.send(buffer);
});

// Excel / CSV parsing endpoint
app.post('/api/import/excel', upload.single('file'), (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded. Please select an Excel (.xlsx/.xls) or CSV file.' });
      return;
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) {
      res.status(400).json({ error: 'The uploaded spreadsheet contains no sheets.' });
      return;
    }

    const sheet = workbook.Sheets[firstSheet];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

    if (matrix.length === 0) {
      res.status(400).json({ error: 'No product rows were found in the uploaded sheet.' });
      return;
    }

    const headerKeywords = [
      'productname', 'itemname', 'name', 'product', 'item',
      'sku', 'hsn', 'price', 'sellingprice', 'rate', 'mrp', 'gst', 'quantity', 'qty', 'stock',
    ];
    let headerRowIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < Math.min(10, matrix.length); i++) {
      const r = Array.isArray(matrix[i]) ? matrix[i] : [];
      const score = r.reduce<number>((acc, cell) => {
        const n = normalizeHeader(String(cell ?? ''));
        if (!n) return acc;
        return acc + (headerKeywords.some((k) => n === k || n.includes(k)) ? 1 : 0);
      }, 0);
      if (score > bestScore) {
        bestScore = score;
        headerRowIdx = i;
      }
    }

    const headerCells = (matrix[headerRowIdx] || []).map((c) => String(c ?? '').trim());
    const dataRows = matrix.slice(headerRowIdx + 1).filter(
      (r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== '')
    );

    if (dataRows.length === 0) {
      res.status(400).json({ error: 'No product rows were found below the header row.' });
      return;
    }

    const findIdx = (aliases: string[], excludes: string[] = []): number => {
      const normHeaders = headerCells.map((h) => normalizeHeader(h));
      for (const alias of aliases) {
        const na = normalizeHeader(alias);
        const exact = normHeaders.findIndex((h) => h === na && !excludes.some((ex) => h.includes(ex)));
        if (exact !== -1) return exact;
      }
      for (const alias of aliases) {
        const na = normalizeHeader(alias);
        const partial = normHeaders.findIndex((h) => h.includes(na) && !excludes.some((ex) => h.includes(ex)));
        if (partial !== -1) return partial;
      }
      return -1;
    };

    const idxName = findIdx(['Product Name', 'Item Name', 'Name', 'Product', 'Item', 'Particulars', 'Description']);
    const idxSku = findIdx(['SKU', 'Product Code', 'Item Code', 'Code', 'ProductCode']);
    const idxBarcode = findIdx(['Barcode', 'EAN', 'UPC', 'Bar Code']);
    const idxHsn = findIdx(['HSN', 'HSN Code', 'HSN/SAC', 'SAC']);
    const idxCat = findIdx(['Category', 'Group', 'Department', 'Type']);
    const idxBrand = findIdx(['Brand', 'Manufacturer', 'Company']);
    const idxUnit = findIdx(['Unit', 'UOM', 'Unit of Measure']);
    const idxBuy = findIdx(['Purchase Price', 'Cost Price', 'Purchase Rate', 'Buy Price', 'Cost', 'CP', 'Rate'], ['selling', 'sale', 'mrp', 'retail']);
    const idxSell = findIdx(['Selling Price', 'Sale Price', 'Sales Price', 'Retail Price', 'SP', 'Price', 'Rate'], ['purchase', 'cost', 'buy', 'mrp']);
    const idxMrp = findIdx(['MRP', 'Max Retail Price', 'Maximum Retail Price']);
    const idxGst = findIdx(['GST', 'GST %', 'GST Percent', 'Tax %', 'Tax Rate', 'Tax']);
    const idxQty = findIdx(['Quantity', 'Qty', 'Opening Stock', 'Current Stock', 'Stock', 'Count']);
    const idxMin = findIdx(['Min Stock Alert', 'Min Stock', 'Reorder Level', 'Alert Qty']);

    const extractedRows = dataRows.slice(0, 500).map((row, index) => {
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

      const warnings: string[] = [];
      const errors: string[] = [];

      if (!name) errors.push('Product name is required');
      if (!rawSku) warnings.push('Missing SKU (auto-generated on save)');
      if (sellingPrice <= 0) errors.push('Selling price must be greater than 0');
      if (purchasePrice < 0) errors.push('Purchase price cannot be negative');
      if (quantity < 0) errors.push('Quantity cannot be negative');
      if (![0, 5, 12, 18, 28].includes(gstPercent) && gstPercent > 0) {
        warnings.push(`Non-standard GST rate (${gstPercent}%)`);
      }

      return {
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
        confidence: errors.length > 0 ? 45 : warnings.length > 0 ? 85 : 100,
        warnings,
        errors,
      };
    });

    res.json({
      fileName: req.file.originalname,
      fileType: path.extname(req.file.originalname).toLowerCase().replace('.', '').toUpperCase(),
      sheetName: firstSheet,
      totalRows: dataRows.length,
      truncated: dataRows.length > 500,
      supplier: null,
      rows: extractedRows,
    });
  } catch (err) {
    console.error('Excel import error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to parse Excel file.' });
  }
});

// PDF & scanned invoice OCR extraction using Gemini Interactions API
app.post('/api/import/pdf', upload.single('file'), async (req: Request, res: Response) => {
  try {
    let buffer: Buffer | null = null;
    let fileName = 'document.pdf';
    let originalMime = '';

    if (req.file) {
      buffer = req.file.buffer;
      fileName = req.file.originalname;
      originalMime = req.file.mimetype;
    } else if (req.body && typeof req.body.dataBase64 === 'string' && req.body.dataBase64.trim()) {
      buffer = Buffer.from(req.body.dataBase64, 'base64');
      fileName = typeof req.body.fileName === 'string' && req.body.fileName.trim()
        ? req.body.fileName.trim()
        : 'document.pdf';
      originalMime = typeof req.body.mimeType === 'string' ? req.body.mimeType : '';
    }

    if (!buffer || buffer.length === 0) {
      res.status(400).json({ error: 'No file uploaded. Please select a PDF or invoice image.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'Document OCR extraction requires a configured server API key. You can also upload an Excel/CSV sheet or add items manually.',
      });
      return;
    }

    const ext = path.extname(fileName).toLowerCase();
    let mimeType = originalMime;
    let blockType: 'document' | 'image' = 'document';

    if (ext === '.pdf' || mimeType === 'application/pdf') {
      mimeType = 'application/pdf';
      blockType = 'document';
    } else if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext) || mimeType.startsWith('image/')) {
      blockType = 'image';
      if (ext === '.jpg' || ext === '.jpeg' || mimeType === 'image/jpeg') mimeType = 'image/jpeg';
      else if (ext === '.png' || mimeType === 'image/png') mimeType = 'image/png';
      else if (ext === '.webp' || mimeType === 'image/webp') mimeType = 'image/webp';
      else mimeType = 'image/png';
    } else {
      res.status(400).json({ error: 'Please upload a PDF, PNG, JPG, or WEBP file for OCR extraction.' });
      return;
    }

    const base64Data = buffer.toString('base64');
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const schema = {
      type: 'object',
      properties: {
        supplier: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            gstin: { type: 'string' },
            mobile: { type: 'string' },
            invoiceNumber: { type: 'string' },
            invoiceDate: { type: 'string' },
            totalAmount: { type: 'number' },
          },
        },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              sku: { type: 'string' },
              barcode: { type: 'string' },
              hsnCode: { type: 'string' },
              category: { type: 'string' },
              brand: { type: 'string' },
              unit: { type: 'string' },
              quantity: { type: 'number' },
              minStockAlert: { type: 'number' },
              purchasePrice: { type: 'number' },
              sellingPrice: { type: 'number' },
              mrp: { type: 'number' },
              gstPercent: { type: 'number' },
              totalAmount: { type: 'number' },
              confidence: { type: 'number' },
              warning: { type: 'string' },
            },
            required: ['name', 'quantity', 'purchasePrice'],
          },
        },
      },
      required: ['items'],
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a precise Indian GST invoice and product list OCR parser. Extract every product line item, SKU, Barcode, HSN/SAC code, Category, Brand, quantity/opening stock, min stock level, unit (KG, Gram, Piece, Litre, Packet, Box, etc.), purchase price/rate per unit, selling price, MRP, GST percentage (0, 5, 12, 18, 28), total amount, and supplier invoice header details only if the document is actually an invoice (leave supplier empty for product catalog sheets). If selling price is not explicitly present, set sellingPrice to 0. Set confidence between 0 and 100 based on clarity. Put any uncertainty in warning. Never invent fake items.',
      input: [
        {
          type: blockType,
          mime_type: mimeType,
          data: base64Data,
        },
        {
          type: 'text',
          text: 'Extract all product line items (and supplier header details if this is an invoice) into the requested JSON schema.',
        },
      ],
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim() || '{}';
    let parsed: {
      supplier?: {
        name?: string;
        gstin?: string;
        mobile?: string;
        invoiceNumber?: string;
        invoiceDate?: string;
        totalAmount?: number;
      };
      items?: Array<Record<string, unknown>>;
    } = {};

    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({ error: 'OCR parser returned invalid JSON. Please try a clearer PDF or image.' });
      return;
    }

    const items = Array.isArray(parsed.items) ? parsed.items : [];
    const normalizedRows = items.map((item, idx) => {
      const name = String(item.name || '').trim();
      const purchasePrice = parseNumber(item.purchasePrice, 0);
      const rawSelling = parseNumber(item.sellingPrice, 0);
      const sellingPrice = rawSelling > 0 ? rawSelling : Number((purchasePrice * 1.25).toFixed(2));
      const mrp = parseNumber(item.mrp, sellingPrice);
      const quantity = parseNumber(item.quantity, 0);
      const minStockAlert = parseNumber(item.minStockAlert, 5);
      const gstPercent = parseNumber(item.gstPercent, 0);
      const confidence = Math.max(0, Math.min(100, parseNumber(item.confidence, 75)));
      const warnings: string[] = [];
      const errors: string[] = [];

      if (item.warning && String(item.warning).trim()) warnings.push(String(item.warning).trim());
      if (rawSelling <= 0 && purchasePrice > 0) {
        warnings.push('Selling price estimated at +25% markup — please verify');
      }
      if (confidence < 75) warnings.push(`Low OCR confidence (${confidence}%) — verify values`);
      if (!name) errors.push('Missing product name');
      if (quantity <= 0) warnings.push('Quantity is 0 — please verify');

      return {
        rowNumber: idx + 1,
        name,
        sku: String(item.sku || '').trim().toUpperCase(),
        barcode: String(item.barcode || '').trim(),
        hsnCode: String(item.hsnCode || '').trim(),
        category: String(item.category || 'General').trim() || 'General',
        brand: String(item.brand || '').trim(),
        unit: normalizeUnit(item.unit),
        purchasePrice: Number(purchasePrice.toFixed(2)),
        sellingPrice: Number(sellingPrice.toFixed(2)),
        mrp: Number(mrp.toFixed(2)),
        gstPercent: Number(gstPercent.toFixed(2)),
        quantity: Number(quantity.toFixed(3)),
        minStockAlert: Number(minStockAlert.toFixed(3)),
        totalAmount: Number((parseNumber(item.totalAmount, quantity * purchasePrice)).toFixed(2)),
        confidence,
        warnings,
        errors,
      };
    });

    res.json({
      fileName,
      fileType: ext === '.pdf' ? 'PDF' : 'IMAGE_OCR',
      totalRows: normalizedRows.length,
      supplier: parsed.supplier && parsed.supplier.name ? parsed.supplier : null,
      rows: normalizedRows,
    });
  } catch (err) {
    console.error('PDF OCR error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to extract data from PDF.' });
  }
});

// ---------------------------------------------------------------------------
// Authenticated Firestore REST Bridge (forwards caller's Firebase ID token)
// Fixes browser networks/iframes where WebChannel streaming stalls/reports offline.
// ---------------------------------------------------------------------------
const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  'billingmangement-ad723';
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const ALLOWED_COLLECTIONS = new Set([
  'users',
  'settings',
  'categories',
  'products',
  'stockMovements',
  'customers',
  'suppliers',
  'purchases',
  'sales',
  'importHistory',
  'auditLogs',
  'test',
]);
const SAFE_DOC_ID_RE = /^[a-zA-Z0-9._-]+$/;

type FirestoreRestValue = Record<string, unknown>;

function encodeFirestoreValue(value: unknown): FirestoreRestValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { doubleValue: 0 };
    if (Number.isInteger(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value.map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof value === 'object') {
    return {
      mapValue: {
        fields: encodeFirestoreFields(value as Record<string, unknown>),
      },
    };
  }
  return { stringValue: String(value) };
}

function encodeFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreRestValue> {
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    fields[k] = encodeFirestoreValue(v);
  }
  return fields;
}

function decodeFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val) return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: FirestoreRestValue[] })?.values || [];
    return arr.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, FirestoreRestValue> })?.fields || {};
    return decodeFirestoreFields(fields);
  }
  return null;
}

function decodeFirestoreFields(
  fields: Record<string, FirestoreRestValue> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function getBearerAuth(req: Request, res: Response): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.length < 20) {
    res.status(401).json({ error: 'Missing Firebase authentication token.' });
    return null;
  }
  return authHeader;
}

function extractFirestoreRestError(text: string, fallbackStatus: number): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string; status?: string } };
    if (parsed.error?.message) {
      return parsed.error.status
        ? `${parsed.error.status}: ${parsed.error.message}`
        : parsed.error.message;
    }
  } catch {
    // Plain text
  }
  return text || `Firestore returned HTTP ${fallbackStatus}`;
}

app.get('/api/firestore/doc/:collection/:docId', async (req: Request, res: Response) => {
  const authHeader = getBearerAuth(req, res);
  if (!authHeader) return;

  const col = String(req.params.collection || '');
  const docId = String(req.params.docId || '');
  if (!ALLOWED_COLLECTIONS.has(col) || !SAFE_DOC_ID_RE.test(docId)) {
    res.status(400).json({ error: 'Invalid collection or document ID.' });
    return;
  }

  try {
    const upstream = await fetch(`${FIRESTORE_BASE_URL}/${col}/${encodeURIComponent(docId)}`, {
      method: 'GET',
      headers: { Authorization: authHeader },
    });
    if (upstream.status === 404) {
      res.json({ exists: false, data: null });
      return;
    }
    const text = await upstream.text();
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: extractFirestoreRestError(text, upstream.status) });
      return;
    }
    const json = JSON.parse(text) as { fields?: Record<string, FirestoreRestValue> };
    res.json({ exists: true, data: decodeFirestoreFields(json.fields) });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Firestore proxy request failed.' });
  }
});

app.get('/api/firestore/collection/:collection', async (req: Request, res: Response) => {
  const authHeader = getBearerAuth(req, res);
  if (!authHeader) return;

  const col = String(req.params.collection || '');
  if (!ALLOWED_COLLECTIONS.has(col)) {
    res.status(400).json({ error: 'Invalid collection name.' });
    return;
  }

  const max = Math.max(1, Math.min(1000, Number(req.query.limit) || 500));
  try {
    const docs: Record<string, unknown>[] = [];
    let pageToken = '';

    while (docs.length < max) {
      const pageSize = Math.min(300, max - docs.length);
      const url = new URL(`${FIRESTORE_BASE_URL}/${col}`);
      url.searchParams.set('pageSize', String(pageSize));
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const upstream = await fetch(url.toString(), {
        method: 'GET',
        headers: { Authorization: authHeader },
      });
      const text = await upstream.text();
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: extractFirestoreRestError(text, upstream.status) });
        return;
      }
      const json = JSON.parse(text) as {
        documents?: Array<{ fields?: Record<string, FirestoreRestValue> }>;
        nextPageToken?: string;
      };
      if (Array.isArray(json.documents)) {
        for (const d of json.documents) {
          docs.push(decodeFirestoreFields(d.fields));
        }
      }
      if (!json.nextPageToken || !json.documents?.length) break;
      pageToken = json.nextPageToken;
    }

    res.json({ docs });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Firestore list request failed.' });
  }
});

interface IncomingRestWrite {
  type: 'set' | 'update' | 'delete';
  collection: string;
  docId: string;
  data?: Record<string, unknown>;
  merge?: boolean;
}

app.post('/api/firestore/commit', async (req: Request, res: Response) => {
  const authHeader = getBearerAuth(req, res);
  if (!authHeader) return;

  const writes = Array.isArray(req.body?.writes) ? (req.body.writes as IncomingRestWrite[]) : [];
  if (writes.length === 0) {
    res.json({ ok: true, count: 0 });
    return;
  }
  if (writes.length > 450) {
    res.status(400).json({ error: 'Commit batch exceeds 450 operations.' });
    return;
  }

  try {
    const restWrites = writes.map((w) => {
      if (!ALLOWED_COLLECTIONS.has(w.collection) || !SAFE_DOC_ID_RE.test(String(w.docId || ''))) {
        throw new Error(`Invalid write target: ${w.collection}/${w.docId}`);
      }
      const name = `projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${w.collection}/${w.docId}`;
      if (w.type === 'delete') {
        return { delete: name };
      }
      const cleanData = w.data && typeof w.data === 'object' ? w.data : {};
      const fields = encodeFirestoreFields(cleanData);
      const fieldPaths = Object.keys(fields);
      if ((w.type === 'update' || w.merge) && fieldPaths.length > 0) {
        return {
          update: { name, fields },
          updateMask: { fieldPaths },
        };
      }
      return {
        update: { name, fields },
      };
    });

    const upstream = await fetch(`${FIRESTORE_BASE_URL}:commit`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes: restWrites }),
    });
    const text = await upstream.text();
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: extractFirestoreRestError(text, upstream.status) });
      return;
    }
    const json = text ? (JSON.parse(text) as { commitTime?: string }) : {};
    res.json({ ok: true, count: writes.length, commitTime: json.commitTime });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Firestore commit failed.' });
  }
});

// Explicit JSON 404 for unknown API endpoints so they never fall through to index.html
app.all('/api/*', (req: Request, res: Response) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
});

// Error handler for Multer & API routes
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  res.status(400).json({ error: err.message || 'Bad request' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartBill GST server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
