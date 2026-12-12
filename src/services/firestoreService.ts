import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  getDoc,
  onSnapshot,
  Unsubscribe,
  writeBatch,
  runTransaction,
  updateDoc,
  query,
  where,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import {
  Product,
  CartItem,
  WishlistItem,
  OrderDetails,
  CategoryItem,
  RazorpaySettings,
  DeliverySettings,
  HeroConfig,
  AdminUser,
  ProductReview,
  StoreContactSettings,
  StoreProfileSettings,
  WholesalerPurchaseRecord,
  PackagingItem,
  StorefrontSortOption,
  StorefrontSortSettings,
  WebsiteCustomizationSettings,
  WebsiteSectionVisibility,
  WebsiteTextSettings,
  ShopTheLookItem,
  WebsitePageContents,
} from '../types';
import { safeSetItem, safeGetItem } from '../utils/storage';
import {
  serializeCartItems,
  hydrateCartItem,
  saveCartToStorage,
  loadSavedCartFromStorage,
} from '../utils/cartStorage';
import { AUTHORITATIVE_DEFAULT_HERO } from '../constants/heroDefaults';
import {
  isMockOrFallbackProduct,
  filterAuthoritativeProducts,
} from '../constants/catalogDefaults';
import { DEFAULT_LOOKS } from '../constants/lookDefaults';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

let lastFirestoreErrorMessage: string | null = null;

export const getLastFirestoreError = (): string | null => lastFirestoreErrorMessage;
export const clearLastFirestoreError = (): void => {
  lastFirestoreErrorMessage = null;
};

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  debugContext?: Record<string, unknown>
): FirestoreErrorInfo {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const code = (error as any)?.code ? String((error as any).code) : '';
  const errInfo: FirestoreErrorInfo & { debugContext?: Record<string, unknown> } = {
    error: rawMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
    ...(debugContext ? { debugContext } : {}),
  };

  if (code.includes('permission-denied') || rawMessage.toLowerCase().includes('permission')) {
    lastFirestoreErrorMessage = !auth.currentUser || auth.currentUser.isAnonymous
      ? 'Admin sign-in expired or missing. Please sign in with your authorized Google account.'
      : `Permission denied by database security rules for ${auth.currentUser.email || 'current account'}. Ensure your account is authorized and active.`;
  } else if (code.includes('deadline-exceeded') || rawMessage.toLowerCase().includes('timed out')) {
    lastFirestoreErrorMessage = rawMessage || 'Database save timed out. Please check your internet connection or try smaller images.';
  } else if (rawMessage.toLowerCase().includes('exceeds') || rawMessage.toLowerCase().includes('1048576') || rawMessage.toLowerCase().includes('too large')) {
    lastFirestoreErrorMessage = 'Document size exceeds Firestore 1 MB limit. Try reducing uploaded image count or resolution.';
  } else {
    lastFirestoreErrorMessage = rawMessage || 'Database write failed.';
  }

  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export const isFirestoreQuotaOrOfflineError = (err: any): boolean => {
  if (!err) return false;
  const code = (err.code || '').toString().toLowerCase();
  const msg = (err.message || '').toString().toLowerCase();
  const name = (err.name || '').toString().toLowerCase();
  const str = String(err).toLowerCase();
  // Never treat permission-denied as quota exceeded
  if (code.includes('permission-denied') || msg.includes('missing or insufficient permissions')) {
    return false;
  }
  const isQuota = (
    code.includes('resource-exhausted') ||
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    name.includes('quota') ||
    msg.includes('quota') ||
    msg.includes('offline') ||
    msg.includes('billing') ||
    str.includes('quota') ||
    str.includes('resource-exhausted')
  );
  if (isQuota) {
    try {
      sessionStorage.setItem('ox_quota_exceeded', 'true');
    } catch (_) {}
  }
  return isQuota;
};

export const logFirestoreNotice = (context: string, err: any) => {
  if (isFirestoreQuotaOrOfflineError(err)) {
    console.warn(`[Firestore Cache/Offline] ${context}: operating in local fallback mode`, err?.message || err);
  } else {
    console.warn(`[Firestore Error] ${context}:`, err?.message || err);
  }
};

// Firestore Collection Names
const PRODUCTS_COLLECTION = 'products';
const CARTS_COLLECTION = 'carts';
const WISHLISTS_COLLECTION = 'wishlists';
const ORDERS_COLLECTION = 'orders';
const ORDER_TRACKING_COLLECTION = 'order_tracking';
const CATEGORIES_COLLECTION = 'categories';
const SETTINGS_COLLECTION = 'settings';
const HERO_COLLECTION = 'hero';
const ADMINS_COLLECTION = 'admins';
const REVIEWS_COLLECTION = 'reviews';
export const WHOLESALER_PURCHASES_COLLECTION = 'wholesaler_purchases';
const LOOKS_COLLECTION = 'looks';
const STORE_PROFILE_DOC = 'store_profile';
const PACKAGING_DOC = 'packaging_consumables';
const STOREFRONT_SORT_DOC = 'storefront_sort';

// Local storage cache keys for instant offline/initial rendering
const LS_PRODUCTS = 'ox_cache_products';
const LS_CATEGORIES = 'ox_cache_categories';
const LS_LOOKS = 'ox_cache_looks';
const LS_HERO = 'ox_cache_hero';
const LS_ORDERS = 'ox_cache_orders';
const LS_MY_OWN_ORDERS = 'ox_my_own_orders';
const LS_SETTINGS_RZP = 'ox_cache_settings_rzp';
const LS_SETTINGS_DELIVERY = 'ox_cache_settings_delivery';
const LS_SETTINGS_STORE = 'ox_cache_settings_store';
const LS_SETTINGS_SORT = 'ox_cache_settings_sort';
const LS_WHOLESALER_PURCHASES = 'ox_cache_wholesaler_purchases';
const LS_PACKAGING = 'ox_cache_packaging_consumables';
const LS_ADMINS = 'ox_cache_admins';
const LS_REVIEWS = 'ox_cache_reviews';

const MAX_FIRESTORE_DOC_BYTES = 1_030_000;
const FIRESTORE_WRITE_TIMEOUT_MS = 15_000;

async function withWriteTimeout<T>(promise: Promise<T>, operationLabel: string, timeoutMs = FIRESTORE_WRITE_TIMEOUT_MS): Promise<T> {
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => {
          const timeoutError = new Error(
            `${operationLabel} timed out after ${Math.round(timeoutMs / 1000)}s. Please check your connection or use smaller images and try again.`
          ) as Error & { code?: string };
          timeoutError.code = 'deadline-exceeded';
          reject(timeoutError);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutHandle !== undefined) {
      clearTimeout(timeoutHandle);
    }
  }
}

// Authoritative in-memory mirror of live Firestore products (preserves full base64 images stripped from localStorage)
let liveProductsMemory: Product[] = [];

const getUtf8ByteLength = (obj: unknown): number => {
  try {
    const str = typeof obj === 'string' ? obj : JSON.stringify(obj);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    return str.length * 2;
  } catch (_) {
    return 0;
  }
};

const sanitizeProductsForLocalStorage = (prods: Product[]): Product[] => {
  return prods.map((p) => {
    const imgs = Array.isArray(p.images) ? p.images : [];
    const compactImgs = imgs
      .map((img, idx) => {
        if (typeof img !== 'string') return '';
        if (img.startsWith('data:image') && (idx > 0 || img.length > 60_000)) {
          return '';
        }
        return img;
      })
      .filter(Boolean);
    return {
      ...p,
      images: compactImgs,
    };
  });
};

const cacheProductsSafely = (prods: Product[]): void => {
  try {
    const raw = JSON.stringify(prods);
    if (raw.length < 2_500_000 && safeSetItem(LS_PRODUCTS, raw)) {
      return;
    }
    const compact = sanitizeProductsForLocalStorage(prods);
    safeSetItem(LS_PRODUCTS, JSON.stringify(compact));
  } catch (_) {}
};

export const sanitizeOrderItemsForFirestore = (items: CartItem[]): CartItem[] => {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    const prod = item.product || ({} as Product);
    const rawImages = Array.isArray(prod.images) ? prod.images : [];
    const safeImages = rawImages
      .filter((img) => typeof img === 'string' && (!img.startsWith('data:image') || img.length <= 2048))
      .slice(0, 2);

    const unitPrice =
      typeof (item as any).price === 'number'
        ? (item as any).price
        : Number(prod.retailPriceINR ?? prod.priceUSD ?? 0);

    return {
      ...item,
      price: unitPrice,
      quantity: Math.max(1, Number(item.quantity) || 1),
      selectedSize: item.selectedSize || 'M',
      selectedColor: item.selectedColor || 'Default',
      product: {
        id: prod.id || '',
        name: prod.name || 'Item',
        subtitle: prod.subtitle || '',
        category: prod.category || 'TOPS',
        priceUSD: Number(prod.priceUSD ?? unitPrice) || 0,
        retailPriceINR: Number(prod.retailPriceINR ?? unitPrice) || 0,
        ...(prod.sku ? { sku: prod.sku } : {}),
        images: safeImages,
        description: '',
        details: [],
        sizes: Array.isArray(prod.sizes) ? prod.sizes : [],
        colors: Array.isArray(prod.colors) ? prod.colors.slice(0, 4) : [],
      } as unknown as Product,
    };
  });
};

const saveToMyOwnOrdersCache = (order: OrderDetails): void => {
  try {
    const raw = safeGetItem(LS_MY_OWN_ORDERS);
    const list: OrderDetails[] = raw ? JSON.parse(raw) : [];
    const idx = list.findIndex((o) => o.orderId === order.orderId);
    if (idx >= 0) {
      list[idx] = order;
    } else {
      list.unshift(order);
    }
    safeSetItem(LS_MY_OWN_ORDERS, JSON.stringify(list.slice(0, 30)));
  } catch (_) {}
};

const stripUndefinedDeep = <T>(input: T): T => {
  return JSON.parse(JSON.stringify(input, (_k, v) => (v === undefined ? undefined : v)));
};

/**
 * ==========================================
 * REAL-TIME PRODUCTS
 * ==========================================
 */

// ==========================================
// REAL-TIME IN-MEMORY BROADCASTERS & NON-DESTRUCTIVE MERGERS
// ==========================================
type ProductsListener = (products: Product[], meta?: { isLive: boolean }) => void;
type CategoriesListener = (categories: CategoryItem[]) => void;
type OrdersListener = (orders: OrderDetails[]) => void;
type LooksListener = (looks: ShopTheLookItem[]) => void;

const activeProductsListeners = new Set<ProductsListener>();
const activeCategoriesListeners = new Set<CategoriesListener>();
const activeOrdersListeners = new Set<OrdersListener>();
const activeLooksListeners = new Set<LooksListener>();

function notifyProductsListeners(products: Product[], isLive: boolean = true) {
  activeProductsListeners.forEach((fn) => {
    try {
      fn(products, { isLive });
    } catch (_) {}
  });
}

function notifyCategoriesListeners(categories: CategoryItem[]) {
  activeCategoriesListeners.forEach((fn) => {
    try {
      fn(categories);
    } catch (_) {}
  });
}

export function notifyLooksListeners(looks: ShopTheLookItem[]) {
  activeLooksListeners.forEach((fn) => {
    try {
      fn(looks);
    } catch (_) {}
  });
}

export function notifyOrdersListeners(orders: OrderDetails[]) {
  activeOrdersListeners.forEach((fn) => {
    try {
      fn(orders);
    } catch (_) {}
  });
}

/**
 * Non-destructive product merger: merges by id, never dropping products
 */
export const mergeProductLists = (existing: Product[], incoming: Product[]): Product[] => {
  const map = new Map<string, Product>();
  if (Array.isArray(existing)) {
    existing.forEach((p) => {
      if (p && p.id && !isMockOrFallbackProduct(p)) map.set(p.id, p);
    });
  }
  if (Array.isArray(incoming)) {
    incoming.forEach((p) => {
      if (p && p.id && p.name && !isMockOrFallbackProduct(p)) {
        const prev = map.get(p.id);
        map.set(p.id, prev ? { ...prev, ...p } : p);
      }
    });
  }
  return Array.from(map.values());
};

/**
 * Non-destructive category merger: preserves renamed categories, custom categories and former aliases
 */
export const mergeCategoryLists = (existing: CategoryItem[], incoming: CategoryItem[]): CategoryItem[] => {
  const map = new Map<string, CategoryItem>();
  if (Array.isArray(existing)) {
    existing.forEach((c) => {
      if (c && c.id) map.set(c.id, c);
    });
  }
  if (Array.isArray(incoming)) {
    incoming.forEach((c) => {
      if (c && c.id && c.name) {
        const prev = map.get(c.id);
        if (prev) {
          const formerNames = Array.from(new Set([...(prev.formerNames || []), ...(c.formerNames || [])]));
          const formerSlugs = Array.from(new Set([...(prev.formerSlugs || []), ...(c.formerSlugs || [])]));
          map.set(c.id, {
            ...prev,
            ...c,
            name: prev.name || c.name,
            formerNames,
            formerSlugs,
          });
        } else {
          map.set(c.id, c);
        }
      }
    });
  }
  return Array.from(map.values());
};

/**
 * ==========================================
 * REAL-TIME PRODUCTS
 * ==========================================
 */

/**
 * Fetch all products from authoritative Cloud Firestore with verified local cache fallback.
 * Strictly never falls back to mock items or outdated Unsplash placeholders.
 */
export const fetchProductsFromFirestore = async (): Promise<Product[]> => {
  const local = safeGetItem(LS_PRODUCTS);
  let localList: Product[] = [];
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) {
        localList = parsed.filter((p) => !isMockOrFallbackProduct(p));
      }
    } catch (_) {}
  }

  // Only read previously verified live Firestore products from cache if available
  // Never populate or merge with demo fallback products during live database synchronization.
  try {
    const querySnapshot = await getDocs(collection(db, PRODUCTS_COLLECTION));
    const fetchedProducts: Product[] = [];
    querySnapshot.forEach((docSnap) => {
      const rawData = docSnap.data() as Product;
      const resolvedId = rawData?.id || docSnap.id;
      if (rawData && resolvedId && rawData.name && !isMockOrFallbackProduct(rawData)) {
        fetchedProducts.push({
          ...rawData,
          id: resolvedId,
          isLiveInventory: true,
          dataSource: 'firestore_live' as const,
        });
      }
    });
    liveProductsMemory = fetchedProducts;
    cacheProductsSafely(fetchedProducts);
    return fetchedProducts;
  } catch (error) {
    logFirestoreNotice('fetchProductsFromFirestore', error);
    if (liveProductsMemory.length > 0) {
      return [...liveProductsMemory];
    }
    return localList.filter((p) => p && p.dataSource === 'firestore_live');
  }
};

export const getOrSeedProducts = fetchProductsFromFirestore;

/**
 * Lightweight single-product lookup by document ID for instant shared-link rendering.
 * Checks live in-memory products first (0 Firestore reads), then fetches the single doc.
 */
export const fetchProductByIdFromFirestore = async (
  productId: string
): Promise<{ product: Product | null; confirmedMissing: boolean }> => {
  const cleanId = (productId || '').trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanId)) {
    return { product: null, confirmedMissing: true };
  }

  const inMemory = liveProductsMemory.find(
    (p) => p && (p.id === cleanId || p.id.toLowerCase() === cleanId.toLowerCase())
  );
  if (inMemory) {
    return { product: inMemory, confirmedMissing: false };
  }

  try {
    const docSnap = await getDoc(doc(db, PRODUCTS_COLLECTION, cleanId));
    if (!docSnap.exists()) {
      return { product: null, confirmedMissing: true };
    }
    const rawData = docSnap.data() as Product;
    const resolvedId = rawData?.id || docSnap.id;
    if (!rawData || !rawData.name || isMockOrFallbackProduct(rawData)) {
      return { product: null, confirmedMissing: true };
    }
    return {
      product: {
        ...rawData,
        id: resolvedId,
        isLiveInventory: true,
        dataSource: 'firestore_live' as const,
      },
      confirmedMissing: false,
    };
  } catch (error) {
    logFirestoreNotice('fetchProductByIdFromFirestore', error);
    return { product: null, confirmedMissing: false };
  }
};

/**
 * Real-time listener for products with authoritative Firestore synchronization.
 * - Authoritatively streams live products from Cloud Firestore.
 * - Never emits demo data or fallback mock items while syncing with the database.
 */
export const subscribeToProducts = (
  onUpdate: (products: Product[], meta?: { isLive: boolean }) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  activeProductsListeners.add(onUpdate);

  // Prefer authoritative in-memory live products (with full images) before falling back to compact localStorage cache
  if (liveProductsMemory.length > 0) {
    onUpdate([...liveProductsMemory], { isLive: true });
  } else {
    const local = safeGetItem(LS_PRODUCTS);
    if (local) {
      try {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const liveOnly = parsed.filter(
            (p) => p && p.id && !isMockOrFallbackProduct(p) && p.dataSource === 'firestore_live'
          );
          const withImagesCount = liveOnly.filter(
            (p) => Array.isArray(p.images) && p.images.some((img: unknown) => typeof img === 'string' && img.trim().length > 0)
          ).length;
          if (liveOnly.length > 0 && withImagesCount >= Math.max(1, Math.floor(liveOnly.length * 0.8))) {
            onUpdate(liveOnly, { isLive: false });
          }
        }
      } catch (_) {}
    }
  }

  // Authoritative live Firestore listener
  const colRef = collection(db, PRODUCTS_COLLECTION);
  const unsubFirestore = onSnapshot(
    colRef,
    (snapshot) => {
      const prods: Product[] = [];
      snapshot.forEach((docSnap) => {
        const rawData = docSnap.data() as Product;
        const resolvedId = rawData?.id || docSnap.id;
        if (rawData && resolvedId && rawData.name && !isMockOrFallbackProduct(rawData)) {
          prods.push({
            ...rawData,
            id: resolvedId,
            isLiveInventory: true,
            dataSource: 'firestore_live' as const,
          });
        }
      });

      liveProductsMemory = prods;
      cacheProductsSafely(prods);
      notifyProductsListeners(prods);
      onUpdate(prods, { isLive: true });
    },
    (err) => {
      logFirestoreNotice('subscribeToProducts', err);
      if (onError) {
        onError(err);
      }
    }
  );

  return () => {
    activeProductsListeners.delete(onUpdate);
    unsubFirestore();
  };
};

const getBaseProductListForSync = (): Product[] => {
  if (liveProductsMemory.length > 0) {
    return [...liveProductsMemory];
  }
  const local = safeGetItem(LS_PRODUCTS);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed)) return parsed;
    } catch (_) {}
  }
  return [];
};

export interface ProductStockUpdatePayload {
  stockCount: number;
  sizeStock: Record<string, number>;
  sizes?: string[];
  lowStockThreshold?: number;
  initialStock?: number;
}

/**
 * Synchronize in-memory & cached product stock immediately after an atomic Firestore stock mutation
 */
export const syncLocalProductStockState = (
  productId: string,
  updates: Partial<ProductStockUpdatePayload> & { costPriceINR?: number; retailPriceINR?: number; sku?: string; barcode?: string }
): void => {
  try {
    const list = getBaseProductListForSync();
    const idx = list.findIndex((p) => p.id === productId);
    if (idx >= 0) {
      const existing = list[idx];
      const updatedProd: Product = {
        ...existing,
        ...(updates.stockCount !== undefined ? { stockCount: Math.max(0, Number(updates.stockCount) || 0) } : {}),
        ...(updates.sizeStock !== undefined ? { sizeStock: { ...updates.sizeStock } } : {}),
        ...(updates.sizes !== undefined ? { sizes: [...updates.sizes] } : {}),
        ...(updates.lowStockThreshold !== undefined ? { lowStockThreshold: Number(updates.lowStockThreshold) || 0 } : {}),
        ...(updates.initialStock !== undefined ? { initialStock: Number(updates.initialStock) || 0 } : {}),
        ...(updates.costPriceINR !== undefined ? { costPriceINR: updates.costPriceINR } : {}),
        ...(updates.retailPriceINR !== undefined
          ? { retailPriceINR: updates.retailPriceINR, priceUSD: updates.retailPriceINR }
          : {}),
        ...(updates.sku !== undefined ? { sku: updates.sku } : {}),
        ...(updates.barcode !== undefined ? { barcode: updates.barcode } : {}),
        isLiveInventory: true,
        dataSource: 'firestore_live',
      };
      list[idx] = updatedProd;
      if (liveProductsMemory.length > 0) {
        liveProductsMemory = list;
      }
      cacheProductsSafely(list);
      notifyProductsListeners(list);

      const currentCart = loadSavedCartFromStorage(list);
      let cartModified = false;
      const updatedCart = currentCart.map((item) => {
        if (item.product.id === productId) {
          cartModified = true;
          return {
            ...item,
            product: {
              ...item.product,
              ...updatedProd,
            },
          };
        }
        return item;
      });
      if (cartModified) {
        saveCartToStorage(updatedCart);
      }
    }
  } catch (_) {}
};

/**
 * Dedicated partial stock update — uses updateDoc to replace sizeStock & stockCount cleanly
 * without re-uploading large base64 product galleries or deep-merging stale size keys.
 */
export const updateProductStockInFirestore = async (
  productId: string,
  stockUpdate: ProductStockUpdatePayload
): Promise<boolean> => {
  clearLastFirestoreError();
  const cleanId = (productId || '').trim();
  if (!cleanId) {
    lastFirestoreErrorMessage = 'Product ID is required to update stock.';
    return false;
  }

  const cleanSizeStock: Record<string, number> = {};
  for (const [sz, qty] of Object.entries(stockUpdate.sizeStock || {})) {
    if (Object.keys(cleanSizeStock).length >= 40) break;
    const trimmedSize = String(sz).trim().slice(0, 32);
    if (trimmedSize) {
      const n = Number(qty);
      cleanSizeStock[trimmedSize] = Number.isFinite(n) ? Math.min(1000000, Math.max(0, Math.floor(n))) : 0;
    }
  }

  const rawTotal = Number(stockUpdate.stockCount);
  const cleanStockCount = Number.isFinite(rawTotal) ? Math.min(1000000, Math.max(0, Math.floor(rawTotal))) : 0;
  const cleanSizes = (Array.isArray(stockUpdate.sizes)
    ? stockUpdate.sizes.map((s) => String(s).trim()).filter(Boolean)
    : Object.keys(cleanSizeStock)
  ).slice(0, 30);

  const firestorePayload: Record<string, any> = {
    stockCount: cleanStockCount,
    sizeStock: cleanSizeStock,
    ...(cleanSizes.length > 0 ? { sizes: cleanSizes } : {}),
    ...(stockUpdate.lowStockThreshold !== undefined
      ? {
          lowStockThreshold: Math.min(
            100000,
            Math.max(0, Math.floor(Number(stockUpdate.lowStockThreshold) || 0))
          ),
        }
      : {}),
    ...(stockUpdate.initialStock !== undefined
      ? {
          initialStock: Math.min(
            1000000,
            Math.max(0, Math.floor(Number(stockUpdate.initialStock) || 0))
          ),
        }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  try {
    const productRef = doc(db, PRODUCTS_COLLECTION, cleanId);
    try {
      await withWriteTimeout(updateDoc(productRef, firestorePayload), 'Stock update');
    } catch (firstErr: any) {
      const firstCode = String(firstErr?.code || '').toLowerCase();
      const firstMsg = String(firstErr?.message || '').toLowerCase();
      const isPermErr = firstCode.includes('permission-denied') || firstMsg.includes('permission');
      if (isPermErr && auth.currentUser && !auth.currentUser.isAnonymous && auth.currentUser.email) {
        try {
          await auth.currentUser.getIdToken(true);
          await syncAdminUserUid(auth.currentUser.uid, auth.currentUser.email);
        } catch (_) {}
        await withWriteTimeout(updateDoc(productRef, firestorePayload), 'Stock update');
      } else {
        throw firstErr;
      }
    }
  } catch (err: any) {
    let debugContext: Record<string, unknown> | undefined;
    if (auth.currentUser?.email) {
      try {
        const cleanEmail = auth.currentUser.email.toLowerCase().trim();
        const [uSnap, eSnap] = await Promise.all([
          getDoc(doc(db, ADMINS_COLLECTION, auth.currentUser.uid)).catch((e) => ({ err: String(e?.code || e?.message || e) })),
          getDoc(doc(db, ADMINS_COLLECTION, cleanEmail)).catch((e) => ({ err: String(e?.code || e?.message || e) })),
        ]);
        const summarize = (s: any) =>
          s && 'err' in s ? s : s?.exists?.() ? { exists: true, role: s.data()?.role, active: s.data()?.active } : { exists: false };
        debugContext = { uidDoc: summarize(uSnap), emailDoc: summarize(eSnap), keys: Object.keys(firestorePayload) };
      } catch (_) {}
    }
    handleFirestoreError(err, OperationType.UPDATE, `${PRODUCTS_COLLECTION}/${cleanId}`, debugContext);
    return false;
  }

  syncLocalProductStockState(cleanId, {
    stockCount: cleanStockCount,
    sizeStock: cleanSizeStock,
    ...(cleanSizes.length > 0 ? { sizes: cleanSizes } : {}),
    ...(stockUpdate.lowStockThreshold !== undefined ? { lowStockThreshold: firestorePayload.lowStockThreshold } : {}),
    ...(stockUpdate.initialStock !== undefined ? { initialStock: firestorePayload.initialStock } : {}),
  });

  try {
    fetch('/api/catalog/products/stock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: cleanId,
        ...firestorePayload,
      }),
    }).catch(() => {});
  } catch (_) {}

  return true;
};

/**
 * Add or Update Product — awaits authoritative Firestore confirmation.
 * Preserves existing live images if local cache copy had stripped base64 photos,
 * and replaces sizeStock cleanly so removed size keys never linger.
 */
const ALLOWED_PRODUCT_WRITE_KEYS = new Set<string>([
  'id', 'name', 'subtitle', 'priceUSD', 'retailPriceINR', 'costPriceINR', 'price',
  'category', 'images', 'description', 'details', 'fabric', 'fit', 'sizes', 'colors',
  'isNewArrival', 'isBestSeller', 'isLimitedDrop', 'initialStock', 'stockCount',
  'lowStockThreshold', 'sizeStock', 'featured', 'sku', 'barcode', 'taxRate', 'hsnCode',
  'variants', 'subtitleOverride', 'active', 'visible', 'isLiveInventory', 'dataSource',
  'tags', 'createdAt', 'updatedAt',
]);

const sanitizeProductForFirestoreWrite = (product: Product): Product => {
  const cleaned = stripUndefinedDeep(product) as Record<string, any>;
  const payload: Record<string, any> = {};

  for (const [key, val] of Object.entries(cleaned)) {
    if (!ALLOWED_PRODUCT_WRITE_KEYS.has(key)) continue;
    payload[key] = val;
  }

  // Ensure required/bounded numeric fields are finite non-negative numbers
  const clampNumber = (val: any, max: number, fallback?: number) => {
    if (val === null || val === undefined || val === '') return fallback;
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(0, n));
  };

  payload.priceUSD = clampNumber(payload.priceUSD ?? payload.retailPriceINR ?? payload.price, 10000000, 0);
  if ('retailPriceINR' in payload) {
    const v = clampNumber(payload.retailPriceINR, 10000000);
    if (v === undefined) delete payload.retailPriceINR;
    else payload.retailPriceINR = v;
  }
  if ('costPriceINR' in payload) {
    const v = clampNumber(payload.costPriceINR, 10000000);
    if (v === undefined) delete payload.costPriceINR;
    else payload.costPriceINR = v;
  }
  if ('price' in payload) {
    const v = clampNumber(payload.price, 10000000);
    if (v === undefined) delete payload.price;
    else payload.price = v;
  }
  if ('stockCount' in payload) {
    const v = clampNumber(payload.stockCount, 1000000);
    if (v === undefined) delete payload.stockCount;
    else payload.stockCount = v;
  }
  if ('initialStock' in payload) {
    const v = clampNumber(payload.initialStock, 1000000);
    if (v === undefined) delete payload.initialStock;
    else payload.initialStock = v;
  }
  if ('lowStockThreshold' in payload) {
    const v = clampNumber(payload.lowStockThreshold, 100000);
    if (v === undefined) delete payload.lowStockThreshold;
    else payload.lowStockThreshold = v;
  }
  if ('taxRate' in payload) {
    const v = clampNumber(payload.taxRate, 100);
    if (v === undefined) delete payload.taxRate;
    else payload.taxRate = v;
  }

  if (typeof payload.name === 'string') {
    payload.name = payload.name.trim().slice(0, 200);
  }
  if (typeof payload.category === 'string') {
    payload.category = payload.category.trim().slice(0, 80);
  }
  if (typeof payload.subtitle === 'string') {
    payload.subtitle = payload.subtitle.slice(0, 500);
  }
  if (typeof payload.description === 'string') {
    payload.description = payload.description.slice(0, 20000);
  }
  if (typeof payload.sku === 'string') {
    payload.sku = payload.sku.trim().slice(0, 80);
  }
  if (typeof payload.barcode === 'string') {
    payload.barcode = payload.barcode.trim().slice(0, 80);
  }
  if (typeof payload.fabric === 'string') {
    payload.fabric = payload.fabric.trim().slice(0, 200);
  }
  if (typeof payload.fit === 'string') {
    payload.fit = payload.fit.trim().slice(0, 100);
  }
  if (typeof payload.hsnCode === 'string') {
    payload.hsnCode = payload.hsnCode.trim().slice(0, 32);
  }
  if (typeof payload.dataSource === 'string') {
    payload.dataSource = payload.dataSource.slice(0, 64);
  }
  if (Array.isArray(payload.images)) {
    payload.images = payload.images.filter((img: any) => typeof img === 'string' && img.length > 0).slice(0, 20);
  }
  if (Array.isArray(payload.details)) {
    payload.details = payload.details.slice(0, 50);
  }
  if (Array.isArray(payload.sizes)) {
    payload.sizes = payload.sizes.map((s: any) => String(s).trim()).filter(Boolean).slice(0, 30);
  }
  if (Array.isArray(payload.colors)) {
    payload.colors = payload.colors.slice(0, 30);
  }
  if (Array.isArray(payload.variants)) {
    payload.variants = payload.variants.slice(0, 50);
  }
  if (Array.isArray(payload.tags)) {
    payload.tags = payload.tags.slice(0, 30);
  }
  if (payload.sizeStock && typeof payload.sizeStock === 'object' && !Array.isArray(payload.sizeStock)) {
    const cleanMap: Record<string, number> = {};
    for (const [sz, qty] of Object.entries(payload.sizeStock)) {
      if (Object.keys(cleanMap).length >= 40) break;
      const trimmed = String(sz).trim().slice(0, 32);
      if (!trimmed) continue;
      const n = Number(qty);
      cleanMap[trimmed] = Number.isFinite(n) ? Math.min(1000000, Math.max(0, Math.floor(n))) : 0;
    }
    payload.sizeStock = cleanMap;
  }

  return payload as Product;
};

export const saveProductToFirestore = async (
  product: Product,
  options?: { isNew?: boolean }
): Promise<boolean> => {
  clearLastFirestoreError();
  const cleanProduct: Product = sanitizeProductForFirestoreWrite(product);
  if (!cleanProduct.id) {
    lastFirestoreErrorMessage = 'Product ID is required.';
    return false;
  }

  // Restore full images if cleanProduct came from a compact localStorage snapshot with stripped images
  if (!Array.isArray(cleanProduct.images) || cleanProduct.images.length === 0) {
    const inMem = liveProductsMemory.find((p) => p.id === cleanProduct.id);
    if (inMem && Array.isArray(inMem.images) && inMem.images.length > 0) {
      cleanProduct.images = [...inMem.images];
    } else if (!options?.isNew) {
      try {
        const existingSnap = await getDoc(doc(db, PRODUCTS_COLLECTION, cleanProduct.id));
        if (existingSnap.exists()) {
          const existingData = existingSnap.data() as Product;
          if (Array.isArray(existingData.images) && existingData.images.length > 0) {
            cleanProduct.images = existingData.images;
          }
        }
      } catch (_) {}
    }
  }

  const byteSize = getUtf8ByteLength(cleanProduct);
  if (byteSize > MAX_FIRESTORE_DOC_BYTES) {
    lastFirestoreErrorMessage = `Product document size (${Math.round(byteSize / 1024)} KB) exceeds Firestore's 1 MB limit. Please remove or compress extra photos.`;
    console.error('[Firestore Size Guard]', lastFirestoreErrorMessage);
    return false;
  }

  // Commit to Firestore: use setDoc directly only when explicitly creating a new product; otherwise prefer updateDoc with not-found fallback
  const nowIso = new Date().toISOString();
  const shouldCreateDirectly = Boolean(options?.isNew);

  const commitProductWrite = async () => {
    const productRef = doc(db, PRODUCTS_COLLECTION, cleanProduct.id);
    if (shouldCreateDirectly) {
      await withWriteTimeout(
        setDoc(productRef, {
          ...cleanProduct,
          sizeStock: cleanProduct.sizeStock || {},
          createdAt: (cleanProduct as any).createdAt || nowIso,
          updatedAt: nowIso,
        }),
        'Save product'
      );
    } else {
      try {
        // Avoid re-uploading large unchanged base64 image arrays on metadata/price/stock edits
        const updatePayload: Record<string, any> = {
          ...cleanProduct,
          sizeStock: cleanProduct.sizeStock || {},
          updatedAt: nowIso,
        };
        const existingMem = liveProductsMemory.find((p) => p.id === cleanProduct.id);
        if (
          existingMem &&
          Array.isArray(existingMem.images) &&
          Array.isArray(cleanProduct.images) &&
          existingMem.images.length > 0 &&
          existingMem.images.length === cleanProduct.images.length &&
          existingMem.images.every((img, idx) => img === cleanProduct.images[idx])
        ) {
          delete updatePayload.images;
        }
        await withWriteTimeout(
          updateDoc(productRef, updatePayload),
          'Update product'
        );
      } catch (updateErr: any) {
        const errCode = String(updateErr?.code || '').toLowerCase();
        const errMsg = String(updateErr?.message || '').toLowerCase();
        if (errCode.includes('not-found') || errMsg.includes('no document to update')) {
          await withWriteTimeout(
            setDoc(productRef, {
              ...cleanProduct,
              sizeStock: cleanProduct.sizeStock || {},
              createdAt: (cleanProduct as any).createdAt || nowIso,
              updatedAt: nowIso,
            }),
            'Save product'
          );
        } else {
          throw updateErr;
        }
      }
    }
  };

  try {
    try {
      await commitProductWrite();
    } catch (firstErr: any) {
      const firstCode = String(firstErr?.code || '').toLowerCase();
      const firstMsg = String(firstErr?.message || '').toLowerCase();
      const isPermErr = firstCode.includes('permission-denied') || firstMsg.includes('permission');
      if (isPermErr && auth.currentUser && !auth.currentUser.isAnonymous && auth.currentUser.email) {
        // Refresh auth token and ensure UID/email admin doc is synced before retrying once
        try {
          await auth.currentUser.getIdToken(true);
          await syncAdminUserUid(auth.currentUser.uid, auth.currentUser.email);
        } catch (_) {}
        await commitProductWrite();
      } else {
        throw firstErr;
      }
    }
  } catch (err) {
    let debugContext: Record<string, unknown> | undefined;
    if (auth.currentUser?.email) {
      try {
        const cleanEmail = auth.currentUser.email.toLowerCase().trim();
        const [uSnap, eSnap] = await Promise.all([
          getDoc(doc(db, ADMINS_COLLECTION, auth.currentUser.uid)).catch((e) => ({ err: String(e?.code || e?.message || e) })),
          getDoc(doc(db, ADMINS_COLLECTION, cleanEmail)).catch((e) => ({ err: String(e?.code || e?.message || e) })),
        ]);
        const summarize = (s: any) =>
          s && 'err' in s ? s : s?.exists?.() ? { exists: true, role: s.data()?.role, active: s.data()?.active } : { exists: false };
        debugContext = { uidDoc: summarize(uSnap), emailDoc: summarize(eSnap), isNew: shouldCreateDirectly, keys: Object.keys(cleanProduct) };
      } catch (_) {}
    }
    handleFirestoreError(err, OperationType.WRITE, `${PRODUCTS_COLLECTION}/${cleanProduct.id}`, debugContext);
    return false;
  }

  // Update in-memory store, local cache & listeners only after Firestore persisted
  try {
    const list = getBaseProductListForSync();
    const idx = list.findIndex((p) => p.id === cleanProduct.id);
    const enriched: Product = {
      ...cleanProduct,
      isLiveInventory: true,
      dataSource: 'firestore_live',
    };
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...enriched, sizeStock: cleanProduct.sizeStock || {} };
    } else {
      list.push(enriched);
    }
    liveProductsMemory = list;
    cacheProductsSafely(list);
    notifyProductsListeners(list);

    const currentCart = loadSavedCartFromStorage(list);
    let cartModified = false;
    const updatedCart = currentCart.map((item) => {
      if (item.product.id === cleanProduct.id) {
        cartModified = true;
        return {
          ...item,
          product: {
            ...item.product,
            ...enriched,
            retailPriceINR: cleanProduct.retailPriceINR ?? cleanProduct.priceUSD,
            priceUSD: cleanProduct.priceUSD ?? cleanProduct.retailPriceINR,
          },
        };
      }
      return item;
    });
    if (cartModified) {
      saveCartToStorage(updatedCart);
    }
  } catch (_) {}

  // Mirror to server memory cache asynchronously
  try {
    fetch('/api/catalog/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanProduct),
    }).catch(() => {});
  } catch (_) {}

  return true;
};

/**
 * Batch update multiple products in Firestore and sync cache on success
 */
export const batchUpdateProductsInFirestore = async (updatedProducts: Product[]): Promise<boolean> => {
  clearLastFirestoreError();
  if (!Array.isArray(updatedProducts) || updatedProducts.length === 0) return true;

  const cleanList = updatedProducts.map((p) => {
    const copy = sanitizeProductForFirestoreWrite(p);
    if (!Array.isArray(copy.images) || copy.images.length === 0) {
      const inMem = liveProductsMemory.find((m) => m.id === copy.id);
      if (inMem && Array.isArray(inMem.images) && inMem.images.length > 0) {
        copy.images = [...inMem.images];
      }
    }
    return copy;
  });
  for (const p of cleanList) {
    if (getUtf8ByteLength(p) > MAX_FIRESTORE_DOC_BYTES) {
      lastFirestoreErrorMessage = `Product "${p.name || p.id}" exceeds Firestore's 1 MB size limit.`;
      return false;
    }
  }

  const commitBatch = async () => {
    await Promise.all(
      cleanList.map((p) => {
        const pRef = doc(db, PRODUCTS_COLLECTION, p.id);
        return updateDoc(pRef, { ...p, updatedAt: new Date().toISOString() }).catch((err: any) => {
          const code = String(err?.code || '').toLowerCase();
          if (code.includes('not-found')) {
            return setDoc(pRef, { ...p, updatedAt: new Date().toISOString() });
          }
          throw err;
        });
      })
    );
  };

  try {
    try {
      await commitBatch();
    } catch (firstErr: any) {
      const firstCode = String(firstErr?.code || '').toLowerCase();
      const firstMsg = String(firstErr?.message || '').toLowerCase();
      const isPermErr = firstCode.includes('permission-denied') || firstMsg.includes('permission');
      if (isPermErr && auth.currentUser && !auth.currentUser.isAnonymous && auth.currentUser.email) {
        try {
          await auth.currentUser.getIdToken(true);
          await syncAdminUserUid(auth.currentUser.uid, auth.currentUser.email);
        } catch (_) {}
        await commitBatch();
      } else {
        throw firstErr;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, PRODUCTS_COLLECTION);
    return false;
  }

  try {
    let list = getBaseProductListForSync();
    list = mergeProductLists(list, cleanList);
    liveProductsMemory = list;
    cacheProductsSafely(list);
    notifyProductsListeners(list);
  } catch (_) {}

  fetch('/api/catalog/products/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ products: cleanList }),
  }).catch(() => {});

  return true;
};

/**
 * Delete Product from live Firestore and update local cache only on success
 */
export const deleteProductFromFirestore = async (productId: string): Promise<boolean> => {
  clearLastFirestoreError();
  try {
    const productRef = doc(db, PRODUCTS_COLLECTION, productId);
    await deleteDoc(productRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${PRODUCTS_COLLECTION}/${productId}`);
    return false;
  }

  try {
    const local = safeGetItem(LS_PRODUCTS);
    if (local) {
      const list: Product[] = JSON.parse(local);
      const updated = list.filter((p) => p.id !== productId);
      cacheProductsSafely(updated);
      notifyProductsListeners(updated);
    }
  } catch (_) {}

  try {
    fetch(`/api/catalog/products/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  } catch (_) {}

  return true;
};

/**
 * ==========================================
 * REAL-TIME CATEGORIES
 * ==========================================
 */

/**
 * Fetch all categories with multi-tier persistence
 */
export const fetchCategoriesFromFirestore = async (): Promise<CategoryItem[]> => {
  try {
    const querySnapshot = await getDocs(collection(db, CATEGORIES_COLLECTION));
    const fetchedCategories: CategoryItem[] = [];
    querySnapshot.forEach((docSnap) => {
      const data = docSnap.data() as CategoryItem;
      if (data && data.id && data.name) {
        fetchedCategories.push(data);
      }
    });
    safeSetItem(LS_CATEGORIES, JSON.stringify(fetchedCategories));
    return fetchedCategories;
  } catch (error) {
    logFirestoreNotice('fetchCategoriesFromFirestore', error);
    const local = safeGetItem(LS_CATEGORIES);
    if (local) {
      try {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed)) return parsed;
      } catch (_) {}
    }
    return [];
  }
};

/**
 * Real-time listener for categories with authoritative Firestore synchronization.
 */
export const subscribeToCategories = (
  onUpdate: (categories: CategoryItem[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  activeCategoriesListeners.add(onUpdate);

  // If live categories exist in local cache, provide them
  const local = safeGetItem(LS_CATEGORIES);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) {
        onUpdate(parsed);
      }
    } catch (_) {}
  }

  // Authoritative live Firestore listener
  const colRef = collection(db, CATEGORIES_COLLECTION);
  const unsubFirestore = onSnapshot(
    colRef,
    (snapshot) => {
      const cats: CategoryItem[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as CategoryItem;
        if (data && data.id && data.name) {
          cats.push(data);
        }
      });

      safeSetItem(LS_CATEGORIES, JSON.stringify(cats));
      notifyCategoriesListeners(cats);
      onUpdate(cats);
    },
    (err) => {
      logFirestoreNotice('subscribeToCategories', err);
      if (onError) onError(err);
    }
  );

  return () => {
    activeCategoriesListeners.delete(onUpdate);
    unsubFirestore();
  };
};

/**
 * Add or update category with optimistic caching, former alias preservation, and product migration
 */
export const saveCategoryToFirestore = async (category: CategoryItem): Promise<boolean> => {
  clearLastFirestoreError();
  const catId = category.id && category.id.trim().length > 0
    ? category.id.trim()
    : `cat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const singleLineName = (category.name || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();

  const cleanCat: CategoryItem = {
    id: catId,
    name: singleLineName,
    slug: (category.slug || singleLineName).replace(/\s+/g, '_'),
    image: (category.image || '').trim(),
    ...(category.description ? { description: category.description.trim() } : {}),
    ...(category.defaultSubtitle ? { defaultSubtitle: category.defaultSubtitle.trim() } : {}),
    formerNames: category.formerNames || [],
    formerSlugs: category.formerSlugs || [],
  };

  if (getUtf8ByteLength(cleanCat) > MAX_FIRESTORE_DOC_BYTES) {
    lastFirestoreErrorMessage = 'Category image or data exceeds 950 KB Firestore limit.';
    return false;
  }

  const localCats = safeGetItem(LS_CATEGORIES);
  let catList: CategoryItem[] = localCats ? JSON.parse(localCats) : [];
  const idx = catList.findIndex((c) => c.id === cleanCat.id);
  if (idx >= 0) {
    const oldCat = catList[idx];
    if (oldCat.name && oldCat.name !== cleanCat.name && !cleanCat.formerNames?.includes(oldCat.name)) {
      cleanCat.formerNames = [...(cleanCat.formerNames || []), oldCat.name];
    }
    if (oldCat.slug && oldCat.slug !== cleanCat.slug && !cleanCat.formerSlugs?.includes(oldCat.slug)) {
      cleanCat.formerSlugs = [...(cleanCat.formerSlugs || []), oldCat.slug];
    }
  }

  // Commit to Firestore first
  try {
    const catRef = doc(db, CATEGORIES_COLLECTION, cleanCat.id);
    await setDoc(catRef, cleanCat, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${CATEGORIES_COLLECTION}/${cleanCat.id}`);
    return false;
  }

  if (idx >= 0) {
    catList[idx] = cleanCat;
  } else {
    catList.push(cleanCat);
  }
  safeSetItem(LS_CATEGORIES, JSON.stringify(catList));
  notifyCategoriesListeners(catList);

  try {
    fetch('/api/catalog/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanCat),
    }).catch(() => {});
  } catch (_) {}

  return true;
};

/**
 * Delete category from live Firestore and update local cache
 */
export const deleteCategoryFromFirestore = async (categoryId: string): Promise<boolean> => {
  clearLastFirestoreError();
  try {
    const catRef = doc(db, CATEGORIES_COLLECTION, categoryId);
    await deleteDoc(catRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${CATEGORIES_COLLECTION}/${categoryId}`);
    return false;
  }

  try {
    const local = safeGetItem(LS_CATEGORIES);
    if (local) {
      const list: CategoryItem[] = JSON.parse(local);
      const updated = list.filter((c) => c.id !== categoryId);
      safeSetItem(LS_CATEGORIES, JSON.stringify(updated));
      notifyCategoriesListeners(updated);
    }
  } catch (_) {}

  try {
    fetch(`/api/catalog/categories/${encodeURIComponent(categoryId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  } catch (_) {}

  return true;
};

/**
 * Bulk update ONLY the description field for all products matching a category
 */
export const bulkUpdateProductDescriptionsForCategory = async (
  category: CategoryItem,
  newDescription: string
): Promise<{ success: boolean; count: number; error?: string }> => {
  try {
    const catSlug = (category.slug || '').trim().toUpperCase();
    const catName = (category.name || '').trim().toUpperCase();
    const catId = (category.id || '').trim();
    const formerSlugs = (category.formerSlugs || []).map((s) => s.trim().toUpperCase());
    const formerNames = (category.formerNames || []).map((n) => n.trim().toUpperCase());

    // 1. Get products from local cache or server
    let list: Product[] = [];
    const local = safeGetItem(LS_PRODUCTS);
    if (local) {
      try {
        list = JSON.parse(local);
      } catch (_) {}
    }
    if (list.length === 0) {
      list = await fetchProductsFromFirestore();
    }

    const matchingIds: string[] = [];
    const updatedList = list.map((p) => {
      const pCat = (p.category || '').toString().trim().toUpperCase();
      const pCatNormalized = pCat.replace(/\s+/g, '_');
      const catSlugNormalized = catSlug.replace(/\s+/g, '_');
      const catNameNormalized = catName.replace(/\s+/g, '_');

      const isMatch =
        pCat === catSlug ||
        pCat === catName ||
        pCatNormalized === catSlugNormalized ||
        pCatNormalized === catNameNormalized ||
        p.category === catId ||
        formerSlugs.includes(pCat) ||
        formerNames.includes(pCat);

      if (isMatch) {
        matchingIds.push(p.id);
        return { ...p, description: newDescription };
      }
      return p;
    });

    if (matchingIds.length === 0) {
      return { success: true, count: 0 };
    }

    // Commit Firestore batch authoritatively
    const batch = writeBatch(db);
    matchingIds.forEach((id) => {
      const docRef = doc(db, PRODUCTS_COLLECTION, id);
      batch.update(docRef, { description: newDescription });
    });
    await batch.commit();

    cacheProductsSafely(updatedList);
    notifyProductsListeners(updatedList);

    fetch('/api/catalog/products/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products: updatedList.filter((p) => matchingIds.includes(p.id)) }),
    }).catch(() => {});

    return { success: true, count: matchingIds.length };
  } catch (err: any) {
    const info = handleFirestoreError(err, OperationType.UPDATE, PRODUCTS_COLLECTION);
    return { success: false, count: 0, error: lastFirestoreErrorMessage || info.error || 'Failed to bulk update products' };
  }
};

/**
 * Bulk update subtitle for products matching a category
 */
export const bulkUpdateProductSubtitlesForCategory = async (
  category: CategoryItem,
  newSubtitle: string,
  overwriteOverrides: boolean = false
): Promise<{ success: boolean; count: number; error?: string }> => {
  clearLastFirestoreError();
  try {
    const catSlug = (category.slug || '').trim().toUpperCase();
    const catName = (category.name || '').trim().toUpperCase();
    const catId = (category.id || '').trim();
    const formerSlugs = (category.formerSlugs || []).map((s) => s.trim().toUpperCase());
    const formerNames = (category.formerNames || []).map((n) => n.trim().toUpperCase());

    let list: Product[] = [];
    const local = safeGetItem(LS_PRODUCTS);
    if (local) {
      try {
        list = JSON.parse(local);
      } catch (_) {}
    }
    if (list.length === 0) {
      list = await fetchProductsFromFirestore();
    }

    const matchingIds: string[] = [];
    const updatedList = list.map((p) => {
      const pCat = (p.category || '').toString().trim().toUpperCase();
      const pCatNormalized = pCat.replace(/\s+/g, '_');
      const catSlugNormalized = catSlug.replace(/\s+/g, '_');
      const catNameNormalized = catName.replace(/\s+/g, '_');

      const isMatch =
        pCat === catSlug ||
        pCat === catName ||
        pCatNormalized === catSlugNormalized ||
        pCatNormalized === catNameNormalized ||
        p.category === catId ||
        formerSlugs.includes(pCat) ||
        formerNames.includes(pCat);

      if (isMatch) {
        if (!overwriteOverrides && p.subtitleOverride === true) {
          return p;
        }
        matchingIds.push(p.id);
        return { ...p, subtitle: newSubtitle, subtitleOverride: false };
      }
      return p;
    });

    if (matchingIds.length === 0) {
      return { success: true, count: 0 };
    }

    const batch = writeBatch(db);
    matchingIds.forEach((id) => {
      const docRef = doc(db, PRODUCTS_COLLECTION, id);
      batch.update(docRef, { subtitle: newSubtitle, subtitleOverride: false });
    });
    await batch.commit();

    cacheProductsSafely(updatedList);
    notifyProductsListeners(updatedList);

    fetch('/api/catalog/products/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products: updatedList.filter((p) => matchingIds.includes(p.id)) }),
    }).catch(() => {});

    return { success: true, count: matchingIds.length };
  } catch (err: any) {
    const info = handleFirestoreError(err, OperationType.UPDATE, PRODUCTS_COLLECTION);
    return { success: false, count: 0, error: lastFirestoreErrorMessage || info.error || 'Failed to bulk update products' };
  }
};

/**
 * ==========================================
 * REAL-TIME CARTS & WISHLISTS
 * ==========================================
 */

export const syncCartToFirestore = async (userId: string, items: CartItem[]) => {
  // Use local browser storage as the authoritative cart database
  saveCartToStorage(items, userId);
};

export const subscribeToCart = (userId: string, onUpdate: (items: CartItem[]) => void): Unsubscribe => {
  // Use local browser storage as the authoritative cart database
  const localItems = loadSavedCartFromStorage(undefined, userId);
  if (localItems.length > 0) {
    onUpdate(localItems);
  }
  return () => {};
};

export const syncWishlistToFirestore = async (userId: string, items: WishlistItem[]) => {
  if (!userId) return;
  safeSetItem(`ox_wishlist_${userId}`, JSON.stringify(items));

  try {
    const wishlistRef = doc(db, WISHLISTS_COLLECTION, userId);
    await setDoc(
      wishlistRef,
      {
        userId,
        items,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    logFirestoreNotice('syncWishlistToFirestore', err);
  }
};

export const subscribeToWishlist = (userId: string, onUpdate: (items: WishlistItem[]) => void): Unsubscribe => {
  if (!userId) return () => {};

  const local = safeGetItem(`ox_wishlist_${userId}`) || safeGetItem(`dessaint_wishlist_${userId}`);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) {
        onUpdate(parsed);
      }
    } catch (_) {}
  }

  const wishlistRef = doc(db, WISHLISTS_COLLECTION, userId);
  return onSnapshot(
    wishlistRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && Array.isArray(data.items)) {
          safeSetItem(`ox_wishlist_${userId}`, JSON.stringify(data.items));
          onUpdate(data.items as WishlistItem[]);
        }
      }
    },
    (err) => {
      logFirestoreNotice('subscribeToWishlist', err);
      const fallback = safeGetItem(`ox_wishlist_${userId}`) || safeGetItem(`dessaint_wishlist_${userId}`);
      if (fallback) {
        try {
          const parsed = JSON.parse(fallback);
          if (Array.isArray(parsed)) onUpdate(parsed);
        } catch (_) {}
      }
    }
  );
};

/**
 * ==========================================
 * REAL-TIME ORDERS
 * ==========================================
 */

export const cacheOrderLocally = (finalOrder: OrderDetails): void => {
  saveToMyOwnOrdersCache(finalOrder);
  try {
    const local = safeGetItem(LS_ORDERS);
    const existing: OrderDetails[] = local ? JSON.parse(local) : [];
    const idx = existing.findIndex((o) => o.orderId === finalOrder.orderId);
    if (idx >= 0) {
      existing[idx] = finalOrder;
    } else {
      existing.unshift(finalOrder);
    }
    existing.sort((a, b) => new Date(b.createdAt || b.date || 0).getTime() - new Date(a.createdAt || a.date || 0).getTime());
    safeSetItem(LS_ORDERS, JSON.stringify(existing.slice(0, 100)));
    notifyOrdersListeners(existing);
  } catch (_) {}
};

const ALLOWED_ORDER_CREATE_KEYS = [
  'orderId', 'userId', 'customerName', 'email', 'phone', 'shippingAddress',
  'city', 'state', 'postalCode', 'country', 'paymentMethod', 'items',
  'subtotal', 'shipping', 'total', 'currency', 'date', 'status', 'createdAt',
  'discountINR', 'comboDiscountINR', 'promoCode', 'trackingId', 'trackingUrl',
] as const;

export const saveOrderToFirestore = async (orderData: OrderDetails, userId?: string): Promise<boolean> => {
  clearLastFirestoreError();
  const compactItems = sanitizeOrderItemsForFirestore(orderData.items || []).slice(0, 50);
  const resolvedUid = userId || auth.currentUser?.uid || 'guest';

  const normalizedOrderId = String(orderData.orderId || `OX-${Date.now()}`).replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  const candidate: Record<string, any> = {
    orderId: normalizedOrderId,
    userId: String(resolvedUid).slice(0, 128),
    customerName: String(orderData.customerName || 'Customer').trim().slice(0, 120) || 'Customer',
    email: String(orderData.email || '').trim().slice(0, 200),
    phone: String(orderData.phone || '').trim().slice(0, 40),
    shippingAddress: String(orderData.shippingAddress || '').trim().slice(0, 500),
    city: String(orderData.city || '').trim().slice(0, 100),
    state: String(orderData.state || 'Maharashtra').trim().slice(0, 100),
    postalCode: String(orderData.postalCode || '').trim().slice(0, 32),
    country: String(orderData.country || 'India').trim().slice(0, 100),
    paymentMethod: String(orderData.paymentMethod || 'Razorpay').trim().slice(0, 120),
    items: compactItems,
    subtotal: Math.max(0, Number(orderData.subtotal) || 0),
    shipping: Math.max(0, Number(orderData.shipping) || 0),
    total: Math.max(0, Number(orderData.total) || 0),
    currency: String(orderData.currency || 'INR').slice(0, 10),
    date: String(orderData.date || '').slice(0, 64),
    status: 'RECEIVED',
    createdAt: String(orderData.createdAt || new Date().toISOString()).slice(0, 64),
    discountINR: Math.max(0, Number(orderData.discountINR) || 0),
    comboDiscountINR: Math.max(0, Number(orderData.comboDiscountINR) || 0),
    promoCode: orderData.promoCode ? String(orderData.promoCode).trim().slice(0, 64) : null,
    ...(orderData.trackingId ? { trackingId: String(orderData.trackingId).slice(0, 120) } : {}),
    ...(orderData.trackingUrl ? { trackingUrl: String(orderData.trackingUrl).slice(0, 500) } : {}),
  };

  const rawOrder: Record<string, any> = {};
  ALLOWED_ORDER_CREATE_KEYS.forEach((key) => {
    if (candidate[key] !== undefined) {
      rawOrder[key] = candidate[key];
    }
  });

  // Deeply sanitize object so no nested undefined properties reach Firestore
  const sanitized = JSON.parse(
    JSON.stringify(rawOrder, (_key, value) => (value === undefined ? null : value))
  );
  const finalOrder = sanitized as OrderDetails;

  const trackingSummary = {
    orderId: finalOrder.orderId,
    status: finalOrder.status || 'RECEIVED',
    trackingId: finalOrder.trackingId || null,
    trackingUrl: finalOrder.trackingUrl || null,
    date: finalOrder.date || '',
    createdAt: finalOrder.createdAt || new Date().toISOString(),
    total: Number(finalOrder.total) || 0,
    currency: finalOrder.currency || 'INR',
    itemCount: compactItems.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0),
    itemNames: compactItems.map((i) => String(i.product?.name || 'Item').slice(0, 80)).slice(0, 20),
    phoneLast4: (finalOrder.phone || '').replace(/\D/g, '').slice(-4),
    city: String(finalOrder.city || '').slice(0, 100),
  };

  let savedToFirestore = false;

  // Check non-PII public tracking summary first so we never execute forbidden updates on already-recorded orders
  try {
    const existingTracking = await getDoc(doc(db, ORDER_TRACKING_COLLECTION, finalOrder.orderId));
    if (existingTracking.exists()) {
      cacheOrderLocally(finalOrder);
      return true;
    }
  } catch (_) {}

  // 1. Atomically validate inventory, write order, and mirror non-PII tracking summary
  try {
    const orderRef = doc(db, ORDERS_COLLECTION, finalOrder.orderId);
    const trackingRef = doc(db, ORDER_TRACKING_COLLECTION, finalOrder.orderId);

    await runTransaction(db, async (transaction) => {
      const existingOrder = await transaction.get(orderRef);
      if (existingOrder.exists()) {
        return;
      }

      const uniqueProductIds = [...new Set((finalOrder.items || []).map((i) => i.product?.id).filter(Boolean))];
      const productMap = new Map<string, Product>();

      for (const pid of uniqueProductIds) {
        const pSnap = await transaction.get(doc(db, PRODUCTS_COLLECTION, pid));
        if (pSnap.exists()) {
          productMap.set(pid, pSnap.data() as Product);
        }
      }

      const pendingUpdates = new Map<
        string,
        { newTotalStock: number; updatedSizeStock: Record<string, number> }
      >();

      for (const item of (finalOrder.items || [])) {
        const prodId = item.product?.id;
        if (!prodId) continue;
        const currentProd = productMap.get(prodId);
        if (!currentProd) continue;

        const qtySold = Math.max(1, Number(item.quantity) || 1);
        const currentTotal = pendingUpdates.has(prodId)
          ? pendingUpdates.get(prodId)!.newTotalStock
          : typeof currentProd.stockCount === 'number'
          ? currentProd.stockCount
          : 25;

        const currentSizeStockMap = pendingUpdates.has(prodId)
          ? pendingUpdates.get(prodId)!.updatedSizeStock
          : { ...(currentProd.sizeStock || {}) };

        if (item.selectedSize) {
          const sizeQty = currentSizeStockMap[item.selectedSize] !== undefined
            ? currentSizeStockMap[item.selectedSize]
            : currentTotal;
          currentSizeStockMap[item.selectedSize] = Math.max(0, sizeQty - qtySold);
        }

        const newTotal = Math.max(0, currentTotal - qtySold);
        pendingUpdates.set(prodId, { newTotalStock: newTotal, updatedSizeStock: currentSizeStockMap });
      }

      for (const [prodId, updates] of pendingUpdates.entries()) {
        const prodRef = doc(db, PRODUCTS_COLLECTION, prodId);
        transaction.update(prodRef, {
          stockCount: updates.newTotalStock,
          ...(Object.keys(updates.updatedSizeStock).length > 0 ? { sizeStock: updates.updatedSizeStock } : {}),
        });
      }

      transaction.set(orderRef, finalOrder);
      transaction.set(trackingRef, trackingSummary);
    });

    savedToFirestore = true;
    console.info(`[Firestore] Order ${finalOrder.orderId} committed atomically to orders collection.`);
  } catch (txErr) {
    console.warn('[Firestore Notice] saveOrderToFirestore transaction fallback:', txErr);

    // Guaranteed fallback: Write order doc cleanly without letting stock update block order recording
    try {
      const orderRef = doc(db, ORDERS_COLLECTION, finalOrder.orderId);
      await setDoc(orderRef, finalOrder);
      savedToFirestore = true;

      try {
        await setDoc(doc(db, ORDER_TRACKING_COLLECTION, finalOrder.orderId), trackingSummary);
      } catch (_) {}

      // Best-effort stock deduction
      for (const item of (finalOrder.items || [])) {
        try {
          const prodId = item.product?.id;
          if (!prodId) continue;
          const pRef = doc(db, PRODUCTS_COLLECTION, prodId);
          const pSnap = await getDoc(pRef);
          if (pSnap.exists()) {
            const pData = pSnap.data() as Product;
            const qtySold = Math.max(1, Number(item.quantity) || 1);
            const currentTotal = typeof pData.stockCount === 'number' ? pData.stockCount : 25;
            const newTotal = Math.max(0, currentTotal - qtySold);
            const sizeMap = { ...(pData.sizeStock || {}) };
            if (item.selectedSize) {
              const currentSizeVal = sizeMap[item.selectedSize] !== undefined ? sizeMap[item.selectedSize] : currentTotal;
              sizeMap[item.selectedSize] = Math.max(0, currentSizeVal - qtySold);
            }
            await updateDoc(pRef, {
              stockCount: newTotal,
              sizeStock: sizeMap,
            });
          }
        } catch (_) {}
      }
    } catch (directErr) {
      handleFirestoreError(directErr, OperationType.CREATE, `${ORDERS_COLLECTION}/${finalOrder.orderId}`);
    }
  }

  // 2. If direct client Firestore failed (e.g. strict auth / network proxy), confirm via server endpoint
  let savedToServer = false;
  if (!savedToFirestore) {
    try {
      const serverRes = await fetch('/api/payment/record-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalOrder),
      });
      if (serverRes.ok) {
        const json = await serverRes.json();
        savedToServer = Boolean(json && json.success);
      }
    } catch (_) {}
  }

  if (!savedToFirestore && !savedToServer) {
    return false;
  }

  // 3. Only cache locally and notify listeners once order is confirmed persisted
  cacheOrderLocally(finalOrder);

  return true;
};

export const subscribeToOrders = (
  onUpdate: (orders: OrderDetails[]) => void,
  onError?: (err: any) => void
): Unsubscribe => {
  activeOrdersListeners.add(onUpdate);

  const local = safeGetItem(LS_ORDERS);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) {
        onUpdate(parsed);
      }
    } catch (_) {}
  }

  const colRef = collection(db, ORDERS_COLLECTION);
  const unsubFirestore = onSnapshot(
    colRef,
    (snapshot) => {
      const ordersList: OrderDetails[] = [];
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as OrderDetails;
        if (raw && raw.orderId) {
          ordersList.push({
            ...raw,
            status: (String(raw.status || 'RECEIVED').toUpperCase() as OrderDetails['status']),
          });
        }
      });
      ordersList.sort((a, b) => new Date(b.createdAt || b.date || 0).getTime() - new Date(a.createdAt || a.date || 0).getTime());
      const compactOrdersForCache = ordersList.slice(0, 150).map((o) => ({
        ...o,
        items: sanitizeOrderItemsForFirestore(o.items || []),
      }));
      safeSetItem(LS_ORDERS, JSON.stringify(compactOrdersForCache));
      notifyOrdersListeners(ordersList);
      onUpdate(ordersList);
    },
    (err) => {
      logFirestoreNotice('subscribeToOrders', err);
      if (onError) {
        onError(err);
      }
    }
  );

  return () => {
    activeOrdersListeners.delete(onUpdate);
    unsubFirestore();
  };
};

export const updateOrderStatusInFirestore = async (
  orderId: string,
  status: OrderDetails['status'],
  extraFields?: { trackingId?: string; trackingUrl?: string; [key: string]: any }
): Promise<boolean> => {
  clearLastFirestoreError();
  try {
    const orderRef = doc(db, ORDERS_COLLECTION, orderId);
    const trackingRef = doc(db, ORDER_TRACKING_COLLECTION, orderId);
    const updatePayload: Record<string, any> = { status };
    const trackingUpdate: Record<string, any> = { status };
    if (extraFields) {
      Object.entries(extraFields).forEach(([k, v]) => {
        if (v !== undefined) {
          updatePayload[k] = v;
          if (k === 'trackingId' || k === 'trackingUrl') {
            trackingUpdate[k] = v;
          }
        }
      });
    }
    await setDoc(orderRef, updatePayload, { merge: true });
    await setDoc(trackingRef, trackingUpdate, { merge: true }).catch(() => {});

    const local = safeGetItem(LS_ORDERS);
    if (local) {
      const list: OrderDetails[] = JSON.parse(local);
      const found = list.find((o) => o.orderId === orderId);
      if (found) {
        found.status = status;
        if (extraFields) {
          Object.assign(found, extraFields);
        }
        safeSetItem(LS_ORDERS, JSON.stringify(list));
      }
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${ORDERS_COLLECTION}/${orderId}`);
    return false;
  }
};

export const fetchCustomerOrdersByPhone = async (mobileQuery: string): Promise<OrderDetails[]> => {
  const cleanInput = (mobileQuery || '').trim();
  if (!cleanInput) return [];

  const queryDigits = cleanInput.replace(/\D/g, '').slice(-10);
  const cleanQuery = cleanInput.toLowerCase().replace(/#/g, '').trim();
  const normalizedOrderId = cleanInput.replace(/^#/, '').trim().toUpperCase();

  const mergedById = new Map<string, OrderDetails>();
  const matchesQuery = (order: OrderDetails | null | undefined): boolean => {
    if (!order) return false;
    const orderPhone = (order.phone || '').replace(/\D/g, '').slice(-10);
    if (
      queryDigits.length >= 7 &&
      orderPhone.length >= 7 &&
      (orderPhone === queryDigits || orderPhone.endsWith(queryDigits) || queryDigits.endsWith(orderPhone))
    ) {
      return true;
    }
    const orderIdClean = (order.orderId || '').toLowerCase().replace(/#/g, '').trim();
    return Boolean(orderIdClean && cleanQuery && (orderIdClean === cleanQuery || orderIdClean.includes(cleanQuery)));
  };

  // 1. Query backend API first (returns Admin SDK / in-memory server orders directly by phone or Order ID)
  try {
    const res = await fetch(`/api/customer/orders?mobile=${encodeURIComponent(cleanInput)}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.orders)) {
        data.orders.forEach((ord: OrderDetails) => {
          if (ord?.orderId) mergedById.set(ord.orderId, ord);
        });
      }
    }
  } catch (backendErr) {
    console.info('[Customer Orders] Backend lookup notice:', backendErr);
  }

  // 2. If signed-in customer, query only their own orders (userId == auth.uid) — never full collection scan
  const uid = auth.currentUser?.uid;
  if (uid && !auth.currentUser?.isAnonymous) {
    try {
      const q = query(collection(db, ORDERS_COLLECTION), where('userId', '==', uid));
      const snap = await getDocs(q);
      snap.forEach((d) => {
        const ord = d.data() as OrderDetails;
        if (ord?.orderId && matchesQuery(ord) && !mergedById.has(ord.orderId)) {
          mergedById.set(ord.orderId, ord);
        }
      });
    } catch (_) {}
  }

  // 3. Exact Order ID non-PII tracking document lookup (order_tracking/{orderId})
  if (mergedById.size === 0 && (normalizedOrderId.startsWith('OX-') || normalizedOrderId.startsWith('SNT-'))) {
    try {
      const trackSnap = await getDoc(doc(db, ORDER_TRACKING_COLLECTION, normalizedOrderId));
      if (trackSnap.exists()) {
        const t = trackSnap.data() as any;
        const oid = t.orderId || normalizedOrderId;
        mergedById.set(oid, {
          orderId: oid,
          customerName: 'Valued Client',
          email: '',
          phone: t.phoneLast4 ? `••••••${t.phoneLast4}` : '',
          shippingAddress: '',
          city: t.city || 'India',
          postalCode: '',
          country: 'India',
          items: (t.itemNames || []).map((name: string, idx: number) => ({
            product: { id: `track-${idx}`, name, priceUSD: 0, retailPriceINR: 0, images: [], category: 'TOPS' } as any,
            selectedSize: 'Standard',
            selectedColor: 'Default',
            quantity: 1,
            price: 0,
          })),
          subtotal: t.total || 0,
          shipping: 0,
          total: t.total || 0,
          currency: t.currency || 'INR',
          date: t.date || '',
          createdAt: t.createdAt || '',
          status: t.status || 'RECEIVED',
          trackingId: t.trackingId || undefined,
          trackingUrl: t.trackingUrl || undefined,
        } as OrderDetails);
      }
    } catch (_) {}
  }

  // 4. Local device order history cache (orders placed earlier on this device)
  const cachedOwn = safeGetItem(LS_MY_OWN_ORDERS) || safeGetItem(LS_ORDERS);
  if (cachedOwn) {
    try {
      const allOrders: OrderDetails[] = JSON.parse(cachedOwn);
      if (Array.isArray(allOrders)) {
        allOrders.forEach((ord) => {
          if (ord?.orderId && matchesQuery(ord) && !mergedById.has(ord.orderId)) {
            mergedById.set(ord.orderId, ord);
          }
        });
      }
    } catch (_) {}
  }

  const results = Array.from(mergedById.values());
  results.sort((a, b) => new Date(b.createdAt || b.date || 0).getTime() - new Date(a.createdAt || a.date || 0).getTime());
  return results;
};

/**
 * ==========================================
 * REAL-TIME SETTINGS & HERO
 * ==========================================
 */

const RAZORPAY_DOC = 'razorpay';
export const DEFAULT_RAZORPAY_KEY_ID = 'rzp_live_TuXOVIqGfAFzrT';
const DEFAULT_RAZORPAY: RazorpaySettings = {
  keyId: DEFAULT_RAZORPAY_KEY_ID,
  keySecret: '',
  isEnabled: true,
  testMode: false,
};

export const subscribeToRazorpaySettings = (onUpdate: (settings: RazorpaySettings) => void): Unsubscribe => {
  const local = safeGetItem(LS_SETTINGS_RZP);
  if (local) {
    try {
      onUpdate(JSON.parse(local));
    } catch (_) {
      onUpdate(DEFAULT_RAZORPAY);
    }
  } else {
    onUpdate(DEFAULT_RAZORPAY);
  }

  const razorpayRef = doc(db, SETTINGS_COLLECTION, RAZORPAY_DOC);
  return onSnapshot(
    razorpayRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as RazorpaySettings;
        const key = (data.keyId && data.keyId.trim()) || DEFAULT_RAZORPAY_KEY_ID;
        const res: RazorpaySettings = {
          keyId: key,
          keySecret: data.keySecret || '',
          isEnabled: data.isEnabled !== undefined ? data.isEnabled : true,
          testMode: false,
        };
        safeSetItem(LS_SETTINGS_RZP, JSON.stringify(res));
        onUpdate(res);
      }
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToRazorpaySettings:', err);
    }
  );
};

export const getRazorpaySettingsFromFirestore = async (): Promise<RazorpaySettings> => {
  const local = safeGetItem(LS_SETTINGS_RZP);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (parsed && typeof parsed === 'object') {
        const key = (parsed.keyId && parsed.keyId.trim()) || DEFAULT_RAZORPAY_KEY_ID;
        return {
          keyId: key,
          keySecret: parsed.keySecret || '',
          isEnabled: parsed.isEnabled !== undefined ? parsed.isEnabled : true,
          testMode: false,
        };
      }
    } catch (_) {}
  }
  try {
    const docSnap = await getDoc(doc(db, SETTINGS_COLLECTION, RAZORPAY_DOC));
    if (docSnap.exists()) {
      const data = docSnap.data() as RazorpaySettings;
      const key = (data.keyId && data.keyId.trim()) || DEFAULT_RAZORPAY_KEY_ID;
      const res: RazorpaySettings = {
        keyId: key,
        keySecret: data.keySecret || '',
        isEnabled: data.isEnabled !== undefined ? data.isEnabled : true,
        testMode: false,
      };
      safeSetItem(LS_SETTINGS_RZP, JSON.stringify(res));
      return res;
    }
  } catch (err) {
    console.info('[Firestore Notice] getRazorpaySettingsFromFirestore:', err);
  }
  return DEFAULT_RAZORPAY;
};

export const saveRazorpaySettingsToFirestore = async (settings: RazorpaySettings): Promise<boolean> => {
  try {
    const payload: Partial<RazorpaySettings> = {
      keyId: (settings.keyId || '').trim(),
      isEnabled: settings.isEnabled ?? true,
      testMode: false,
    };
    if (settings.keySecret !== undefined) {
      payload.keySecret = settings.keySecret.trim();
    }
    await setDoc(doc(db, SETTINGS_COLLECTION, RAZORPAY_DOC), payload, { merge: true });
    safeSetItem(LS_SETTINGS_RZP, JSON.stringify(payload));
    return true;
  } catch (err) {
    console.info('[Firestore Notice] saveRazorpaySettingsToFirestore:', err);
    return false;
  }
};

const DELIVERY_DOC = 'delivery';
const DEFAULT_DELIVERY: DeliverySettings = {
  flatFeeINR: 250,
  freeDeliveryThresholdINR: 5000,
  expressDeliveryFeeINR: 500,
  estimatedDaysStandard: '3 - 5 Business Days',
  estimatedDaysExpress: '1 - 2 Business Days',
  enableFreeShipping: true,
};

export const subscribeToDeliverySettings = (onUpdate: (settings: DeliverySettings) => void): Unsubscribe => {
  const local = safeGetItem(LS_SETTINGS_DELIVERY);
  if (local) {
    try {
      onUpdate(JSON.parse(local));
    } catch (_) {
      onUpdate(DEFAULT_DELIVERY);
    }
  } else {
    onUpdate(DEFAULT_DELIVERY);
  }

  const deliveryRef = doc(db, SETTINGS_COLLECTION, DELIVERY_DOC);
  return onSnapshot(
    deliveryRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as DeliverySettings;
        safeSetItem(LS_SETTINGS_DELIVERY, JSON.stringify(data));
        onUpdate(data);
      }
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToDeliverySettings:', err);
    }
  );
};

export const getDeliverySettingsFromFirestore = async (): Promise<DeliverySettings> => {
  const local = safeGetItem(LS_SETTINGS_DELIVERY);
  if (local) {
    try {
      return JSON.parse(local);
    } catch (_) {}
  }
  try {
    const docSnap = await getDoc(doc(db, SETTINGS_COLLECTION, DELIVERY_DOC));
    if (docSnap.exists()) {
      const data = docSnap.data() as DeliverySettings;
      safeSetItem(LS_SETTINGS_DELIVERY, JSON.stringify(data));
      return data;
    }
  } catch (err) {
    console.info('[Firestore Notice] getDeliverySettingsFromFirestore:', err);
  }
  return DEFAULT_DELIVERY;
};

export const saveDeliverySettingsToFirestore = async (settings: DeliverySettings): Promise<boolean> => {
  clearLastFirestoreError();
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, DELIVERY_DOC), settings, { merge: true });
    safeSetItem(LS_SETTINGS_DELIVERY, JSON.stringify(settings));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${DELIVERY_DOC}`);
    return false;
  }
};

const CONTACT_DOC = 'contact';
const LS_SETTINGS_CONTACT = 'ox_cache_settings_contact';
export const DEFAULT_CONTACT: StoreContactSettings = {
  email: 'CONTACT@OXSTUDIO.COM',
  whatsappNumber: '+91 63838 80014',
  whatsappUrl: 'https://wa.me/916383880014',
  instagramUrl: 'https://instagram.com/',
  brandName: 'Outfit Xpert',
};

export const subscribeToContactSettings = (onUpdate: (settings: StoreContactSettings) => void): Unsubscribe => {
  const local = safeGetItem(LS_SETTINGS_CONTACT);
  if (local) {
    try {
      onUpdate(JSON.parse(local));
    } catch (_) {
      onUpdate(DEFAULT_CONTACT);
    }
  } else {
    onUpdate(DEFAULT_CONTACT);
  }

  const contactRef = doc(db, SETTINGS_COLLECTION, CONTACT_DOC);
  return onSnapshot(
    contactRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as StoreContactSettings;
        safeSetItem(LS_SETTINGS_CONTACT, JSON.stringify(data));
        onUpdate(data);
      }
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToContactSettings:', err);
    }
  );
};

export const getContactSettingsFromFirestore = async (): Promise<StoreContactSettings> => {
  const local = safeGetItem(LS_SETTINGS_CONTACT);
  if (local) {
    try {
      return JSON.parse(local);
    } catch (_) {}
  }
  try {
    const docSnap = await getDoc(doc(db, SETTINGS_COLLECTION, CONTACT_DOC));
    if (docSnap.exists()) {
      const data = docSnap.data() as StoreContactSettings;
      safeSetItem(LS_SETTINGS_CONTACT, JSON.stringify(data));
      return data;
    }
  } catch (err) {
    console.info('[Firestore Notice] getContactSettingsFromFirestore:', err);
  }
  return DEFAULT_CONTACT;
};

export const saveContactSettingsToFirestore = async (settings: StoreContactSettings): Promise<boolean> => {
  clearLastFirestoreError();
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, CONTACT_DOC), settings, { merge: true });
    safeSetItem(LS_SETTINGS_CONTACT, JSON.stringify(settings));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${CONTACT_DOC}`);
    return false;
  }
};

/**
 * ==========================================
 * STORE PROFILE & BILLING / RECEIPT SETTINGS
 * ==========================================
 */
export const DEFAULT_STORE_PROFILE: StoreProfileSettings = {
  storeName: 'OX ATELIER',
  tagline: 'High Fashion & Luxury Editorial Apparel',
  address: '14B Fashion Avenue, Indiranagar, Bengaluru, Karnataka - 560038',
  phone: '+91 63838 80014',
  email: 'CONTACT@OXSTUDIO.COM',
  gstin: '29AABCU9603R1ZM',
  receiptHeader: 'TAX INVOICE / CASH MEMO',
  receiptFooter: 'Size exchanges welcomed within 7 days with original garment tags intact. Follow @outfitxpert',
  defaultTaxRate: 5,
  receiptPaperWidth: '80mm',
  customReceiptWidthMM: 80,
  enabledPaymentMethods: {
    cash: true,
    upi: true,
    card: true,
  },
  returnExchangePolicy: 'Exchanges permitted within 7 days of purchase upon presentation of original receipt and attached tags. Garments must be unwashed and unworn.',
};

export const subscribeToStoreProfile = (onUpdate: (profile: StoreProfileSettings) => void): Unsubscribe => {
  const local = safeGetItem(LS_SETTINGS_STORE);
  if (local) {
    try {
      onUpdate(JSON.parse(local));
    } catch (_) {
      onUpdate(DEFAULT_STORE_PROFILE);
    }
  } else {
    onUpdate(DEFAULT_STORE_PROFILE);
  }

  const profileRef = doc(db, SETTINGS_COLLECTION, STORE_PROFILE_DOC);
  return onSnapshot(
    profileRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as StoreProfileSettings;
        safeSetItem(LS_SETTINGS_STORE, JSON.stringify(data));
        onUpdate(data);
      }
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToStoreProfile:', err);
    }
  );
};

export const getStoreProfileFromFirestore = async (): Promise<StoreProfileSettings> => {
  const local = safeGetItem(LS_SETTINGS_STORE);
  if (local) {
    try {
      return JSON.parse(local);
    } catch (_) {}
  }
  try {
    const docSnap = await getDoc(doc(db, SETTINGS_COLLECTION, STORE_PROFILE_DOC));
    if (docSnap.exists()) {
      const data = docSnap.data() as StoreProfileSettings;
      safeSetItem(LS_SETTINGS_STORE, JSON.stringify(data));
      return data;
    }
  } catch (err) {
    console.info('[Firestore Notice] getStoreProfileFromFirestore:', err);
  }
  return DEFAULT_STORE_PROFILE;
};

export const saveStoreProfileToFirestore = async (profile: StoreProfileSettings): Promise<boolean> => {
  clearLastFirestoreError();
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, STORE_PROFILE_DOC), {
      ...profile,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
    safeSetItem(LS_SETTINGS_STORE, JSON.stringify(profile));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${STORE_PROFILE_DOC}`);
    return false;
  }
};

/**
 * ==========================================
 * WHOLESALER PURCHASES & INWARD RECORDS
 * ==========================================
 */
export const subscribeToWholesalerPurchases = (onUpdate: (purchases: WholesalerPurchaseRecord[]) => void): Unsubscribe => {
  const local = safeGetItem(LS_WHOLESALER_PURCHASES);
  if (local) {
    try {
      onUpdate(JSON.parse(local));
    } catch (_) {}
  }

  const colRef = collection(db, WHOLESALER_PURCHASES_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const list: WholesalerPurchaseRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as WholesalerPurchaseRecord);
      });
      list.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
      safeSetItem(LS_WHOLESALER_PURCHASES, JSON.stringify(list));
      onUpdate(list);
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToWholesalerPurchases:', err);
    }
  );
};

export const saveWholesalerPurchaseRecord = async (record: WholesalerPurchaseRecord): Promise<boolean> => {
  clearLastFirestoreError();
  try {
    const ref = doc(db, WHOLESALER_PURCHASES_COLLECTION, record.id);
    await setDoc(ref, record, { merge: true });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${WHOLESALER_PURCHASES_COLLECTION}/${record.id}`);
    return false;
  }
};

/**
 * ==========================================
 * PACKAGING CONSUMABLES / BAGS / COVERS
 * ==========================================
 */
export const DEFAULT_PACKAGING_ITEMS: PackagingItem[] = [
  {
    id: 'pack_shopping_bag',
    name: 'OX Signature Shopping Bag',
    costPerPieceINR: 12,
    active: true,
    category: 'BAG',
    notes: 'Premium matte carry bag with embossed foil branding',
  },
  {
    id: 'pack_garment_cover',
    name: 'OX Suiting / Garment Cover',
    costPerPieceINR: 25,
    active: true,
    category: 'COVER',
    notes: 'Breathable non-woven zip cover for tailored garments',
  },
  {
    id: 'pack_apparel_box',
    name: 'OX Luxury Apparel Box',
    costPerPieceINR: 40,
    active: true,
    category: 'BOX',
    notes: 'Rigid magnetic gift box for bespoke knitwear and shirts',
  },
];

export const subscribeToPackagingItems = (onUpdate: (items: PackagingItem[]) => void): Unsubscribe => {
  const local = safeGetItem(LS_PACKAGING);
  if (local) {
    try {
      onUpdate(JSON.parse(local));
    } catch (_) {
      onUpdate(DEFAULT_PACKAGING_ITEMS);
    }
  } else {
    onUpdate(DEFAULT_PACKAGING_ITEMS);
  }

  const docRef = doc(db, SETTINGS_COLLECTION, PACKAGING_DOC);
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const items = Array.isArray(data.items) ? (data.items as PackagingItem[]) : DEFAULT_PACKAGING_ITEMS;
        safeSetItem(LS_PACKAGING, JSON.stringify(items));
        onUpdate(items);
      } else if (auth.currentUser && !auth.currentUser.isAnonymous) {
        savePackagingItemsToFirestore(DEFAULT_PACKAGING_ITEMS).catch(() => {});
      }
    },
    (err) => {
      console.warn('[Firestore] subscribeToPackagingItems fallback:', err);
    }
  );
};

export const getPackagingItemsFromFirestore = async (): Promise<PackagingItem[]> => {
  const local = safeGetItem(LS_PACKAGING);
  if (local) {
    try {
      return JSON.parse(local);
    } catch (_) {}
  }
  try {
    const docSnap = await getDoc(doc(db, SETTINGS_COLLECTION, PACKAGING_DOC));
    if (docSnap.exists()) {
      const data = docSnap.data();
      if (Array.isArray(data.items)) {
        safeSetItem(LS_PACKAGING, JSON.stringify(data.items));
        return data.items as PackagingItem[];
      }
    }
  } catch (err) {
    console.info('[Firestore Notice] getPackagingItemsFromFirestore:', err);
  }
  return DEFAULT_PACKAGING_ITEMS;
};

export const savePackagingItemsToFirestore = async (items: PackagingItem[]): Promise<boolean> => {
  clearLastFirestoreError();
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, PACKAGING_DOC), {
      items,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
    safeSetItem(LS_PACKAGING, JSON.stringify(items));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${PACKAGING_DOC}`);
    return false;
  }
};

const HERO_DOC = 'main_hero';
export const DEFAULT_HERO: HeroConfig = AUTHORITATIVE_DEFAULT_HERO;

export const subscribeToHeroConfig = (onUpdate: (hero: HeroConfig) => void): Unsubscribe => {
  const local = safeGetItem(LS_HERO);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      // Prevent stale outdated wallpaper from overriding the authoritative configuration
      if (parsed && parsed.imageUrl && !parsed.imageUrl.includes('photo-1509631179647')) {
        onUpdate(parsed);
      } else {
        onUpdate(DEFAULT_HERO);
      }
    } catch (_) {
      onUpdate(DEFAULT_HERO);
    }
  } else {
    onUpdate(DEFAULT_HERO);
  }

  const heroRef = doc(db, HERO_COLLECTION, HERO_DOC);
  return onSnapshot(
    heroRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as HeroConfig;
        safeSetItem(LS_HERO, JSON.stringify(data));
        onUpdate(data);
      }
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToHeroConfig:', err);
    }
  );
};

export const saveHeroConfigToFirestore = async (heroConfig: HeroConfig): Promise<boolean> => {
  clearLastFirestoreError();
  if (getUtf8ByteLength(heroConfig) > MAX_FIRESTORE_DOC_BYTES) {
    lastFirestoreErrorMessage = 'Hero configuration / image exceeds 950 KB Firestore limit.';
    return false;
  }
  try {
    await setDoc(doc(db, HERO_COLLECTION, HERO_DOC), heroConfig, { merge: true });
    safeSetItem(LS_HERO, JSON.stringify(heroConfig));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${HERO_COLLECTION}/${HERO_DOC}`);
    return false;
  }
};

/**
 * ==========================================
 * REAL-TIME ADMIN ACCOUNTS MANAGEMENT
 * ==========================================
 */

export const subscribeToAdminUsers = (onUpdate: (admins: AdminUser[]) => void): Unsubscribe => {
  const local = safeGetItem(LS_ADMINS);
  if (local) {
    try {
      onUpdate(JSON.parse(local));
    } catch (_) {}
  }

  const adminsCol = collection(db, ADMINS_COLLECTION);
  return onSnapshot(
    adminsCol,
    (snapshot) => {
      const list: AdminUser[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as AdminUser;
        if (data && data.email) {
          list.push({ ...data, id: docSnap.id });
        }
      });
      safeSetItem(LS_ADMINS, JSON.stringify(list));
      onUpdate(list);
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToAdminUsers:', err);
    }
  );
};

const ALLOWED_ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'STORE_MANAGER',
  'MANAGER',
  'BILLING_STAFF',
  'CASHIER',
  'EDITOR',
]);

const normalizeAdminRole = (rawRole: unknown): AdminUser['role'] => {
  const upper = String(rawRole || '').toUpperCase().trim();
  if (upper === 'SUPER ADMIN' || upper === 'OWNER') return 'SUPER_ADMIN';
  if (ALLOWED_ADMIN_ROLES.has(upper)) return upper as AdminUser['role'];
  return 'MANAGER';
};

const buildCleanAdminDoc = (admin: Partial<AdminUser>, targetId: string, cleanEmail: string): AdminUser => {
  const docObj: AdminUser = {
    id: targetId.trim().slice(0, 128),
    email: cleanEmail.slice(0, 200),
    name: String(admin.name || cleanEmail.split('@')[0] || 'Admin').trim().slice(0, 120),
    role: normalizeAdminRole(admin.role),
    authProvider: admin.authProvider === 'password' ? 'password' : 'google',
    active: admin.active !== false,
    lastLogin: typeof admin.lastLogin === 'string' && admin.lastLogin.length <= 64
      ? admin.lastLogin
      : new Date().toISOString(),
    note: typeof admin.note === 'string' ? admin.note.slice(0, 500) : '',
  };
  if (typeof admin.createdAt === 'string' && admin.createdAt.length > 0 && admin.createdAt.length <= 64) {
    docObj.createdAt = admin.createdAt;
  }
  return docObj;
};

export const saveAdminUserToFirestore = async (admin: AdminUser): Promise<boolean> => {
  try {
    const cleanEmail = (admin.email || '').toLowerCase().trim();
    const targetId = (admin.id || cleanEmail).trim();
    if (!targetId || !cleanEmail) return false;

    // 1. Save sanitized record at primary doc ID (no stale legacy fields)
    const primaryPayload = buildCleanAdminDoc(admin, targetId, cleanEmail);
    await setDoc(doc(db, ADMINS_COLLECTION, targetId), primaryPayload);

    // 2. Also ensure document exists at email key for instantaneous Firestore Rules evaluation
    if (cleanEmail && targetId !== cleanEmail) {
      try {
        const emailPayload = buildCleanAdminDoc(admin, cleanEmail, cleanEmail);
        await setDoc(doc(db, ADMINS_COLLECTION, cleanEmail), emailPayload);
      } catch (mirrorErr) {
        console.info('[Firestore Notice] saveAdminUserToFirestore email mirror:', mirrorErr);
      }
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${ADMINS_COLLECTION}/${admin.id || admin.email}`);
    return false;
  }
};

export const syncAdminUserUid = async (uid: string, email: string): Promise<void> => {
  if (!uid || !email) return;
  const cleanEmail = email.toLowerCase().trim();
  try {
    let existingRole: string | null = null;
    let existingName: string = cleanEmail.split('@')[0];
    let existingNote: string = '';
    let existingCreatedAt: string | undefined;

    const [uidSnap, emailSnap] = await Promise.all([
      getDoc(doc(db, ADMINS_COLLECTION, uid)).catch(() => null),
      getDoc(doc(db, ADMINS_COLLECTION, cleanEmail)).catch(() => null),
    ]);

    const uidData = uidSnap?.exists() ? uidSnap.data() : null;
    const emailData = emailSnap?.exists() ? emailSnap.data() : null;

    if (emailData) {
      existingRole = emailData.role || uidData?.role || null;
      existingName = emailData.name || uidData?.name || existingName;
      existingNote = emailData.note || uidData?.note || '';
      existingCreatedAt = emailData.createdAt || uidData?.createdAt;
    } else if (uidData) {
      existingRole = uidData.role || null;
      existingName = uidData.name || existingName;
      existingNote = uidData.note || '';
      existingCreatedAt = uidData.createdAt;
    } else {
      const snap = await getDocs(collection(db, ADMINS_COLLECTION));
      const match = snap.docs.find((d) => (d.data().email || '').toLowerCase().trim() === cleanEmail);
      if (match) {
        const d = match.data();
        existingRole = d.role;
        existingName = d.name || existingName;
        existingNote = d.note || '';
        existingCreatedAt = d.createdAt;
      }
    }

    if (!existingRole && cleanEmail === 'afzalafu76@gmail.com') {
      existingRole = 'SUPER_ADMIN';
    }

    if (existingRole) {
      const normalizedRole = normalizeAdminRole(existingRole);
      const uidAlreadySynced =
        Boolean(uidData) &&
        uidData?.id === uid &&
        uidData?.active === true &&
        String(uidData?.role || '').toUpperCase().trim() === normalizedRole &&
        String(uidData?.email || '').toLowerCase().trim() === cleanEmail;
      const emailAlreadySynced =
        Boolean(emailData) &&
        emailData?.id === cleanEmail &&
        emailData?.active === true &&
        String(emailData?.role || '').toUpperCase().trim() === normalizedRole &&
        String(emailData?.email || '').toLowerCase().trim() === cleanEmail;

      if (uidAlreadySynced && emailAlreadySynced) {
        return;
      }

      const baseAdmin: Partial<AdminUser> = {
        email: cleanEmail,
        name: existingName,
        role: normalizedRole,
        active: true,
        authProvider: 'google',
        createdAt: existingCreatedAt,
        lastLogin: new Date().toISOString(),
        note: existingNote,
      };

      // Write UID and email docs independently so a failure on one never blocks the other
      if (!uidAlreadySynced) {
        try {
          await setDoc(doc(db, ADMINS_COLLECTION, uid), buildCleanAdminDoc(baseAdmin, uid, cleanEmail));
        } catch (uidWriteErr) {
          console.info('[Firestore Notice] syncAdminUserUid uid write:', uidWriteErr);
        }
      }
      if (!emailAlreadySynced) {
        try {
          await setDoc(doc(db, ADMINS_COLLECTION, cleanEmail), buildCleanAdminDoc(baseAdmin, cleanEmail, cleanEmail));
        } catch (emailWriteErr) {
          console.info('[Firestore Notice] syncAdminUserUid email write:', emailWriteErr);
        }
      }
    }
  } catch (err) {
    console.info('[Firestore Notice] syncAdminUserUid:', err);
  }
};

export const deleteAdminUserFromFirestore = async (adminId: string): Promise<boolean> => {
  try {
    const adminDocRef = doc(db, ADMINS_COLLECTION, adminId);
    await deleteDoc(adminDocRef);
    return true;
  } catch (err) {
    console.info('[Firestore Notice] deleteAdminUserFromFirestore:', err);
    return false;
  }
};

/**
 * ==========================================
 * REAL-TIME CUSTOMER PRODUCT REVIEWS
 * ==========================================
 */

export const DEFAULT_REVIEWS: ProductReview[] = [
  {
    id: 'rev_1',
    productId: '1',
    productName: 'MONOLITH WOOL OVERCOAT',
    productImage: 'https://images.unsplash.com/photo-1544441893-675973e31985?q=80&w=1000&auto=format&fit=crop',
    customerName: 'Alessandro Rossi',
    email: 'a.rossi@milano.it',
    rating: 5,
    headline: 'Impeccable architectural silhouette & heavyweight virgin wool',
    comment: 'The drape and structure of this coat exceed runway luxury standards. The double-faced virgin wool maintains sharp lapel lines even in bitter Milan winters. True bespoke craftsmanship.',
    fitFeedback: 'True to Size',
    verifiedPurchase: true,
    recommended: true,
    helpfulCount: 24,
    createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'rev_2',
    productId: '2',
    productName: 'OVERSIZED RAW EDGE HOODIE',
    productImage: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?q=80&w=1000&auto=format&fit=crop',
    customerName: 'Elena Vance',
    email: 'elena.v@design.co',
    rating: 5,
    headline: 'Supreme French Terry weight and minimalist raw hems',
    comment: '650 GSM organic French terry is pure decadence. The hood structure stands independently without collapsing. Easily the centerpiece of my minimalist wardrobe.',
    fitFeedback: 'Runs Large',
    verifiedPurchase: true,
    recommended: true,
    helpfulCount: 18,
    createdAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'rev_3',
    productId: '3',
    productName: 'PLEATED WIDE-LEG TROUSERS',
    productImage: 'https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?q=80&w=1000&auto=format&fit=crop',
    customerName: 'Julian Sterling',
    email: 'julian.s@atelier.org',
    rating: 5,
    headline: 'Fluid movement and razor-sharp tailored pleating',
    comment: 'Sublime high-twist wool blend that resists creasing throughout the day. The flow when walking creates that unmistakable avant-garde silhouette.',
    fitFeedback: 'True to Size',
    verifiedPurchase: true,
    recommended: true,
    helpfulCount: 12,
    createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'rev_4',
    productId: '4',
    productName: 'STRUCTURED BOX JACKET',
    productImage: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?q=80&w=1000&auto=format&fit=crop',
    customerName: 'Marcus Chen',
    email: 'marcus@minimal.com',
    rating: 5,
    headline: 'Exquisite brushed cotton canvas & minimalist horn hardware',
    comment: 'The boxy cropped cut sits perfectly above wide trousers. Sturdy yet soft against the skin, lined with pure cupro. 10/10 execution.',
    fitFeedback: 'True to Size',
    verifiedPurchase: true,
    recommended: true,
    helpfulCount: 9,
    createdAt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

export const fetchReviewsFromFirestore = async (): Promise<ProductReview[]> => {
  try {
    const querySnapshot = await getDocs(collection(db, REVIEWS_COLLECTION));
    const list: ProductReview[] = [];
    querySnapshot.forEach((docSnap) => {
      const data = docSnap.data() as ProductReview;
      if (data && data.id && data.rating) {
        list.push(data);
      }
    });
    if (list.length > 0) {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      safeSetItem(LS_REVIEWS, JSON.stringify(list));
      return list;
    }
  } catch (error) {
    console.info('[Firestore Notice] fetchReviewsFromFirestore:', error);
  }

  const local = safeGetItem(LS_REVIEWS);
  if (local) {
    try {
      return JSON.parse(local);
    } catch (_) {}
  }
  return DEFAULT_REVIEWS;
};

export const subscribeToReviews = (onUpdate: (reviews: ProductReview[]) => void): Unsubscribe => {
  const local = safeGetItem(LS_REVIEWS);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) {
        onUpdate(parsed);
      } else {
        onUpdate(DEFAULT_REVIEWS);
      }
    } catch (_) {
      onUpdate(DEFAULT_REVIEWS);
    }
  } else {
    onUpdate(DEFAULT_REVIEWS);
  }

  const colRef = collection(db, REVIEWS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const reviewsList: ProductReview[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as ProductReview;
        if (data && data.id && data.rating) {
          reviewsList.push(data);
        }
      });
      if (reviewsList.length > 0) {
        reviewsList.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        safeSetItem(LS_REVIEWS, JSON.stringify(reviewsList));
        onUpdate(reviewsList);
      } else {
        // Fallback to defaults
        safeSetItem(LS_REVIEWS, JSON.stringify(DEFAULT_REVIEWS));
        onUpdate(DEFAULT_REVIEWS);
      }
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToReviews:', err);
    }
  );
};

export const saveReviewToFirestore = async (review: ProductReview): Promise<boolean> => {
  const cleanReview: ProductReview = {
    ...review,
    id: review.id || `rev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    createdAt: review.createdAt || new Date().toISOString(),
    helpfulCount: review.helpfulCount || 0,
    verifiedPurchase: review.verifiedPurchase ?? true,
    recommended: review.recommended ?? true,
  };

  // Update local cache immediately
  try {
    const local = safeGetItem(LS_REVIEWS);
    const list: ProductReview[] = local ? JSON.parse(local) : [...DEFAULT_REVIEWS];
    const existingIdx = list.findIndex((r) => r.id === cleanReview.id);
    if (existingIdx >= 0) {
      list[existingIdx] = cleanReview;
    } else {
      list.unshift(cleanReview);
    }
    safeSetItem(LS_REVIEWS, JSON.stringify(list));
  } catch (_) {}

  try {
    const reviewRef = doc(db, REVIEWS_COLLECTION, cleanReview.id);
    await setDoc(reviewRef, cleanReview, { merge: true });
    return true;
  } catch (err) {
    console.info('[Firestore Notice] saveReviewToFirestore:', err);
    return false;
  }
};

export const markReviewHelpfulInFirestore = async (reviewId: string): Promise<boolean> => {
  try {
    const local = safeGetItem(LS_REVIEWS);
    let updatedHelpful = 1;
    if (local) {
      const list: ProductReview[] = JSON.parse(local);
      const item = list.find((r) => r.id === reviewId);
      if (item) {
        item.helpfulCount = (item.helpfulCount || 0) + 1;
        updatedHelpful = item.helpfulCount;
        safeSetItem(LS_REVIEWS, JSON.stringify(list));
      }
    }

    const reviewRef = doc(db, REVIEWS_COLLECTION, reviewId);
    await setDoc(reviewRef, { helpfulCount: updatedHelpful }, { merge: true });
    return true;
  } catch (err) {
    console.info('[Firestore Notice] markReviewHelpfulInFirestore:', err);
    return false;
  }
};

/**
 * ==========================================
 * STOREFRONT PRODUCT SORTING PREFERENCES
 * ==========================================
 */
export const DEFAULT_STOREFRONT_SORT_SETTINGS: StorefrontSortSettings = {
  defaultSort: 'featured',
};

export const subscribeToStorefrontSortSettings = (
  onUpdate: (settings: StorefrontSortSettings) => void
): Unsubscribe => {
  const local = safeGetItem(LS_SETTINGS_SORT);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (parsed && parsed.defaultSort) {
        onUpdate(parsed);
      } else {
        onUpdate(DEFAULT_STOREFRONT_SORT_SETTINGS);
      }
    } catch (_) {
      onUpdate(DEFAULT_STOREFRONT_SORT_SETTINGS);
    }
  } else {
    onUpdate(DEFAULT_STOREFRONT_SORT_SETTINGS);
  }

  const sortDocRef = doc(db, SETTINGS_COLLECTION, STOREFRONT_SORT_DOC);
  return onSnapshot(
    sortDocRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as StorefrontSortSettings;
        if (data && data.defaultSort) {
          safeSetItem(LS_SETTINGS_SORT, JSON.stringify(data));
          onUpdate(data);
        }
      }
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToStorefrontSortSettings:', err);
    }
  );
};

export const getStorefrontSortSettingsFromFirestore = async (): Promise<StorefrontSortSettings> => {
  const local = safeGetItem(LS_SETTINGS_SORT);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (parsed && parsed.defaultSort) return parsed;
    } catch (_) {}
  }
  try {
    const docSnap = await getDoc(doc(db, SETTINGS_COLLECTION, STOREFRONT_SORT_DOC));
    if (docSnap.exists()) {
      const data = docSnap.data() as StorefrontSortSettings;
      if (data && data.defaultSort) {
        safeSetItem(LS_SETTINGS_SORT, JSON.stringify(data));
        return data;
      }
    }
  } catch (err) {
    console.info('[Firestore Notice] getStorefrontSortSettingsFromFirestore:', err);
  }
  return DEFAULT_STOREFRONT_SORT_SETTINGS;
};

export const saveStorefrontSortSettingsToFirestore = async (
  settings: StorefrontSortSettings
): Promise<boolean> => {
  clearLastFirestoreError();
  const payload: StorefrontSortSettings = {
    ...settings,
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, STOREFRONT_SORT_DOC), payload, { merge: true });
    safeSetItem(LS_SETTINGS_SORT, JSON.stringify(payload));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${STOREFRONT_SORT_DOC}`);
    return false;
  }
};

// ==========================================
// WEBSITE CUSTOMIZATION: SECTION VISIBILITY & TEXT
// ==========================================
export const LS_WEBSITE_CUSTOMIZATION = 'ox_cache_website_customization';
export const WEBSITE_CUSTOMIZATION_DOC = 'website_customization';

export const DEFAULT_WEBSITE_CUSTOMIZATION: WebsiteCustomizationSettings = {
  visibility: {
    heroBanner: true,
    categoryGrid: true,
    shopTheLook: true,
    bestSellers: true,
    ourProducts: true,
  },
  text: {
    categorySectionTag: 'O U T F I T   X P E R T',
    categorySectionHeading: 'DRESS WITH CONFIDENCE',
    categorySectionDescription: 'Refined menswear designed to make you feel sharp, comfortable and ready for whatever comes next.',
    shopTheLookTag: '',
    shopTheLookHeading: 'SHOP THE LOOK',
    shopTheLookDescription: '',
    shopTheLookDiscountINR: 100,
    shopTheLookBadgeText: 'SAVE ₹100',
    bestSellersHeading: 'BEST SELLERS',
    bestSellersDescription: 'The pieces our customers reach for, wear often, and trust every time.',
    ourProductsHeading: 'OUR PRODUCTS',
    sortLabel: 'SORT BY PRICE:',
    catalogEmptyMessage: 'No products found in the selected collection.',
    heroScrollButtonText: 'SCROLL TO EXPLORE',
    heroViewCategoriesText: 'VIEW CATEGORY LOOKS',
    heroInspectButtonText: 'Inspect Look',
    categoryEmptyMessage: 'No products found in the selected category.',
  },
};

export const subscribeToWebsiteCustomization = (
  onUpdate: (settings: WebsiteCustomizationSettings) => void
): Unsubscribe => {
  // Load cached settings immediately for instant rendering without flash
  const local = safeGetItem(LS_WEBSITE_CUSTOMIZATION);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      onUpdate({
        visibility: { ...DEFAULT_WEBSITE_CUSTOMIZATION.visibility, ...(parsed.visibility || {}) },
        text: { ...DEFAULT_WEBSITE_CUSTOMIZATION.text, ...(parsed.text || {}) },
      });
    } catch (_) {
      onUpdate(DEFAULT_WEBSITE_CUSTOMIZATION);
    }
  } else {
    onUpdate(DEFAULT_WEBSITE_CUSTOMIZATION);
  }

  const docRef = doc(db, SETTINGS_COLLECTION, WEBSITE_CUSTOMIZATION_DOC);
  return onSnapshot(
    docRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as Partial<WebsiteCustomizationSettings>;
        const merged: WebsiteCustomizationSettings = {
          visibility: { ...DEFAULT_WEBSITE_CUSTOMIZATION.visibility, ...(data.visibility || {}) },
          text: { ...DEFAULT_WEBSITE_CUSTOMIZATION.text, ...(data.text || {}) },
        };
        safeSetItem(LS_WEBSITE_CUSTOMIZATION, JSON.stringify(merged));
        onUpdate(merged);
      } else {
        safeSetItem(LS_WEBSITE_CUSTOMIZATION, JSON.stringify(DEFAULT_WEBSITE_CUSTOMIZATION));
        onUpdate(DEFAULT_WEBSITE_CUSTOMIZATION);
      }
    },
    (err) => {
      console.warn('[Firestore] subscribeToWebsiteCustomization listener fallback:', err);
    }
  );
};

export const saveWebsiteCustomizationToFirestore = async (
  settings: WebsiteCustomizationSettings
): Promise<boolean> => {
  clearLastFirestoreError();
  const payload: WebsiteCustomizationSettings = {
    visibility: {
      heroBanner: Boolean(settings.visibility?.heroBanner ?? true),
      categoryGrid: Boolean(settings.visibility?.categoryGrid ?? true),
      shopTheLook: Boolean(settings.visibility?.shopTheLook ?? true),
      bestSellers: Boolean(settings.visibility?.bestSellers ?? true),
      ourProducts: Boolean(settings.visibility?.ourProducts ?? true),
    },
    text: {
      categorySectionTag: (settings.text?.categorySectionTag || DEFAULT_WEBSITE_CUSTOMIZATION.text.categorySectionTag).trim(),
      categorySectionHeading: (settings.text?.categorySectionHeading || DEFAULT_WEBSITE_CUSTOMIZATION.text.categorySectionHeading).trim(),
      categorySectionDescription: (settings.text?.categorySectionDescription || DEFAULT_WEBSITE_CUSTOMIZATION.text.categorySectionDescription).trim(),
      shopTheLookTag: (settings.text?.shopTheLookTag ?? '').trim(),
      shopTheLookHeading: (settings.text?.shopTheLookHeading || 'SHOP THE LOOK').trim(),
      shopTheLookDescription: (settings.text?.shopTheLookDescription ?? '').trim(),
      shopTheLookDiscountINR: typeof settings.text?.shopTheLookDiscountINR === 'number' && settings.text.shopTheLookDiscountINR >= 0 ? settings.text.shopTheLookDiscountINR : 100,
      shopTheLookBadgeText: (settings.text?.shopTheLookBadgeText || '').trim(),
      bestSellersHeading: (settings.text?.bestSellersHeading || DEFAULT_WEBSITE_CUSTOMIZATION.text.bestSellersHeading).trim(),
      bestSellersDescription: (settings.text?.bestSellersDescription || DEFAULT_WEBSITE_CUSTOMIZATION.text.bestSellersDescription).trim(),
      ourProductsHeading: (settings.text?.ourProductsHeading || DEFAULT_WEBSITE_CUSTOMIZATION.text.ourProductsHeading).trim(),
      sortLabel: (settings.text?.sortLabel || DEFAULT_WEBSITE_CUSTOMIZATION.text.sortLabel).trim(),
      catalogEmptyMessage: (settings.text?.catalogEmptyMessage || DEFAULT_WEBSITE_CUSTOMIZATION.text.catalogEmptyMessage).trim(),
      heroScrollButtonText: (settings.text?.heroScrollButtonText || DEFAULT_WEBSITE_CUSTOMIZATION.text.heroScrollButtonText).trim(),
      heroViewCategoriesText: (settings.text?.heroViewCategoriesText || DEFAULT_WEBSITE_CUSTOMIZATION.text.heroViewCategoriesText).trim(),
      heroInspectButtonText: (settings.text?.heroInspectButtonText || DEFAULT_WEBSITE_CUSTOMIZATION.text.heroInspectButtonText).trim(),
      categoryEmptyMessage: (settings.text?.categoryEmptyMessage || DEFAULT_WEBSITE_CUSTOMIZATION.text.categoryEmptyMessage).trim(),
    },
  };

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, WEBSITE_CUSTOMIZATION_DOC), payload, { merge: true });
    safeSetItem(LS_WEBSITE_CUSTOMIZATION, JSON.stringify(payload));
    console.log('[Firestore] Website customization settings successfully saved.');
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${WEBSITE_CUSTOMIZATION_DOC}`);
    return false;
  }
};

// ==========================================
// SHOP THE LOOK (OX COMBOS)
// ==========================================

export const subscribeToLooks = (
  onUpdate: (looks: ShopTheLookItem[]) => void
): Unsubscribe => {
  activeLooksListeners.add(onUpdate);

  // If looks exist in local cache, provide them immediately
  const local = safeGetItem(LS_LOOKS);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) {
        onUpdate(parsed);
      }
    } catch (_) {}
  }

  const colRef = collection(db, LOOKS_COLLECTION);
  const unsubFirestore = onSnapshot(
    colRef,
    (snapshot) => {
      if (snapshot.empty) {
        if (auth.currentUser && !auth.currentUser.isAnonymous) {
          DEFAULT_LOOKS.forEach((dl) => {
            saveLookToFirestore(dl).catch(() => {});
          });
        }
        safeSetItem(LS_LOOKS, JSON.stringify(DEFAULT_LOOKS));
        notifyLooksListeners(DEFAULT_LOOKS);
        onUpdate(DEFAULT_LOOKS);
        return;
      }

      const list: ShopTheLookItem[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as ShopTheLookItem;
        if (data && data.id && data.name) {
          list.push({
            ...data,
            allowItemChange: data.allowItemChange !== false,
            visible: data.visible !== false,
          });
        }
      });
      list.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      safeSetItem(LS_LOOKS, JSON.stringify(list));
      notifyLooksListeners(list);
      onUpdate(list);
    },
    (err) => {
      logFirestoreNotice('subscribeToLooks', err);
      // Try backend proxy fallback
      fetch('/api/catalog/looks')
        .then((r) => r.json())
        .then((data) => {
          if (data && data.success && Array.isArray(data.looks) && data.looks.length > 0) {
            safeSetItem(LS_LOOKS, JSON.stringify(data.looks));
            onUpdate(data.looks);
          }
        })
        .catch(() => {});
    }
  );

  return () => {
    activeLooksListeners.delete(onUpdate);
    unsubFirestore();
  };
};

export const fetchLooksFromFirestore = async (): Promise<ShopTheLookItem[]> => {
  try {
    const querySnapshot = await getDocs(collection(db, LOOKS_COLLECTION));
    if (!querySnapshot.empty) {
      const list: ShopTheLookItem[] = [];
      querySnapshot.forEach((docSnap) => {
        const data = docSnap.data() as ShopTheLookItem;
        if (data && data.id && data.name) {
          list.push({
            ...data,
            allowItemChange: data.allowItemChange !== false,
            visible: data.visible !== false,
          });
        }
      });
      list.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      safeSetItem(LS_LOOKS, JSON.stringify(list));
      return list;
    }
  } catch (err) {
    console.info('[Firestore Notice] fetchLooksFromFirestore direct read notice:', err);
  }

  // Try backend proxy
  try {
    const res = await fetch('/api/catalog/looks');
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.looks) && data.looks.length > 0) {
        safeSetItem(LS_LOOKS, JSON.stringify(data.looks));
        return data.looks;
      }
    }
  } catch (_) {}

  const local = safeGetItem(LS_LOOKS);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (_) {}
  }
  return DEFAULT_LOOKS;
};

export const saveLookToFirestore = async (look: ShopTheLookItem): Promise<boolean> => {
  clearLastFirestoreError();
  const lookId = look.id && look.id.trim().length > 0
    ? look.id.trim()
    : `look_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

  const cleanLook: ShopTheLookItem = {
    id: lookId,
    name: (look.name || '').trim().toUpperCase(),
    imageUrl: (look.imageUrl || '').trim(),
    shirtProductId: (look.shirtProductId || '').trim(),
    trouserProductId: (look.trouserProductId || '').trim(),
    displayOrder: typeof look.displayOrder === 'number' ? look.displayOrder : 1,
    visible: look.visible !== false,
    allowItemChange: look.allowItemChange !== false,
    description: (look.description || '').trim(),
    createdAt: look.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (getUtf8ByteLength(cleanLook.imageUrl) > 940_000) {
    const msg = `Outfit image (${Math.round(getUtf8ByteLength(cleanLook.imageUrl) / 1024)} KB) exceeds the 940 KB limit. Please upload a smaller image.`;
    lastFirestoreErrorMessage = msg;
    throw new Error(msg);
  }

  const byteSize = getUtf8ByteLength(cleanLook);
  if (byteSize > MAX_FIRESTORE_DOC_BYTES) {
    const msg = `Look image / data (${Math.round(byteSize / 1024)} KB) exceeds the 950 KB limit.`;
    lastFirestoreErrorMessage = msg;
    throw new Error(msg);
  }

  // Commit directly to Firestore collection BEFORE updating cache
  try {
    const lookRef = doc(db, LOOKS_COLLECTION, cleanLook.id);
    await withWriteTimeout(setDoc(lookRef, cleanLook, { merge: true }), 'Save Look');
    console.log(`[Firestore] Look "${cleanLook.name}" committed (visible=${cleanLook.visible}, allowItemChange=${cleanLook.allowItemChange}).`);
  } catch (fsErr: any) {
    handleFirestoreError(fsErr, OperationType.WRITE, `${LOOKS_COLLECTION}/${cleanLook.id}`);
    throw new Error(lastFirestoreErrorMessage || fsErr?.message || 'Permission denied saving look to database.');
  }

  // Update local cache & broadcast ONLY after Firestore succeeded
  try {
    const local = safeGetItem(LS_LOOKS);
    let list: ShopTheLookItem[] = local ? JSON.parse(local) : [];
    const idx = list.findIndex((l) => l.id === cleanLook.id);
    if (idx >= 0) {
      list[idx] = cleanLook;
    } else {
      list.push(cleanLook);
    }
    list.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    safeSetItem(LS_LOOKS, JSON.stringify(list));
    notifyLooksListeners(list);
  } catch (_) {}

  fetch('/api/catalog/looks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cleanLook),
  }).catch(() => {});

  return true;
};

export const deleteLookFromFirestore = async (lookId: string): Promise<boolean> => {
  clearLastFirestoreError();
  try {
    const lookRef = doc(db, LOOKS_COLLECTION, lookId);
    await deleteDoc(lookRef);
  } catch (fsErr: any) {
    handleFirestoreError(fsErr, OperationType.DELETE, `${LOOKS_COLLECTION}/${lookId}`);
    throw new Error(lastFirestoreErrorMessage || fsErr?.message || 'Permission denied deleting look.');
  }

  try {
    const local = safeGetItem(LS_LOOKS);
    if (local) {
      const list: ShopTheLookItem[] = JSON.parse(local);
      const updated = list.filter((l) => l.id !== lookId);
      safeSetItem(LS_LOOKS, JSON.stringify(updated));
      notifyLooksListeners(updated);
    }
  } catch (_) {}

  fetch(`/api/catalog/looks/${encodeURIComponent(lookId)}`, {
    method: 'DELETE',
  }).catch(() => {});

  return true;
};

// ==========================================
// WEBSITE PAGE CONTENTS (CUSTOMER & OX PAGES)
// ==========================================

export const PAGE_CONTENTS_DOC = 'page_contents';
export const LS_WEBSITE_PAGE_CONTENTS = 'ox_cache_website_page_contents';

export const DEFAULT_PAGE_CONTENTS: WebsitePageContents = {
  sizeGuide: {
    title: 'SIZE & FIT GUIDE',
    description: 'Find your perfect fit. Our tailored cuts are designed for modern silhouettes with exceptional comfort.',
    notes: 'Measurements reflect actual garment dimensions in inches. For a relaxed aesthetic or layering, select one size up. Size exchanges are complimentary within 7 days.',
  },
  shipping: {
    title: 'SHIPPING & DISPATCH',
    content: 'We take immense pride in crafting each piece with precision. All orders undergo rigorous hand-finishing and inspection before dispatch.',
    standardDelivery: '3 to 5 business days across all major Indian metro regions',
    expressDelivery: '1 to 2 business days expedited air dispatch',
    freeShippingThreshold: 'Complimentary standard shipping on all orders nationwide',
  },
  trackOrder: {
    title: 'TRACK YOUR SHIPMENT',
    description: 'Enter your 6-digit or 8-digit Order Reference ID provided in your confirmation message to trace real-time fulfillment status.',
    helpText: 'Real-time SMS & WhatsApp tracking updates are automatically sent upon carrier dispatch.',
  },
  exchangePolicy: {
    title: 'SIZE EXCHANGE & RETURNS',
    windowDays: '7 calendar days',
    rules: [
      'Exchange requests must be submitted within 7 calendar days of receipt.',
      'Items must be unworn, unwashed with all original designer tags attached.',
      'OX covers courier pickup charges for eligible size exchanges.',
      'To initiate an exchange, reach out with your order number via WhatsApp or call concierge.',
    ],
    notice: 'To maintain the highest hygiene and quality benchmarks, customized or altered garments cannot be exchanged.',
  },
  contact: {
    title: 'CONCIERGE & SUPPORT',
    description: 'Our concierge and customer assistance team is available Monday through Sunday to assist with orders, styling inquiries, and size consultations.',
    supportHours: '10:00 AM – 9:00 PM IST (Mon – Sun)',
    responsePromise: 'Prompt WhatsApp responses typically within 15 minutes during concierge hours.',
  },
  aboutUs: {
    title: 'ABOUT OX — OUTFIT XPERT',
    quote: 'Looking well dressed shouldn’t be complicated.',
    paragraphs: [
      'OX — Outfit Xpert is a men’s clothing brand built around one simple idea: looking well dressed shouldn’t be complicated.',
      'We create versatile, easy-to-style pieces for the modern man, from everyday essentials to elevated looks that work for college, work, weekends and everything in between.',
      'Our focus is on fit, comfort, quality and effortless style, so you can build better outfits without overthinking them.',
    ],
    footerTagline: 'OX is not about following every trend. It’s about finding your style and wearing it with confidence.',
  },
  ourStory: {
    title: 'OUR STORY',
    paragraphs: [
      'OX started with a simple observation: men often have good clothes, but don’t always know how to put them together.',
      'With years of experience in men’s fashion and content creation, we wanted to build something beyond just another clothing brand.',
      'That’s how OX — Outfit Xpert was born.',
    ],
    missionStatement: 'Help every man become his own Outfit Xpert.',
  },
  visitUs: {
    title: 'VISIT OUR ATELIER',
    subheading: 'Come experience OX in person.',
    storeName: 'OX STORE — ATELIER',
    locationText: 'Vellore, Tamil Nadu, India',
    hours: '10:00 AM – 9:00 PM (Mon – Sun)',
    description: 'Visit our physical store, explore our latest collections, check the fits and find pieces that work for your personal style.',
  },
  storeLocator: {
    title: 'FLAGSHIP STORE LOCATOR',
    flagshipTag: 'FLAGSHIP ATELIER',
    storeName: 'OX STORE — Outfit Xpert',
    statusBadge: 'Open Today',
    addressLine1: 'Vellore, Tamil Nadu, India',
    addressLine2: 'Main Retail District, Tamil Nadu - 632001',
    hours: '10:00 AM – 9:00 PM IST (Mon – Sun)',
    mapQuery: 'Vellore, Tamil Nadu, India',
  },
};

export const subscribeToWebsitePageContents = (
  onUpdate: (contents: WebsitePageContents) => void
): Unsubscribe => {
  const local = safeGetItem(LS_WEBSITE_PAGE_CONTENTS);
  if (local) {
    try {
      const parsed = JSON.parse(local);
      onUpdate({ ...DEFAULT_PAGE_CONTENTS, ...parsed });
    } catch (_) {
      onUpdate(DEFAULT_PAGE_CONTENTS);
    }
  } else {
    onUpdate(DEFAULT_PAGE_CONTENTS);
  }

  const docRef = doc(db, SETTINGS_COLLECTION, PAGE_CONTENTS_DOC);
  return onSnapshot(
    docRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as Partial<WebsitePageContents>;
        const merged: WebsitePageContents = {
          ...DEFAULT_PAGE_CONTENTS,
          ...data,
          sizeGuide: { ...DEFAULT_PAGE_CONTENTS.sizeGuide, ...(data.sizeGuide || {}) },
          shipping: { ...DEFAULT_PAGE_CONTENTS.shipping, ...(data.shipping || {}) },
          trackOrder: { ...DEFAULT_PAGE_CONTENTS.trackOrder, ...(data.trackOrder || {}) },
          exchangePolicy: { ...DEFAULT_PAGE_CONTENTS.exchangePolicy, ...(data.exchangePolicy || {}) },
          contact: { ...DEFAULT_PAGE_CONTENTS.contact, ...(data.contact || {}) },
          aboutUs: { ...DEFAULT_PAGE_CONTENTS.aboutUs, ...(data.aboutUs || {}) },
          ourStory: { ...DEFAULT_PAGE_CONTENTS.ourStory, ...(data.ourStory || {}) },
          visitUs: { ...DEFAULT_PAGE_CONTENTS.visitUs, ...(data.visitUs || {}) },
          storeLocator: { ...DEFAULT_PAGE_CONTENTS.storeLocator, ...(data.storeLocator || {}) },
        };
        safeSetItem(LS_WEBSITE_PAGE_CONTENTS, JSON.stringify(merged));
        onUpdate(merged);
      } else {
        safeSetItem(LS_WEBSITE_PAGE_CONTENTS, JSON.stringify(DEFAULT_PAGE_CONTENTS));
        onUpdate(DEFAULT_PAGE_CONTENTS);
      }
    },
    (err) => {
      console.warn('[Firestore] subscribeToWebsitePageContents listener notice:', err);
    }
  );
};

export const saveWebsitePageContentsToFirestore = async (
  contents: WebsitePageContents
): Promise<boolean> => {
  clearLastFirestoreError();
  const payload: WebsitePageContents = {
    ...contents,
    updatedAt: new Date().toISOString(),
  };

  try {
    const docRef = doc(db, SETTINGS_COLLECTION, PAGE_CONTENTS_DOC);
    await setDoc(docRef, payload, { merge: true });
    safeSetItem(LS_WEBSITE_PAGE_CONTENTS, JSON.stringify(payload));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${PAGE_CONTENTS_DOC}`);
    return false;
  }
};

/**
 * ==========================================
 * REPORTS RESET / SALES & REVENUE CLEARING
 * ==========================================
 * Safely clears sales and revenue reports data
 * WITHOUT deleting products, orders, or categories.
 */
export const REPORTS_RESET_DOC = 'reports_reset';
export const LS_REPORTS_RESET = 'ox_cache_reports_reset';

export interface ReportsResetConfig {
  clearedAt: number | null; // Millisecond timestamp
  clearedIso?: string;
  clearedBy?: string;
}

export const subscribeToReportsReset = (onUpdate: (config: ReportsResetConfig) => void): Unsubscribe => {
  const cached = safeGetItem(LS_REPORTS_RESET);
  if (cached) {
    try {
      onUpdate(JSON.parse(cached));
    } catch (_) {}
  }

  const reportsDocRef = doc(db, SETTINGS_COLLECTION, REPORTS_RESET_DOC);
  return onSnapshot(
    reportsDocRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as ReportsResetConfig;
        safeSetItem(LS_REPORTS_RESET, JSON.stringify(data));
        onUpdate(data);
      } else {
        onUpdate({ clearedAt: null });
      }
    },
    (err) => {
      console.info('[Firestore Notice] subscribeToReportsReset:', err);
    }
  );
};

export const clearReportsDataInFirestore = async (): Promise<boolean> => {
  const now = Date.now();
  const config: ReportsResetConfig = {
    clearedAt: now,
    clearedIso: new Date(now).toISOString(),
    clearedBy: 'Admin',
  };
  safeSetItem(LS_REPORTS_RESET, JSON.stringify(config));
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, REPORTS_RESET_DOC), config, { merge: true });
    return true;
  } catch (err) {
    console.info('[Firestore Notice] clearReportsDataInFirestore:', err);
    return false;
  }
};

export const restoreReportsDataInFirestore = async (): Promise<boolean> => {
  const config: ReportsResetConfig = {
    clearedAt: null,
  };
  safeSetItem(LS_REPORTS_RESET, JSON.stringify(config));
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, REPORTS_RESET_DOC), config, { merge: true });
    return true;
  } catch (err) {
    console.info('[Firestore Notice] restoreReportsDataInFirestore:', err);
    return false;
  }
};
