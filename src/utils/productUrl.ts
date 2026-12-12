import { Product } from '../types';

/**
 * Normalizes any string into a clean, URL-safe slug.
 */
export const slugify = (text: string): string => {
  return (text || '')
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '') // Remove special characters
    .replace(/[\s_-]+/g, '-') // Replace spaces and underscores with a single dash
    .replace(/^-+|-+$/g, ''); // Trim leading and trailing dashes
};

/**
 * Generates an SEO-friendly, unique slug for a product.
 * Format: [product-name-slug]--[product-id]
 * Example: black-stonework-shirt--prod-1791434940200
 */
export const generateProductSlug = (product: Product): string => {
  if (!product) return '';
  const nameSlug = slugify(product.name || 'product');
  const safeId = (product.id || '').trim();
  return `${nameSlug}--${safeId}`;
};

/**
 * Returns the shareable URL path for a product.
 */
export const getProductUrl = (product: Product): string => {
  return `/product/${generateProductSlug(product)}`;
};

const safeDecodeURIComponent = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * Extracts a Firestore product document ID from a composite slug or direct ID.
 * Examples:
 * - "beige-linen-shirt--prod-1794911206693" -> "prod-1794911206693"
 * - "prod-1794911206693" -> "prod-1794911206693"
 * - "beige-linen-shirt" -> null (name-only slug, resolved from catalog)
 */
export const extractProductIdFromSlug = (identifier: string | null | undefined): string | null => {
  if (!identifier) return null;
  const clean = identifier.trim();
  if (!clean) return null;

  const isSafeDocId = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id);

  if (clean.includes('--')) {
    const parts = clean.split('--');
    const candidate = parts[parts.length - 1].trim();
    if (isSafeDocId(candidate)) {
      return candidate;
    }
  }

  if (/^prod-[a-zA-Z0-9_-]+$/i.test(clean) && isSafeDocId(clean)) {
    return clean;
  }

  return null;
};

/**
 * Parses a product identifier from the current window location (path or query).
 */
export const extractProductSlugFromUrl = (): string | null => {
  if (typeof window === 'undefined') return null;

  const path = window.location.pathname;
  const search = window.location.search;

  // 1. Check path format: /product/:slug or /p/:slug
  const pathMatch = path.match(/^\/(?:product|p)\/([^/?#]+)/i);
  if (pathMatch && pathMatch[1]) {
    return safeDecodeURIComponent(pathMatch[1]).trim();
  }

  // 2. Check query param: ?product=... or ?p=...
  const params = new URLSearchParams(search);
  const qProduct = params.get('product') || params.get('p') || params.get('id');
  if (qProduct && qProduct.trim().length > 0) {
    return safeDecodeURIComponent(qProduct).trim();
  }

  // 3. Check hash format: #/product/:slug
  const hash = window.location.hash;
  const hashMatch = hash.match(/^#\/?(?:product|p)\/([^/?#]+)/i);
  if (hashMatch && hashMatch[1]) {
    return safeDecodeURIComponent(hashMatch[1]).trim();
  }

  return null;
};

/**
 * Finds a product by its slug, composite identifier, or raw ID.
 * Works with:
 * - black-stonework-shirt--prod-1791434940200
 * - prod-1791434940200
 * - black-stonework-shirt
 */
export const findProductByIdentifier = (
  identifier: string,
  catalog: Product[]
): Product | undefined => {
  if (!identifier) return undefined;

  const clean = identifier.trim();
  const lowerClean = clean.toLowerCase();

  // Candidate list to search: provided live catalog only
  const searchLists = [catalog];

  for (const list of searchLists) {
    if (!Array.isArray(list) || list.length === 0) continue;

    // 1. Exact ID match (case-sensitive and case-insensitive)
    const exactIdMatch = list.find(
      (p) => p && (p.id === clean || p.id.toLowerCase() === lowerClean)
    );
    if (exactIdMatch) return exactIdMatch;

    // 2. Extract embedded ID from composite slug (e.g., name--prod-123 or name-prod-123)
    if (clean.includes('--')) {
      const parts = clean.split('--');
      const possibleId = parts[parts.length - 1].trim();
      const match = list.find(
        (p) => p && (p.id === possibleId || p.id.toLowerCase() === possibleId.toLowerCase())
      );
      if (match) return match;
    }

    // 3. Check if clean ends with an existing product ID
    const endsWithIdMatch = list.find((p) => {
      if (!p || !p.id) return false;
      return lowerClean.endsWith(p.id.toLowerCase()) || lowerClean.includes(p.id.toLowerCase());
    });
    if (endsWithIdMatch) return endsWithIdMatch;

    // 4. Exact name slug match
    const nameSlugMatch = list.find(
      (p) => p && slugify(p.name) === lowerClean
    );
    if (nameSlugMatch) return nameSlugMatch;
  }

  return undefined;
};
