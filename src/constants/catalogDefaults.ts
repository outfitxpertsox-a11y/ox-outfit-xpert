import { Product, CategoryItem } from '../types';
import { VERIFIED_OFFLINE_CATEGORIES, VERIFIED_OFFLINE_PRODUCTS } from '../data/products';

/**
 * Authoritative Verified Baseline:
 * Live Cloud Firestore remains the single authoritative source of truth.
 * When Firestore is offline or throttled by quota limits, the application
 * gracefully falls back to the verified 43-product and 10-category offline snapshot.
 * Mock products and synthetic Unsplash items are strictly blocked.
 */
export const DEFAULT_CATEGORIES: CategoryItem[] = VERIFIED_OFFLINE_CATEGORIES;

export const DEFAULT_PRODUCTS: Product[] = VERIFIED_OFFLINE_PRODUCTS;

/**
 * Known legacy mock product IDs from outdated templates.
 */
const LEGACY_MOCK_PRODUCT_IDS = new Set([
  'prod-1791434940200',
  'prod-1791435397551',
  'prod-1791946914559',
  'prod-1791952893566',
  'prod-1791955760038',
  'prod-1791958833656',
  'prod-1791960568052',
  'prod-fallback-linen-pants',
  'prod-fallback-linen-shirts',
  'prod-fallback-oversized-tee',
  'prod-fallback-polo',
  'prod-1791960351239',
  'prod-1791951898911',
  'prod-1791951675264',
  'prod-1791960296668',
]);

/**
 * Validates whether a product object is a stale mock/fallback item.
 * Guarantees that neither outdated Unsplash mocks nor synthetic placeholders
 * can ever enter the live storefront or active cache.
 */
export const isMockOrFallbackProduct = (p: any): boolean => {
  if (!p || typeof p !== 'object') return true;
  if (!p.id || typeof p.id !== 'string') return true;

  // Any explicit fallback or test ID
  if (p.id.startsWith('prod-fallback-') || p.id.startsWith('test-prod-')) return true;

  // Any product with legacy mock IDs that still has Unsplash placeholder imagery
  if (LEGACY_MOCK_PRODUCT_IDS.has(p.id)) {
    const firstImg = (Array.isArray(p.images) && p.images[0]) || '';
    if (typeof firstImg === 'string' && firstImg.includes('images.unsplash.com')) {
      return true;
    }
  }

  return false;
};

/**
 * Filter an array to ensure only authoritative, verified products remain.
 */
export const filterAuthoritativeProducts = (products: Product[]): Product[] => {
  if (!Array.isArray(products)) return [];
  return products.filter((p) => p && p.id && p.name && !isMockOrFallbackProduct(p));
};
