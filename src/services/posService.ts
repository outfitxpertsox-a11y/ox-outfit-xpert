import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  runTransaction,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import {
  Product,
  POSTransaction,
  POSCartItem,
  StockMovement,
  SizeExchangeRecord,
  LineItemExchangeLedger,
  RegisterClosureRecord,
  WholesalerPurchaseRecord,
  PackagingSaleLine,
} from '../types';
import { syncLocalProductStockState, syncAdminUserUid } from './firestoreService';

const PRODUCTS_COLLECTION = 'products';
const POS_TRANSACTIONS_COLLECTION = 'pos_transactions';
const STOCK_MOVEMENTS_COLLECTION = 'stock_movements';
export const SIZE_EXCHANGES_COLLECTION = 'size_exchanges';
export const LINE_ITEM_EXCHANGE_LEDGERS_COLLECTION = 'line_item_exchange_ledgers';
export const REGISTER_CLOSURES_COLLECTION = 'register_closures';
export const WHOLESALER_PURCHASES_COLLECTION = 'wholesaler_purchases';
export const MAX_POS_BILL_ITEMS = 10;

/**
 * Retries a privileged Firestore write once after forcing an auth token refresh
 * and syncing the admin UID/email record if a permission-denied error occurs.
 */
async function runWithAdminAuthRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (firstErr: any) {
    const code = String(firstErr?.code || '').toLowerCase();
    const msg = String(firstErr?.message || '').toLowerCase();
    const isPermErr = code.includes('permission-denied') || msg.includes('permission');
    if (isPermErr && auth.currentUser && !auth.currentUser.isAnonymous && auth.currentUser.email) {
      try {
        await auth.currentUser.getIdToken(true);
        await syncAdminUserUid(auth.currentUser.uid, auth.currentUser.email);
      } catch (_) {}
      return await operation();
    }
    throw firstErr;
  }
}

/**
 * Returns the effective selling price in INR for a product
 */
export function getProductEffectivePriceINR(product: Product): number {
  if (typeof product.retailPriceINR === 'number' && product.retailPriceINR > 0) {
    return product.retailPriceINR;
  }
  // Fallback to priceUSD (which stores the INR price) if retailPriceINR not yet populated
  return Math.round(product.priceUSD || 0);
}

/**
 * Returns available stock for a specific size/variant
 */
export function getAvailableStockForSize(product: Product, size?: string): number {
  if (size && product.sizeStock && product.sizeStock[size] !== undefined) {
    return Math.max(0, product.sizeStock[size]);
  }
  return Math.max(0, product.stockCount ?? 0);
}

/**
 * Search products by Name, Category, SKU, or Barcode
 */
export function searchPOSProducts(products: Product[], searchTerm: string, categoryFilter: string = 'ALL'): Product[] {
  const cleanTerm = searchTerm.trim().toLowerCase();

  return products.filter((prod) => {
    // 1. Category Filter
    if (categoryFilter !== 'ALL' && prod.category !== categoryFilter) {
      return false;
    }

    // 2. Search Term Filter
    if (!cleanTerm) return true;

    const matchesName = prod.name.toLowerCase().includes(cleanTerm);
    const matchesCategory = (prod.category || '').toLowerCase().includes(cleanTerm);
    const matchesSku = prod.sku ? prod.sku.toLowerCase().includes(cleanTerm) : false;
    const matchesBarcode = prod.barcode ? prod.barcode.toLowerCase() === cleanTerm : false;
    const matchesSubtitle = prod.subtitle ? prod.subtitle.toLowerCase().includes(cleanTerm) : false;

    // Check variant SKUs and barcodes
    const matchesVariant = prod.variants?.some(
      (v) => v.sku?.toLowerCase().includes(cleanTerm) || v.barcode?.toLowerCase() === cleanTerm
    );

    return matchesName || matchesCategory || matchesSku || matchesBarcode || matchesSubtitle || matchesVariant;
  });
}

/**
 * Recursively strips undefined keys from any object or array before writing to Firestore
 */
export function removeUndefinedFields<T>(obj: T): T {
  if (obj === null || obj === undefined) {
    return null as any;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => removeUndefinedFields(item)) as any;
  }
  if (typeof obj === 'object') {
    const res: any = {};
    for (const key of Object.keys(obj as any)) {
      const val = (obj as any)[key];
      if (val !== undefined) {
        res[key] = removeUndefinedFields(val);
      }
    }
    return res;
  }
  return obj;
}

/**
 * Atomic POS Sale Transaction:
 * - Checks stock availability for each item and size
 * - Atomically decrements stock in Firestore
 * - Writes POS transaction record
 * - Writes immutable stock movement audit entries
 */
export async function executePOSSaleTransaction(params: {
  cashierUid: string;
  cashierName: string;
  items: POSCartItem[];
  subtotalINR: number;
  discountINR: number;
  taxINR: number;
  totalINR: number;
  paymentMethod: POSTransaction['paymentMethod'];
  amountTenderedINR?: number;
  changeReturnedINR?: number;
  customerName?: string;
  customerPhone?: string;
  packagingCostINR?: number;
  packagingItems?: PackagingSaleLine[];
  notes?: string;
}): Promise<{ success: boolean; billNumber: string; transactionId: string }> {
  const {
    cashierUid,
    cashierName,
    items,
    subtotalINR,
    discountINR,
    taxINR,
    totalINR,
    paymentMethod,
    amountTenderedINR,
    changeReturnedINR,
    customerName,
    customerPhone,
    packagingCostINR,
    packagingItems,
    notes,
  } = params;

  if (!items || items.length === 0) {
    throw new Error('No items in bill');
  }
  if (items.length > MAX_POS_BILL_ITEMS) {
    throw new Error(`Maximum ${MAX_POS_BILL_ITEMS} products can be billed at a time.`);
  }

  // Generate unique human-readable invoice ID: e.g. OX-POS-YYYYMMDD-HHMMSS
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, '');
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const billNumber = `OX-POS-${dateStr}-${timeStr}-${randomSuffix}`;
  const transactionDocRef = doc(collection(db, POS_TRANSACTIONS_COLLECTION));
  const transactionId = transactionDocRef.id;

  const totalItemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  // Sanitize cart items so nested product objects never exceed Firestore's 1 MiB document limit (strip large base64 images)
  // CRITICAL: Snapshot the exact wholesale cost price at checkout time into line item so future wholesale price revisions never alter historical COGS!
  const sanitizedItems = items.map((item, idx) => {
    const snapshotCost =
      typeof item.unitCostPriceINR === 'number' && item.unitCostPriceINR >= 0
        ? item.unitCostPriceINR
        : typeof item.product?.costPriceINR === 'number' && item.product.costPriceINR >= 0
        ? item.product.costPriceINR
        : 0;

    const rawImages = Array.isArray(item.product?.images) ? item.product.images : [];
    const safeImages = rawImages
      .filter((img) => typeof img === 'string' && (!img.startsWith('data:image') || img.length <= 2048))
      .slice(0, 1);

    const cleanItem: any = {
      lineItemId: item.lineItemId || `li_${item.product.id}_${item.selectedSize}_${idx}_${Date.now()}`,
      product: {
        id: item.product.id,
        name: item.product.name,
        priceUSD: Number(item.product.priceUSD ?? item.unitPriceINR ?? 0) || 0,
        category: item.product.category || 'TOPS',
        costPriceINR: snapshotCost,
        images: safeImages,
      },
      selectedSize: item.selectedSize || 'Standard',
      quantity: item.quantity,
      unitPriceINR: item.unitPriceINR,
      unitCostPriceINR: snapshotCost,
      totalINR: item.totalINR,
      totalCostINR: snapshotCost * item.quantity,
      availableStock: item.availableStock ?? 0,
    };
    if (item.product.sku || item.sku) cleanItem.sku = item.sku || item.product.sku;
    if (item.product.barcode || item.barcode) cleanItem.barcode = item.barcode || item.product.barcode;
    if (item.selectedColor) cleanItem.selectedColor = item.selectedColor;
    if (item.discountINR !== undefined) cleanItem.discountINR = item.discountINR;
    if (item.taxRate !== undefined) cleanItem.taxRate = item.taxRate;
    if (item.taxAmountINR !== undefined) cleanItem.taxAmountINR = item.taxAmountINR;
    return removeUndefinedFields(cleanItem);
  });

  const totalCalculatedCOGS = sanitizedItems.reduce(
    (sum, it) => sum + (it.totalCostINR || (it.unitCostPriceINR * it.quantity)),
    0
  );

  const clampMoney = (val: unknown, max: number = 10000000): number => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
  };

  const transactionRecord: any = {
    id: transactionId,
    billNumber,
    timestamp: now.toISOString(),
    cashierUid: (cashierUid || auth.currentUser?.uid || 'pos-terminal-01').slice(0, 128),
    cashierName: (cashierName || auth.currentUser?.displayName || 'Store Cashier').slice(0, 120),
    items: sanitizedItems,
    itemCount: totalItemCount,
    subtotalINR: clampMoney(subtotalINR),
    discountINR: clampMoney(discountINR),
    taxINR: clampMoney(taxINR),
    totalINR: clampMoney(totalINR),
    totalCostINR: clampMoney(totalCalculatedCOGS),
    packagingCostINR: clampMoney(packagingCostINR),
    packagingItems: packagingItems && packagingItems.length > 0 ? packagingItems : [],
    paymentMethod: String(paymentMethod || 'CASH').slice(0, 32),
    status: 'COMPLETED',
  };

  if (amountTenderedINR !== undefined && !isNaN(Number(amountTenderedINR))) {
    transactionRecord.amountTenderedINR = clampMoney(amountTenderedINR);
  }
  if (changeReturnedINR !== undefined && !isNaN(Number(changeReturnedINR))) {
    transactionRecord.changeReturnedINR = clampMoney(changeReturnedINR);
  }
  if (customerName && customerName.trim()) {
    transactionRecord.customerName = customerName.trim().slice(0, 120);
  }
  if (customerPhone && customerPhone.trim()) {
    transactionRecord.customerPhone = customerPhone.trim().slice(0, 40);
  }
  if (notes && notes.trim()) {
    transactionRecord.notes = notes.trim().slice(0, 500);
  }

  let committedMovements: StockMovement[] = [];
  let committedStockUpdates = new Map<string, { newTotalStock: number; updatedSizeStock: Record<string, number> }>();

  // Atomic transaction: deduct inventory + record POS transaction (keeps rule lookups <= 3 even on 50-item bills)
  await runWithAdminAuthRetry(() => runTransaction(db, async (txn) => {
    const stockMovementsToCommit: StockMovement[] = [];

    // 1. Gather all unique products in this bill
    const uniqueProductIds = [...new Set(items.map((i) => i.product.id))];

    // 2. Read live product documents inside transaction
    const productDocs = await Promise.all(
      uniqueProductIds.map((id) => txn.get(doc(db, PRODUCTS_COLLECTION, id)))
    );

    const productMap = new Map<string, Product>();
    productDocs.forEach((d, idx) => {
      if (!d.exists()) {
        throw new Error(`Product not found: ${uniqueProductIds[idx]}`);
      }
      productMap.set(uniqueProductIds[idx], d.data() as Product);
    });

    // 3. Compute inventory deductions
    const updatesMap = new Map<
      string,
      { newTotalStock: number; updatedSizeStock: Record<string, number> }
    >();

    for (const item of items) {
      const prodId = item.product.id;
      const liveProd = productMap.get(prodId)!;
      const qtySold = item.quantity;

      const currentTotal = updatesMap.has(prodId)
        ? updatesMap.get(prodId)!.newTotalStock
        : typeof liveProd.stockCount === 'number'
        ? liveProd.stockCount
        : 0;

      const currentSizeStockMap = updatesMap.has(prodId)
        ? updatesMap.get(prodId)!.updatedSizeStock
        : { ...(liveProd.sizeStock || {}) };

      // Verify stock availability
      if (currentTotal < qtySold) {
        throw new Error(`Insufficient stock for "${liveProd.name}". Available: ${currentTotal}, Requested: ${qtySold}`);
      }

      if (item.selectedSize && currentSizeStockMap[item.selectedSize] !== undefined) {
        if (currentSizeStockMap[item.selectedSize] < qtySold) {
          throw new Error(
            `Insufficient stock for "${liveProd.name}" (Size ${item.selectedSize}). Available: ${currentSizeStockMap[item.selectedSize]}, Requested: ${qtySold}`
          );
        }
        currentSizeStockMap[item.selectedSize] = Math.max(0, currentSizeStockMap[item.selectedSize] - qtySold);
      }

      const newTotal = Math.max(0, currentTotal - qtySold);
      updatesMap.set(prodId, { newTotalStock: newTotal, updatedSizeStock: currentSizeStockMap });

      // Audit movement record (committed right after atomic transaction so multi-item bills never exceed Firestore's 20-call rule limit)
      stockMovementsToCommit.push({
        productId: prodId,
        productName: (liveProd.name || 'OX Garment').slice(0, 200),
        selectedSize: item.selectedSize || '',
        selectedColor: item.selectedColor || '',
        sku: (item.sku || liveProd.sku || '').slice(0, 80),
        barcode: (item.barcode || liveProd.barcode || '').slice(0, 80),
        quantityChange: -qtySold,
        previousStock: currentTotal,
        newStock: newTotal,
        movementType: 'POS_SALE',
        referenceId: billNumber,
        performedBy: cashierName || 'Cashier',
        staffId: cashierUid || 'pos-terminal-01',
        timestamp: now.toISOString(),
        notes: `In-Store POS Sale ${billNumber}`.slice(0, 500),
      });
    }

    // 4. Atomic writes
    // A. Update inventory (zero rule reads via stock-decrement rule)
    for (const [prodId, updateData] of updatesMap.entries()) {
      const prodRef = doc(db, PRODUCTS_COLLECTION, prodId);
      txn.update(prodRef, {
        stockCount: updateData.newTotalStock,
        ...(Object.keys(updateData.updatedSizeStock).length > 0
          ? { sizeStock: updateData.updatedSizeStock }
          : {}),
      });
    }

    // B. Commit POS Transaction (safely stripped of any undefined fields)
    txn.set(transactionDocRef, removeUndefinedFields(transactionRecord));

    committedMovements = stockMovementsToCommit;
    committedStockUpdates = updatesMap;
  }));

  // Sync local catalog stock cache immediately after atomic commit
  for (const [prodId, updateData] of committedStockUpdates.entries()) {
    syncLocalProductStockState(prodId, {
      stockCount: updateData.newTotalStock,
      sizeStock: updateData.updatedSizeStock,
    });
  }

  // C. Commit immutable Stock Movements independently (each has its own rule evaluation budget)
  if (committedMovements.length > 0) {
    await Promise.allSettled(
      committedMovements.map((movement) => {
        const movementRef = doc(collection(db, STOCK_MOVEMENTS_COLLECTION));
        return setDoc(movementRef, removeUndefinedFields(movement));
      })
    );
  }

  return {
    success: true,
    billNumber,
    transactionId,
  };
}

/**
 * Subscribe to recent POS transactions for real-time sales register display
 */
export function subscribeToPOSTransactions(
  callback: (transactions: POSTransaction[]) => void,
  limitCount: number = 100
): Unsubscribe {
  const q = query(
    collection(db, POS_TRANSACTIONS_COLLECTION),
    orderBy('timestamp', 'desc'),
    limit(limitCount)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const txns: POSTransaction[] = [];
      snapshot.forEach((d) => {
        txns.push({ id: d.id, ...(d.data() as Omit<POSTransaction, 'id'>) });
      });
      callback(txns);
    },
    (err) => {
      console.warn('[POS Service] subscribeToPOSTransactions notice:', err.message);
      callback([]);
    }
  );
}

/**
 * Subscribe to recent stock movements for live audit feed & dashboard
 */
export function subscribeToStockMovements(
  callback: (movements: StockMovement[]) => void,
  limitCount: number = 30
): Unsubscribe {
  const q = query(
    collection(db, STOCK_MOVEMENTS_COLLECTION),
    orderBy('timestamp', 'desc'),
    limit(limitCount)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const movements: StockMovement[] = [];
      snapshot.forEach((d) => {
        movements.push({ id: d.id, ...(d.data() as Omit<StockMovement, 'id'>) });
      });
      callback(movements);
    },
    (err) => {
      console.warn('[POS Service] subscribeToStockMovements notice:', err.message);
      callback([]);
    }
  );
}

export interface StockAdjustmentParams {
  productId: string;
  size: string;
  newStock: number;
  reason: string;
  performedBy: string;
  staffId?: string;
  costPriceINR?: number;
  retailPriceINR?: number;
  sku?: string;
  barcode?: string;
  newSizesList?: string[];
}

/**
 * Executes an atomic stock adjustment with an immutable audit log record in stock_movements
 */
export async function executeStockAdjustment(params: StockAdjustmentParams): Promise<{
  success: boolean;
  newTotalStock: number;
  movementId: string;
}> {
  const {
    productId,
    size,
    newStock,
    reason,
    performedBy,
    staffId,
    costPriceINR,
    retailPriceINR,
    sku,
    barcode,
    newSizesList,
  } = params;

  const movementRef = doc(collection(db, STOCK_MOVEMENTS_COLLECTION));
  let resultTotalStock = 0;
  let finalSizeStock: Record<string, number> = {};

  await runWithAdminAuthRetry(() => runTransaction(db, async (txn) => {
    const prodRef = doc(db, PRODUCTS_COLLECTION, productId);
    const prodDoc = await txn.get(prodRef);

    if (!prodDoc.exists()) {
      throw new Error(`Product not found with ID: ${productId}`);
    }

    const prodData = prodDoc.data() as Product;
    const currentSizeStockMap = { ...(prodData.sizeStock || {}) };
    const prevStock =
      currentSizeStockMap[size] !== undefined
        ? Number(currentSizeStockMap[size])
        : 0;
    const clampedNewStock = Math.min(1000000, Math.max(0, Math.floor(Number(newStock) || 0)));
    const qtyChange = clampedNewStock - prevStock;

    currentSizeStockMap[size] = clampedNewStock;

    // Calculate new total stock
    const allSizes = (newSizesList || prodData.sizes || Object.keys(currentSizeStockMap)).slice(0, 30);
    let newTotal = 0;
    allSizes.forEach((s) => {
      newTotal += Number(currentSizeStockMap[s]) || 0;
    });
    resultTotalStock = Math.min(1000000, Math.max(0, Math.floor(newTotal)));
    finalSizeStock = currentSizeStockMap;

    const prodUpdates: any = {
      sizeStock: currentSizeStockMap,
      stockCount: resultTotalStock,
      updatedAt: new Date().toISOString(),
    };

    if (costPriceINR !== undefined && Number.isFinite(costPriceINR) && costPriceINR >= 0 && costPriceINR !== prodData.costPriceINR) {
      prodUpdates.costPriceINR = Math.min(10000000, costPriceINR);
    }
    if (
      retailPriceINR !== undefined &&
      Number.isFinite(retailPriceINR) &&
      retailPriceINR > 0 &&
      (retailPriceINR !== prodData.retailPriceINR || retailPriceINR !== prodData.priceUSD)
    ) {
      const clampedRetail = Math.min(10000000, retailPriceINR);
      prodUpdates.retailPriceINR = clampedRetail;
      prodUpdates.priceUSD = clampedRetail;
    }
    if (sku !== undefined && sku !== prodData.sku) {
      prodUpdates.sku = sku.trim().slice(0, 80);
    }
    if (barcode !== undefined && barcode !== prodData.barcode) {
      prodUpdates.barcode = barcode.trim().slice(0, 80);
    }
    if (newSizesList && newSizesList.length > 0) {
      prodUpdates.sizes = newSizesList.map((s) => String(s).trim()).filter(Boolean).slice(0, 30);
    }

    const movement: StockMovement = {
      productId,
      productName: (prodData.name || 'OX Garment').slice(0, 200),
      selectedSize: size,
      sku: (sku || prodData.sku || undefined)?.slice(0, 80),
      barcode: (barcode || prodData.barcode || undefined)?.slice(0, 80),
      quantityChange: qtyChange,
      previousStock: prevStock,
      newStock: clampedNewStock,
      movementType: 'STOCK_ADJUSTMENT',
      referenceId: `ADJ-${Date.now().toString().slice(-6)}`,
      performedBy: performedBy || 'Admin',
      staffId: staffId || 'super-admin',
      timestamp: new Date().toISOString(),
      notes: (reason || 'Manual Garment Stock Adjustment').slice(0, 500),
    };

    txn.update(prodRef, removeUndefinedFields(prodUpdates));
    txn.set(movementRef, removeUndefinedFields(movement));
  }));

  syncLocalProductStockState(productId, {
    stockCount: resultTotalStock,
    sizeStock: finalSizeStock,
    ...(newSizesList && newSizesList.length > 0 ? { sizes: newSizesList } : {}),
    ...(costPriceINR !== undefined ? { costPriceINR } : {}),
    ...(retailPriceINR !== undefined && retailPriceINR > 0 ? { retailPriceINR } : {}),
    ...(sku !== undefined ? { sku } : {}),
    ...(barcode !== undefined ? { barcode } : {}),
  });

  return {
    success: true,
    newTotalStock: resultTotalStock,
    movementId: movementRef.id,
  };
}

/**
 * Validates that SKU and Barcode are unique across the Firestore products collection.
 * Rejects if another product already possesses the same value.
 */
export async function validateUniqueBarcodeAndSKU(params: {
  currentProductId: string;
  barcode?: string;
  sku?: string;
}): Promise<{
  isBarcodeUnique: boolean;
  isSkuUnique: boolean;
  barcodeConflictName?: string;
  skuConflictName?: string;
}> {
  const { currentProductId, barcode, sku } = params;
  const cleanBarcode = barcode?.trim();
  const cleanSku = sku?.trim().toUpperCase();

  const prodsSnap = await getDocs(collection(db, PRODUCTS_COLLECTION));
  let isBarcodeUnique = true;
  let isSkuUnique = true;
  let barcodeConflictName: string | undefined;
  let skuConflictName: string | undefined;

  prodsSnap.forEach((d) => {
    if (d.id === currentProductId) return;
    const data = d.data() as Product;

    if (
      cleanBarcode &&
      data.barcode &&
      data.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase()
    ) {
      isBarcodeUnique = false;
      barcodeConflictName = data.name;
    }

    if (
      cleanSku &&
      data.sku &&
      data.sku.trim().toUpperCase() === cleanSku
    ) {
      isSkuUnique = false;
      skuConflictName = data.name;
    }
  });

  return {
    isBarcodeUnique,
    isSkuUnique,
    barcodeConflictName,
    skuConflictName,
  };
}

/**
 * Generates a guaranteed unique internal Code-128 barcode for OX (e.g. 'OX849201')
 * Validated against actual Firestore products.
 */
export async function generateUniqueOXBarcode(): Promise<string> {
  const prodsSnap = await getDocs(collection(db, PRODUCTS_COLLECTION));
  const existingBarcodes = new Set<string>();

  prodsSnap.forEach((d) => {
    const data = d.data() as Product;
    if (data.barcode) {
      existingBarcodes.add(data.barcode.trim().toLowerCase());
    }
  });

  let candidate = '';
  let attempts = 0;
  while (attempts < 100) {
    const randomNum = Math.floor(100000 + Math.random() * 900000);
    candidate = `OX${randomNum}`;
    if (!existingBarcodes.has(candidate.toLowerCase())) {
      return candidate;
    }
    attempts++;
  }
  return `OX${Date.now().toString().slice(-6)}`;
}

/**
 * Generates a structured, unique SKU for an OX garment (e.g. 'OX-TOP-102')
 * Validated against actual Firestore products.
 */
export async function generateUniqueOXSKU(category: string): Promise<string> {
  const prodsSnap = await getDocs(collection(db, PRODUCTS_COLLECTION));
  const existingSkus = new Set<string>();

  prodsSnap.forEach((d) => {
    const data = d.data() as Product;
    if (data.sku) {
      existingSkus.add(data.sku.trim().toUpperCase());
    }
  });

  const cleanCat = (category || 'GAR').slice(0, 3).toUpperCase();
  let candidate = '';
  let attempts = 0;
  while (attempts < 100) {
    const num = Math.floor(100 + Math.random() * 900);
    candidate = `OX-${cleanCat}-${num}`;
    if (!existingSkus.has(candidate)) {
      return candidate;
    }
    attempts++;
  }
  return `OX-${cleanCat}-${Date.now().toString().slice(-4)}`;
}

// ==========================================
// SIZE-TO-SIZE EXCHANGE ENGINE METHODS
// ==========================================

export interface EligibleExchangeItem {
  lineItemId: string;
  itemIndex: number;
  product: Product;
  productName: string;
  sku?: string;
  selectedColor?: string;
  originalSize: string;
  quantitySold: number;
  unitPriceINR: number;
  alreadyExchangedQuantity: number;
  remainingEligibleQuantity: number;
  isFullyExchanged: boolean;
}

export interface BillLookupResult {
  transaction: POSTransaction;
  items: EligibleExchangeItem[];
  matchingBills?: POSTransaction[]; // Included if phone search matches multiple bills
}

/**
 * Returns a stable line item ID, either from the stored property or a deterministic fallback
 */
export function getLineItemId(item: POSCartItem, index: number): string {
  if (item.lineItemId && item.lineItemId.trim().length > 0) {
    return item.lineItemId.trim();
  }
  return `li_${item.product.id}_${item.selectedSize}_${index}`;
}

/**
 * Looks up a POS bill by Bill Number, ID, or Customer Phone Number, and calculates line-item exchange eligibility
 */
export async function lookupBillForExchange(billIdentifier: string): Promise<BillLookupResult | null> {
  const cleanId = billIdentifier.trim();
  if (!cleanId) return null;

  const cleanDigits = cleanId.replace(/\D/g, '');
  let matchingBills: POSTransaction[] = [];
  let txnDoc: any = null;

  // 1. Search by exact billNumber first
  const q = query(
    collection(db, POS_TRANSACTIONS_COLLECTION),
    where('billNumber', '==', cleanId),
    limit(1)
  );
  const txnSnap = await getDocs(q);
  if (!txnSnap.empty) {
    txnDoc = txnSnap.docs[0];
  }

  // 2. Fallback to document ID
  if (!txnDoc) {
    const directDoc = await getDoc(doc(db, POS_TRANSACTIONS_COLLECTION, cleanId));
    if (directDoc.exists()) {
      txnDoc = directDoc as any;
    }
  }

  // 3. Phone Number Lookup (if cleanId has 7+ digits or didn't match billNumber)
  if (!txnDoc && cleanDigits.length >= 7) {
    // Try exact customerPhone query
    const phoneQ = query(
      collection(db, POS_TRANSACTIONS_COLLECTION),
      where('customerPhone', '==', cleanId),
      orderBy('timestamp', 'desc'),
      limit(20)
    );
    const phoneSnap = await getDocs(phoneQ);
    if (!phoneSnap.empty) {
      phoneSnap.forEach((d) => {
        matchingBills.push({ id: d.id, ...(d.data() as Omit<POSTransaction, 'id'>) });
      });
      txnDoc = phoneSnap.docs[0];
    } else {
      // Also check recent 100 transactions for partial phone match
      const recentQ = query(
        collection(db, POS_TRANSACTIONS_COLLECTION),
        orderBy('timestamp', 'desc'),
        limit(100)
      );
      const recentSnap = await getDocs(recentQ);
      recentSnap.forEach((d) => {
        const data = d.data() as POSTransaction;
        const storedPhoneDigits = (data.customerPhone || '').replace(/\D/g, '');
        if (
          (storedPhoneDigits && (storedPhoneDigits.includes(cleanDigits) || cleanDigits.includes(storedPhoneDigits))) ||
          (data.customerPhone && data.customerPhone.toLowerCase().includes(cleanId.toLowerCase()))
        ) {
          matchingBills.push({ id: d.id, ...data });
        }
      });
      if (matchingBills.length > 0) {
        txnDoc = { id: matchingBills[0].id, data: () => matchingBills[0] };
      }
    }
  }

  // 4. Fallback to case-insensitive lookup across recent 50 transactions
  if (!txnDoc) {
    const recentQ = query(
      collection(db, POS_TRANSACTIONS_COLLECTION),
      orderBy('timestamp', 'desc'),
      limit(50)
    );
    const recentSnap = await getDocs(recentQ);
    const matched = recentSnap.docs.find((d) => {
      const data = d.data() as POSTransaction;
      return (
        data.billNumber.toLowerCase() === cleanId.toLowerCase() ||
        d.id.toLowerCase() === cleanId.toLowerCase()
      );
    });
    if (matched) txnDoc = matched as any;
  }

  if (!txnDoc) return null;

  const txn = typeof txnDoc.data === 'function'
    ? { id: txnDoc.id, ...(txnDoc.data() as Omit<POSTransaction, 'id'>) }
    : txnDoc;

  // Query existing line item exchange ledgers for this original bill
  const ledgerQ = query(
    collection(db, LINE_ITEM_EXCHANGE_LEDGERS_COLLECTION),
    where('originalTransactionId', '==', txn.id)
  );
  const ledgerSnap = await getDocs(ledgerQ);
  const ledgerMap = new Map<string, number>();
  ledgerSnap.forEach((d) => {
    const data = d.data() as LineItemExchangeLedger;
    ledgerMap.set(data.originalLineItemId, data.totalExchangedQuantity || 0);
  });

  const items: EligibleExchangeItem[] = txn.items.map((item: POSCartItem, idx: number) => {
    const lineId = getLineItemId(item, idx);
    const alreadyExchanged = ledgerMap.get(lineId) || 0;
    const remaining = Math.max(0, item.quantity - alreadyExchanged);

    return {
      lineItemId: lineId,
      itemIndex: idx,
      product: item.product,
      productName: item.product.name,
      sku: item.sku || item.product.sku,
      selectedColor: item.selectedColor,
      originalSize: item.selectedSize,
      quantitySold: item.quantity,
      unitPriceINR: item.unitPriceINR,
      alreadyExchangedQuantity: alreadyExchanged,
      remainingEligibleQuantity: remaining,
      isFullyExchanged: remaining <= 0,
    };
  });

  return {
    transaction: txn,
    items,
    ...(matchingBills.length > 1 ? { matchingBills } : {}),
  };
}

export interface SizeExchangeParams {
  originalTransactionId: string;
  originalBillNumber: string;
  originalLineItemId: string;
  productId: string;
  originalSize: string;
  newSize: string;
  quantity: number;
  cashierUid: string;
  cashierName: string;
  customerName?: string;
  customerPhone?: string;
  reason?: string;
  notes?: string;
}

/**
 * Executes an atomic Size-to-Size Exchange inside a single Firestore transaction:
 * - Reads product, original bill, and deterministic line-item exchange ledger
 * - Rejects if item has already been exchanged or requested qty exceeds remaining
 * - Rejects if replacement size does not have sufficient stock
 * - Mutates inventory atomically (oldSize +qty, newSize -qty, stockCount unchanged)
 * - Updates deterministic line-item ledger
 * - Commits dual immutable stock movements (SIZE_EXCHANGE_IN & SIZE_EXCHANGE_OUT)
 * - Commits permanent size_exchanges record
 * - Original pos_transactions record remains 100% untouched and immutable
 */
export async function executeSizeExchangeTransaction(params: SizeExchangeParams): Promise<{
  success: boolean;
  exchangeId: string;
  originalBillNumber: string;
  originalSize: string;
  newSize: string;
  quantity: number;
  oldSizeStock: number;
  newSizeStock: number;
}> {
  const {
    originalTransactionId,
    originalBillNumber,
    originalLineItemId,
    productId,
    originalSize,
    newSize,
    quantity,
    cashierUid,
    cashierName,
    customerName,
    customerPhone,
    reason,
    notes,
  } = params;

  if (originalSize === newSize) {
    throw new Error('New size must be different from original size.');
  }
  if (quantity <= 0) {
    throw new Error('Exchange quantity must be greater than zero.');
  }

  const deterministicLedgerId = `${originalTransactionId}_${originalLineItemId}`;
  const exchangeDocId = `OX-EX-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

  let finalOldStock = 0;
  let finalNewStock = 0;
  let exchangeMovements: StockMovement[] = [];

  await runWithAdminAuthRetry(() => runTransaction(db, async (txn) => {
    // 1. Read Product Doc
    const prodRef = doc(db, PRODUCTS_COLLECTION, productId);
    const prodDoc = await txn.get(prodRef);
    if (!prodDoc.exists()) {
      throw new Error(`Product not found: ${productId}`);
    }
    const prodData = prodDoc.data() as Product;

    // 2. Read Original Bill
    const billRef = doc(db, POS_TRANSACTIONS_COLLECTION, originalTransactionId);
    const billDoc = await txn.get(billRef);
    if (!billDoc.exists()) {
      throw new Error(`Original bill not found: ${originalBillNumber}`);
    }
    const billData = billDoc.data() as POSTransaction;
    if (billData.status === 'VOIDED') {
      throw new Error('Cannot exchange items from a voided bill.');
    }

    // 3. Find target line item in original bill
    let foundItem: POSCartItem | undefined;
    billData.items.forEach((item, idx) => {
      const lineId = getLineItemId(item, idx);
      if (lineId === originalLineItemId) {
        foundItem = item;
      }
    });

    if (!foundItem) {
      throw new Error(`Line item "${originalLineItemId}" not found in original bill.`);
    }

    if (foundItem.selectedSize !== originalSize) {
      throw new Error(
        `Original size mismatch. Line item was sold as Size "${foundItem.selectedSize}", not "${originalSize}".`
      );
    }

    // 4. Read Deterministic Exchange Ledger (Concurrency & Duplicate Protection)
    const ledgerRef = doc(db, LINE_ITEM_EXCHANGE_LEDGERS_COLLECTION, deterministicLedgerId);
    const ledgerDoc = await txn.get(ledgerRef);

    const alreadyExchanged = ledgerDoc.exists()
      ? Number(ledgerDoc.data().totalExchangedQuantity) || 0
      : 0;

    const remainingEligible = foundItem.quantity - alreadyExchanged;

    if (quantity > remainingEligible) {
      throw new Error(
        `This line item quantity has already been exchanged. Eligible remaining: ${remainingEligible}, Requested: ${quantity}.`
      );
    }

    // 5. Check New Size Inventory Stock
    const currentSizeStock = { ...(prodData.sizeStock || {}) };
    const currentNewStock = currentSizeStock[newSize] !== undefined
      ? Number(currentSizeStock[newSize])
      : 0;

    if (currentNewStock < quantity) {
      throw new Error(
        `Insufficient stock for replacement Size "${newSize}". Available: ${currentNewStock}, Requested: ${quantity}.`
      );
    }

    // 6. Atomic Inventory Mutation
    const currentOldStock = currentSizeStock[originalSize] !== undefined
      ? Number(currentSizeStock[originalSize])
      : 0;

    finalOldStock = currentOldStock + quantity; // Old size restocked (+qty)
    finalNewStock = currentNewStock - quantity; // New size deducted (-qty)

    currentSizeStock[originalSize] = finalOldStock;
    currentSizeStock[newSize] = finalNewStock;

    // Recalculate total stock count across all sizes
    const allSizes = prodData.sizes || Object.keys(currentSizeStock);
    let recalculatedTotal = 0;
    allSizes.forEach((s) => {
      recalculatedTotal += currentSizeStock[s] || 0;
    });

    txn.update(prodRef, {
      sizeStock: currentSizeStock,
      stockCount: Math.max(0, recalculatedTotal),
    });

    // 7. Atomic Deterministic Ledger Update
    const newTotalExchanged = alreadyExchanged + quantity;
    const ledgerUpdate: LineItemExchangeLedger = {
      id: deterministicLedgerId,
      originalTransactionId,
      originalBillNumber,
      originalLineItemId,
      productId,
      originalSize,
      originalSoldQuantity: foundItem.quantity,
      totalExchangedQuantity: newTotalExchanged,
      updatedAt: new Date().toISOString(),
    };
    txn.set(ledgerRef, removeUndefinedFields(ledgerUpdate));

    // 8. Prepare Dual Immutable Stock Movements (written right after atomic commit to stay within Firestore's 20-call rule limit)
    const timestamp = new Date().toISOString();

    const movementIn: StockMovement = {
      productId,
      productName: (prodData.name || 'OX Garment').slice(0, 200),
      selectedSize: originalSize,
      sku: foundItem.sku || prodData.sku,
      barcode: foundItem.barcode || prodData.barcode,
      quantityChange: quantity,
      previousStock: currentOldStock,
      newStock: finalOldStock,
      movementType: 'SIZE_EXCHANGE_IN',
      referenceId: exchangeDocId,
      performedBy: cashierName || 'Cashier',
      staffId: cashierUid || 'pos-terminal-01',
      timestamp,
      notes: `Size Exchange In from Bill ${originalBillNumber} (Exchange: ${exchangeDocId})`.slice(0, 500),
    };

    const movementOut: StockMovement = {
      productId,
      productName: (prodData.name || 'OX Garment').slice(0, 200),
      selectedSize: newSize,
      sku: prodData.sku,
      barcode: prodData.barcode,
      quantityChange: -quantity,
      previousStock: currentNewStock,
      newStock: finalNewStock,
      movementType: 'SIZE_EXCHANGE_OUT',
      referenceId: exchangeDocId,
      performedBy: cashierName || 'Cashier',
      staffId: cashierUid || 'pos-terminal-01',
      timestamp,
      notes: `Size Exchange Out for Bill ${originalBillNumber} (Exchange: ${exchangeDocId})`.slice(0, 500),
    };
    exchangeMovements = [movementIn, movementOut];

    // 9. Commit Immutable Size Exchange Record
    const exchangeRef = doc(db, SIZE_EXCHANGES_COLLECTION, exchangeDocId);
    const exchangeRecord: SizeExchangeRecord = {
      id: exchangeDocId,
      originalTransactionId,
      originalBillNumber,
      originalLineItemId,
      productId,
      productName: prodData.name,
      sku: foundItem.sku || prodData.sku,
      originalSize,
      newSize,
      quantity,
      cashierUid,
      cashierName,
      customerName: customerName || billData.customerName,
      customerPhone: customerPhone || billData.customerPhone,
      timestamp,
      reason: reason || 'Size fit adjustment',
      notes: notes || '',
      status: 'COMPLETED',
      amountDifferenceINR: 0,
    };
    txn.set(exchangeRef, removeUndefinedFields(exchangeRecord));
  }));

  if (exchangeMovements.length > 0) {
    await Promise.allSettled(
      exchangeMovements.map((m) => setDoc(doc(collection(db, STOCK_MOVEMENTS_COLLECTION)), removeUndefinedFields(m)))
    );
  }

  return {
    success: true,
    exchangeId: exchangeDocId,
    originalBillNumber,
    originalSize,
    newSize,
    quantity,
    oldSizeStock: finalOldStock,
    newSizeStock: finalNewStock,
  };
}

export interface ProductExchangeParams {
  originalTransactionId: string;
  originalBillNumber: string;
  originalLineItemId: string;
  originalProductId: string;
  originalSize: string;
  replacementProductId: string;
  replacementSize: string;
  quantity: number;
  cashierUid: string;
  cashierName: string;
  customerName?: string;
  customerPhone?: string;
  differencePaymentMethod?: POSTransaction['paymentMethod'];
  reason?: string;
  notes?: string;
}

export interface ProductExchangeResult {
  success: boolean;
  exchangeId: string;
  originalBillNumber: string;
  originalProductName: string;
  replacementProductName: string;
  originalSize: string;
  newSize: string;
  quantity: number;
  previousBillTotalINR: number;
  updatedBillTotalINR: number;
  amountDifferenceINR: number;
  updatedTransaction: POSTransaction;
}

/**
 * Executes an atomic Product-to-Product Exchange inside a single Firestore transaction:
 * - Restores returned product/size stock (+qty) and deducts replacement product/size stock (-qty)
 * - Updates the completed POS bill with the replacement product name(s), optional updated bill/customer name,
 *   recalculated bill value (subtotal, GST, total, COGS), status 'EXCHANGED', and structured audit log
 * - Writes an immutable exchange record to size_exchanges (exchangeType: 'PRODUCT')
 * - Commits dual stock movement audit entries (PRODUCT_EXCHANGE_IN & PRODUCT_EXCHANGE_OUT)
 */
export async function executeProductExchangeTransaction(
  params: ProductExchangeParams
): Promise<ProductExchangeResult> {
  const {
    originalTransactionId,
    originalBillNumber,
    originalLineItemId,
    originalProductId,
    originalSize,
    replacementProductId,
    replacementSize,
    quantity,
    cashierUid,
    cashierName,
    customerName,
    customerPhone,
    differencePaymentMethod,
    reason,
    notes,
  } = params;

  if (!replacementProductId) {
    throw new Error('Please select a replacement product.');
  }
  if (!replacementSize) {
    throw new Error('Please select a size for the replacement product.');
  }
  if (originalProductId === replacementProductId && originalSize === replacementSize) {
    throw new Error('Replacement product or size must be different from the original item.');
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('Exchange quantity must be a whole number greater than zero.');
  }

  const deterministicLedgerId = `${originalTransactionId}_${originalLineItemId}`;
  const exchangeDocId = `OX-PEX-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

  let exchangeMovements: StockMovement[] = [];
  let resultPayload: ProductExchangeResult | null = null;

  await runWithAdminAuthRetry(() => runTransaction(db, async (txn) => {
    const isSameProduct = originalProductId === replacementProductId;

    // 1. Read Product Docs (all reads before writes)
    const origProdRef = doc(db, PRODUCTS_COLLECTION, originalProductId);
    const origProdDoc = await txn.get(origProdRef);
    if (!origProdDoc.exists()) {
      throw new Error(`Original product not found: ${originalProductId}`);
    }
    const origProdData = origProdDoc.data() as Product;

    const replProdRef = isSameProduct ? origProdRef : doc(db, PRODUCTS_COLLECTION, replacementProductId);
    let replProdData: Product;
    if (isSameProduct) {
      replProdData = origProdData;
    } else {
      const replProdDoc = await txn.get(replProdRef);
      if (!replProdDoc.exists()) {
        throw new Error(`Replacement product not found: ${replacementProductId}`);
      }
      replProdData = replProdDoc.data() as Product;
    }

    // 2. Read Original Bill
    const billRef = doc(db, POS_TRANSACTIONS_COLLECTION, originalTransactionId);
    const billDoc = await txn.get(billRef);
    if (!billDoc.exists()) {
      throw new Error(`Original bill not found: ${originalBillNumber}`);
    }
    const billData = { id: billDoc.id, ...(billDoc.data() as Omit<POSTransaction, 'id'>) };
    if (billData.status === 'VOIDED') {
      throw new Error('Cannot exchange items from a voided bill.');
    }

    // 3. Find target line item in original bill
    let foundItem: POSCartItem | undefined;
    let foundItemIndex = -1;
    billData.items.forEach((item, idx) => {
      const lineId = getLineItemId(item, idx);
      if (lineId === originalLineItemId) {
        foundItem = item;
        foundItemIndex = idx;
      }
    });

    if (!foundItem || foundItemIndex === -1) {
      throw new Error(`Line item "${originalLineItemId}" not found in original bill.`);
    }

    if (foundItem.selectedSize !== originalSize) {
      throw new Error(
        `Original size mismatch. Line item was sold as Size "${foundItem.selectedSize}", not "${originalSize}".`
      );
    }

    // 4. Read Deterministic Exchange Ledger
    const ledgerRef = doc(db, LINE_ITEM_EXCHANGE_LEDGERS_COLLECTION, deterministicLedgerId);
    const ledgerDoc = await txn.get(ledgerRef);
    const alreadyExchanged = ledgerDoc.exists()
      ? Number(ledgerDoc.data().totalExchangedQuantity) || 0
      : 0;
    const remainingEligible = foundItem.quantity - alreadyExchanged;
    if (quantity > remainingEligible) {
      throw new Error(
        `Eligible remaining quantity is ${remainingEligible}, but requested ${quantity}.`
      );
    }

    // 5. Verify Replacement Stock & Compute Inventory Mutations
    const nowIso = new Date().toISOString();
    let origPrevStock = 0;
    let origNewStock = 0;
    let replPrevStock = 0;
    let replNewStock = 0;

    if (isSameProduct) {
      const sizeStock = { ...(origProdData.sizeStock || {}) };
      replPrevStock = sizeStock[replacementSize] !== undefined ? Number(sizeStock[replacementSize]) : 0;
      if (replPrevStock < quantity) {
        throw new Error(
          `Insufficient stock for "${replProdData.name}" Size "${replacementSize}". Available: ${replPrevStock}, Requested: ${quantity}.`
        );
      }
      origPrevStock = sizeStock[originalSize] !== undefined ? Number(sizeStock[originalSize]) : 0;
      origNewStock = origPrevStock + quantity;
      replNewStock = replPrevStock - quantity;
      sizeStock[originalSize] = origNewStock;
      sizeStock[replacementSize] = replNewStock;

      const allSizes = Array.from(new Set([...(origProdData.sizes || []), ...Object.keys(sizeStock)]));
      const totalStock = allSizes.reduce((sum, s) => sum + (Number(sizeStock[s]) || 0), 0);
      txn.update(origProdRef, {
        sizeStock,
        stockCount: Math.max(0, totalStock),
        updatedAt: nowIso,
      });
    } else {
      const origSizeStock = { ...(origProdData.sizeStock || {}) };
      origPrevStock = origSizeStock[originalSize] !== undefined ? Number(origSizeStock[originalSize]) : 0;
      origNewStock = origPrevStock + quantity;
      origSizeStock[originalSize] = origNewStock;
      const origAllSizes = Array.from(new Set([...(origProdData.sizes || []), ...Object.keys(origSizeStock)]));
      const origTotalStock = origAllSizes.reduce((sum, s) => sum + (Number(origSizeStock[s]) || 0), 0);

      const replSizeStock = { ...(replProdData.sizeStock || {}) };
      const hasReplSizeMap = replProdData.sizeStock && Object.keys(replProdData.sizeStock).length > 0;
      replPrevStock = hasReplSizeMap
        ? (replSizeStock[replacementSize] !== undefined ? Number(replSizeStock[replacementSize]) : 0)
        : (Number(replProdData.stockCount) || 0);

      if (replPrevStock < quantity) {
        throw new Error(
          `Insufficient stock for "${replProdData.name}" Size "${replacementSize}". Available: ${replPrevStock}, Requested: ${quantity}.`
        );
      }
      replNewStock = replPrevStock - quantity;

      let replTotalStock = replNewStock;
      if (hasReplSizeMap) {
        replSizeStock[replacementSize] = replNewStock;
        const replAllSizes = Array.from(new Set([...(replProdData.sizes || []), ...Object.keys(replSizeStock)]));
        replTotalStock = replAllSizes.reduce((sum, s) => sum + (Number(replSizeStock[s]) || 0), 0);
      }

      txn.update(origProdRef, {
        sizeStock: origSizeStock,
        stockCount: Math.max(0, origTotalStock),
        updatedAt: nowIso,
      });
      txn.update(replProdRef, {
        ...(hasReplSizeMap ? { sizeStock: replSizeStock } : {}),
        stockCount: Math.max(0, replTotalStock),
        updatedAt: nowIso,
      });
    }

    // 6. Build Sanitized Replacement Line Item & Updated Bill Items
    const replUnitPriceINR = Math.max(
      0,
      Math.round(Number(replProdData.retailPriceINR ?? replProdData.priceUSD ?? 0) || 0)
    );
    const replUnitCostINR = Math.max(0, Number(replProdData.costPriceINR) || 0);
    const rawReplImages = Array.isArray(replProdData.images) ? replProdData.images : [];
    const safeReplImages = rawReplImages
      .filter((img) => typeof img === 'string' && (!img.startsWith('data:image') || img.length <= 2048))
      .slice(0, 1);

    const replacementLineItem: POSCartItem = removeUndefinedFields({
      lineItemId: `li_ex_${replacementProductId}_${replacementSize}_${Date.now()}`,
      product: {
        id: replacementProductId,
        name: (replProdData.name || 'OX Garment').slice(0, 200),
        subtitle: replProdData.subtitle || '',
        priceUSD: Number(replProdData.priceUSD ?? replUnitPriceINR) || 0,
        category: replProdData.category || 'TOPS',
        retailPriceINR: replUnitPriceINR,
        costPriceINR: replUnitCostINR,
        images: safeReplImages,
        description: '',
        details: [],
        sizes: replProdData.sizes || [replacementSize],
        colors: [],
      },
      selectedSize: replacementSize,
      selectedColor: replProdData.colors?.[0]?.name,
      sku: replProdData.sku,
      barcode: replProdData.barcode,
      quantity,
      unitPriceINR: replUnitPriceINR,
      unitCostPriceINR: replUnitCostINR,
      totalINR: replUnitPriceINR * quantity,
      totalCostINR: replUnitCostINR * quantity,
      availableStock: replNewStock,
    }) as POSCartItem;

    const updatedItems: POSCartItem[] = [...billData.items];
    if (quantity === foundItem.quantity) {
      // Full line item replaced in-place
      updatedItems[foundItemIndex] = replacementLineItem;
    } else {
      // Partial exchange: decrement remaining qty on original line + append replacement line
      const remainingQty = foundItem.quantity - quantity;
      const origUnitPrice = Number(foundItem.unitPriceINR) || 0;
      const origUnitCost = Number(foundItem.unitCostPriceINR ?? foundItem.product?.costPriceINR ?? 0) || 0;
      updatedItems[foundItemIndex] = removeUndefinedFields({
        ...foundItem,
        lineItemId:
          alreadyExchanged === 0
            ? `li_rem_${originalProductId}_${originalSize}_${Date.now()}`
            : foundItem.lineItemId,
        quantity: remainingQty,
        totalINR: origUnitPrice * remainingQty,
        totalCostINR: origUnitCost * remainingQty,
      }) as POSCartItem;
      updatedItems.splice(foundItemIndex + 1, 0, replacementLineItem);
    }

    if (updatedItems.length > 20) {
      throw new Error('Bill item limit reached after exchange.');
    }

    // 7. Recalculate Bill Value (Subtotal, Discount, Inclusive 5% GST, Total, COGS)
    const clampMoney = (val: unknown, max: number = 10000000): number => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n))) : 0;
    };

    const previousBillTotalINR = clampMoney(billData.totalINR);
    const newItemCount = updatedItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
    const newSubtotalINR = clampMoney(
      updatedItems.reduce((sum, it) => sum + (Number(it.totalINR) || 0), 0)
    );
    const existingDiscountINR = clampMoney(billData.discountINR);
    const effectiveDiscountINR = Math.min(existingDiscountINR, newSubtotalINR);
    const newTotalINR = clampMoney(newSubtotalINR - effectiveDiscountINR);
    const newTaxINR = clampMoney((newTotalINR * 5) / 105);
    const newTotalCostINR = clampMoney(
      updatedItems.reduce(
        (sum, it) => sum + ((Number(it.unitCostPriceINR) || 0) * (Number(it.quantity) || 0)),
        0
      )
    );
    const amountDifferenceINR = newTotalINR - previousBillTotalINR;

    // 8. Resolve Updated Bill Customer Name & Notes Audit Trail
    const prevResolvedCustomer = resolveBillCustomer(billData);
    const cleanCustomerName =
      customerName !== undefined
        ? customerName.trim().slice(0, 100)
        : prevResolvedCustomer.customerName;
    const cleanCustomerPhone =
      customerPhone !== undefined
        ? customerPhone.trim().slice(0, 30)
        : prevResolvedCustomer.customerPhone;

    const { plainNotes, meta } = parseBillMetaAndNotes(billData);
    const prevAudit = Array.isArray(meta.audit) ? meta.audit : [];
    const diffLabel =
      amountDifferenceINR > 0
        ? `+₹${amountDifferenceINR.toLocaleString('en-IN')} (${differencePaymentMethod || billData.paymentMethod})`
        : amountDifferenceINR < 0
        ? `-₹${Math.abs(amountDifferenceINR).toLocaleString('en-IN')} credit/refund`
        : '₹0 even exchange';

    const nextMeta: POSBillMeta = {
      ...meta,
      ...(cleanCustomerName !== prevResolvedCustomer.customerName || meta.customerName !== undefined
        ? { customerName: cleanCustomerName }
        : {}),
      ...(cleanCustomerPhone !== prevResolvedCustomer.customerPhone || meta.customerPhone !== undefined
        ? { customerPhone: cleanCustomerPhone }
        : {}),
      audit: [
        ...prevAudit,
        {
          action: 'PRODUCT_EXCHANGE',
          at: nowIso,
          by: cashierName || 'Cashier',
          details: `Exchanged ${quantity}× ${origProdData.name} (${originalSize}) → ${replProdData.name} (${replacementSize}) | Bill ₹${previousBillTotalINR.toLocaleString('en-IN')} → ₹${newTotalINR.toLocaleString('en-IN')} (${diffLabel}) [${exchangeDocId}]`,
        },
      ],
    };
    const updatedNotes = serializeBillNotes(plainNotes, nextMeta);

    // 9. Update Completed Bill Atomically
    const billUpdatePayload: Record<string, any> = {
      items: updatedItems,
      itemCount: newItemCount,
      subtotalINR: newSubtotalINR,
      discountINR: effectiveDiscountINR,
      taxINR: newTaxINR,
      totalINR: newTotalINR,
      totalCostINR: newTotalCostINR,
      status: 'EXCHANGED',
      notes: updatedNotes,
    };
    if (cleanCustomerName) {
      billUpdatePayload.customerName = cleanCustomerName;
    }
    if (cleanCustomerPhone) {
      billUpdatePayload.customerPhone = cleanCustomerPhone;
    }
    txn.update(billRef, billUpdatePayload);

    // 10. Update Deterministic Ledger
    const ledgerUpdate: LineItemExchangeLedger = {
      id: deterministicLedgerId,
      originalTransactionId,
      originalBillNumber,
      originalLineItemId,
      productId: originalProductId,
      originalSize,
      originalSoldQuantity: foundItem.quantity,
      totalExchangedQuantity:
        quantity === foundItem.quantity || alreadyExchanged === 0
          ? alreadyExchanged + quantity
          : alreadyExchanged,
      updatedAt: nowIso,
    };
    txn.set(ledgerRef, removeUndefinedFields(ledgerUpdate));

    // 11. Commit Immutable Product Exchange Record in size_exchanges
    const exchangeRef = doc(db, SIZE_EXCHANGES_COLLECTION, exchangeDocId);
    const exchangeRecord: SizeExchangeRecord = {
      id: exchangeDocId,
      exchangeType: 'PRODUCT',
      originalTransactionId,
      originalBillNumber,
      originalLineItemId,
      productId: originalProductId,
      productName: (origProdData.name || 'OX Garment').slice(0, 200),
      sku: foundItem.sku || origProdData.sku,
      originalSize,
      newSize: replacementSize,
      replacementProductId,
      replacementProductName: (replProdData.name || 'OX Garment').slice(0, 200),
      replacementSku: replProdData.sku,
      originalUnitPriceINR: Number(foundItem.unitPriceINR) || 0,
      replacementUnitPriceINR: replUnitPriceINR,
      previousBillTotalINR,
      updatedBillTotalINR: newTotalINR,
      differencePaymentMethod: amountDifferenceINR > 0 ? (differencePaymentMethod || billData.paymentMethod) : undefined,
      quantity,
      cashierUid,
      cashierName,
      customerName: cleanCustomerName || undefined,
      customerPhone: cleanCustomerPhone || undefined,
      timestamp: nowIso,
      reason: reason || 'Product exchange',
      notes: notes || '',
      status: 'COMPLETED',
      amountDifferenceINR,
    };
    txn.set(exchangeRef, removeUndefinedFields(exchangeRecord));

    // 12. Prepare Dual Stock Movements (written after commit)
    exchangeMovements = [
      {
        productId: originalProductId,
        productName: (origProdData.name || 'OX Garment').slice(0, 200),
        selectedSize: originalSize,
        sku: foundItem.sku || origProdData.sku,
        barcode: foundItem.barcode || origProdData.barcode,
        quantityChange: quantity,
        previousStock: origPrevStock,
        newStock: origNewStock,
        movementType: 'PRODUCT_EXCHANGE_IN',
        referenceId: exchangeDocId,
        performedBy: cashierName || 'Cashier',
        staffId: cashierUid || 'pos-terminal-01',
        timestamp: nowIso,
        notes: `Product Exchange Return on Bill ${originalBillNumber} → ${replProdData.name} (${replacementSize}) [${exchangeDocId}]`.slice(0, 500),
      },
      {
        productId: replacementProductId,
        productName: (replProdData.name || 'OX Garment').slice(0, 200),
        selectedSize: replacementSize,
        sku: replProdData.sku,
        barcode: replProdData.barcode,
        quantityChange: -quantity,
        previousStock: replPrevStock,
        newStock: replNewStock,
        movementType: 'PRODUCT_EXCHANGE_OUT',
        referenceId: exchangeDocId,
        performedBy: cashierName || 'Cashier',
        staffId: cashierUid || 'pos-terminal-01',
        timestamp: nowIso,
        notes: `Product Exchange Issue on Bill ${originalBillNumber} (returned ${origProdData.name} ${originalSize}) [${exchangeDocId}]`.slice(0, 500),
      },
    ];

    const updatedTransaction: POSTransaction = {
      ...billData,
      ...billUpdatePayload,
    };

    resultPayload = {
      success: true,
      exchangeId: exchangeDocId,
      originalBillNumber,
      originalProductName: origProdData.name,
      replacementProductName: replProdData.name,
      originalSize,
      newSize: replacementSize,
      quantity,
      previousBillTotalINR,
      updatedBillTotalINR: newTotalINR,
      amountDifferenceINR,
      updatedTransaction,
    };
  }));

  if (exchangeMovements.length > 0) {
    await Promise.allSettled(
      exchangeMovements.map((m) =>
        setDoc(doc(collection(db, STOCK_MOVEMENTS_COLLECTION)), removeUndefinedFields(m))
      )
    );
  }

  if (!resultPayload) {
    throw new Error('Product exchange did not return a result.');
  }

  return resultPayload;
}

/**
 * Subscribe to recent size exchange records
 */
export function subscribeToSizeExchanges(
  callback: (exchanges: SizeExchangeRecord[]) => void,
  limitCount: number = 50
): Unsubscribe {
  const q = query(
    collection(db, SIZE_EXCHANGES_COLLECTION),
    orderBy('timestamp', 'desc'),
    limit(limitCount)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: SizeExchangeRecord[] = [];
      snapshot.forEach((d) => {
        list.push({ id: d.id, ...(d.data() as Omit<SizeExchangeRecord, 'id'>) });
      });
      callback(list);
    },
    (err) => {
      console.warn('[POS Service] subscribeToSizeExchanges notice:', err.message);
      callback([]);
    }
  );
}

// ==========================================
// REGISTER CLOSING & Z-REPORT METHODS
// ==========================================

/**
 * Returns register closure for a specific business date ('YYYY-MM-DD')
 */
export async function getRegisterClosureForDate(businessDate: string): Promise<RegisterClosureRecord | null> {
  const cleanDate = businessDate.trim();
  const docRef = doc(db, REGISTER_CLOSURES_COLLECTION, `CLOSE_${cleanDate}`);
  const snap = await getDoc(docRef);
  if (snap.exists()) {
    return { id: snap.id, ...(snap.data() as Omit<RegisterClosureRecord, 'id'>) };
  }
  return null;
}

/**
 * Commits a persistent end-of-day register closure (Z-Report)
 */
export async function executeRegisterClosure(
  closureData: Omit<RegisterClosureRecord, 'id'>,
  allowOverride: boolean = false
): Promise<RegisterClosureRecord> {
  const docId = `CLOSE_${closureData.businessDate}`;
  const docRef = doc(db, REGISTER_CLOSURES_COLLECTION, docId);

  const existing = await getDoc(docRef);
  if (existing.exists() && !allowOverride) {
    const data = existing.data() as RegisterClosureRecord;
    throw new Error(
      `Register for ${closureData.businessDate} was already closed by ${data.cashierName} at ${new Date(data.closedAt).toLocaleTimeString('en-IN')}.`
    );
  }

  const record: RegisterClosureRecord = {
    id: docId,
    ...closureData,
  };

  await setDoc(docRef, removeUndefinedFields(record));
  return record;
}

// ==========================================
// INWARD BATCH STOCK RECEIVING (RESTOCK)
// ==========================================

/**
 * Executes an atomic inward batch stock receipt (RESTOCK).
 * Enforces strictly positive additions (rejects <= 0).
 * Creates immutable RESTOCK audit entries in stock_movements.
 */
export async function executeBatchRestockTransaction(params: {
  productId: string;
  sizeAdditions: Record<string, number>;
  cashierUid: string;
  cashierName: string;
  batchNote?: string;
}): Promise<{
  success: boolean;
  newTotalStock: number;
  updatedSizeStock: Record<string, number>;
}> {
  const { productId, sizeAdditions, cashierUid, cashierName, batchNote } = params;

  // Validation: Must have at least one size, and every quantity must be > 0
  const entries = Object.entries(sizeAdditions).filter(([_, qty]) => Number(qty) > 0);
  if (entries.length === 0) {
    throw new Error('Please enter a positive restock quantity for at least one size.');
  }

  // Reject zero or negative quantities strictly
  for (const [size, qty] of Object.entries(sizeAdditions)) {
    if (Number(qty) < 0) {
      throw new Error(`Invalid restock quantity for size "${size}". Restock only allows positive stock additions.`);
    }
  }

  let finalTotalStock = 0;
  let finalSizeStock: Record<string, number> = {};
  let restockMovements: StockMovement[] = [];

  await runWithAdminAuthRetry(() => runTransaction(db, async (txn) => {
    const prodRef = doc(db, PRODUCTS_COLLECTION, productId);
    const prodDoc = await txn.get(prodRef);
    if (!prodDoc.exists()) {
      throw new Error(`Product not found: ${productId}`);
    }

    const prodData = prodDoc.data() as Product;
    const currentSizeStock = { ...(prodData.sizeStock || {}) };
    const timestamp = new Date().toISOString();
    const batchReferenceId = `RESTOCK-${Date.now().toString().slice(-6)}`;
    const pendingMovements: StockMovement[] = [];

    for (const [size, rawQty] of entries) {
      const addQty = Math.floor(Number(rawQty));
      if (addQty <= 0) continue;

      const prevStock = currentSizeStock[size] !== undefined ? Number(currentSizeStock[size]) : 0;
      const newStock = Math.min(1000000, prevStock + addQty);
      currentSizeStock[size] = newStock;

      pendingMovements.push({
        productId,
        productName: (prodData.name || 'OX Garment').slice(0, 200),
        selectedSize: size,
        sku: prodData.sku,
        barcode: prodData.barcode,
        quantityChange: addQty,
        previousStock: prevStock,
        newStock: newStock,
        movementType: 'RESTOCK',
        referenceId: batchReferenceId,
        performedBy: cashierName || 'Cashier',
        staffId: cashierUid || 'pos-terminal-01',
        timestamp,
        notes: (batchNote?.trim() ? `Restock: ${batchNote.trim()}` : `Batch Stock Inward (${batchReferenceId})`).slice(0, 500),
      });
    }

    // Recalculate total stockCount across all sizes
    const allSizes = prodData.sizes || Object.keys(currentSizeStock);
    let totalStock = 0;
    allSizes.forEach((s) => {
      totalStock += Number(currentSizeStock[s]) || 0;
    });

    finalTotalStock = Math.min(1000000, Math.max(0, Math.floor(totalStock)));
    finalSizeStock = currentSizeStock;
    restockMovements = pendingMovements;

    txn.update(prodRef, {
      sizeStock: currentSizeStock,
      stockCount: finalTotalStock,
      updatedAt: timestamp,
    });
  }));

  if (restockMovements.length > 0) {
    await Promise.allSettled(
      restockMovements.map((m) => setDoc(doc(collection(db, STOCK_MOVEMENTS_COLLECTION)), removeUndefinedFields(m)))
    );
  }

  syncLocalProductStockState(productId, {
    stockCount: finalTotalStock,
    sizeStock: finalSizeStock,
  });

  return {
    success: true,
    newTotalStock: finalTotalStock,
    updatedSizeStock: finalSizeStock,
  };
}

/**
 * =========================================================================
 * WHOLESALER PURCHASE ENGINE (INWARD STOCK & COST PRICE TRACKING)
 * =========================================================================
 * Records incoming garment shipments from wholesalers/mills.
 * Atomically updates sizeStock, stockCount, and updates costPriceINR.
 * Logs immutable PURCHASE_RECEIVED stock movements and purchase ledger record.
 */
export async function executeWholesalerPurchaseTransaction(params: {
  productId: string;
  supplierName: string;
  invoiceNumber?: string;
  costPricePerUnitINR: number;
  sizeAdditions: Record<string, number>;
  cashierUid: string;
  cashierName: string;
  notes?: string;
}): Promise<{
  success: boolean;
  purchaseRecord: WholesalerPurchaseRecord;
  newTotalStock: number;
  updatedSizeStock: Record<string, number>;
}> {
  const {
    productId,
    supplierName,
    invoiceNumber,
    costPricePerUnitINR,
    sizeAdditions,
    cashierUid,
    cashierName,
    notes,
  } = params;

  if (!supplierName || !supplierName.trim()) {
    throw new Error('Please specify the Wholesaler or Supplier name.');
  }

  const cost = Number(costPricePerUnitINR);
  if (isNaN(cost) || cost <= 0) {
    throw new Error('Please enter a valid positive wholesaler purchase cost price (in ₹ INR).');
  }

  const entries = Object.entries(sizeAdditions).filter(([_, qty]) => Number(qty) > 0);
  if (entries.length === 0) {
    throw new Error('Please enter an inward purchase quantity for at least one garment size.');
  }

  for (const [size, qty] of Object.entries(sizeAdditions)) {
    if (Number(qty) < 0) {
      throw new Error(`Invalid quantity for size "${size}". Only positive stock entries allowed.`);
    }
  }

  let finalTotalStock = 0;
  let finalSizeStock: Record<string, number> = {};
  let totalUnits = 0;
  let createdPurchaseRecord!: WholesalerPurchaseRecord;
  let purchaseMovements: StockMovement[] = [];

  await runWithAdminAuthRetry(() => runTransaction(db, async (txn) => {
    const prodRef = doc(db, PRODUCTS_COLLECTION, productId);
    const prodDoc = await txn.get(prodRef);
    if (!prodDoc.exists()) {
      throw new Error(`Product not found: ${productId}`);
    }

    const prodData = prodDoc.data() as Product;
    const currentSizeStock = { ...(prodData.sizeStock || {}) };
    const timestamp = new Date().toISOString();
    const purchaseId = `PO-${Date.now().toString().slice(-8)}`;
    const pendingMovements: StockMovement[] = [];

    totalUnits = 0;
    entries.forEach(([_, qty]) => {
      totalUnits += Math.floor(Number(qty));
    });

    const totalPurchaseAmountINR = totalUnits * cost;

    // 1. Prepare immutable PURCHASE_RECEIVED movements (committed right after atomic transaction)
    for (const [size, rawQty] of entries) {
      const addQty = Math.floor(Number(rawQty));
      if (addQty <= 0) continue;

      const prevStock = currentSizeStock[size] !== undefined ? Number(currentSizeStock[size]) : 0;
      const newStock = Math.min(1000000, prevStock + addQty);
      currentSizeStock[size] = newStock;

      pendingMovements.push({
        productId,
        productName: (prodData.name || 'OX Garment').slice(0, 200),
        selectedSize: size,
        sku: prodData.sku,
        barcode: prodData.barcode,
        quantityChange: addQty,
        previousStock: prevStock,
        newStock: newStock,
        movementType: 'PURCHASE_RECEIVED',
        referenceId: purchaseId,
        performedBy: cashierName || 'Store Manager',
        staffId: cashierUid || 'admin-01',
        timestamp,
        notes: `Wholesaler Inward: ${supplierName.trim()} | Inv: ${invoiceNumber?.trim() || 'N/A'} @ ₹${cost}/pc`.slice(0, 500),
      });
    }

    // 2. Recalculate total stockCount
    const allSizes = prodData.sizes || Object.keys(currentSizeStock);
    let totalStock = 0;
    allSizes.forEach((s) => {
      totalStock += Number(currentSizeStock[s]) || 0;
    });

    finalTotalStock = Math.min(1000000, Math.max(0, Math.floor(totalStock)));
    finalSizeStock = currentSizeStock;
    purchaseMovements = pendingMovements;

    // 3. Update Product in Firestore: sizeStock, stockCount, costPriceINR
    txn.update(prodRef, {
      sizeStock: currentSizeStock,
      stockCount: finalTotalStock,
      costPriceINR: Math.min(10000000, cost),
      updatedAt: timestamp,
    });

    // 4. Save to wholesaler_purchases record
    createdPurchaseRecord = {
      id: purchaseId,
      supplierName: supplierName.trim().slice(0, 200),
      invoiceNumber: invoiceNumber?.trim() || undefined,
      productId,
      productName: (prodData.name || 'OX Garment').slice(0, 200),
      sku: prodData.sku,
      costPricePerUnitINR: cost,
      sizeQuantities: sizeAdditions,
      totalUnits,
      totalPurchaseAmountINR,
      recordedBy: cashierName || 'Store Manager',
      recordedByUid: cashierUid,
      timestamp,
      notes: notes?.trim()?.slice(0, 500) || undefined,
    };

    const purchaseDocRef = doc(db, WHOLESALER_PURCHASES_COLLECTION, purchaseId);
    txn.set(purchaseDocRef, removeUndefinedFields(createdPurchaseRecord));
  }));

  if (purchaseMovements.length > 0) {
    await Promise.allSettled(
      purchaseMovements.map((m) => setDoc(doc(collection(db, STOCK_MOVEMENTS_COLLECTION)), removeUndefinedFields(m)))
    );
  }

  syncLocalProductStockState(productId, {
    stockCount: finalTotalStock,
    sizeStock: finalSizeStock,
    costPriceINR: cost,
  });

  return {
    success: true,
    purchaseRecord: createdPurchaseRecord,
    newTotalStock: finalTotalStock,
    updatedSizeStock: finalSizeStock,
  };
}

/**
 * =========================================================================
 * ACTUAL PROFIT & FINANCIAL METRICS COMPUTATION ENGINE
 * =========================================================================
 * Calculates net revenue, wholesale cost of goods sold (COGS), actual profit,
 * and gross profit margin % for arbitrary sets of transactions and products.
 */
export interface ActualProfitMetrics {
  revenueINR: number;
  netRevenueINR: number; // Revenue excluding GST collected
  cogsINR: number; // Wholesale Cost of Goods Sold
  profitINR: number; // Product Gross Profit (Net Revenue - COGS)
  productGrossProfitINR: number; // Product Gross Profit (Net Revenue - COGS)
  grossMarginPercent: number; // (Product Gross Profit / Net Revenue) * 100
  packagingCostINR: number; // Total packaging consumables cost used
  grossProfitAfterPackagingINR: number; // Product Gross Profit - Packaging Cost
  adjustedGrossMarginPercent: number; // (Gross Profit After Packaging / Net Revenue) * 100
  marginPercent: number; // alias for grossMarginPercent
  unitsSold: number;
  billsCount: number;
  discountsINR: number;
  taxINR: number;
  itemsWithCostCount: number;
  itemsWithoutCostCount: number;
}

export function computeActualProfitMetrics(
  transactions: POSTransaction[],
  products: Product[]
): ActualProfitMetrics {
  const prodCostMap = new Map<string, number>();
  products.forEach((p) => {
    if (typeof p.costPriceINR === 'number' && p.costPriceINR > 0) {
      prodCostMap.set(p.id, p.costPriceINR);
    }
  });

  let revenueINR = 0;
  let cogsINR = 0;
  let packagingCostINR = 0;
  let unitsSold = 0;
  let discountsINR = 0;
  let taxINR = 0;
  let itemsWithCostCount = 0;
  let itemsWithoutCostCount = 0;

  // Only count active COMPLETED/EXCHANGED bills (ignore VOIDED, REFUNDED, and archived bills)
  const validBills = transactions.filter(
    (t) => t.status !== 'VOIDED' && t.status !== 'REFUNDED' && !isBillArchived(t)
  );

  validBills.forEach((bill) => {
    revenueINR += bill.totalINR || 0;
    discountsINR += bill.discountINR || 0;
    taxINR += bill.taxINR || 0;
    packagingCostINR += bill.packagingCostINR || 0;

    bill.items.forEach((item) => {
      const qty = item.quantity || 1;
      unitsSold += qty;

      const unitCost =
        typeof item.unitCostPriceINR === 'number'
          ? item.unitCostPriceINR
          : typeof (item.product as any)?.costPriceINR === 'number'
          ? (item.product as any).costPriceINR
          : (typeof item.totalCostINR === 'number' && qty > 0 ? Math.round(item.totalCostINR / qty) : 0);

      if (typeof unitCost === 'number' && unitCost > 0) {
        cogsINR += unitCost * qty;
        itemsWithCostCount += qty;
      } else {
        itemsWithoutCostCount += qty;
      }
    });
  });

  const netRevenueINR = Math.max(0, revenueINR - taxINR);
  const productGrossProfitINR = Math.max(0, netRevenueINR - cogsINR);
  const grossMarginPercent = netRevenueINR > 0 ? Math.round((productGrossProfitINR / netRevenueINR) * 100) : 0;
  const grossProfitAfterPackagingINR = Math.max(0, productGrossProfitINR - packagingCostINR);
  const adjustedGrossMarginPercent = netRevenueINR > 0 ? Math.round((grossProfitAfterPackagingINR / netRevenueINR) * 100) : 0;

  return {
    revenueINR,
    netRevenueINR,
    cogsINR,
    profitINR: productGrossProfitINR,
    productGrossProfitINR,
    grossMarginPercent,
    packagingCostINR,
    grossProfitAfterPackagingINR,
    adjustedGrossMarginPercent,
    marginPercent: grossMarginPercent,
    unitsSold,
    billsCount: validBills.length,
    discountsINR,
    taxINR,
    itemsWithCostCount,
    itemsWithoutCostCount,
  };
}

// =========================================================================
// STORE BILLING: SAFE CUSTOMER EDIT & ARCHIVE / VOID HELPERS
// =========================================================================

export interface POSBillAuditEntry {
  action: 'EDIT_CUSTOMER' | 'ARCHIVE_BILL' | 'PRODUCT_EXCHANGE';
  at: string;
  by: string;
  details: string;
}

export interface POSBillMeta {
  customerName?: string;
  customerPhone?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archiveReason?: string;
  previousStatus?: POSTransaction['status'];
  audit?: POSBillAuditEntry[];
}

const OX_META_MARKER = '[OX_META:';

export function parseBillMetaAndNotes(billOrNotes?: POSTransaction | string): {
  plainNotes: string;
  meta: POSBillMeta;
} {
  const raw = typeof billOrNotes === 'string' ? billOrNotes : billOrNotes?.notes || '';
  if (!raw) {
    return { plainNotes: '', meta: {} };
  }

  const markerIdx = raw.lastIndexOf(OX_META_MARKER);
  if (markerIdx === -1) {
    return { plainNotes: raw.trim(), meta: {} };
  }

  const plainNotes = raw.slice(0, markerIdx).trim();
  const afterMarker = raw.slice(markerIdx + OX_META_MARKER.length);
  const closingIdx = afterMarker.lastIndexOf(']');
  const jsonSlice = closingIdx !== -1 ? afterMarker.slice(0, closingIdx) : afterMarker;

  try {
    const parsed = JSON.parse(jsonSlice);
    if (parsed && typeof parsed === 'object') {
      return { plainNotes, meta: parsed as POSBillMeta };
    }
  } catch {
    // Ignore malformed metadata block and fall back cleanly
  }
  return { plainNotes: raw.trim(), meta: {} };
}

export function serializeBillNotes(plainNotes: string, meta: POSBillMeta): string {
  const trimmedAudit = Array.isArray(meta.audit) ? meta.audit.slice(-10) : undefined;
  const cleanMeta: POSBillMeta = removeUndefinedFields({
    ...meta,
    ...(trimmedAudit ? { audit: trimmedAudit } : {}),
  });
  const base = plainNotes.trim();
  const metaSuffix = `${OX_META_MARKER}${JSON.stringify(cleanMeta)}]`;
  return base ? `${base}\n\n${metaSuffix}` : metaSuffix;
}

export function resolveBillCustomer(bill: POSTransaction): {
  customerName: string;
  customerPhone: string;
  isEdited: boolean;
} {
  const { meta } = parseBillMetaAndNotes(bill);
  const hasMetaName = meta.customerName !== undefined;
  const hasMetaPhone = meta.customerPhone !== undefined;
  const customerName = hasMetaName ? String(meta.customerName || '') : String(bill.customerName || '');
  const customerPhone = hasMetaPhone ? String(meta.customerPhone || '') : String(bill.customerPhone || '');
  const isEdited = Boolean(
    meta.audit?.some((a) => a.action === 'EDIT_CUSTOMER') ||
    (hasMetaName && meta.customerName !== (bill.customerName || '')) ||
    (hasMetaPhone && meta.customerPhone !== (bill.customerPhone || ''))
  );
  return { customerName, customerPhone, isEdited };
}

export function isBillArchived(bill: POSTransaction): boolean {
  if (!bill) return false;
  if (bill.status === 'VOIDED') return true;
  const { meta } = parseBillMetaAndNotes(bill);
  return Boolean(meta.archived);
}

export async function updatePOSBillCustomerInfo(params: {
  bill: POSTransaction;
  customerName: string;
  customerPhone: string;
  editedBy: string;
}): Promise<{
  success: boolean;
  updatedNotes: string;
  customerName: string;
  customerPhone: string;
}> {
  const { bill, editedBy } = params;
  if (!bill?.id) {
    throw new Error('Bill ID is required.');
  }

  const cleanName = params.customerName.trim().slice(0, 100);
  const cleanPhone = params.customerPhone.trim().slice(0, 30);
  if (!cleanName && !cleanPhone) {
    throw new Error('Please enter a customer name or phone number.');
  }

  const prevCustomer = resolveBillCustomer(bill);
  const { plainNotes, meta } = parseBillMetaAndNotes(bill);
  const nowIso = new Date().toISOString();
  const prevAudit = Array.isArray(meta.audit) ? meta.audit : [];
  const nextMeta: POSBillMeta = {
    ...meta,
    customerName: cleanName,
    customerPhone: cleanPhone,
    audit: [
      ...prevAudit,
      {
        action: 'EDIT_CUSTOMER',
        at: nowIso,
        by: editedBy || 'Admin',
        details: `Customer updated from "${prevCustomer.customerName || 'Walk-in'} (${prevCustomer.customerPhone || '—'})" to "${cleanName || 'Walk-in'} (${cleanPhone || '—'})"`,
      },
    ],
  };

  const updatedNotes = serializeBillNotes(plainNotes, nextMeta);

  // Try authoritative server endpoint first (uses Admin SDK when configured)
  try {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    const res = await fetch(`/api/pos/transactions/${encodeURIComponent(bill.id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        customerName: cleanName,
        customerPhone: cleanPhone,
        notes: updatedNotes,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.handledByAdminDb) {
        return {
          success: true,
          updatedNotes,
          customerName: cleanName,
          customerPhone: cleanPhone,
        };
      }
    } else if (res.status === 401 || res.status === 403) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || 'Staff authorization required to edit bill details.');
    }
  } catch (serverErr: any) {
    if (serverErr?.message?.includes('authorization')) {
      throw serverErr;
    }
  }

  // Client Firestore SDK write (strictly updates only 'notes' per /firestore.rules)
  try {
    await updateDoc(doc(db, POS_TRANSACTIONS_COLLECTION, bill.id), {
      notes: updatedNotes,
    });
    return {
      success: true,
      updatedNotes,
      customerName: cleanName,
      customerPhone: cleanPhone,
    };
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (err?.code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      throw new Error('Only Super Admin accounts can edit POS bill customer details.');
    }
    throw err;
  }
}

export async function archivePOSBill(params: {
  bill: POSTransaction;
  reason?: string;
  archivedBy: string;
}): Promise<{
  success: boolean;
  updatedNotes: string;
  status: 'VOIDED';
}> {
  const { bill, reason, archivedBy } = params;
  if (!bill?.id) {
    throw new Error('Bill ID is required.');
  }

  const { plainNotes, meta } = parseBillMetaAndNotes(bill);
  const nowIso = new Date().toISOString();
  const cleanReason = (reason || 'Archived by Admin').trim().slice(0, 160);
  const prevAudit = Array.isArray(meta.audit) ? meta.audit : [];
  const nextMeta: POSBillMeta = {
    ...meta,
    archived: true,
    archivedAt: nowIso,
    archivedBy: archivedBy || 'Admin',
    archiveReason: cleanReason,
    previousStatus: bill.status || 'COMPLETED',
    audit: [
      ...prevAudit,
      {
        action: 'ARCHIVE_BILL',
        at: nowIso,
        by: archivedBy || 'Admin',
        details: `Bill ${bill.billNumber} safely archived (${cleanReason}). Totals, payments & inventory preserved.`,
      },
    ],
  };

  const updatedNotes = serializeBillNotes(plainNotes, nextMeta);

  // Try authoritative server endpoint first
  try {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    const res = await fetch(`/api/pos/transactions/${encodeURIComponent(bill.id)}/archive`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        reason: cleanReason,
        notes: updatedNotes,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.handledByAdminDb) {
        return {
          success: true,
          updatedNotes,
          status: 'VOIDED',
        };
      }
    } else if (res.status === 401 || res.status === 403) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || 'Staff authorization required to archive bills.');
    }
  } catch (serverErr: any) {
    if (serverErr?.message?.includes('authorization')) {
      throw serverErr;
    }
  }

  // Client Firestore SDK safe archive (updates ONLY 'status' & 'notes', never calls deleteDoc)
  try {
    await updateDoc(doc(db, POS_TRANSACTIONS_COLLECTION, bill.id), {
      status: 'VOIDED',
      notes: updatedNotes,
    });
    return {
      success: true,
      updatedNotes,
      status: 'VOIDED',
    };
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (err?.code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      throw new Error('Only Super Admin accounts can archive/void POS bills.');
    }
    throw err;
  }
}


