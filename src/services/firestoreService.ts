import { handleFirestoreError, isOfflineLikeError, OperationType } from '../lib/firebase';
import {
  restCommitWrites,
  restGetDoc,
  restListCollection,
  type RestWriteOp,
} from '../lib/firestoreRest';
import type {
  AppUser,
  AuditLog,
  Category,
  Customer,
  ImportHistoryRecord,
  ImportRow,
  ImportSupplierInfo,
  PaymentMethod,
  Product,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
  ShopSettings,
  StockMovement,
  StockMovementType,
  Supplier,
  UserRole,
} from '../types';
import { currentTimeStr, todayISO } from '../utils/format';
import { calculateInvoiceTotals, round2, round3 } from '../utils/gst';

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: 'Jodhpur Misthan Bhandar',
  tagline: 'Pure Desi Ghee Sweets & Namkeen',
  address: 'Near Station Road, Sardarpura',
  city: 'Jodhpur, Rajasthan - 342003',
  phone: '+91 98290 12345',
  email: 'billing@jodhpurmisthan.in',
  gstin: '08AAECJ1234F1Z5',
  fssaiNo: '12221032000451',
  state: 'Rajasthan',
  stateCode: '08',
  invoicePrefix: 'JMB',
  nextInvoiceSeq: 1001,
  defaultGstMode: 'inclusive',
  defaultGstRate: 5,
  thermalWidth: '80mm',
  enableRoundOff: true,
  currency: 'INR',
  receiptFooter: 'Thank You!! Visit Again!!',
  upiId: 'jodhpurmisthan@upi',
};

function makeId(prefix = ''): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}${Date.now().toString(36)}_${rand}`;
}

function asRecord<T>(obj: T): Record<string, unknown> {
  return obj as unknown as Record<string, unknown>;
}

function sortByStr<T>(arr: T[], getter: (item: T) => string, desc = false): T[] {
  return [...arr].sort((a, b) => {
    const av = getter(a) || '';
    const bv = getter(b) || '';
    return desc ? bv.localeCompare(av) : av.localeCompare(bv);
  });
}

export async function logAudit(entry: {
  action: string;
  entity: string;
  entityId: string;
  details: string;
  userName: string;
  userRole: UserRole;
}): Promise<void> {
  try {
    const id = makeId('aud_');
    await restCommitWrites([
      {
        type: 'set',
        collection: 'auditLogs',
        docId: id,
        data: {
          id,
          ...entry,
          createdAt: new Date().toISOString(),
        },
      },
    ]);
  } catch (err) {
    console.warn('Audit log skipped:', err);
  }
}

// Users / Auth Profiles
export async function getUserProfile(uid: string): Promise<AppUser | null> {
  try {
    return await restGetDoc<AppUser>('users', uid);
  } catch (err) {
    if (isOfflineLikeError(err)) {
      console.warn('Firestore briefly unavailable while reading user profile; using session defaults.');
      return null;
    }
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function saveUserProfile(profile: AppUser): Promise<void> {
  try {
    await restCommitWrites([
      {
        type: 'set',
        collection: 'users',
        docId: profile.id,
        data: asRecord(profile),
        merge: true,
      },
    ]);
  } catch (err) {
    if (isOfflineLikeError(err)) {
      console.warn('Firestore briefly unavailable while saving user profile.');
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${profile.id}`);
  }
}

export async function fetchAllUsers(): Promise<AppUser[]> {
  try {
    return await restListCollection<AppUser>('users', 100);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

// Shop Settings
export async function fetchShopSettings(): Promise<ShopSettings> {
  try {
    const data = await restGetDoc<Partial<ShopSettings>>('settings', 'shop_config');
    if (!data) return DEFAULT_SHOP_SETTINGS;
    return { ...DEFAULT_SHOP_SETTINGS, ...data };
  } catch (err) {
    if (isOfflineLikeError(err)) {
      console.warn('Firestore briefly unavailable while reading settings; using defaults.');
      return DEFAULT_SHOP_SETTINGS;
    }
    handleFirestoreError(err, OperationType.GET, 'settings/shop_config');
  }
}

export async function updateShopSettings(settings: ShopSettings, actor: AppUser): Promise<void> {
  try {
    await restCommitWrites([
      {
        type: 'set',
        collection: 'settings',
        docId: 'shop_config',
        data: { ...asRecord(settings), updatedAt: new Date().toISOString() },
        merge: true,
      },
    ]);
    void logAudit({
      action: 'UPDATE_SETTINGS',
      entity: 'settings',
      entityId: 'shop_config',
      details: `Updated shop profile (${settings.shopName}, GSTIN: ${settings.gstin})`,
      userName: actor.displayName,
      userRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/shop_config');
  }
}

// Categories
export async function fetchCategories(): Promise<Category[]> {
  try {
    const list = await restListCollection<Category>('categories', 200);
    return sortByStr(list, (c) => c.name);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'categories');
  }
}

export async function saveCategory(
  cat: Omit<Category, 'id' | 'createdAt'> & { id?: string },
  actor: AppUser
): Promise<Category> {
  const id = cat.id || makeId('cat_');
  const data: Category = {
    id,
    name: cat.name.trim(),
    description: cat.description?.trim() || '',
    defaultHsn: cat.defaultHsn?.trim() || '',
    defaultGstPercent: Number(cat.defaultGstPercent || 0),
    createdAt: new Date().toISOString(),
  };
  try {
    await restCommitWrites([
      {
        type: 'set',
        collection: 'categories',
        docId: id,
        data: asRecord(data),
        merge: true,
      },
    ]);
    void logAudit({
      action: cat.id ? 'UPDATE_CATEGORY' : 'CREATE_CATEGORY',
      entity: 'categories',
      entityId: id,
      details: `Saved category "${data.name}"`,
      userName: actor.displayName,
      userRole: actor.role,
    });
    return data;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
  }
}

export async function removeCategory(id: string, name: string, actor: AppUser): Promise<void> {
  try {
    await restCommitWrites([{ type: 'delete', collection: 'categories', docId: id }]);
    void logAudit({
      action: 'DELETE_CATEGORY',
      entity: 'categories',
      entityId: id,
      details: `Deleted category "${name}"`,
      userName: actor.displayName,
      userRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${id}`);
  }
}

// Products
export async function fetchProducts(): Promise<Product[]> {
  try {
    const list = await restListCollection<Product>('products', 800);
    return sortByStr(list, (p) => p.name);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

export async function saveProduct(
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: AppUser
): Promise<Product> {
  const skuUpper = input.sku.trim().toUpperCase();
  if (!skuUpper) throw new Error('Product SKU is required.');
  if (!input.name.trim()) throw new Error('Product name is required.');

  try {
    const existingList = await restListCollection<Product>('products', 800);
    const conflict = existingList.find(
      (p) => p.sku?.toUpperCase() === skuUpper && p.id !== input.id
    );
    if (conflict) {
      throw new Error(`Duplicate SKU "${skuUpper}" already exists for another product.`);
    }

    const now = new Date().toISOString();
    const id = input.id || makeId('prd_');
    const isNew = !input.id;
    const prevDoc = isNew ? null : existingList.find((p) => p.id === id) || null;

    const product: Product = {
      id,
      name: input.name.trim(),
      sku: skuUpper,
      barcode: input.barcode?.trim() || '',
      hsnCode: input.hsnCode?.trim() || '',
      category: input.category?.trim() || 'General',
      brand: input.brand?.trim() || '',
      description: input.description?.trim() || '',
      purchasePrice: round2(input.purchasePrice),
      sellingPrice: round2(input.sellingPrice),
      mrp: round2(input.mrp || input.sellingPrice),
      gstPercent: Number(input.gstPercent || 0),
      unit: input.unit || 'Piece',
      openingStock: round3(input.openingStock || 0),
      currentStock: round3(input.currentStock || 0),
      minStockAlert: round3(input.minStockAlert || 0),
      expiryDate: input.expiryDate || '',
      imageUrl: input.imageUrl || '',
      status: input.status || 'active',
      createdAt: isNew ? now : prevDoc?.createdAt || now,
      updatedAt: now,
    };

    const writes: RestWriteOp[] = [
      { type: 'set', collection: 'products', docId: id, data: asRecord(product) },
    ];

    if (isNew && product.currentStock > 0) {
      const movId = makeId('mov_');
      const movement: StockMovement = {
        id: movId,
        productId: id,
        productName: product.name,
        sku: product.sku,
        type: 'opening',
        previousQty: 0,
        addedQty: product.currentStock,
        deductedQty: 0,
        newQty: product.currentStock,
        referenceNo: `OPEN-${product.sku}`,
        reason: 'Opening stock recorded on product creation',
        createdBy: actor.displayName,
        createdAt: now,
      };
      writes.push({ type: 'set', collection: 'stockMovements', docId: movId, data: asRecord(movement) });
    }

    await restCommitWrites(writes);

    void logAudit({
      action: isNew ? 'CREATE_PRODUCT' : 'UPDATE_PRODUCT',
      entity: 'products',
      entityId: id,
      details: `${isNew ? 'Created' : 'Updated'} product "${product.name}" (SKU: ${product.sku}, Price: ₹${product.sellingPrice})`,
      userName: actor.displayName,
      userRole: actor.role,
    });

    return product;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Duplicate SKU')) throw err;
    handleFirestoreError(err, OperationType.WRITE, 'products');
  }
}

export async function deleteProduct(id: string, name: string, actor: AppUser): Promise<void> {
  try {
    await restCommitWrites([{ type: 'delete', collection: 'products', docId: id }]);
    void logAudit({
      action: 'DELETE_PRODUCT',
      entity: 'products',
      entityId: id,
      details: `Deleted product "${name}"`,
      userName: actor.displayName,
      userRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
  }
}

// Atomic Stock Adjustment
export async function adjustProductStock(params: {
  productId: string;
  type: StockMovementType;
  quantity: number;
  direction: 'in' | 'out' | 'set';
  referenceNo: string;
  reason: string;
  actor: AppUser;
}): Promise<void> {
  const { productId, type, quantity, direction, referenceNo, reason, actor } = params;
  const qty = round3(Math.max(0, quantity));

  try {
    const product = await restGetDoc<Product>('products', productId);
    if (!product) throw new Error('Product not found.');
    const prev = round3(product.currentStock || 0);

    let next = prev;
    let added = 0;
    let deducted = 0;

    if (direction === 'in') {
      next = round3(prev + qty);
      added = qty;
    } else if (direction === 'out') {
      next = round3(Math.max(0, prev - qty));
      deducted = round3(prev - next);
    } else {
      next = qty;
      if (next >= prev) added = round3(next - prev);
      else deducted = round3(prev - next);
    }

    const now = new Date().toISOString();
    const movId = makeId('mov_');
    const movement: StockMovement = {
      id: movId,
      productId,
      productName: product.name,
      sku: product.sku,
      type,
      previousQty: prev,
      addedQty: added,
      deductedQty: deducted,
      newQty: next,
      referenceNo: referenceNo || `ADJ-${Date.now().toString().slice(-6)}`,
      reason: reason || 'Manual stock adjustment',
      createdBy: actor.displayName,
      createdAt: now,
    };

    await restCommitWrites([
      {
        type: 'update',
        collection: 'products',
        docId: productId,
        data: { currentStock: next, updatedAt: now },
      },
      {
        type: 'set',
        collection: 'stockMovements',
        docId: movId,
        data: asRecord(movement),
      },
    ]);

    void logAudit({
      action: 'STOCK_ADJUST',
      entity: 'products',
      entityId: productId,
      details: `${type.toUpperCase()} (${direction}) qty ${qty} — ${reason}`,
      userName: actor.displayName,
      userRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${productId}`);
  }
}

export async function fetchStockMovements(max = 250): Promise<StockMovement[]> {
  try {
    const list = await restListCollection<StockMovement>('stockMovements', max);
    return sortByStr(list, (m) => m.createdAt, true).slice(0, max);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stockMovements');
  }
}

// Customers
export async function fetchCustomers(): Promise<Customer[]> {
  try {
    const list = await restListCollection<Customer>('customers', 300);
    return sortByStr(list, (c) => c.name);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customers');
  }
}

export async function saveCustomer(
  input: Omit<Customer, 'id' | 'totalPurchases' | 'visitCount' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    totalPurchases?: number;
    visitCount?: number;
  },
  actor: AppUser
): Promise<Customer> {
  const id = input.id || makeId('cus_');
  const now = new Date().toISOString();
  const prev = input.id ? await restGetDoc<Customer>('customers', id).catch(() => null) : null;
  const data: Customer = {
    id,
    name: input.name.trim(),
    mobile: input.mobile?.trim() || '',
    email: input.email?.trim() || '',
    address: input.address?.trim() || '',
    gstin: (input.gstin || '').trim().toUpperCase(),
    totalPurchases: round2(input.totalPurchases || 0),
    visitCount: input.visitCount || 0,
    createdAt: prev?.createdAt || now,
    updatedAt: now,
  };
  try {
    await restCommitWrites([
      {
        type: 'set',
        collection: 'customers',
        docId: id,
        data: asRecord(data),
        merge: true,
      },
    ]);
    void logAudit({
      action: input.id ? 'UPDATE_CUSTOMER' : 'CREATE_CUSTOMER',
      entity: 'customers',
      entityId: id,
      details: `Saved customer "${data.name}"`,
      userName: actor.displayName,
      userRole: actor.role,
    });
    return data;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${id}`);
  }
}

export async function deleteCustomer(id: string, name: string, actor: AppUser): Promise<void> {
  try {
    await restCommitWrites([{ type: 'delete', collection: 'customers', docId: id }]);
    void logAudit({
      action: 'DELETE_CUSTOMER',
      entity: 'customers',
      entityId: id,
      details: `Deleted customer "${name}"`,
      userName: actor.displayName,
      userRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `customers/${id}`);
  }
}

// Suppliers
export async function fetchSuppliers(): Promise<Supplier[]> {
  try {
    const list = await restListCollection<Supplier>('suppliers', 200);
    return sortByStr(list, (s) => s.name);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'suppliers');
  }
}

export async function saveSupplier(
  input: Omit<Supplier, 'id' | 'totalPurchased' | 'balanceDue' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    totalPurchased?: number;
    balanceDue?: number;
  },
  actor: AppUser
): Promise<Supplier> {
  const id = input.id || makeId('sup_');
  const now = new Date().toISOString();
  const prev = input.id ? await restGetDoc<Supplier>('suppliers', id).catch(() => null) : null;
  const data: Supplier = {
    id,
    name: input.name.trim(),
    mobile: input.mobile?.trim() || '',
    email: input.email?.trim() || '',
    address: input.address?.trim() || '',
    gstin: (input.gstin || '').trim().toUpperCase(),
    totalPurchased: round2(input.totalPurchased || 0),
    balanceDue: round2(input.balanceDue || 0),
    createdAt: prev?.createdAt || now,
    updatedAt: now,
  };
  try {
    await restCommitWrites([
      {
        type: 'set',
        collection: 'suppliers',
        docId: id,
        data: asRecord(data),
        merge: true,
      },
    ]);
    void logAudit({
      action: input.id ? 'UPDATE_SUPPLIER' : 'CREATE_SUPPLIER',
      entity: 'suppliers',
      entityId: id,
      details: `Saved supplier "${data.name}"`,
      userName: actor.displayName,
      userRole: actor.role,
    });
    return data;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `suppliers/${id}`);
  }
}

export async function deleteSupplier(id: string, name: string, actor: AppUser): Promise<void> {
  try {
    await restCommitWrites([{ type: 'delete', collection: 'suppliers', docId: id }]);
    void logAudit({
      action: 'DELETE_SUPPLIER',
      entity: 'suppliers',
      entityId: id,
      details: `Deleted supplier "${name}"`,
      userName: actor.displayName,
      userRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `suppliers/${id}`);
  }
}

// Purchases
export async function fetchPurchases(max = 200): Promise<Purchase[]> {
  try {
    const list = await restListCollection<Purchase>('purchases', max);
    return sortByStr(list, (p) => p.createdAt, true).slice(0, max);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'purchases');
  }
}

export async function createPurchaseTransaction(params: {
  purchaseInvoiceNo: string;
  purchaseDate: string;
  supplierId: string;
  supplierName: string;
  supplierGstin: string;
  items: PurchaseItem[];
  discount: number;
  paidAmount: number;
  notes: string;
  actor: AppUser;
}): Promise<Purchase> {
  const id = makeId('pur_');
  const now = new Date().toISOString();

  const subtotal = round2(params.items.reduce((a, i) => a + i.quantity * i.purchaseRate, 0));
  const taxableAmount = round2(params.items.reduce((a, i) => a + i.taxableAmount, 0));
  const totalGst = round2(params.items.reduce((a, i) => a + i.gstAmount, 0));
  const grandTotal = round2(Math.max(0, taxableAmount + totalGst - (params.discount || 0)));
  const paidAmount = round2(Math.min(grandTotal, Math.max(0, params.paidAmount || 0)));
  const paymentStatus: Purchase['paymentStatus'] =
    paidAmount >= grandTotal ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';

  const purchase: Purchase = {
    id,
    purchaseInvoiceNo: params.purchaseInvoiceNo.trim(),
    purchaseDate: params.purchaseDate || todayISO(),
    supplierId: params.supplierId,
    supplierName: params.supplierName,
    supplierGstin: params.supplierGstin,
    items: params.items,
    subtotal,
    discount: round2(params.discount || 0),
    taxableAmount,
    totalGst,
    grandTotal,
    paidAmount,
    paymentStatus,
    status: 'active',
    notes: params.notes || '',
    createdBy: params.actor.displayName,
    createdAt: now,
  };

  try {
    const productDocs = await Promise.all(
      params.items.map((item) => restGetDoc<Product>('products', item.productId))
    );
    const sup = params.supplierId
      ? await restGetDoc<Supplier>('suppliers', params.supplierId)
      : null;

    const writes: RestWriteOp[] = [];

    params.items.forEach((item, idx) => {
      const prod = productDocs[idx];
      if (!prod) return;
      const prev = round3(prod.currentStock || 0);
      const next = round3(prev + item.quantity);

      writes.push({
        type: 'update',
        collection: 'products',
        docId: item.productId,
        data: {
          currentStock: next,
          purchasePrice: item.purchaseRate > 0 ? round2(item.purchaseRate) : prod.purchasePrice,
          updatedAt: now,
        },
      });

      const movId = makeId('mov_');
      const movement: StockMovement = {
        id: movId,
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        type: 'purchase',
        previousQty: prev,
        addedQty: item.quantity,
        deductedQty: 0,
        newQty: next,
        referenceNo: purchase.purchaseInvoiceNo,
        reason: `Purchase from ${purchase.supplierName}`,
        createdBy: params.actor.displayName,
        createdAt: now,
      };
      writes.push({ type: 'set', collection: 'stockMovements', docId: movId, data: asRecord(movement) });
    });

    if (sup && params.supplierId) {
      writes.push({
        type: 'update',
        collection: 'suppliers',
        docId: params.supplierId,
        data: {
          totalPurchased: round2((sup.totalPurchased || 0) + grandTotal),
          balanceDue: round2((sup.balanceDue || 0) + (grandTotal - paidAmount)),
          updatedAt: now,
        },
      });
    }

    writes.push({ type: 'set', collection: 'purchases', docId: id, data: asRecord(purchase) });

    await restCommitWrites(writes);

    void logAudit({
      action: 'CREATE_PURCHASE',
      entity: 'purchases',
      entityId: id,
      details: `Purchase ${purchase.purchaseInvoiceNo} from ${purchase.supplierName} for ₹${grandTotal}`,
      userName: params.actor.displayName,
      userRole: params.actor.role,
    });
    return purchase;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'purchases');
  }
}

export async function recordSupplierPayment(
  purchaseId: string,
  amount: number,
  actor: AppUser
): Promise<void> {
  const payAmt = round2(Math.max(0, amount));
  if (payAmt <= 0) return;
  try {
    const purchase = await restGetDoc<Purchase>('purchases', purchaseId);
    if (!purchase) throw new Error('Purchase not found.');
    const newPaid = round2(Math.min(purchase.grandTotal, purchase.paidAmount + payAmt));
    const actualAdded = round2(newPaid - purchase.paidAmount);
    const paymentStatus: Purchase['paymentStatus'] =
      newPaid >= purchase.grandTotal ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

    const writes: RestWriteOp[] = [
      {
        type: 'update',
        collection: 'purchases',
        docId: purchaseId,
        data: { paidAmount: newPaid, paymentStatus },
      },
    ];

    if (purchase.supplierId) {
      const sup = await restGetDoc<Supplier>('suppliers', purchase.supplierId);
      if (sup) {
        writes.push({
          type: 'update',
          collection: 'suppliers',
          docId: purchase.supplierId,
          data: {
            balanceDue: round2(Math.max(0, (sup.balanceDue || 0) - actualAdded)),
            updatedAt: new Date().toISOString(),
          },
        });
      }
    }

    await restCommitWrites(writes);

    void logAudit({
      action: 'SUPPLIER_PAYMENT',
      entity: 'purchases',
      entityId: purchaseId,
      details: `Recorded supplier payment of ₹${payAmt}`,
      userName: actor.displayName,
      userRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `purchases/${purchaseId}`);
  }
}

// Sales / GST Invoices
export async function fetchSales(max = 300): Promise<Sale[]> {
  try {
    const list = await restListCollection<Sale>('sales', max);
    return sortByStr(list, (s) => s.createdAt, true).slice(0, max);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sales');
  }
}

export async function createSaleTransaction(params: {
  items: SaleItem[];
  customer: Customer | null;
  isInterState: boolean;
  gstMode: 'inclusive' | 'exclusive';
  billDiscount: number;
  paymentMethod: PaymentMethod;
  notes?: string;
  allowNegativeStock?: boolean;
  enableRoundOff: boolean;
  actor: AppUser;
}): Promise<Sale> {
  if (params.items.length === 0) throw new Error('Cart is empty.');

  const saleId = makeId('sal_');
  const now = new Date().toISOString();
  const dateStr = todayISO();
  const timeStr = currentTimeStr();

  const totals = calculateInvoiceTotals(params.items, params.billDiscount, params.enableRoundOff);

  try {
    const [settingsData, productDocs, custData] = await Promise.all([
      restGetDoc<Partial<ShopSettings>>('settings', 'shop_config'),
      Promise.all(params.items.map((item) => restGetDoc<Product>('products', item.productId))),
      params.customer?.id
        ? restGetDoc<Customer>('customers', params.customer.id)
        : Promise.resolve(null),
    ]);

    const settings: ShopSettings = settingsData
      ? { ...DEFAULT_SHOP_SETTINGS, ...settingsData }
      : DEFAULT_SHOP_SETTINGS;

    params.items.forEach((item, idx) => {
      const prod = productDocs[idx];
      if (!prod) {
        throw new Error(`Product "${item.productName}" no longer exists.`);
      }
      if (!params.allowNegativeStock && prod.currentStock < item.quantity) {
        throw new Error(
          `Insufficient stock for "${prod.name}". Available: ${prod.currentStock} ${prod.unit}, Requested: ${item.quantity} ${item.unit}.`
        );
      }
    });

    const seq = Number(settings.nextInvoiceSeq || 1001);
    const prefix = settings.invoicePrefix || 'INV';
    const year = new Date().getFullYear().toString().slice(-2);
    const invoiceNo = `${prefix}-${year}-${String(seq).padStart(4, '0')}`;

    const writes: RestWriteOp[] = [];

    params.items.forEach((item, idx) => {
      const prod = productDocs[idx]!;
      const prev = round3(prod.currentStock || 0);
      const next = round3(prev - item.quantity);

      writes.push({
        type: 'update',
        collection: 'products',
        docId: item.productId,
        data: { currentStock: next, updatedAt: now },
      });

      const movId = makeId('mov_');
      const movement: StockMovement = {
        id: movId,
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        type: 'sale',
        previousQty: prev,
        addedQty: 0,
        deductedQty: item.quantity,
        newQty: next,
        referenceNo: invoiceNo,
        reason: `Sold to ${params.customer?.name || 'Walk-in Customer'}`,
        createdBy: params.actor.displayName,
        createdAt: now,
      };
      writes.push({ type: 'set', collection: 'stockMovements', docId: movId, data: asRecord(movement) });
    });

    if (params.customer?.id && custData) {
      writes.push({
        type: 'update',
        collection: 'customers',
        docId: params.customer.id,
        data: {
          totalPurchases: round2((custData.totalPurchases || 0) + totals.grandTotal),
          visitCount: (custData.visitCount || 0) + 1,
          updatedAt: now,
        },
      });
    }

    const createdSale: Sale = {
      id: saleId,
      invoiceNo,
      date: dateStr,
      time: timeStr,
      customerId: params.customer?.id || null,
      customerName: params.customer?.name || 'Walk-in Customer',
      customerMobile: params.customer?.mobile || '',
      customerGstin: params.customer?.gstin || '',
      isInterState: params.isInterState,
      gstMode: params.gstMode,
      items: params.items,
      subtotal: totals.subtotal,
      itemDiscount: totals.itemDiscount,
      billDiscount: totals.billDiscount,
      taxableAmount: totals.taxableAmount,
      cgstAmount: totals.cgstAmount,
      sgstAmount: totals.sgstAmount,
      igstAmount: totals.igstAmount,
      totalGst: totals.totalGst,
      roundOff: totals.roundOff,
      grandTotal: totals.grandTotal,
      profit: totals.profit,
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentMethod === 'Credit' ? 'pending' : 'paid',
      status: 'completed',
      cashierName: params.actor.displayName,
      createdBy: params.actor.id,
      notes: params.notes || '',
      createdAt: now,
    };

    writes.push({ type: 'set', collection: 'sales', docId: saleId, data: asRecord(createdSale) });
    writes.push({
      type: 'set',
      collection: 'settings',
      docId: 'shop_config',
      data: { ...asRecord(settings), nextInvoiceSeq: seq + 1, updatedAt: now },
      merge: true,
    });

    await restCommitWrites(writes);

    void logAudit({
      action: 'CREATE_SALE',
      entity: 'sales',
      entityId: createdSale.id,
      details: `Generated invoice ${createdSale.invoiceNo} for ₹${createdSale.grandTotal} (${createdSale.paymentMethod})`,
      userName: params.actor.displayName,
      userRole: params.actor.role,
    });

    return createdSale;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Insufficient stock') || err.message.includes('no longer exists'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, 'sales');
  }
}

// Cancel or Return Sale (reverses inventory atomically — never deletes financial records!)
export async function reverseSaleTransaction(params: {
  saleId: string;
  action: 'cancelled' | 'returned';
  reason: string;
  actor: AppUser;
}): Promise<void> {
  const { saleId, action, reason, actor } = params;
  const now = new Date().toISOString();

  try {
    const sale = await restGetDoc<Sale>('sales', saleId);
    if (!sale) throw new Error('Invoice not found.');
    if (sale.status !== 'completed') {
      throw new Error(`Invoice ${sale.invoiceNo} is already ${sale.status}.`);
    }

    const productDocs = await Promise.all(
      sale.items.map((item) => restGetDoc<Product>('products', item.productId))
    );

    const writes: RestWriteOp[] = [];
    sale.items.forEach((item, idx) => {
      const prod = productDocs[idx];
      if (!prod) return;
      const prev = round3(prod.currentStock || 0);
      const next = round3(prev + item.quantity);

      writes.push({
        type: 'update',
        collection: 'products',
        docId: item.productId,
        data: { currentStock: next, updatedAt: now },
      });

      const movId = makeId('mov_');
      const movement: StockMovement = {
        id: movId,
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        type: action === 'cancelled' ? 'sale_cancel' : 'sale_return',
        previousQty: prev,
        addedQty: item.quantity,
        deductedQty: 0,
        newQty: next,
        referenceNo: sale.invoiceNo,
        reason: reason || `Invoice ${action}`,
        createdBy: actor.displayName,
        createdAt: now,
      };
      writes.push({ type: 'set', collection: 'stockMovements', docId: movId, data: asRecord(movement) });
    });

    writes.push({
      type: 'update',
      collection: 'sales',
      docId: saleId,
      data: { status: action, cancelReason: reason, returnedAt: now },
    });

    await restCommitWrites(writes);

    void logAudit({
      action: action === 'cancelled' ? 'CANCEL_INVOICE' : 'RETURN_INVOICE',
      entity: 'sales',
      entityId: saleId,
      details: `${action.toUpperCase()} invoice — ${reason}`,
      userName: actor.displayName,
      userRole: actor.role,
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('already') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `sales/${saleId}`);
  }
}

// Import History & Confirmed Batch Import
export async function fetchImportHistory(): Promise<ImportHistoryRecord[]> {
  try {
    const list = await restListCollection<ImportHistoryRecord>('importHistory', 100);
    return sortByStr(list, (h) => h.uploadDate, true);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'importHistory');
  }
}

export async function confirmProductImport(params: {
  fileName: string;
  fileType: string;
  rows: ImportRow[];
  existingProducts: Product[];
  supplierInfo: ImportSupplierInfo | null;
  recordAsPurchase: boolean;
  actor: AppUser;
  onProgress?: (status: string) => void;
}): Promise<ImportHistoryRecord> {
  const {
    fileName,
    fileType,
    rows,
    existingProducts,
    supplierInfo,
    recordAsPurchase,
    actor,
    onProgress,
  } = params;
  const now = new Date().toISOString();
  const bySku = new Map(existingProducts.map((p) => [p.sku.toUpperCase(), p]));

  let importedCount = 0;
  let updatedCount = 0;
  const failedRows: ImportHistoryRecord['failedRows'] = [];
  const purchaseItems: PurchaseItem[] = [];
  const writes: RestWriteOp[] = [];
  const createdCats = new Set<string>();

  try {
    for (const row of rows) {
      if (row.action === 'skip') continue;

      const name = row.name.trim();
      const sku = (
        row.sku.trim() || `IMP-${Date.now().toString(36).slice(-4)}${row.rowNumber}`
      ).toUpperCase();

      if (!name) {
        failedRows.push({ rowNumber: row.rowNumber, name: '', sku, reason: 'Missing product name' });
        continue;
      }
      if (row.sellingPrice <= 0) {
        failedRows.push({
          rowNumber: row.rowNumber,
          name,
          sku,
          reason: 'Invalid selling price (must be > 0)',
        });
        continue;
      }

      const existing = bySku.get(sku);
      if (existing && row.action === 'update') {
        const prev = round3(existing.currentStock || 0);
        const addQty = round3(Math.max(0, row.quantity || 0));
        const next = round3(prev + addQty);

        writes.push({
          type: 'update',
          collection: 'products',
          docId: existing.id,
          data: {
            name,
            hsnCode: row.hsnCode || existing.hsnCode,
            category: row.category || existing.category,
            brand: row.brand || existing.brand,
            unit: row.unit || existing.unit,
            purchasePrice: row.purchasePrice > 0 ? round2(row.purchasePrice) : existing.purchasePrice,
            sellingPrice: round2(row.sellingPrice),
            mrp: round2(row.mrp || row.sellingPrice),
            gstPercent: Number(row.gstPercent ?? existing.gstPercent),
            currentStock: next,
            updatedAt: now,
          },
        });

        if (addQty > 0) {
          const movId = makeId('mov_');
          const movement: StockMovement = {
            id: movId,
            productId: existing.id,
            productName: name,
            sku,
            type: 'import',
            previousQty: prev,
            addedQty: addQty,
            deductedQty: 0,
            newQty: next,
            referenceNo: fileName,
            reason: `Imported from ${fileType} (${fileName})`,
            createdBy: actor.displayName,
            createdAt: now,
          };
          writes.push({
            type: 'set',
            collection: 'stockMovements',
            docId: movId,
            data: asRecord(movement),
          });
        }

        if (recordAsPurchase && addQty > 0) {
          const rate = round2(row.purchasePrice || existing.purchasePrice);
          const taxable = round2(rate * addQty);
          const gstAmt = round2((taxable * row.gstPercent) / 100);
          purchaseItems.push({
            productId: existing.id,
            productName: name,
            sku,
            hsnCode: row.hsnCode || existing.hsnCode,
            unit: row.unit || existing.unit,
            quantity: addQty,
            purchaseRate: rate,
            gstPercent: row.gstPercent,
            discount: 0,
            taxableAmount: taxable,
            gstAmount: gstAmt,
            totalAmount: round2(taxable + gstAmt),
          });
        }

        bySku.set(sku, { ...existing, currentStock: next });
        updatedCount++;
      } else if (existing && row.action !== 'update') {
        failedRows.push({
          rowNumber: row.rowNumber,
          name,
          sku,
          reason: `Duplicate SKU "${sku}" (not set to update)`,
        });
      } else {
        const id = makeId('prd_');
        const qty = round3(Math.max(0, row.quantity || 0));
        const newProd: Product = {
          id,
          name,
          sku,
          barcode: row.barcode || '',
          hsnCode: row.hsnCode || '',
          category: row.category || 'General',
          brand: row.brand || '',
          description: '',
          purchasePrice: round2(row.purchasePrice || 0),
          sellingPrice: round2(row.sellingPrice),
          mrp: round2(row.mrp || row.sellingPrice),
          gstPercent: Number(row.gstPercent || 0),
          unit: row.unit || 'Piece',
          openingStock: qty,
          currentStock: qty,
          minStockAlert: round3(row.minStockAlert || 5),
          status: 'active',
          createdAt: now,
          updatedAt: now,
        };
        writes.push({
          type: 'set',
          collection: 'products',
          docId: id,
          data: asRecord(newProd),
        });
        bySku.set(sku, newProd);

        if (row.category && !createdCats.has(row.category.toLowerCase())) {
          createdCats.add(row.category.toLowerCase());
          const catId = `cat_${row.category.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
          writes.push({
            type: 'set',
            collection: 'categories',
            docId: catId,
            data: {
              id: catId,
              name: row.category,
              description: 'Imported category',
              createdAt: now,
            },
            merge: true,
          });
        }

        if (qty > 0) {
          const movId = makeId('mov_');
          const movement: StockMovement = {
            id: movId,
            productId: id,
            productName: name,
            sku,
            type: 'import',
            previousQty: 0,
            addedQty: qty,
            deductedQty: 0,
            newQty: qty,
            referenceNo: fileName,
            reason: `Imported from ${fileType} (${fileName})`,
            createdBy: actor.displayName,
            createdAt: now,
          };
          writes.push({
            type: 'set',
            collection: 'stockMovements',
            docId: movId,
            data: asRecord(movement),
          });
        }

        if (recordAsPurchase && qty > 0) {
          const rate = round2(row.purchasePrice || 0);
          const taxable = round2(rate * qty);
          const gstAmt = round2((taxable * row.gstPercent) / 100);
          purchaseItems.push({
            productId: id,
            productName: name,
            sku,
            hsnCode: row.hsnCode || '',
            unit: row.unit || 'Piece',
            quantity: qty,
            purchaseRate: rate,
            gstPercent: row.gstPercent,
            discount: 0,
            taxableAmount: taxable,
            gstAmount: gstAmt,
            totalAmount: round2(taxable + gstAmt),
          });
        }

        importedCount++;
      }
    }

    if (recordAsPurchase && purchaseItems.length > 0) {
      const purId = makeId('pur_');
      const taxable = round2(purchaseItems.reduce((a, i) => a + i.taxableAmount, 0));
      const gst = round2(purchaseItems.reduce((a, i) => a + i.gstAmount, 0));
      const grand = round2(taxable + gst);
      const purchase: Purchase = {
        id: purId,
        purchaseInvoiceNo: supplierInfo?.invoiceNumber || `IMP-${Date.now().toString().slice(-6)}`,
        purchaseDate: supplierInfo?.invoiceDate || todayISO(),
        supplierId: '',
        supplierName: supplierInfo?.name || `Imported (${fileName})`,
        supplierGstin: supplierInfo?.gstin || '',
        items: purchaseItems,
        subtotal: taxable,
        discount: 0,
        taxableAmount: taxable,
        totalGst: gst,
        grandTotal: grand,
        paidAmount: grand,
        paymentStatus: 'paid',
        status: 'active',
        notes: `Auto-created from ${fileType} import: ${fileName}`,
        createdBy: actor.displayName,
        createdAt: now,
      };
      writes.push({
        type: 'set',
        collection: 'purchases',
        docId: purId,
        data: asRecord(purchase),
      });
    }

    const histId = makeId('imp_');
    const history: ImportHistoryRecord = {
      id: histId,
      fileName,
      fileType,
      uploadDate: now,
      totalRecords: rows.length,
      importedCount,
      updatedCount,
      failedCount: failedRows.length,
      status:
        importedCount + updatedCount === 0
          ? 'failed'
          : failedRows.length > 0
            ? 'partial'
            : 'completed',
      adminName: actor.displayName,
      supplierName: supplierInfo?.name || '',
      failedRows,
    };
    writes.push({
      type: 'set',
      collection: 'importHistory',
      docId: histId,
      data: asRecord(history),
    });

    await restCommitWrites(writes, onProgress);

    void logAudit({
      action: 'IMPORT_PRODUCTS',
      entity: 'importHistory',
      entityId: histId,
      details: `${fileType} import "${fileName}": ${importedCount} added, ${updatedCount} updated, ${failedRows.length} failed`,
      userName: actor.displayName,
      userRole: actor.role,
    });

    return history;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products/import');
  }
}

export async function fetchAuditLogs(max = 100): Promise<AuditLog[]> {
  try {
    const list = await restListCollection<AuditLog>('auditLogs', max);
    return sortByStr(list, (a) => a.createdAt, true).slice(0, max);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

// Explicit user-triggered sample data seeding (realistic Jodhpur Misthan Bhandar retail catalog)
export async function seedSampleStoreData(actor: AppUser): Promise<void> {
  const now = new Date().toISOString();
  const today = todayISO();
  const writes: RestWriteOp[] = [];

  writes.push({
    type: 'set',
    collection: 'settings',
    docId: 'shop_config',
    data: {
      ...DEFAULT_SHOP_SETTINGS,
      nextInvoiceSeq: 1004,
      updatedAt: now,
    },
  });

  const cats: Category[] = [
    { id: 'cat_bakery', name: 'Bakery', description: 'Fresh Cakes, Pastries, Croissants & Cookies', defaultHsn: '19059010', defaultGstPercent: 18, createdAt: now },
    { id: 'cat_sweets', name: 'Sweets', description: 'Traditional Desi Ghee & Milk Sweets', defaultHsn: '210690', defaultGstPercent: 5, createdAt: now },
    { id: 'cat_namkeen', name: 'Namkeen', description: 'Savory snacks, Bhujia & Mixtures', defaultHsn: '21069099', defaultGstPercent: 12, createdAt: now },
    { id: 'cat_dairy', name: 'Dairy & Ghee', description: 'Pure Cow Ghee, Paneer & Milk products', defaultHsn: '04059020', defaultGstPercent: 12, createdAt: now },
    { id: 'cat_dryfruits', name: 'Dry Fruits', description: 'Premium Almonds, Cashews & Gift Boxes', defaultHsn: '08021200', defaultGstPercent: 5, createdAt: now },
    { id: 'cat_beverages', name: 'Beverages', description: 'Badam Milk, Lassi & Syrups', defaultHsn: '22029930', defaultGstPercent: 12, createdAt: now },
  ];
  cats.forEach((c) => writes.push({ type: 'set', collection: 'categories', docId: c.id, data: asRecord(c) }));

  const products: Product[] = [
    {
      id: 'prd_kaju_katli',
      name: 'Kaju Katli',
      sku: 'SWE001',
      barcode: '8901234000011',
      hsnCode: '210690',
      category: 'Sweets',
      brand: 'Jodhpur Misthan',
      description: 'Premium silver-leaf cashew fudge made with pure cashews.',
      purchasePrice: 1000,
      sellingPrice: 1440,
      mrp: 1500,
      gstPercent: 5,
      unit: 'KG',
      openingStock: 25,
      currentStock: 22.75,
      minStockAlert: 5,
      imageUrl: '/src/assets/images/kaju_katli_sweet_1798263621325.jpg',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prd_kesar_peda',
      name: 'Kesar Peda',
      sku: 'SWE002',
      barcode: '8901234000028',
      hsnCode: '210690',
      category: 'Sweets',
      brand: 'Jodhpur Misthan',
      description: 'Fresh khoya milk peda infused with Kashmiri saffron.',
      purchasePrice: 400,
      sellingPrice: 550,
      mrp: 600,
      gstPercent: 5,
      unit: 'KG',
      openingStock: 18,
      currentStock: 15.5,
      minStockAlert: 4,
      imageUrl: '/src/assets/images/kesar_peda_sweet_1798263622696.jpg',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prd_gulab_jamun',
      name: 'Gulab Jamun',
      sku: 'SWE003',
      barcode: '8901234000035',
      hsnCode: '210690',
      category: 'Sweets',
      brand: 'Jodhpur Misthan',
      description: 'Soft khoya dumplings soaked in cardamom rose syrup.',
      purchasePrice: 280,
      sellingPrice: 420,
      mrp: 450,
      gstPercent: 5,
      unit: 'KG',
      openingStock: 16,
      currentStock: 3.5,
      minStockAlert: 5,
      imageUrl: '/src/assets/images/gulab_jamun_sweet_1798263622557.jpg',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prd_besan_ladoo',
      name: 'Besan Ladoo',
      sku: 'SWE004',
      barcode: '8901234000042',
      hsnCode: '210690',
      category: 'Sweets',
      brand: 'Jodhpur Misthan',
      description: 'Roasted gram flour ladoos crafted with desi ghee and almonds.',
      purchasePrice: 360,
      sellingPrice: 520,
      mrp: 560,
      gstPercent: 5,
      unit: 'KG',
      openingStock: 20,
      currentStock: 14,
      minStockAlert: 5,
      imageUrl: '/src/assets/images/besan_ladoo_sweet_1798263624138.jpg',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prd_bikaneri_bhujia',
      name: 'Bikaneri Bhujia',
      sku: 'NAM001',
      barcode: '8901234000059',
      hsnCode: '21069099',
      category: 'Namkeen',
      brand: 'Jodhpur Misthan',
      description: 'Crispy Rajasthani moth-bean spiced bhujia 400g pack.',
      purchasePrice: 85,
      sellingPrice: 120,
      mrp: 130,
      gstPercent: 12,
      unit: 'Packet',
      openingStock: 60,
      currentStock: 48,
      minStockAlert: 10,
      imageUrl: '/src/assets/images/bikaneri_bhujia_namkeen_1798263623023.jpg',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prd_truffle_cake',
      name: 'Chocolate Truffle Cake 500g',
      sku: 'BAK001',
      barcode: '8901234000080',
      hsnCode: '19059010',
      category: 'Bakery',
      brand: 'Jodhpur Bakery',
      description: 'Rich dark chocolate ganache truffle cake, freshly baked daily.',
      purchasePrice: 280,
      sellingPrice: 480,
      mrp: 520,
      gstPercent: 18,
      unit: 'Piece',
      openingStock: 15,
      currentStock: 11,
      minStockAlert: 4,
      imageUrl: '/src/assets/images/chocolate_truffle_cake_1798267731825.jpg',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prd_croissant_cookies',
      name: 'Butter Croissant & Cookies Box',
      sku: 'BAK002',
      barcode: '8901234000097',
      hsnCode: '19053100',
      category: 'Bakery',
      brand: 'Jodhpur Bakery',
      description: 'Flaky golden butter croissants paired with assorted bakery cookies.',
      purchasePrice: 140,
      sellingPrice: 240,
      mrp: 260,
      gstPercent: 18,
      unit: 'Box',
      openingStock: 24,
      currentStock: 18,
      minStockAlert: 5,
      imageUrl: '/src/assets/images/bakery_croissant_cookies_1798267732288.jpg',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prd_cow_ghee',
      name: 'Pure Cow Ghee 1L',
      sku: 'DAI001',
      barcode: '8901234000066',
      hsnCode: '04059020',
      category: 'Dairy & Ghee',
      brand: 'Marwar Gold',
      description: 'Traditional bilona cow ghee in 1 Litre glass jar.',
      purchasePrice: 560,
      sellingPrice: 720,
      mrp: 760,
      gstPercent: 12,
      unit: 'Litre',
      openingStock: 12,
      currentStock: 0,
      minStockAlert: 4,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prd_gift_box',
      name: 'Assorted Dry Fruit Box 500g',
      sku: 'DRF001',
      barcode: '8901234000073',
      hsnCode: '08021200',
      category: 'Dry Fruits',
      brand: 'Jodhpur Misthan',
      description: 'Festive gift hamper with almonds, cashews, and pistachios.',
      purchasePrice: 480,
      sellingPrice: 690,
      mrp: 750,
      gstPercent: 5,
      unit: 'Box',
      openingStock: 30,
      currentStock: 24,
      minStockAlert: 6,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
  ];
  products.forEach((p) => writes.push({ type: 'set', collection: 'products', docId: p.id, data: asRecord(p) }));

  const customers: Customer[] = [
    {
      id: 'cus_rajesh',
      name: 'Rajesh Sharma',
      mobile: '9829112233',
      email: 'rajesh.sharma@example.com',
      address: 'C-Scheme, Jaipur',
      gstin: '',
      totalPurchases: 1480,
      visitCount: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cus_mehta',
      name: 'Mehta Corporate Gifts',
      mobile: '9414055667',
      email: 'accounts@mehtagifts.in',
      address: 'Residency Road, Jodhpur',
      gstin: '08AABCM5432E1Z2',
      totalPurchases: 4140,
      visitCount: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];
  customers.forEach((c) => writes.push({ type: 'set', collection: 'customers', docId: c.id, data: asRecord(c) }));

  const suppliers: Supplier[] = [
    {
      id: 'sup_marwar',
      name: 'Marwar Dry Fruits Co.',
      mobile: '9828099887',
      email: 'sales@marwardryfruits.in',
      address: 'Mandi Yard, Jodhpur',
      gstin: '08AABCM9988R1Z1',
      totalPurchased: 25000,
      balanceDue: 4500,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sup_bikaner',
      name: 'Bikaner Dairy Suppliers',
      mobile: '9413344556',
      email: 'billing@bikanerdairy.in',
      address: 'RIICO Area, Bikaner',
      gstin: '08AADCB4455P1Z8',
      totalPurchased: 18000,
      balanceDue: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];
  suppliers.forEach((s) => writes.push({ type: 'set', collection: 'suppliers', docId: s.id, data: asRecord(s) }));

  const sampleSales: Sale[] = [
    {
      id: 'sal_demo_1',
      invoiceNo: 'JMB-26-1001',
      date: today,
      time: '10:30 AM',
      customerId: 'cus_rajesh',
      customerName: 'Rajesh Sharma',
      customerMobile: '9829112233',
      customerGstin: '',
      isInterState: false,
      gstMode: 'inclusive',
      items: [
        {
          productId: 'prd_kaju_katli',
          productName: 'Kaju Katli',
          sku: 'SWE001',
          hsnCode: '210690',
          unit: 'KG',
          quantity: 0.25,
          rate: 1440,
          purchasePrice: 1000,
          discountPercent: 0,
          discountAmount: 0,
          gstPercent: 5,
          gstMode: 'inclusive',
          taxableAmount: 342.86,
          cgstPercent: 2.5,
          cgstAmount: 8.57,
          sgstPercent: 2.5,
          sgstAmount: 8.57,
          igstPercent: 0,
          igstAmount: 0,
          totalGst: 17.14,
          totalAmount: 360,
        },
      ],
      subtotal: 360,
      itemDiscount: 0,
      billDiscount: 0,
      taxableAmount: 342.86,
      cgstAmount: 8.57,
      sgstAmount: 8.57,
      igstAmount: 0,
      totalGst: 17.14,
      roundOff: 0,
      grandTotal: 360,
      profit: 92.86,
      paymentMethod: 'UPI',
      paymentStatus: 'paid',
      status: 'completed',
      cashierName: actor.displayName,
      createdBy: actor.id,
      createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
    },
    {
      id: 'sal_demo_2',
      invoiceNo: 'JMB-26-1002',
      date: today,
      time: '12:15 PM',
      customerId: 'cus_mehta',
      customerName: 'Mehta Corporate Gifts',
      customerMobile: '9414055667',
      customerGstin: '08AABCM5432E1Z2',
      isInterState: false,
      gstMode: 'inclusive',
      items: [
        {
          productId: 'prd_gift_box',
          productName: 'Assorted Dry Fruit Box 500g',
          sku: 'DRF001',
          hsnCode: '08021200',
          unit: 'Box',
          quantity: 6,
          rate: 690,
          purchasePrice: 480,
          discountPercent: 0,
          discountAmount: 0,
          gstPercent: 5,
          gstMode: 'inclusive',
          taxableAmount: 3942.86,
          cgstPercent: 2.5,
          cgstAmount: 98.57,
          sgstPercent: 2.5,
          sgstAmount: 98.57,
          igstPercent: 0,
          igstAmount: 0,
          totalGst: 197.14,
          totalAmount: 4140,
        },
      ],
      subtotal: 4140,
      itemDiscount: 0,
      billDiscount: 0,
      taxableAmount: 3942.86,
      cgstAmount: 98.57,
      sgstAmount: 98.57,
      igstAmount: 0,
      totalGst: 197.14,
      roundOff: 0,
      grandTotal: 4140,
      profit: 1062.86,
      paymentMethod: 'Card',
      paymentStatus: 'paid',
      status: 'completed',
      cashierName: actor.displayName,
      createdBy: actor.id,
      createdAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    },
    {
      id: 'sal_demo_3',
      invoiceNo: 'JMB-26-1003',
      date: new Date(Date.now() - 86400000 * 2).toISOString().slice(0, 10),
      time: '05:40 PM',
      customerId: null,
      customerName: 'Walk-in Customer',
      customerMobile: '',
      customerGstin: '',
      isInterState: false,
      gstMode: 'inclusive',
      items: [
        {
          productId: 'prd_bikaneri_bhujia',
          productName: 'Bikaneri Bhujia',
          sku: 'NAM001',
          hsnCode: '21069099',
          unit: 'Packet',
          quantity: 10,
          rate: 120,
          purchasePrice: 85,
          discountPercent: 0,
          discountAmount: 0,
          gstPercent: 12,
          gstMode: 'inclusive',
          taxableAmount: 1071.43,
          cgstPercent: 6,
          cgstAmount: 64.29,
          sgstPercent: 6,
          sgstAmount: 64.28,
          igstPercent: 0,
          igstAmount: 0,
          totalGst: 128.57,
          totalAmount: 1200,
        },
      ],
      subtotal: 1200,
      itemDiscount: 0,
      billDiscount: 0,
      taxableAmount: 1071.43,
      cgstAmount: 64.29,
      sgstAmount: 64.28,
      igstAmount: 0,
      totalGst: 128.57,
      roundOff: 0,
      grandTotal: 1200,
      profit: 221.43,
      paymentMethod: 'Cash',
      paymentStatus: 'paid',
      status: 'completed',
      cashierName: actor.displayName,
      createdBy: actor.id,
      createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    },
  ];
  sampleSales.forEach((s) => writes.push({ type: 'set', collection: 'sales', docId: s.id, data: asRecord(s) }));

  const samplePurchase: Purchase = {
    id: 'pur_demo_1',
    purchaseInvoiceNo: 'MD-2026-441',
    purchaseDate: new Date(Date.now() - 86400000 * 3).toISOString().slice(0, 10),
    supplierId: 'sup_marwar',
    supplierName: 'Marwar Dry Fruits Co.',
    supplierGstin: '08AABCM9988R1Z1',
    items: [
      {
        productId: 'prd_kaju_katli',
        productName: 'Kaju Katli',
        sku: 'SWE001',
        hsnCode: '210690',
        unit: 'KG',
        quantity: 20,
        purchaseRate: 1000,
        gstPercent: 5,
        discount: 0,
        taxableAmount: 20000,
        gstAmount: 1000,
        totalAmount: 21000,
      },
    ],
    subtotal: 20000,
    discount: 0,
    taxableAmount: 20000,
    totalGst: 1000,
    grandTotal: 21000,
    paidAmount: 16500,
    paymentStatus: 'partial',
    status: 'active',
    notes: 'Festival bulk batch stock inward',
    createdBy: actor.displayName,
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
  };
  writes.push({
    type: 'set',
    collection: 'purchases',
    docId: samplePurchase.id,
    data: asRecord(samplePurchase),
  });

  products.forEach((p) => {
    const movId = `mov_seed_${p.sku.toLowerCase()}`;
    const movement: StockMovement = {
      id: movId,
      productId: p.id,
      productName: p.name,
      sku: p.sku,
      type: 'opening',
      previousQty: 0,
      addedQty: p.openingStock,
      deductedQty: 0,
      newQty: p.openingStock,
      referenceNo: `OPEN-${p.sku}`,
      reason: 'Initial catalog setup',
      createdBy: actor.displayName,
      createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
    };
    writes.push({ type: 'set', collection: 'stockMovements', docId: movId, data: asRecord(movement) });
  });

  try {
    await restCommitWrites(writes);
    void logAudit({
      action: 'SEED_SAMPLE_DATA',
      entity: 'system',
      entityId: 'sample_store',
      details: 'Loaded sample Jodhpur Misthan Bhandar products, customers, suppliers, and invoices.',
      userName: actor.displayName,
      userRole: actor.role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch/seed');
  }
}
