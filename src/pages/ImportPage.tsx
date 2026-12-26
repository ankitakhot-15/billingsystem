import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Download,
  Upload,
  AlertTriangle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import type {
  AppUser,
  ImportHistoryRecord,
  ImportRow,
  ImportSupplierInfo,
  Product,
} from '../types';
import { confirmProductImport } from '../services/firestoreService';
import { exportToExcel } from '../utils/exportExcel';
import {
  downloadSampleExcelTemplate,
  parseExcelFileInBrowser,
  validateImportRow,
} from '../utils/excelParser';
import { parsePdfFileInBrowser } from '../utils/pdfParser';
import { formatDateTimeDisplay, formatINR, PRODUCT_UNITS } from '../utils/format';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { useToast } from '../context/ToastContext';

interface ImportPageProps {
  products: Product[];
  history: ImportHistoryRecord[];
  actor: AppUser;
  onChanged: () => void;
}

export function ImportPage({ products, history, actor, onChanged }: ImportPageProps) {
  const { showToast } = useToast();
  const excelInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState<'excel' | 'pdf' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [savingProgress, setSavingProgress] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [previewMeta, setPreviewMeta] = useState<{
    fileName: string;
    fileType: string;
    supplier: ImportSupplierInfo | null;
  } | null>(null);
  const [previewRows, setPreviewRows] = useState<ImportRow[]>([]);
  const [recordAsPurchase, setRecordAsPurchase] = useState(false);
  const [summary, setSummary] = useState<ImportHistoryRecord | null>(null);

  const enrichWithDuplicates = (rows: ImportRow[]): ImportRow[] => {
    const bySku = new Map(products.map((p) => [p.sku.toUpperCase(), p]));
    const byBarcode = new Map(
      products.filter((p) => p.barcode).map((p) => [p.barcode.toLowerCase(), p])
    );
    return rows.map((row) => {
      const existing =
        (row.sku && bySku.get(row.sku.toUpperCase())) ||
        (row.barcode && byBarcode.get(row.barcode.toLowerCase())) ||
        undefined;
      const isDuplicate = Boolean(existing);
      const validated = validateImportRow({
        ...row,
        isDuplicate,
        existingProductId: existing?.id,
        sku: row.sku || existing?.sku || '',
      });
      return {
        ...validated,
        action: existing ? 'update' : validated.errors.length > 0 ? 'skip' : 'create',
      };
    });
  };

  const parseJsonSafely = async <T,>(res: Response): Promise<T | null> => {
    const raw = await res.text();
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  };

  const handleUpload = async (file: File, kind: 'excel' | 'pdf') => {
    setUploading(kind);
    setSummary(null);
    setUploadError(null);
    setImportError(null);
    try {
      let data: {
        fileName: string;
        fileType: string;
        supplier?: ImportSupplierInfo | null;
        rows: ImportRow[];
      } | null = null;

      if (kind === 'excel') {
        try {
          const fd = new FormData();
          fd.append('file', file);
          const res = await fetch('/api/import/excel', {
            method: 'POST',
            body: fd,
          });
          if (!res.ok) {
            throw new Error('Server excel endpoint unavailable');
          }
          const json = await parseJsonSafely<typeof data>(res);
          if (!json) {
            throw new Error('Server excel endpoint returned non-JSON');
          }
          data = json;
        } catch {
          // Instant client-side SheetJS fallback for guaranteed Excel/CSV import
          data = await parseExcelFileInBrowser(file);
        }
      } else {
        const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';

        // 1. For digital product-table PDFs, parse instantly in the browser first
        if (isPdf) {
          try {
            const parsedPdf = await parsePdfFileInBrowser(file);
            if (parsedPdf.rows.length > 0) {
              data = parsedPdf;
            }
          } catch {
            // Fall through to server OCR for scanned/encrypted/complex PDFs
          }
        }

        // 2. Fallback to server OCR endpoint for images, scanned PDFs, or invoices
        if (!data) {
          const fd = new FormData();
          fd.append('file', file);
          const res = await fetch('/api/import/pdf', {
            method: 'POST',
            body: fd,
          });
          const json = await parseJsonSafely<{
            fileName?: string;
            fileType?: string;
            supplier?: ImportSupplierInfo | null;
            rows?: ImportRow[];
            error?: string;
          }>(res);

          if (!json) {
            throw new Error(
              isPdf
                ? 'Could not extract a product table from this PDF on this host. Export it as Excel/CSV or upload a clear text-based product table PDF.'
                : 'Image OCR service is unavailable right now. Please try again or upload an Excel/CSV file.'
            );
          }
          if (!res.ok) {
            throw new Error(json.error || 'Import extraction failed.');
          }
          data = {
            fileName: json.fileName || file.name,
            fileType: json.fileType || (isPdf ? 'PDF' : 'IMAGE_OCR'),
            supplier: json.supplier || null,
            rows: json.rows || [],
          };
        }
      }

      const enriched = enrichWithDuplicates(data.rows || []);
      if (enriched.length === 0) {
        throw new Error('No product rows were found in this file.');
      }
      setPreviewMeta({
        fileName: data.fileName,
        fileType: data.fileType,
        supplier: data.supplier || null,
      });
      setPreviewRows(enriched);
      setRecordAsPurchase(Boolean(data.supplier?.name));
      showToast(
        `Extracted ${enriched.length} rows from ${data.fileName}. Review and click Confirm & Save Import.`,
        'info'
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      setUploadError(message);
      showToast(message, 'error');
    } finally {
      setUploading(null);
      if (excelInputRef.current) excelInputRef.current.value = '';
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const updateRowField = (idx: number, field: keyof ImportRow, value: string | number) => {
    setPreviewRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const rawNext = { ...row, [field]: value };
        if (field === 'quantity' || field === 'purchasePrice') {
          rawNext.totalAmount = Number((Number(rawNext.quantity) * Number(rawNext.purchasePrice)).toFixed(2));
        }
        if (field === 'action') {
          return rawNext;
        }
        // Check duplicate status live when SKU/barcode changes
        const bySku = new Map(products.map((p) => [p.sku.toUpperCase(), p]));
        const byBarcode = new Map(products.filter((p) => p.barcode).map((p) => [p.barcode.toLowerCase(), p]));
        const existing =
          (rawNext.sku && bySku.get(rawNext.sku.toUpperCase())) ||
          (rawNext.barcode && byBarcode.get(rawNext.barcode.toLowerCase())) ||
          undefined;
        const validated = validateImportRow({
          ...rawNext,
          isDuplicate: Boolean(existing),
          existingProductId: existing?.id,
        });
        const nextAction =
          validated.errors.length > 0
            ? 'skip'
            : validated.isDuplicate
              ? validated.action === 'skip'
                ? 'update'
                : validated.action || 'update'
              : validated.action === 'skip'
                ? 'create'
                : validated.action || 'create';
        return { ...validated, action: nextAction };
      })
    );
  };

  const removePreviewRow = (idx: number) => {
    setPreviewRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirmImport = async () => {
    if (!previewMeta || previewRows.length === 0) return;
    setConfirming(true);
    setImportError(null);
    setSavingProgress('Preparing import batch...');
    try {
      const res = await confirmProductImport({
        fileName: previewMeta.fileName,
        fileType: previewMeta.fileType,
        rows: previewRows,
        existingProducts: products,
        supplierInfo: previewMeta.supplier,
        recordAsPurchase,
        actor,
        onProgress: (msg) => setSavingProgress(msg),
      });
      setSummary(res);
      setPreviewMeta(null);
      setPreviewRows([]);
      showToast(
        `Import finished: ${res.importedCount} added, ${res.updatedCount} updated, ${res.failedCount} failed.`,
        res.failedCount > 0 ? 'info' : 'success'
      );
      onChanged();
    } catch (err) {
      const parsed = parseFirestoreErrorMessage(err);
      const message = parsed.isPermissionDenied
        ? 'Firestore denied writes. Publish rules allowing authenticated users in Firebase Console.'
        : parsed.message || 'Failed to commit import.';
      setImportError(message);
      showToast(message, 'error');
    } finally {
      setConfirming(false);
      setSavingProgress('');
    }
  };

  const downloadFailedReport = (record: ImportHistoryRecord) => {
    exportToExcel(
      record.failedRows.map((f) => ({
        'Row #': f.rowNumber,
        'Product Name': f.name,
        SKU: f.sku,
        'Failure Reason': f.reason,
      })),
      `failed-import-${record.id}.xlsx`,
      'Failed Records'
    );
  };

  const duplicateCount = previewRows.filter((r) => r.isDuplicate).length;
  const errorCount = previewRows.filter((r) => r.errors.length > 0 || !r.name || r.sellingPrice <= 0).length;

  return (
    <div className="space-y-6">
      {/* Upload Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Excel / CSV Product Import</h2>
                <p className="text-xs text-slate-500">Supports .xlsx, .xls, and .csv files</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Automatically maps Product Name, SKU, Barcode, HSN, Category, Purchase Price, Selling
              Price, MRP, GST%, Unit, and Quantity. Flags duplicates and invalid rows before import.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 mt-5">
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUpload(file, 'excel');
              }}
            />
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              disabled={uploading !== null}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading === 'excel' ? 'Parsing Spreadsheet...' : 'Upload Excel / CSV'}
            </button>
            <button
              type="button"
              onClick={downloadSampleExcelTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Sample Template
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  PDF & Scanned Invoice OCR Import
                </h2>
                <p className="text-xs text-slate-500">Supports .pdf, .png, .jpg, and .webp</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Extracts supplier details (Name, GSTIN, Bill No), product names, HSN codes, quantities,
              purchase rates, and GST slabs into an editable review table. Nothing saves without your
              confirmation.
            </p>
          </div>
          <div className="mt-5">
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUpload(file, 'pdf');
              }}
            />
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              disabled={uploading !== null}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading === 'pdf' ? 'Extracting via OCR...' : 'Upload PDF / Invoice Image'}
            </button>
          </div>
        </div>
      </div>

      {/* Upload Error Banner */}
      {uploadError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start justify-between gap-3 text-xs text-red-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{uploadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="font-semibold text-red-800 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Import Summary Banner */}
      {summary && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5 text-sm text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Import Complete — {summary.fileName}</div>
              <p className="text-xs text-emerald-800 mt-0.5">
                {summary.importedCount} new products added · {summary.updatedCount} existing updated ·{' '}
                {summary.failedCount} failed records. Inventory updated with movement audit logs.
              </p>
            </div>
          </div>
          {summary.failedRows.length > 0 && (
            <button
              type="button"
              onClick={() => downloadFailedReport(summary)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-emerald-300 rounded-lg text-emerald-900"
            >
              Download Failed Rows
            </button>
          )}
        </div>
      )}

      {/* Editable Preview Table */}
      {previewMeta && previewRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Review Extracted Data — {previewMeta.fileName}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {previewRows.length} rows extracted · {duplicateCount} duplicates found ·{' '}
                {errorCount} need attention
                {previewMeta.supplier?.name && (
                  <span>
                    {' '}
                    · Supplier: <strong>{previewMeta.supplier.name}</strong>
                    {previewMeta.supplier.gstin ? ` (${previewMeta.supplier.gstin})` : ''}
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordAsPurchase}
                  onChange={(e) => setRecordAsPurchase(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700"
                />
                Also record as Purchase Invoice
              </label>
              <button
                type="button"
                onClick={() => {
                  setPreviewMeta(null);
                  setPreviewRows([]);
                  setImportError(null);
                }}
                className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 bg-white rounded-lg"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={confirming}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
              >
                {confirming ? savingProgress || 'Importing to Firestore...' : 'Confirm & Save Import'}
              </button>
            </div>
          </div>

          {importError && (
            <div className="px-5 py-3 bg-red-50 border-b border-red-200 flex items-start gap-2 text-xs text-red-800">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{importError}</span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 text-left font-medium">Action</th>
                  <th className="py-2.5 px-2 text-left font-medium">Product Name</th>
                  <th className="py-2.5 px-2 text-left font-medium">SKU</th>
                  <th className="py-2.5 px-2 text-left font-medium">HSN</th>
                  <th className="py-2.5 px-2 text-left font-medium">Category</th>
                  <th className="py-2.5 px-2 text-left font-medium">Unit</th>
                  <th className="py-2.5 px-2 text-right font-medium">Buy ₹</th>
                  <th className="py-2.5 px-2 text-right font-medium">Sell ₹</th>
                  <th className="py-2.5 px-2 text-right font-medium">GST%</th>
                  <th className="py-2.5 px-2 text-right font-medium">Qty</th>
                  <th className="py-2.5 px-2 text-left font-medium">Status</th>
                  <th className="py-2.5 px-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {previewRows.map((row, idx) => {
                  const hasIssue = row.errors.length > 0 || !row.name || row.sellingPrice <= 0;
                  return (
                    <tr
                      key={`${row.rowNumber}-${idx}`}
                      className={hasIssue ? 'bg-red-50/40' : row.isDuplicate ? 'bg-amber-50/40' : ''}
                    >
                      <td className="py-2 px-3">
                        <select
                          value={row.action || 'create'}
                          onChange={(e) => updateRowField(idx, 'action', e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                        >
                          {row.isDuplicate && <option value="update">Update + Add Qty</option>}
                          <option value="create">Add New</option>
                          <option value="skip">Skip</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          value={row.name}
                          onChange={(e) => updateRowField(idx, 'name', e.target.value)}
                          className="w-36 px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          value={row.sku}
                          onChange={(e) => updateRowField(idx, 'sku', e.target.value.toUpperCase())}
                          placeholder="AUTO"
                          className="w-24 px-2 py-1 border border-slate-300 rounded font-mono bg-white"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          value={row.hsnCode}
                          onChange={(e) => updateRowField(idx, 'hsnCode', e.target.value)}
                          className="w-20 px-2 py-1 border border-slate-300 rounded font-mono bg-white"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          value={row.category}
                          onChange={(e) => updateRowField(idx, 'category', e.target.value)}
                          className="w-24 px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          value={row.unit}
                          onChange={(e) => updateRowField(idx, 'unit', e.target.value)}
                          className="px-1.5 py-1 border border-slate-300 rounded bg-white"
                        >
                          {PRODUCT_UNITS.map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          value={row.purchasePrice}
                          onChange={(e) =>
                            updateRowField(idx, 'purchasePrice', parseFloat(e.target.value) || 0)
                          }
                          className="w-20 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          value={row.sellingPrice}
                          onChange={(e) =>
                            updateRowField(idx, 'sellingPrice', parseFloat(e.target.value) || 0)
                          }
                          className="w-20 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          value={row.gstPercent}
                          onChange={(e) =>
                            updateRowField(idx, 'gstPercent', parseFloat(e.target.value) || 0)
                          }
                          className="w-14 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          value={row.quantity}
                          onChange={(e) =>
                            updateRowField(idx, 'quantity', parseFloat(e.target.value) || 0)
                          }
                          className="w-16 px-2 py-1 border border-slate-300 rounded font-mono text-right bg-white"
                        />
                      </td>
                      <td className="py-2 px-2 max-w-[180px]">
                        {hasIssue ? (
                          <div className="text-red-700 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span className="truncate">{row.errors[0] || 'Check price/name'}</span>
                          </div>
                        ) : row.warnings.length > 0 ? (
                          <div className="text-amber-700 truncate" title={row.warnings.join(' | ')}>
                            {row.confidence < 100 ? `${row.confidence}% · ` : ''}
                            {row.warnings[0]}
                          </div>
                        ) : (
                          <div className="text-emerald-700">Ready ({row.confidence}%)</div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => removePreviewRow(idx)}
                          className="text-slate-400 hover:text-red-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-between text-xs text-slate-600 font-mono tabular-nums">
            <span>Rows selected for import: {previewRows.filter((r) => r.action !== 'skip').length}</span>
            <span>
              Total Purchase Estimate:{' '}
              {formatINR(
                previewRows
                  .filter((r) => r.action !== 'skip')
                  .reduce((a, r) => a + r.quantity * r.purchasePrice, 0)
              )}
            </span>
          </div>
        </div>
      )}

      {/* Import History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Import History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 text-left font-medium">File Name</th>
                <th className="py-2.5 px-3 text-left font-medium">Type</th>
                <th className="py-2.5 px-3 text-left font-medium">Upload Date</th>
                <th className="py-2.5 px-3 text-right font-medium">Total</th>
                <th className="py-2.5 px-3 text-right font-medium">Added</th>
                <th className="py-2.5 px-3 text-right font-medium">Updated</th>
                <th className="py-2.5 px-3 text-right font-medium">Failed</th>
                <th className="py-2.5 px-3 text-left font-medium">Admin</th>
                <th className="py-2.5 px-4 text-right font-medium">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {history.map((h) => (
                <tr key={h.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{h.fileName}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600">{h.fileType}</td>
                  <td className="py-2.5 px-3 text-slate-500 font-mono text-[11px]">
                    {formatDateTimeDisplay(h.uploadDate)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{h.totalRecords}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-emerald-700">{h.importedCount}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-teal-700">{h.updatedCount}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-red-600">{h.failedCount}</td>
                  <td className="py-2.5 px-3 text-slate-700">{h.adminName}</td>
                  <td className="py-2.5 px-4 text-right">
                    {h.failedRows && h.failedRows.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => downloadFailedReport(h)}
                        className="text-teal-700 hover:underline font-medium"
                      >
                        Failed Excel
                      </button>
                    ) : (
                      <span className="text-slate-400">Clean</span>
                    )}
                  </td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No import runs recorded yet.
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
