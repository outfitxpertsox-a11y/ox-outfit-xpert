import { ShopTheLookItem } from '../types';
import { slugify } from './productUrl';

/**
 * Generates a clean, SEO-friendly, unique slug for a Shop The Look outfit.
 * Format: [look-name-slug]--[look-id]
 */
export const generateLookSlug = (look: ShopTheLookItem): string => {
  if (!look) return '';
  const nameSlug = slugify(look.name || 'look');
  const safeId = (look.id || '').trim();
  return nameSlug ? `${nameSlug}--${safeId}` : safeId;
};

/**
 * Returns the shareable URL path for a Shop The Look outfit.
 */
export const getLookUrl = (look: ShopTheLookItem): string => {
  return `/look/${generateLookSlug(look)}`;
};

/**
 * Parses a look identifier from the current window location (path, query, or hash).
 */
export const extractLookSlugFromUrl = (): string | null => {
  if (typeof window === 'undefined') return null;

  const path = window.location.pathname;
  const search = window.location.search;

  // 1. Check path format: /look/:slug or /l/:slug
  const pathMatch = path.match(/^\/(?:look|l)\/([^/?#]+)/i);
  if (pathMatch && pathMatch[1]) {
    return decodeURIComponent(pathMatch[1]).trim();
  }

  // 2. Check query param: ?look=... or ?l=...
  const params = new URLSearchParams(search);
  const qLook = params.get('look') || params.get('l');
  if (qLook && qLook.trim().length > 0) {
    return decodeURIComponent(qLook).trim();
  }

  // 3. Check hash format: #/look/:slug
  const hash = window.location.hash;
  const hashMatch = hash.match(/^#\/?(?:look|l)\/([^/?#]+)/i);
  if (hashMatch && hashMatch[1]) {
    return decodeURIComponent(hashMatch[1]).trim();
  }

  return null;
};

/**
 * Finds a Shop The Look outfit by its composite slug, raw ID, or name slug.
 */
export const findLookByIdentifier = (
  identifier: string,
  looks: ShopTheLookItem[]
): ShopTheLookItem | undefined => {
  if (!identifier || !Array.isArray(looks) || looks.length === 0) return undefined;

  const clean = identifier.trim();
  const lowerClean = clean.toLowerCase();

  // 1. Exact ID match
  const exactIdMatch = looks.find(
    (l) => l && (l.id === clean || l.id.toLowerCase() === lowerClean)
  );
  if (exactIdMatch) return exactIdMatch;

  // 2. Extract embedded ID from composite slug (name--id)
  if (clean.includes('--')) {
    const parts = clean.split('--');
    const possibleId = parts[parts.length - 1].trim();
    const embeddedMatch = looks.find(
      (l) => l && (l.id === possibleId || l.id.toLowerCase() === possibleId.toLowerCase())
    );
    if (embeddedMatch) return embeddedMatch;
  }

  // 3. Substring / suffix match against existing look IDs
  const endsWithMatch = looks.find((l) => {
    if (!l || !l.id) return false;
    return lowerClean.endsWith(l.id.toLowerCase()) || lowerClean.includes(l.id.toLowerCase());
  });
  if (endsWithMatch) return endsWithMatch;

  // 4. Exact name slug match
  return looks.find((l) => l && slugify(l.name) === lowerClean);
};
