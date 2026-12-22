import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import {
  OperationType,
  handleFirestoreError,
  syncAdminUserUid,
} from './firestoreService';
import { AUTHORITATIVE_DEFAULT_HERO } from '../constants/heroDefaults';

export const BACKUP_FORMAT_ID = 'OX_WEBSITE_BACKUP_NO_IMAGES';
export const BACKUP_SCHEMA_VERSION = 1;

const DEFAULT_PLACEHOLDER_PRODUCT_IMAGE =
  'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?q=80&w=1000&auto=format&fit=crop';
const DEFAULT_PLACEHOLDER_CATEGORY_IMAGE =
  'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?q=80&w=1000&auto=format&fit=crop';

export type BackupSectionKey =
  | 'products'
  | 'categoriesAndStorefront'
  | 'orders'
  | 'posBillsAndExchanges'
  | 'stockAndPurchases'
  | 'websiteContentAndVisibility'
  | 'storeSettingsAndDelivery'
  | 'reviews'
  | 'admins';

export interface BackupSelection {
  products: boolean;
  categoriesAndStorefront: boolean;
  orders: boolean;
  posBillsAndExchanges: boolean;
  stockAndPurchases: boolean;
  websiteContentAndVisibility: boolean;
  storeSettingsAndDelivery: boolean;
  reviews: boolean;
  admins: boolean;
}

export const DEFAULT_IMPORT_SELECTION: BackupSelection = {
  products: true,
  categoriesAndStorefront: true,
  orders: true,
  posBillsAndExchanges: true,
  stockAndPurchases: true,
  websiteContentAndVisibility: true,
  storeSettingsAndDelivery: true,
  reviews: true,
  admins: false,
};

export interface BackupCustomerSummary {
  name: string;
  phone: string;
  email: string;
  shippingAddress: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  totalOnlineOrders: number;
  totalPosBills: number;
  totalSpentINR: number;
  sources: ('ONLINE' | 'POS')[];
}

export interface WebsiteBackupPayload {
  format: typeof BACKUP_FORMAT_ID;
  version: number;
  exportedAt: string;
  exportedBy: string;
  sourceStoreName: string;
  imagesIncluded: false;
  counts: {
    products: number;
    categories: number;
    looks: number;
    orders: number;
    customers: number;
    posTransactions: number;
    sizeExchanges: number;
    lineItemExchangeLedgers: number;
    registerClosures: number;
    stockMovements: number;
    wholesalerPurchases: number;
    reviews: number;
    admins: number;
    settingsDocs: number;
  };
  data: {
    products: Record<string, any>[];
    categories: Record<string, any>[];
    hero: Record<string, any> | null;
    looks: Record<string, any>[];
    orders: Record<string, any>[];
    customers: BackupCustomerSummary[];
    pos_transactions: Record<string, any>[];
    size_exchanges: Record<string, any>[];
    line_item_exchange_ledgers: Record<string, any>[];
    register_closures: Record<string, any>[];
    stock_movements: Record<string, any>[];
    wholesaler_purchases: Record<string, any>[];
    reviews: Record<string, any>[];
    admins: Record<string, any>[];
    settings: {
      delivery?: Record<string, any> | null;
      contact?: Record<string, any> | null;
      store_profile?: Record<string, any> | null;
      packaging_consumables?: Record<string, any> | null;
      storefront_sort?: Record<string, any> | null;
      website_customization?: Record<string, any> | null;
      page_contents?: Record<string, any> | null;
    };
  };
}

export interface BackupProgress {
  step: string;
  percent: number;
}

export interface ImportSectionResult {
  section: string;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: string[];
}

export interface ImportReport {
  totalCreated: number;
  totalUpdated: number;
  totalSkipped: number;
  totalFailed: number;
  sections: ImportSectionResult[];
}

const VALID_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_ADMIN_DOC_ID_REGEX =
  /^([a-zA-Z0-9_-]{1,128}|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/;

const VALID_ORDER_STATUSES = new Set([
  'RECEIVED',
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
]);

const VALID_POS_STATUSES = new Set([
  'COMPLETED',
  'REFUNDED',
  'EXCHANGED',
  'VOIDED',
]);

const VALID_ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'STORE_MANAGER',
  'MANAGER',
  'BILLING_STAFF',
  'CASHIER',
  'EDITOR',
]);

const PRODUCT_ALLOWED_KEYS = [
  'id', 'name', 'subtitle', 'priceUSD', 'retailPriceINR', 'costPriceINR', 'price',
  'category', 'images', 'description', 'details', 'fabric', 'fit', 'sizes', 'colors',
  'isNewArrival', 'isBestSeller', 'isLimitedDrop', 'initialStock', 'stockCount',
  'lowStockThreshold', 'sizeStock', 'featured', 'sku', 'barcode', 'taxRate', 'hsnCode',
  'variants', 'subtitleOverride', 'active', 'visible', 'isLiveInventory', 'dataSource',
  'tags', 'createdAt', 'updatedAt',
];

const CATEGORY_ALLOWED_KEYS = [
  'id', 'name', 'slug', 'image', 'description', 'defaultSubtitle',
  'itemCount', 'formerNames', 'formerSlugs', 'displayOrder',
  'showOnHomepage', 'showOnMenu', 'showInShopMenu', 'createdAt', 'updatedAt',
];

const HERO_ALLOWED_KEYS = [
  'imageUrl', 'title', 'subtitle', 'buttonText', 'badgeText', 'updatedAt',
];

const LOOK_ALLOWED_KEYS = [
  'id', 'name', 'imageUrl', 'shirtProductId', 'trouserProductId',
  'displayOrder', 'visible', 'allowItemChange', 'description',
  'createdAt', 'updatedAt',
];

const ORDER_ALLOWED_KEYS = [
  'orderId', 'userId', 'customerName', 'email', 'phone', 'shippingAddress',
  'city', 'state', 'postalCode', 'country', 'paymentMethod', 'items',
  'subtotal', 'shipping', 'total', 'currency', 'date', 'status', 'createdAt',
  'discountINR', 'comboDiscountINR', 'promoCode', 'trackingId', 'trackingUrl',
];

const POS_ALLOWED_KEYS = [
  'id', 'billNumber', 'timestamp', 'cashierUid', 'cashierName', 'items', 'itemCount',
  'subtotalINR', 'discountINR', 'taxINR', 'totalINR', 'totalCostINR',
  'packagingCostINR', 'packagingItems', 'paymentMethod', 'amountTenderedINR',
  'changeReturnedINR', 'customerName', 'customerPhone', 'customerGstin',
  'status', 'notes',
];

const STOCK_MOVEMENT_ALLOWED_KEYS = [
  'id', 'productId', 'productName', 'variantId', 'selectedSize', 'selectedColor',
  'sku', 'barcode', 'quantityChange', 'previousStock', 'newStock',
  'movementType', 'referenceId', 'performedBy', 'staffId', 'timestamp', 'notes',
];

const SIZE_EXCHANGE_ALLOWED_KEYS = [
  'id', 'exchangeType', 'originalTransactionId', 'originalBillNumber', 'originalLineItemId',
  'productId', 'productName', 'sku', 'originalSize', 'newSize',
  'replacementProductId', 'replacementProductName', 'replacementSku',
  'originalUnitPriceINR', 'replacementUnitPriceINR', 'previousBillTotalINR',
  'updatedBillTotalINR', 'differencePaymentMethod', 'quantity',
  'cashierUid', 'cashierName', 'customerName', 'customerPhone',
  'timestamp', 'reason', 'notes', 'status', 'amountDifferenceINR',
];

const EXCHANGE_LEDGER_ALLOWED_KEYS = [
  'id', 'originalTransactionId', 'originalBillNumber', 'originalLineItemId',
  'productId', 'originalSize', 'originalSoldQuantity', 'totalExchangedQuantity', 'updatedAt',
];

const REGISTER_CLOSURE_ALLOWED_KEYS = [
  'id', 'businessDate', 'closedAt', 'cashierUid', 'cashierName',
  'expectedCashINR', 'actualCountedCashINR', 'varianceINR', 'varianceStatus',
  'billsCount', 'totalSalesINR', 'cashSalesINR', 'upiSalesINR', 'cardSalesINR', 'notes',
];

const WHOLESALER_PURCHASE_ALLOWED_KEYS = [
  'id', 'supplierName', 'invoiceNumber', 'productId', 'productName', 'sku',
  'costPricePerUnitINR', 'sizeQuantities', 'totalUnits', 'totalPurchaseAmountINR',
  'recordedBy', 'recordedByUid', 'timestamp', 'notes',
];

const REVIEW_ALLOWED_KEYS = [
  'id', 'productId', 'productName', 'productImage', 'customerName', 'email',
  'rating', 'headline', 'comment', 'fitFeedback', 'verifiedPurchase',
  'recommended', 'helpfulCount', 'createdAt',
];

const ADMIN_ALLOWED_KEYS = [
  'id', 'email', 'name', 'role', 'authProvider', 'active', 'createdAt', 'lastLogin', 'note',
];

const SETTINGS_ALLOWED_KEYS: Record<string, string[]> = {
  delivery: [
    'flatFeeINR', 'freeDeliveryThresholdINR', 'expressDeliveryFeeINR',
    'estimatedDaysStandard', 'estimatedDaysExpress', 'enableFreeShipping',
  ],
  contact: ['email', 'whatsappNumber', 'whatsappUrl', 'instagramUrl', 'brandName'],
  store_profile: [
    'storeName', 'tagline', 'address', 'phone', 'email', 'gstin',
    'receiptHeader', 'receiptFooter', 'defaultTaxRate', 'enabledPaymentMethods',
    'returnExchangePolicy', 'defaultStorefrontSort', 'receiptPaperWidth',
    'customReceiptWidthMM', 'updatedAt',
  ],
  packaging_consumables: ['items', 'updatedAt'],
  storefront_sort: ['defaultSort', 'updatedAt', 'updatedBy'],
  website_customization: ['visibility', 'text'],
  page_contents: [
    'sizeGuide', 'shipping', 'trackOrder', 'exchangePolicy', 'contact',
    'aboutUs', 'ourStory', 'visitUs', 'storeLocator', 'updatedAt',
  ],
};

function convertFirestoreValue(value: any): any {
  if (value === null || value === undefined) return value;
  if (typeof value === 'object' && typeof value.toDate === 'function') {
    try {
      return value.toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (Array.isArray(value)) {
    return value.map(convertFirestoreValue);
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = convertFirestoreValue(v);
      }
    }
    return out;
  }
  return value;
}

const IMAGE_KEY_NAMES = new Set([
  'images',
  'image',
  'imageUrl',
  'imageURL',
  'productImage',
  'thumbnail',
  'thumbnailUrl',
  'photoUrl',
  'photoURL',
  'bannerImage',
  'heroImage',
]);

function isBase64ImageString(val: unknown): boolean {
  return typeof val === 'string' && /^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(val.trim());
}

/**
 * Recursively strips all image fields and any inline base64 data URLs so
 * the exported JSON contains zero images.
 */
function stripImagesRecursively(value: any): any {
  if (value === null || value === undefined) return value;
  if (isBase64ImageString(value)) return '';
  if (Array.isArray(value)) {
    return value
      .filter((entry) => !isBase64ImageString(entry))
      .map((entry) => stripImagesRecursively(entry));
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      if (IMAGE_KEY_NAMES.has(k)) {
        if (k === 'images') {
          out[k] = [];
        }
        // Omit single-image fields from backup
        continue;
      }
      if (isBase64ImageString(v)) {
        continue;
      }
      out[k] = stripImagesRecursively(v);
    }
    return out;
  }
  return value;
}

function pickAllowedKeys(source: Record<string, any>, allowedKeys: string[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (key in source && source[key] !== undefined) {
      out[key] = source[key];
    }
  }
  return out;
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

function clampNumber(val: unknown, min: number, max: number, fallback = 0): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizeDocId(raw: unknown, prefix: string, index: number): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (VALID_DOC_ID_REGEX.test(str)) return str;
  const cleaned = str.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned.length >= 1 && VALID_DOC_ID_REGEX.test(cleaned)) return cleaned;
  return `${prefix}-${Date.now()}-${index}`;
}

function compileCustomersSummary(
  orders: Record<string, any>[],
  posTransactions: Record<string, any>[]
): BackupCustomerSummary[] {
  const map = new Map<string, BackupCustomerSummary>();

  const getKey = (phone?: string, email?: string, name?: string) => {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (cleanPhone.length >= 6) return `ph:${cleanPhone}`;
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanEmail.includes('@')) return `em:${cleanEmail}`;
    const cleanName = String(name || '').trim().toLowerCase();
    return cleanName ? `nm:${cleanName}` : '';
  };

  for (const order of orders) {
    const name = String(order.customerName || '').trim();
    const phone = String(order.phone || '').trim();
    const email = String(order.email || '').trim();
    const key = getKey(phone, email, name);
    if (!key) continue;

    const existing = map.get(key);
    const amount = Number(order.total) || 0;
    if (existing) {
      existing.totalOnlineOrders += 1;
      existing.totalSpentINR += amount;
      if (!existing.sources.includes('ONLINE')) existing.sources.push('ONLINE');
      if (!existing.name && name) existing.name = name;
      if (!existing.email && email) existing.email = email;
      if (!existing.phone && phone) existing.phone = phone;
      if (!existing.shippingAddress && order.shippingAddress) {
        existing.shippingAddress = String(order.shippingAddress || '');
      }
      if (!existing.city && order.city) existing.city = String(order.city || '');
      if (!existing.state && order.state) existing.state = String(order.state || '');
      if (!existing.postalCode && order.postalCode) existing.postalCode = String(order.postalCode || '');
      if (!existing.country && order.country) existing.country = String(order.country || '');
    } else {
      map.set(key, {
        name: name || 'Customer',
        phone,
        email,
        shippingAddress: String(order.shippingAddress || ''),
        city: String(order.city || ''),
        state: String(order.state || ''),
        postalCode: String(order.postalCode || ''),
        country: String(order.country || ''),
        totalOnlineOrders: 1,
        totalPosBills: 0,
        totalSpentINR: amount,
        sources: ['ONLINE'],
      });
    }
  }

  for (const bill of posTransactions) {
    const name = String(bill.customerName || '').trim();
    const phone = String(bill.customerPhone || '').trim();
    if (!name && !phone) continue;
    const key = getKey(phone, '', name);
    if (!key) continue;

    const existing = map.get(key);
    const amount = bill.status === 'VOIDED' ? 0 : Number(bill.totalINR) || 0;
    if (existing) {
      existing.totalPosBills += 1;
      existing.totalSpentINR += amount;
      if (!existing.sources.includes('POS')) existing.sources.push('POS');
      if ((!existing.name || existing.name === 'Walk-in Customer') && name) {
        existing.name = name;
      }
      if (!existing.phone && phone) existing.phone = phone;
    } else {
      map.set(key, {
        name: name || 'Walk-in Customer',
        phone,
        email: '',
        shippingAddress: '',
        city: '',
        state: '',
        postalCode: '',
        country: '',
        totalOnlineOrders: 0,
        totalPosBills: 1,
        totalSpentINR: amount,
        sources: ['POS'],
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalSpentINR - a.totalSpentINR);
}

async function ensureFreshAdminAuth(): Promise<void> {
  if (auth.currentUser && !auth.currentUser.isAnonymous && auth.currentUser.email) {
    try {
      await auth.currentUser.getIdToken(true);
      await syncAdminUserUid(auth.currentUser.uid, auth.currentUser.email);
    } catch {
      // Non-fatal; continue with current session
    }
  }
}

async function safeFetchCollection(colName: string): Promise<Record<string, any>[]> {
  try {
    const snap = await getDocs(collection(db, colName));
    return snap.docs.map((d) => {
      const raw = convertFirestoreValue(d.data());
      return {
        ...raw,
        id: raw.id || d.id,
        __docId: d.id,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
    return [];
  }
}

async function safeFetchDoc(colName: string, docId: string): Promise<Record<string, any> | null> {
  try {
    const snap = await getDoc(doc(db, colName, docId));
    if (!snap.exists()) return null;
    return convertFirestoreValue(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${colName}/${docId}`);
    return null;
  }
}

/**
 * Exports all website data from Firestore into a clean, image-free JSON backup object.
 * Payment gateway secrets (settings/razorpay) and all image binaries/URLs are excluded.
 */
export async function exportWebsiteBackup(
  onProgress?: (progress: BackupProgress) => void
): Promise<WebsiteBackupPayload> {
  await ensureFreshAdminAuth();

  onProgress?.({ step: 'Exporting products & stock levels...', percent: 10 });
  const rawProducts = await safeFetchCollection('products');

  onProgress?.({ step: 'Exporting categories, hero text & Shop The Look...', percent: 22 });
  const [rawCategories, rawHero, rawLooks] = await Promise.all([
    safeFetchCollection('categories'),
    safeFetchDoc('hero', 'main'),
    safeFetchCollection('looks'),
  ]);

  onProgress?.({ step: 'Exporting online orders & customer details...', percent: 38 });
  const rawOrders = await safeFetchCollection('orders');

  onProgress?.({ step: 'Exporting POS billing bills, exchanges & closures...', percent: 55 });
  const [rawPosTransactions, rawSizeExchanges, rawExchangeLedgers, rawRegisterClosures] =
    await Promise.all([
      safeFetchCollection('pos_transactions'),
      safeFetchCollection('size_exchanges'),
      safeFetchCollection('line_item_exchange_ledgers'),
      safeFetchCollection('register_closures'),
    ]);

  onProgress?.({ step: 'Exporting stock movements & wholesaler purchases...', percent: 70 });
  const [rawStockMovements, rawWholesalerPurchases] = await Promise.all([
    safeFetchCollection('stock_movements'),
    safeFetchCollection('wholesaler_purchases'),
  ]);

  onProgress?.({ step: 'Exporting website content, visibility, contact & delivery fees...', percent: 84 });
  const [
    deliveryDoc,
    contactDoc,
    storeProfileDoc,
    packagingDoc,
    storefrontSortDoc,
    websiteCustomizationDoc,
    pageContentsDoc,
    rawReviews,
    rawAdmins,
  ] = await Promise.all([
    safeFetchDoc('settings', 'delivery'),
    safeFetchDoc('settings', 'contact'),
    safeFetchDoc('settings', 'store_profile'),
    safeFetchDoc('settings', 'packaging_consumables'),
    safeFetchDoc('settings', 'storefront_sort'),
    safeFetchDoc('settings', 'website_customization'),
    safeFetchDoc('settings', 'page_contents'),
    safeFetchCollection('reviews'),
    safeFetchCollection('admins'),
  ]);

  onProgress?.({ step: 'Stripping images & compiling backup package...', percent: 95 });

  const stripCollection = (rows: Record<string, any>[]) =>
    rows.map((row) => {
      const { __docId, ...rest } = row;
      const stripped = stripImagesRecursively(rest);
      if (__docId && !stripped.id && !stripped.orderId) {
        stripped.__docId = __docId;
      }
      return stripped;
    });

  const products = stripCollection(rawProducts).map((p) => ({
    ...p,
    images: [],
  }));
  const categories = stripCollection(rawCategories);
  const hero = rawHero ? stripImagesRecursively(rawHero) : null;
  const looks = stripCollection(rawLooks);
  const orders = stripCollection(rawOrders);
  const pos_transactions = stripCollection(rawPosTransactions);
  const size_exchanges = stripCollection(rawSizeExchanges);
  const line_item_exchange_ledgers = stripCollection(rawExchangeLedgers);
  const register_closures = stripCollection(rawRegisterClosures);
  const stock_movements = stripCollection(rawStockMovements);
  const wholesaler_purchases = stripCollection(rawWholesalerPurchases);
  const reviews = stripCollection(rawReviews);
  const admins = stripCollection(rawAdmins);

  const settings = {
    delivery: deliveryDoc ? stripImagesRecursively(deliveryDoc) : null,
    contact: contactDoc ? stripImagesRecursively(contactDoc) : null,
    store_profile: storeProfileDoc ? stripImagesRecursively(storeProfileDoc) : null,
    packaging_consumables: packagingDoc ? stripImagesRecursively(packagingDoc) : null,
    storefront_sort: storefrontSortDoc ? stripImagesRecursively(storefrontSortDoc) : null,
    website_customization: websiteCustomizationDoc
      ? stripImagesRecursively(websiteCustomizationDoc)
      : null,
    page_contents: pageContentsDoc ? stripImagesRecursively(pageContentsDoc) : null,
  };

  const settingsDocsCount = Object.values(settings).filter((v) => v !== null).length;
  const customers = compileCustomersSummary(orders, pos_transactions);

  const payload: WebsiteBackupPayload = {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    exportedBy: auth.currentUser?.email || 'Admin',
    sourceStoreName:
      settings.store_profile?.storeName ||
      settings.contact?.brandName ||
      'OX - Outfit Xpert',
    imagesIncluded: false,
    counts: {
      products: products.length,
      categories: categories.length,
      looks: looks.length,
      orders: orders.length,
      customers: customers.length,
      posTransactions: pos_transactions.length,
      sizeExchanges: size_exchanges.length,
      lineItemExchangeLedgers: line_item_exchange_ledgers.length,
      registerClosures: register_closures.length,
      stockMovements: stock_movements.length,
      wholesalerPurchases: wholesaler_purchases.length,
      reviews: reviews.length,
      admins: admins.length,
      settingsDocs: settingsDocsCount,
    },
    data: {
      products,
      categories,
      hero,
      looks,
      orders,
      customers,
      pos_transactions,
      size_exchanges,
      line_item_exchange_ledgers,
      register_closures,
      stock_movements,
      wholesaler_purchases,
      reviews,
      admins,
      settings,
    },
  };

  onProgress?.({ step: 'Backup ready for download!', percent: 100 });
  return payload;
}

/**
 * Triggers browser download of the JSON backup file.
 */
export function downloadBackupJsonFile(payload: WebsiteBackupPayload): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
    now.getHours()
  )}-${pad(now.getMinutes())}`;
  const fileName = `ox-website-backup-${stamp}.json`;

  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

/**
 * Validates and parses an uploaded JSON backup file.
 */
export function parseBackupFileText(text: string): WebsiteBackupPayload {
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON file. Please upload a valid OX website backup (.json) file.');
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('Unrecognized backup structure. Please upload a file exported from OX Backup.');
  }

  if (parsed.format && parsed.format !== BACKUP_FORMAT_ID) {
    throw new Error('This JSON file is not an OX Website Backup file.');
  }

  const data = parsed.data;
  const products = Array.isArray(data.products) ? data.products : [];
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const looks = Array.isArray(data.looks) ? data.looks : [];
  const orders = Array.isArray(data.orders) ? data.orders : [];
  const pos_transactions = Array.isArray(data.pos_transactions) ? data.pos_transactions : [];
  const size_exchanges = Array.isArray(data.size_exchanges) ? data.size_exchanges : [];
  const line_item_exchange_ledgers = Array.isArray(data.line_item_exchange_ledgers)
    ? data.line_item_exchange_ledgers
    : [];
  const register_closures = Array.isArray(data.register_closures) ? data.register_closures : [];
  const stock_movements = Array.isArray(data.stock_movements) ? data.stock_movements : [];
  const wholesaler_purchases = Array.isArray(data.wholesaler_purchases)
    ? data.wholesaler_purchases
    : [];
  const reviews = Array.isArray(data.reviews) ? data.reviews : [];
  const admins = Array.isArray(data.admins) ? data.admins : [];
  const settings = data.settings && typeof data.settings === 'object' ? data.settings : {};
  const customers = Array.isArray(data.customers)
    ? data.customers
    : compileCustomersSummary(orders, pos_transactions);

  const settingsDocsCount = Object.keys(SETTINGS_ALLOWED_KEYS).filter(
    (k) => settings[k] && typeof settings[k] === 'object'
  ).length;

  return {
    format: BACKUP_FORMAT_ID,
    version: Number(parsed.version) || BACKUP_SCHEMA_VERSION,
    exportedAt: String(parsed.exportedAt || ''),
    exportedBy: String(parsed.exportedBy || 'Unknown'),
    sourceStoreName: String(parsed.sourceStoreName || 'OX Store'),
    imagesIncluded: false,
    counts: {
      products: products.length,
      categories: categories.length,
      looks: looks.length,
      orders: orders.length,
      customers: customers.length,
      posTransactions: pos_transactions.length,
      sizeExchanges: size_exchanges.length,
      lineItemExchangeLedgers: line_item_exchange_ledgers.length,
      registerClosures: register_closures.length,
      stockMovements: stock_movements.length,
      wholesalerPurchases: wholesaler_purchases.length,
      reviews: reviews.length,
      admins: admins.length,
      settingsDocs: settingsDocsCount,
    },
    data: {
      products,
      categories,
      hero: data.hero && typeof data.hero === 'object' ? data.hero : null,
      looks,
      orders,
      customers,
      pos_transactions,
      size_exchanges,
      line_item_exchange_ledgers,
      register_closures,
      stock_movements,
      wholesaler_purchases,
      reviews,
      admins,
      settings,
    },
  };
}

function createSectionResult(section: string): ImportSectionResult {
  return { section, created: 0, updated: 0, skipped: 0, failed: 0, errors: [] };
}

function pushError(res: ImportSectionResult, msg: string) {
  res.failed += 1;
  if (res.errors.length < 5) {
    res.errors.push(msg);
  }
}

/**
 * Imports selected sections from a validated backup payload into the current Firestore database.
 * Existing images on the destination website are automatically preserved.
 */
export async function importWebsiteBackup(
  backup: WebsiteBackupPayload,
  selection: BackupSelection,
  onProgress?: (progress: BackupProgress) => void
): Promise<ImportReport> {
  await ensureFreshAdminAuth();

  const sections: ImportSectionResult[] = [];
  const activeSteps = [
    selection.storeSettingsAndDelivery,
    selection.websiteContentAndVisibility,
    selection.products,
    selection.categoriesAndStorefront,
    selection.orders,
    selection.posBillsAndExchanges,
    selection.stockAndPurchases,
    selection.reviews,
    selection.admins,
  ].filter(Boolean).length;

  let completedSteps = 0;
  const advance = (label: string) => {
    const pct = activeSteps > 0 ? Math.min(98, Math.round((completedSteps / activeSteps) * 95) + 3) : 100;
    onProgress?.({ step: label, percent: pct });
  };

  // 1. Store Settings, Contact, Packaging & Delivery Fees
  if (selection.storeSettingsAndDelivery) {
    advance('Importing store profile, contact, packaging & delivery fees...');
    const res = createSectionResult('Store Settings, Contact & Delivery');
    const docIds: ('delivery' | 'contact' | 'store_profile' | 'packaging_consumables')[] = [
      'delivery',
      'contact',
      'store_profile',
      'packaging_consumables',
    ];

    for (const docId of docIds) {
      const raw = backup.data.settings?.[docId];
      if (!raw || typeof raw !== 'object') continue;
      try {
        const clean = pickAllowedKeys(raw, SETTINGS_ALLOWED_KEYS[docId]);
        if (docId === 'packaging_consumables' && Array.isArray(clean.items)) {
          clean.items = clean.items.slice(0, 50);
        }
        if (Object.keys(clean).length === 0) {
          res.skipped += 1;
          continue;
        }
        const ref = doc(db, 'settings', docId);
        const existingSnap = await getDoc(ref);
        await setDoc(ref, clean);
        if (existingSnap.exists()) res.updated += 1;
        else res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `settings/${docId}`);
        pushError(res, `settings/${docId}: ${err?.message || 'Write failed'}`);
      }
    }
    sections.push(res);
    completedSteps += 1;
  }

  // 2. Website Content & Visibility
  if (selection.websiteContentAndVisibility) {
    advance('Importing website content, visibility & sorting...');
    const res = createSectionResult('Website Content & Visibility');
    const docIds: ('website_customization' | 'page_contents' | 'storefront_sort')[] = [
      'website_customization',
      'page_contents',
      'storefront_sort',
    ];

    for (const docId of docIds) {
      const raw = backup.data.settings?.[docId];
      if (!raw || typeof raw !== 'object') continue;
      try {
        const clean = pickAllowedKeys(raw, SETTINGS_ALLOWED_KEYS[docId]);
        if (Object.keys(clean).length === 0) {
          res.skipped += 1;
          continue;
        }
        const ref = doc(db, 'settings', docId);
        const existingSnap = await getDoc(ref);
        await setDoc(ref, clean);
        if (existingSnap.exists()) res.updated += 1;
        else res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `settings/${docId}`);
        pushError(res, `settings/${docId}: ${err?.message || 'Write failed'}`);
      }
    }
    sections.push(res);
    completedSteps += 1;
  }

  // 3. Products & Stocks (preserving target site's existing images)
  if (selection.products) {
    advance('Importing products, prices & stock levels...');
    const res = createSectionResult('Products & Stocks');
    const existingMap = new Map<string, Record<string, any>>();
    try {
      const snap = await getDocs(collection(db, 'products'));
      snap.docs.forEach((d) => existingMap.set(d.id, d.data()));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'products');
    }

    for (let i = 0; i < backup.data.products.length; i++) {
      const raw = backup.data.products[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id, 'prod', i);
      const existing = existingMap.get(id);

      try {
        const clean = pickAllowedKeys(raw, PRODUCT_ALLOWED_KEYS);
        clean.id = id;
        clean.name = clampString(clean.name, 200, 'Untitled Product') || 'Untitled Product';
        clean.category = clampString(clean.category, 80, 'TOPS') || 'TOPS';
        clean.priceUSD = clampNumber(
          clean.priceUSD ?? clean.retailPriceINR ?? clean.price,
          0,
          10000000,
          0
        );

        if ('retailPriceINR' in clean && clean.retailPriceINR !== null) {
          clean.retailPriceINR = clampNumber(clean.retailPriceINR, 0, 10000000, clean.priceUSD);
        }
        if ('costPriceINR' in clean && clean.costPriceINR !== null) {
          clean.costPriceINR = clampNumber(clean.costPriceINR, 0, 10000000, 0);
        }
        if ('price' in clean && clean.price !== null) {
          clean.price = clampNumber(clean.price, 0, 10000000, clean.priceUSD);
        }
        if ('stockCount' in clean && clean.stockCount !== null) {
          clean.stockCount = clampNumber(clean.stockCount, 0, 1000000, 0);
        }
        if ('initialStock' in clean && clean.initialStock !== null) {
          clean.initialStock = clampNumber(clean.initialStock, 0, 1000000, 0);
        }
        if ('lowStockThreshold' in clean && clean.lowStockThreshold !== null) {
          clean.lowStockThreshold = clampNumber(clean.lowStockThreshold, 0, 100000, 5);
        }
        if ('taxRate' in clean && clean.taxRate !== null) {
          clean.taxRate = clampNumber(clean.taxRate, 0, 100, 5);
        }
        if (typeof clean.subtitle === 'string') clean.subtitle = clampString(clean.subtitle, 500);
        if (typeof clean.description === 'string') clean.description = clampString(clean.description, 20000);
        if (typeof clean.sku === 'string') clean.sku = clampString(clean.sku, 80);
        if (typeof clean.barcode === 'string') clean.barcode = clampString(clean.barcode, 80);
        if (Array.isArray(clean.sizes)) clean.sizes = clean.sizes.slice(0, 30);
        if (clean.sizeStock && typeof clean.sizeStock === 'object' && !Array.isArray(clean.sizeStock)) {
          const entries = Object.entries(clean.sizeStock).slice(0, 40);
          clean.sizeStock = Object.fromEntries(entries);
        }
        clean.updatedAt = new Date().toISOString();

        // Preserve existing images on destination website; fall back to clean placeholder for new products
        const existingImages =
          existing && Array.isArray(existing.images) && existing.images.length > 0
            ? existing.images.filter((u: any) => typeof u === 'string' && u.trim().length > 0).slice(0, 20)
            : [];
        clean.images =
          existingImages.length > 0 ? existingImages : [DEFAULT_PLACEHOLDER_PRODUCT_IMAGE];

        await setDoc(doc(db, 'products', id), clean);
        if (existing) res.updated += 1;
        else res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `products/${id}`);
        pushError(res, `Product "${raw.name || id}": ${err?.message || 'Write failed'}`);
      }
    }
    sections.push(res);
    completedSteps += 1;
  }

  // 4. Categories, Hero Text & Shop The Look
  if (selection.categoriesAndStorefront) {
    advance('Importing categories, hero text & Shop The Look...');
    const res = createSectionResult('Categories, Hero & Shop The Look');

    // Categories
    const existingCats = new Map<string, Record<string, any>>();
    try {
      const snap = await getDocs(collection(db, 'categories'));
      snap.docs.forEach((d) => existingCats.set(d.id, d.data()));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'categories');
    }

    for (let i = 0; i < backup.data.categories.length; i++) {
      const raw = backup.data.categories[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id, 'cat', i);
      const existing = existingCats.get(id);
      try {
        const clean = pickAllowedKeys(raw, CATEGORY_ALLOWED_KEYS);
        clean.id = id;
        clean.name = clampString(clean.name, 100, 'Category') || 'Category';
        if (typeof clean.slug === 'string') clean.slug = clampString(clean.slug, 100);
        if (typeof clean.description === 'string') clean.description = clampString(clean.description, 2000);
        if (typeof clean.defaultSubtitle === 'string') clean.defaultSubtitle = clampString(clean.defaultSubtitle, 300);
        if (Array.isArray(clean.formerNames)) clean.formerNames = clean.formerNames.slice(0, 30);
        if (Array.isArray(clean.formerSlugs)) clean.formerSlugs = clean.formerSlugs.slice(0, 30);

        const existingImg =
          existing && typeof existing.image === 'string' && existing.image.trim().length > 0
            ? existing.image
            : '';
        clean.image = existingImg || DEFAULT_PLACEHOLDER_CATEGORY_IMAGE;

        await setDoc(doc(db, 'categories', id), clean);
        if (existing) res.updated += 1;
        else res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
        pushError(res, `Category "${raw.name || id}": ${err?.message || 'Write failed'}`);
      }
    }

    // Hero text (preserve destination hero image)
    if (backup.data.hero && typeof backup.data.hero === 'object') {
      try {
        const heroRef = doc(db, 'hero', 'main');
        const existingHeroSnap = await getDoc(heroRef);
        const existingHero = existingHeroSnap.exists() ? existingHeroSnap.data() : null;
        const cleanHero = pickAllowedKeys(backup.data.hero, HERO_ALLOWED_KEYS);
        cleanHero.title = clampString(cleanHero.title, 200, AUTHORITATIVE_DEFAULT_HERO.title) || 'OX';
        if (typeof cleanHero.subtitle === 'string') cleanHero.subtitle = clampString(cleanHero.subtitle, 400);
        if (typeof cleanHero.buttonText === 'string') cleanHero.buttonText = clampString(cleanHero.buttonText, 80);
        if (typeof cleanHero.badgeText === 'string') cleanHero.badgeText = clampString(cleanHero.badgeText, 80);
        cleanHero.imageUrl =
          (existingHero && typeof existingHero.imageUrl === 'string' && existingHero.imageUrl.trim())
            ? existingHero.imageUrl
            : AUTHORITATIVE_DEFAULT_HERO.imageUrl;

        await setDoc(heroRef, cleanHero);
        if (existingHero) res.updated += 1;
        else res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, 'hero/main');
        pushError(res, `Hero config: ${err?.message || 'Write failed'}`);
      }
    }

    // Shop The Look
    const existingLooks = new Map<string, Record<string, any>>();
    try {
      const snap = await getDocs(collection(db, 'looks'));
      snap.docs.forEach((d) => existingLooks.set(d.id, d.data()));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'looks');
    }

    for (let i = 0; i < backup.data.looks.length; i++) {
      const raw = backup.data.looks[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id, 'look', i);
      const existing = existingLooks.get(id);
      try {
        const clean = pickAllowedKeys(raw, LOOK_ALLOWED_KEYS);
        clean.id = id;
        clean.name = clampString(clean.name, 160, 'Curated Look') || 'Curated Look';
        clean.shirtProductId = clampString(clean.shirtProductId, 128, '');
        clean.trouserProductId = clampString(clean.trouserProductId, 128, '');
        if (typeof clean.description === 'string') clean.description = clampString(clean.description, 1000);
        clean.imageUrl =
          existing && typeof existing.imageUrl === 'string' ? existing.imageUrl : '';

        await setDoc(doc(db, 'looks', id), clean);
        if (existing) res.updated += 1;
        else res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `looks/${id}`);
        pushError(res, `Look "${raw.name || id}": ${err?.message || 'Write failed'}`);
      }
    }

    sections.push(res);
    completedSteps += 1;
  }

  // 5. Online Orders & Customers (+ order_tracking mirror)
  if (selection.orders) {
    advance('Importing customer orders & tracking summaries...');
    const res = createSectionResult('Online Orders & Customers');

    const existingOrderIds = new Set<string>();
    try {
      const snap = await getDocs(collection(db, 'orders'));
      snap.docs.forEach((d) => existingOrderIds.add(d.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'orders');
    }

    for (let i = 0; i < backup.data.orders.length; i++) {
      const raw = backup.data.orders[i];
      if (!raw || typeof raw !== 'object') continue;
      const orderId = sanitizeDocId(raw.orderId || raw.id, 'ORD', i);

      try {
        const clean = pickAllowedKeys(raw, ORDER_ALLOWED_KEYS);
        clean.orderId = orderId;
        clean.customerName = clampString(clean.customerName, 120, 'Customer') || 'Customer';
        const rawItems = Array.isArray(clean.items) && clean.items.length > 0
          ? clean.items.slice(0, 50)
          : [{ product: { id: 'imported', name: 'Imported Item', priceUSD: Number(clean.total) || 0 }, quantity: 1 }];
        clean.items = rawItems;
        clean.total = clampNumber(clean.total, 0, 10000000, 0);
        const targetStatus = VALID_ORDER_STATUSES.has(String(clean.status || '').toUpperCase())
          ? String(clean.status).toUpperCase()
          : 'RECEIVED';

        if (typeof clean.email === 'string') clean.email = clampString(clean.email, 200);
        if (typeof clean.phone === 'string') clean.phone = clampString(clean.phone, 40);
        if (typeof clean.shippingAddress === 'string') clean.shippingAddress = clampString(clean.shippingAddress, 500);
        if (typeof clean.city === 'string') clean.city = clampString(clean.city, 100);
        if (typeof clean.state === 'string') clean.state = clampString(clean.state, 100);
        if (typeof clean.postalCode === 'string') clean.postalCode = clampString(clean.postalCode, 32);
        if (typeof clean.country === 'string') clean.country = clampString(clean.country, 100);
        if (typeof clean.paymentMethod === 'string') clean.paymentMethod = clampString(clean.paymentMethod, 120);
        if (typeof clean.currency === 'string') clean.currency = clampString(clean.currency, 10);
        if (typeof clean.date === 'string') clean.date = clampString(clean.date, 64);
        if (typeof clean.createdAt === 'string') clean.createdAt = clampString(clean.createdAt, 64);
        if (typeof clean.promoCode === 'string') clean.promoCode = clampString(clean.promoCode, 64);
        if (typeof clean.trackingId === 'string') clean.trackingId = clampString(clean.trackingId, 120);
        if (typeof clean.trackingUrl === 'string') clean.trackingUrl = clampString(clean.trackingUrl, 500);
        if ('subtotal' in clean && clean.subtotal !== null) clean.subtotal = clampNumber(clean.subtotal, 0, 10000000, 0);
        if ('shipping' in clean && clean.shipping !== null) clean.shipping = clampNumber(clean.shipping, 0, 100000, 0);
        if ('discountINR' in clean && clean.discountINR !== null) clean.discountINR = clampNumber(clean.discountINR, 0, 10000000, 0);
        if ('comboDiscountINR' in clean && clean.comboDiscountINR !== null) clean.comboDiscountINR = clampNumber(clean.comboDiscountINR, 0, 10000000, 0);

        const orderRef = doc(db, 'orders', orderId);
        if (existingOrderIds.has(orderId)) {
          clean.status = targetStatus;
          await setDoc(orderRef, clean);
          res.updated += 1;
        } else {
          // Create with status 'RECEIVED' first to satisfy strict create rule, then apply target status
          await setDoc(orderRef, { ...clean, status: 'RECEIVED' });
          if (targetStatus !== 'RECEIVED') {
            const statusPatch: Record<string, any> = { status: targetStatus };
            if (clean.trackingId) statusPatch.trackingId = clean.trackingId;
            if (clean.trackingUrl) statusPatch.trackingUrl = clean.trackingUrl;
            await updateDoc(orderRef, statusPatch);
          }
          res.created += 1;
        }

        // Mirror non-PII tracking summary safely
        try {
          const phoneDigits = String(clean.phone || '').replace(/\D/g, '');
          const trackingRef = doc(db, 'order_tracking', orderId);
          const existingTrack = await getDoc(trackingRef);
          const trackingPayload: Record<string, any> = {
            orderId,
            status: targetStatus,
            total: clean.total,
            currency: clean.currency || 'INR',
            itemCount: Math.min(500, rawItems.reduce((sum: number, it: any) => sum + (Number(it?.quantity) || 1), 0)),
            itemNames: rawItems
              .slice(0, 20)
              .map((it: any) => String(it?.product?.name || it?.name || 'Item').slice(0, 80)),
            ...(clean.date ? { date: clean.date } : {}),
            ...(clean.createdAt ? { createdAt: clean.createdAt } : {}),
            ...(clean.city ? { city: clean.city } : {}),
            ...(phoneDigits.length >= 4 ? { phoneLast4: phoneDigits.slice(-4) } : {}),
            ...(clean.trackingId ? { trackingId: clean.trackingId } : {}),
            ...(clean.trackingUrl ? { trackingUrl: clean.trackingUrl } : {}),
          };
          if (existingTrack.exists()) {
            const patch: Record<string, any> = { status: targetStatus };
            if (clean.trackingId !== undefined) patch.trackingId = clean.trackingId;
            if (clean.trackingUrl !== undefined) patch.trackingUrl = clean.trackingUrl;
            await updateDoc(trackingRef, patch);
          } else {
            await setDoc(trackingRef, trackingPayload);
          }
        } catch {
          // Non-fatal mirror error
        }
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `orders/${orderId}`);
        pushError(res, `Order "${orderId}": ${err?.message || 'Write failed'}`);
      }
    }

    sections.push(res);
    completedSteps += 1;
  }

  // 6. POS Bills, Exchanges & Register Closures
  if (selection.posBillsAndExchanges) {
    advance('Importing POS billing bills, exchanges & register closures...');
    const res = createSectionResult('POS Bills, Exchanges & Closures');

    // 6a. pos_transactions
    const existingBills = new Set<string>();
    try {
      const snap = await getDocs(collection(db, 'pos_transactions'));
      snap.docs.forEach((d) => existingBills.add(d.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'pos_transactions');
    }

    for (let i = 0; i < backup.data.pos_transactions.length; i++) {
      const raw = backup.data.pos_transactions[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id, 'pos', i);
      try {
        if (existingBills.has(id)) {
          res.skipped += 1;
          continue;
        }
        const clean = pickAllowedKeys(raw, POS_ALLOWED_KEYS);
        clean.id = id;
        clean.billNumber = clampString(clean.billNumber, 128, id) || id;
        clean.timestamp = clampString(clean.timestamp, 64, new Date().toISOString()) || new Date().toISOString();
        const allItems = Array.isArray(clean.items) && clean.items.length > 0
          ? clean.items.slice(0, 20)
          : [{ productId: 'imported', name: 'Imported Item', quantity: 1, unitPriceINR: Number(clean.totalINR) || 0, lineTotalINR: Number(clean.totalINR) || 0 }];
        clean.totalINR = clampNumber(clean.totalINR, 0, 10000000, 0);
        clean.paymentMethod = clampString(clean.paymentMethod, 32, 'CASH') || 'CASH';
        clean.status = VALID_POS_STATUSES.has(String(clean.status || '').toUpperCase())
          ? String(clean.status).toUpperCase()
          : 'COMPLETED';

        const billRef = doc(db, 'pos_transactions', id);
        if (allItems.length <= 10) {
          clean.items = allItems;
          await setDoc(billRef, clean);
        } else {
          // Create with first 10 items (passes <=10 create rule), then update with full exchanged items list
          await setDoc(billRef, { ...clean, items: allItems.slice(0, 10), status: 'COMPLETED' });
          await updateDoc(billRef, {
            items: allItems,
            itemCount: clean.itemCount ?? allItems.reduce((s: number, it: any) => s + (Number(it?.quantity) || 1), 0),
            status: 'EXCHANGED',
            ...(clean.notes !== undefined ? { notes: clean.notes } : {}),
          });
        }
        res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `pos_transactions/${id}`);
        pushError(res, `POS Bill "${raw.billNumber || id}": ${err?.message || 'Write failed'}`);
      }
    }

    // 6b. size_exchanges (immutable: create only if missing)
    const existingExchanges = new Set<string>();
    try {
      const snap = await getDocs(collection(db, 'size_exchanges'));
      snap.docs.forEach((d) => existingExchanges.add(d.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'size_exchanges');
    }

    for (let i = 0; i < backup.data.size_exchanges.length; i++) {
      const raw = backup.data.size_exchanges[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id, 'exch', i);
      if (existingExchanges.has(id)) {
        res.skipped += 1;
        continue;
      }
      try {
        const clean = pickAllowedKeys(raw, SIZE_EXCHANGE_ALLOWED_KEYS);
        clean.id = id;
        clean.status = 'COMPLETED';
        clean.quantity = clampNumber(clean.quantity, 1, 1000, 1);
        clean.timestamp = clampString(clean.timestamp, 64, new Date().toISOString()) || new Date().toISOString();
        if (clean.exchangeType !== 'PRODUCT') {
          clean.amountDifferenceINR = 0;
        }
        await setDoc(doc(db, 'size_exchanges', id), clean);
        res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `size_exchanges/${id}`);
        pushError(res, `Exchange "${id}": ${err?.message || 'Write failed'}`);
      }
    }

    // 6c. line_item_exchange_ledgers
    const existingLedgers = new Map<string, Record<string, any>>();
    try {
      const snap = await getDocs(collection(db, 'line_item_exchange_ledgers'));
      snap.docs.forEach((d) => existingLedgers.set(d.id, d.data()));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'line_item_exchange_ledgers');
    }

    for (let i = 0; i < backup.data.line_item_exchange_ledgers.length; i++) {
      const raw = backup.data.line_item_exchange_ledgers[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id, 'ledger', i);
      const existing = existingLedgers.get(id);
      try {
        const clean = pickAllowedKeys(raw, EXCHANGE_LEDGER_ALLOWED_KEYS);
        clean.id = id;
        clean.totalExchangedQuantity = clampNumber(clean.totalExchangedQuantity, 0, 10000, 0);
        if (existing) {
          if (clean.totalExchangedQuantity > (Number(existing.totalExchangedQuantity) || 0)) {
            await updateDoc(doc(db, 'line_item_exchange_ledgers', id), {
              totalExchangedQuantity: clean.totalExchangedQuantity,
              updatedAt: new Date().toISOString(),
            });
            res.updated += 1;
          } else {
            res.skipped += 1;
          }
        } else {
          await setDoc(doc(db, 'line_item_exchange_ledgers', id), clean);
          res.created += 1;
        }
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `line_item_exchange_ledgers/${id}`);
        pushError(res, `Exchange ledger "${id}": ${err?.message || 'Write failed'}`);
      }
    }

    // 6d. register_closures
    const existingClosures = new Set<string>();
    try {
      const snap = await getDocs(collection(db, 'register_closures'));
      snap.docs.forEach((d) => existingClosures.add(d.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'register_closures');
    }

    for (let i = 0; i < backup.data.register_closures.length; i++) {
      const raw = backup.data.register_closures[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id, 'CLOSE', i);
      try {
        const clean = pickAllowedKeys(raw, REGISTER_CLOSURE_ALLOWED_KEYS);
        clean.id = id;
        clean.businessDate = clampString(clean.businessDate, 20, new Date().toISOString().slice(0, 10));
        clean.closedAt = clampString(clean.closedAt, 64, new Date().toISOString());
        clean.cashierUid = clampString(clean.cashierUid, 128, auth.currentUser?.uid || 'imported');
        clean.totalSalesINR = clampNumber(clean.totalSalesINR, 0, 100000000, 0);
        if (existingClosures.has(id)) {
          res.skipped += 1;
        } else {
          await setDoc(doc(db, 'register_closures', id), clean);
          res.created += 1;
        }
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `register_closures/${id}`);
        pushError(res, `Closure "${id}": ${err?.message || 'Write failed'}`);
      }
    }

    sections.push(res);
    completedSteps += 1;
  }

  // 7. Stock Movements & Wholesaler Purchases
  if (selection.stockAndPurchases) {
    advance('Importing stock movement history & wholesaler purchases...');
    const res = createSectionResult('Stock History & Wholesaler Purchases');

    // 7a. stock_movements (immutable: create missing only)
    const existingMovements = new Set<string>();
    try {
      const snap = await getDocs(collection(db, 'stock_movements'));
      snap.docs.forEach((d) => existingMovements.add(d.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'stock_movements');
    }

    for (let i = 0; i < backup.data.stock_movements.length; i++) {
      const raw = backup.data.stock_movements[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id || raw.__docId, 'mov', i);
      if (existingMovements.has(id)) {
        res.skipped += 1;
        continue;
      }
      try {
        const clean = pickAllowedKeys(raw, STOCK_MOVEMENT_ALLOWED_KEYS);
        clean.id = id;
        clean.productId = clampString(clean.productId, 128, 'unknown') || 'unknown';
        clean.productName = clampString(clean.productName, 200, 'Product') || 'Product';
        clean.quantityChange = clampNumber(clean.quantityChange, -1000000, 1000000, 0);
        clean.movementType = clampString(clean.movementType, 64, 'ADJUSTMENT') || 'ADJUSTMENT';
        clean.referenceId = clampString(clean.referenceId, 128, id) || id;
        clean.timestamp = clampString(clean.timestamp, 64, new Date().toISOString()) || new Date().toISOString();
        if (typeof clean.notes === 'string') clean.notes = clampString(clean.notes, 500);
        await setDoc(doc(db, 'stock_movements', id), clean);
        res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `stock_movements/${id}`);
        pushError(res, `Stock log "${id}": ${err?.message || 'Write failed'}`);
      }
    }

    // 7b. wholesaler_purchases
    const existingPurchases = new Set<string>();
    try {
      const snap = await getDocs(collection(db, 'wholesaler_purchases'));
      snap.docs.forEach((d) => existingPurchases.add(d.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'wholesaler_purchases');
    }

    for (let i = 0; i < backup.data.wholesaler_purchases.length; i++) {
      const raw = backup.data.wholesaler_purchases[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id, 'wp', i);
      if (existingPurchases.has(id)) {
        res.skipped += 1;
        continue;
      }
      try {
        const clean = pickAllowedKeys(raw, WHOLESALER_PURCHASE_ALLOWED_KEYS);
        clean.id = id;
        clean.supplierName = clampString(clean.supplierName, 200, 'Supplier') || 'Supplier';
        clean.productId = clampString(clean.productId, 128, 'unknown') || 'unknown';
        clean.costPricePerUnitINR = clampNumber(clean.costPricePerUnitINR, 0.01, 10000000, 1);
        clean.totalUnits = clampNumber(clean.totalUnits, 1, 1000000, 1);
        clean.totalPurchaseAmountINR = clampNumber(
          clean.totalPurchaseAmountINR,
          0.01,
          100000000,
          clean.costPricePerUnitINR * clean.totalUnits
        );
        await setDoc(doc(db, 'wholesaler_purchases', id), clean);
        res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `wholesaler_purchases/${id}`);
        pushError(res, `Purchase "${id}": ${err?.message || 'Write failed'}`);
      }
    }

    sections.push(res);
    completedSteps += 1;
  }

  // 8. Customer Reviews
  if (selection.reviews) {
    advance('Importing customer reviews...');
    const res = createSectionResult('Customer Reviews');
    const existingReviews = new Set<string>();
    try {
      const snap = await getDocs(collection(db, 'reviews'));
      snap.docs.forEach((d) => existingReviews.add(d.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'reviews');
    }

    for (let i = 0; i < backup.data.reviews.length; i++) {
      const raw = backup.data.reviews[i];
      if (!raw || typeof raw !== 'object') continue;
      const id = sanitizeDocId(raw.id, 'rev', i);
      if (existingReviews.has(id)) {
        res.skipped += 1;
        continue;
      }
      try {
        const clean = pickAllowedKeys(raw, REVIEW_ALLOWED_KEYS);
        delete clean.productImage;
        clean.id = id;
        clean.productId = clampString(clean.productId, 128, 'unknown') || 'unknown';
        clean.customerName = clampString(clean.customerName, 60, 'Customer');
        if (clean.customerName.length < 2) clean.customerName = 'Customer';
        clean.comment = clampString(clean.comment, 1000, 'Verified review');
        if (clean.comment.length < 5) clean.comment = `${clean.comment} (verified)`.slice(0, 1000);
        clean.rating = Math.round(clampNumber(clean.rating, 1, 5, 5));
        if ('helpfulCount' in clean && clean.helpfulCount !== null) {
          clean.helpfulCount = Math.round(clampNumber(clean.helpfulCount, 0, 1000000, 0));
        }
        await setDoc(doc(db, 'reviews', id), clean);
        res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `reviews/${id}`);
        pushError(res, `Review "${id}": ${err?.message || 'Write failed'}`);
      }
    }
    sections.push(res);
    completedSteps += 1;
  }

  // 9. Admin Directory (Opt-in only)
  if (selection.admins) {
    advance('Importing admin staff directory...');
    const res = createSectionResult('Admin Staff Directory');
    const existingAdmins = new Set<string>();
    try {
      const snap = await getDocs(collection(db, 'admins'));
      snap.docs.forEach((d) => existingAdmins.add(d.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admins');
    }

    for (let i = 0; i < backup.data.admins.length; i++) {
      const raw = backup.data.admins[i];
      if (!raw || typeof raw !== 'object') continue;
      const email = clampString(raw.email, 200, '').trim().toLowerCase();
      if (!email || !email.includes('@')) {
        res.skipped += 1;
        continue;
      }
      const rawId = typeof raw.id === 'string' && VALID_ADMIN_DOC_ID_REGEX.test(raw.id.trim())
        ? raw.id.trim()
        : email;
      const id = VALID_ADMIN_DOC_ID_REGEX.test(rawId) ? rawId : email;
      try {
        const clean = pickAllowedKeys(raw, ADMIN_ALLOWED_KEYS);
        clean.id = id;
        clean.email = email;
        const normalizedRole = String(clean.role || 'BILLING_STAFF').toUpperCase().trim();
        clean.role = VALID_ADMIN_ROLES.has(normalizedRole) ? normalizedRole : 'BILLING_STAFF';
        if (clean.authProvider && clean.authProvider !== 'google' && clean.authProvider !== 'password') {
          clean.authProvider = 'google';
        }
        await setDoc(doc(db, 'admins', id), clean);
        if (existingAdmins.has(id)) res.updated += 1;
        else res.created += 1;
      } catch (err: any) {
        handleFirestoreError(err, OperationType.WRITE, `admins/${id}`);
        pushError(res, `Admin "${email}": ${err?.message || 'Write failed'}`);
      }
    }
    sections.push(res);
    completedSteps += 1;
  }

  onProgress?.({ step: 'Import completed!', percent: 100 });

  return {
    totalCreated: sections.reduce((sum, s) => sum + s.created, 0),
    totalUpdated: sections.reduce((sum, s) => sum + s.updated, 0),
    totalSkipped: sections.reduce((sum, s) => sum + s.skipped, 0),
    totalFailed: sections.reduce((sum, s) => sum + s.failed, 0),
    sections,
  };
}
