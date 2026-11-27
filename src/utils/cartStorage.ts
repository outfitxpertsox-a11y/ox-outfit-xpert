import { CartItem, Product } from '../types';
import { safeSetItem, safeGetItem, safeRemoveItem } from './storage';
import { DEFAULT_PRODUCTS } from '../constants/catalogDefaults';
import { normalizeColorName } from './cartUtils';

export interface StoredCartItem {
  productId: string;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
  productSnapshot?: {
    id: string;
    name: string;
    subtitle?: string;
    priceUSD: number;
    retailPriceINR?: number;
    category: string;
    sizes?: string[];
    colors?: { name: string; hex: string }[];
    images?: string[];
    isBestSeller?: boolean;
    isNewArrival?: boolean;
    isLimitedDrop?: boolean;
    stockCount?: number;
    sizeStock?: Record<string, number>;
  };
}

/**
 * Returns a persistent guest UID stored in localStorage so guest carts survive
 * page refreshes, browser re-openings, and navigation.
 */
export const getPersistentGuestId = (): string => {
  if (typeof window === 'undefined') return 'guest-default';
  try {
    let guestId = localStorage.getItem('ox_guest_uid') || localStorage.getItem('dessaint_guest_uid');
    if (!guestId || guestId.trim().length === 0) {
      guestId = `guest-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      localStorage.setItem('ox_guest_uid', guestId);
    }
    return guestId;
  } catch (_) {
    return 'guest-default';
  }
};

/**
 * Strips huge base64 image strings from product snapshot so stored cart payload
 * stays under a few kilobytes rather than blowing through the 5MB browser quota.
 */
export const sanitizeProductSnapshot = (prod: Product) => {
  if (!prod) return undefined;
  
  // Only keep lightweight non-base64 image URLs if available
  const lightImages = Array.isArray(prod.images)
    ? prod.images
        .filter((img) => typeof img === 'string' && !img.startsWith('data:image'))
        .slice(0, 2)
    : [];

  return {
    id: prod.id,
    name: prod.name,
    subtitle: prod.subtitle,
    priceUSD: prod.priceUSD,
    retailPriceINR: prod.retailPriceINR,
    category: prod.category,
    sizes: prod.sizes,
    colors: prod.colors,
    images: lightImages,
    isBestSeller: prod.isBestSeller,
    isNewArrival: prod.isNewArrival,
    isLimitedDrop: prod.isLimitedDrop,
    stockCount: prod.stockCount,
    sizeStock: prod.sizeStock,
  };
};

/**
 * Serializes CartItem array into a compact, quota-safe representation.
 */
export const serializeCartItems = (items: CartItem[]): StoredCartItem[] => {
  if (!Array.isArray(items)) return [];

  return items
    .filter((item) => item && item.product && item.product.id)
    .map((item) => {
      const normSize = (item.selectedSize || 'M').trim();
      const normColor = normalizeColorName(item.selectedColor, item.product);
      const qty = Math.max(1, Number(item.quantity) || 1);

      return {
        productId: item.product.id,
        selectedSize: normSize,
        selectedColor: normColor,
        quantity: qty,
        productSnapshot: sanitizeProductSnapshot(item.product),
      };
    });
};

/**
 * Hydrates a single stored cart item using the rich authoritative product catalog.
 */
export const hydrateCartItem = (
  raw: any,
  catalog?: Product[]
): CartItem | null => {
  if (!raw) return null;

  // Support both compact format (raw.productId) and legacy format (raw.product.id)
  const productId = raw.productId || raw.product?.id;
  if (!productId) return null;

  const normSize = (raw.selectedSize || 'M').trim();
  const rawQty = Math.max(1, Number(raw.quantity) || 1);

  // 1. Look up in active live catalog
  let matchedProduct: Product | undefined;
  if (Array.isArray(catalog) && catalog.length > 0) {
    matchedProduct = catalog.find((p) => p && p.id === productId);
  }

  // 2. Look up in cached products in localStorage (contains latest edited prices from Admin/Firestore)
  if (!matchedProduct && typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem('ox_cache_products');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          matchedProduct = parsed.find((p: Product) => p && p.id === productId);
        }
      }
    } catch (_) {}
  }

  // 3. Fallback to authoritative verified default catalog snapshot
  if (!matchedProduct && Array.isArray(DEFAULT_PRODUCTS)) {
    matchedProduct = DEFAULT_PRODUCTS.find((p) => p && p.id === productId);
  }

  // 4. Fallback to item's embedded snapshot
  if (!matchedProduct) {
    if (raw.product && raw.product.name) {
      matchedProduct = raw.product;
    } else if (raw.productSnapshot && raw.productSnapshot.name) {
      matchedProduct = {
        ...raw.productSnapshot,
        description: raw.productSnapshot.description || '',
        details: raw.productSnapshot.details || [],
        fabric: raw.productSnapshot.fabric || 'Premium Cotton',
        fit: raw.productSnapshot.fit || 'Regular Fit',
        images: raw.productSnapshot.images && raw.productSnapshot.images.length > 0
          ? raw.productSnapshot.images
          : [],
      } as Product;
    }
  }

  if (!matchedProduct) return null;

  const effectivePrice =
    typeof matchedProduct.retailPriceINR === 'number' && matchedProduct.retailPriceINR > 0
      ? matchedProduct.retailPriceINR
      : typeof matchedProduct.priceUSD === 'number' && matchedProduct.priceUSD > 0
      ? matchedProduct.priceUSD
      : 0;

  const normalizedProduct: Product = {
    ...matchedProduct,
    retailPriceINR: effectivePrice,
    priceUSD: effectivePrice,
  };

  const normColor = normalizeColorName(raw.selectedColor, normalizedProduct);

  return {
    product: normalizedProduct,
    selectedSize: normSize,
    selectedColor: normColor,
    quantity: rawQty,
  };
};

export const PRIMARY_CART_KEY = 'ox_local_cart';

/**
 * Loads and hydrates the saved cart from local browser storage.
 * Local browser localStorage is the single authoritative source of truth.
 */
export const loadSavedCartFromStorage = (
  catalog?: Product[],
  _userId?: string | null
): CartItem[] => {
  if (typeof window === 'undefined') return [];

  // Check the single authoritative local browser key
  let rawJson = safeGetItem(PRIMARY_CART_KEY);

  // One-time fallback/migration from legacy key if primary doesn't exist yet
  if (rawJson === null) {
    const legacyVal = safeGetItem('ox_cart');
    if (legacyVal && legacyVal.trim().length > 2) {
      try {
        const test = JSON.parse(legacyVal);
        if (Array.isArray(test)) {
          rawJson = legacyVal;
          safeSetItem(PRIMARY_CART_KEY, legacyVal);
        }
      } catch (_) {}
    }
    // Clean up all old multi-key entries to permanently prevent stale ghosts
    try {
      safeRemoveItem('dessaint_cart');
      safeRemoveItem('ox_cart_guest');
      if (typeof window !== 'undefined' && window.localStorage) {
        for (let i = window.localStorage.length - 1; i >= 0; i--) {
          const k = window.localStorage.key(i);
          if (k && (k.startsWith('ox_cart_') || k.startsWith('dessaint_cart_')) && k !== PRIMARY_CART_KEY) {
            safeRemoveItem(k);
          }
        }
      }
    } catch (_) {}
  }

  if (!rawJson) return [];

  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed) || parsed.length === 0) return [];

    const hydrated: CartItem[] = [];
    for (const rawItem of parsed) {
      const item = hydrateCartItem(rawItem, catalog);
      if (item) {
        const existingIdx = hydrated.findIndex(
          (h) =>
            h.product.id === item.product.id &&
            h.selectedSize === item.selectedSize &&
            normalizeColorName(h.selectedColor, h.product).toLowerCase() ===
              normalizeColorName(item.selectedColor, item.product).toLowerCase()
        );

        if (existingIdx >= 0) {
          hydrated[existingIdx].quantity += item.quantity;
        } else {
          hydrated.push(item);
        }
      }
    }

    return hydrated;
  } catch (err) {
    console.warn('[CartStorage] Error loading saved cart from local storage:', err);
    return [];
  }
};

/**
 * Saves current cart to local browser storage as the single source of truth.
 */
export const saveCartToStorage = (
  items: CartItem[],
  _userId?: string | null
): boolean => {
  if (typeof window === 'undefined') return false;

  const compact = serializeCartItems(items);
  const jsonStr = JSON.stringify(compact);

  // Save to authoritative primary local storage key
  safeSetItem(PRIMARY_CART_KEY, jsonStr);
  safeSetItem('ox_cart', jsonStr);

  return true;
};

/**
 * Completely clears the saved cart from local browser storage.
 */
export const clearCartStorage = (_userId?: string | null): void => {
  if (typeof window === 'undefined') return;

  const emptyJson = JSON.stringify([]);
  safeSetItem(PRIMARY_CART_KEY, emptyJson);
  safeSetItem('ox_cart', emptyJson);

  try {
    safeRemoveItem('dessaint_cart');
    safeRemoveItem('ox_cart_guest');
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const k = window.localStorage.key(i);
        if (k && (k.startsWith('ox_cart_') || k.startsWith('dessaint_cart_')) && k !== PRIMARY_CART_KEY) {
          safeRemoveItem(k);
        }
      }
    }
  } catch (_) {}
};
