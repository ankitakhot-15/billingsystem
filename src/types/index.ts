export type UserRole = 'admin' | 'staff';

export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Credit';

export type GstMode = 'inclusive' | 'exclusive';

export type SaleStatus = 'completed' | 'cancelled' | 'returned';

export type StockMovementType =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'sale_return'
  | 'sale_cancel'
  | 'purchase_return'
  | 'adjustment'
  | 'damaged'
  | 'import';

export interface AppUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  mobile?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ShopSettings {
  shopName: string;
  tagline: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  gstin: string;
  fssaiNo: string;
  state: string;
  stateCode: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  defaultGstMode: GstMode;
  defaultGstRate: number;
  thermalWidth: '58mm' | '80mm' | 'a4';
  enableRoundOff: boolean;
  currency: string;
  receiptFooter: string;
  upiId: string;
  logoUrl?: string;
  updatedAt?: string;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  defaultHsn?: string;
  defaultGstPercent?: number;
  createdAt: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  hsnCode: string;
  category: string;
  brand: string;
  description: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  gstPercent: number;
  unit: string;
  openingStock: number;
  currentStock: number;
  minStockAlert: number;
  expiryDate?: string;
  imageUrl?: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  type: StockMovementType;
  previousQty: number;
  addedQty: number;
  deductedQty: number;
  newQty: number;
  referenceNo: string;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  email: string;
  address: string;
  gstin: string;
  totalPurchases: number;
  visitCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  mobile: string;
  email: string;
  address: string;
  gstin: string;
  totalPurchased: number;
  balanceDue: number;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  sku: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  purchaseRate: number;
  gstPercent: number;
  discount: number;
  taxableAmount: number;
  gstAmount: number;
  totalAmount: number;
}

export interface Purchase {
  id: string;
  purchaseInvoiceNo: string;
  purchaseDate: string;
  supplierId: string;
  supplierName: string;
  supplierGstin: string;
  items: PurchaseItem[];
  subtotal: number;
  discount: number;
  taxableAmount: number;
  totalGst: number;
  grandTotal: number;
  paidAmount: number;
  paymentStatus: 'paid' | 'partial' | 'unpaid';
  status: 'active' | 'returned';
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface SaleItem {
  productId: string;
  productName: string;
  sku: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  rate: number;
  purchasePrice: number;
  discountPercent: number;
  discountAmount: number;
  gstPercent: number;
  gstMode: GstMode;
  taxableAmount: number;
  cgstPercent: number;
  cgstAmount: number;
  sgstPercent: number;
  sgstAmount: number;
  igstPercent: number;
  igstAmount: number;
  totalGst: number;
  totalAmount: number;
}

export interface Sale {
  id: string;
  invoiceNo: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  customerId: string | null;
  customerName: string;
  customerMobile: string;
  customerGstin: string;
  isInterState: boolean;
  gstMode: GstMode;
  items: SaleItem[];
  subtotal: number;
  itemDiscount: number;
  billDiscount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGst: number;
  roundOff: number;
  grandTotal: number;
  profit: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'paid' | 'pending';
  status: SaleStatus;
  cashierName: string;
  createdBy: string;
  notes?: string;
  cancelReason?: string;
  returnedAt?: string;
  createdAt: string;
}

export interface ImportRow {
  rowNumber: number;
  name: string;
  sku: string;
  barcode: string;
  hsnCode: string;
  category: string;
  brand: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  gstPercent: number;
  quantity: number;
  minStockAlert: number;
  totalAmount: number;
  confidence: number;
  warnings: string[];
  errors: string[];
  action?: 'create' | 'update' | 'skip';
  existingProductId?: string;
  isDuplicate?: boolean;
}

export interface ImportSupplierInfo {
  name?: string;
  gstin?: string;
  mobile?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  totalAmount?: number;
}

export interface ImportHistoryRecord {
  id: string;
  fileName: string;
  fileType: string;
  uploadDate: string;
  totalRecords: number;
  importedCount: number;
  updatedCount: number;
  failedCount: number;
  status: 'completed' | 'partial' | 'failed';
  adminName: string;
  supplierName?: string;
  failedRows: Array<{ rowNumber: number; name: string; sku: string; reason: string }>;
}

export interface AuditLog {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  details: string;
  userName: string;
  userRole: UserRole;
  createdAt: string;
}

export type AppPage =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'import'
  | 'customers'
  | 'purchases'
  | 'sales'
  | 'reports'
  | 'staff'
  | 'settings';
