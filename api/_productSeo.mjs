import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const DEFAULT_PROJECT_ID = 'striped-gradient-lfbwx';
const DEFAULT_DATABASE_ID = 'ai-studio-sainthighfashion-9d1adbcc-ff83-4c36-a62d-f168af6ea38e';
const DEFAULT_CANONICAL_ORIGIN = 'https://www.outfitxpert.com';
const BRAND_NAME = 'OX - Outfit Xpert';
const PRODUCT_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const CACHE_TTL_MS = 2 * 60 * 1000;
const productCache = new Map();
let cachedFirebaseConfig = null;

function getFirebaseIds() {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;

  let projectId = process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  let databaseId = process.env.FIRESTORE_DATABASE_ID || DEFAULT_DATABASE_ID;

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (parsed?.projectId) projectId = String(parsed.projectId);
      if (parsed?.firestoreDatabaseId) databaseId = String(parsed.firestoreDatabaseId);
    }
  } catch (_) {
    // Fallback to default public project & database IDs
  }

  cachedFirebaseConfig = { projectId, databaseId };
  return cachedFirebaseConfig;
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function generateProductSlug(product) {
  if (!product) return '';
  const nameSlug = slugify(product.name || 'product');
  const safeId = String(product.id || '').trim();
  return `${nameSlug}--${safeId}`;
}

export function extractProductIdFromSlug(rawSlug) {
  const clean = String(rawSlug || '').trim();
  if (!clean) return null;

  if (clean.includes('--')) {
    const parts = clean.split('--');
    const candidate = parts[parts.length - 1].trim();
    if (PRODUCT_ID_RE.test(candidate)) return candidate;
  }

  // Strip common image extensions if called from image route
  const withoutExt = clean.replace(/\.(?:jpe?g|png|webp|gif|avif)$/i, '');
  if (PRODUCT_ID_RE.test(withoutExt)) return withoutExt;

  return null;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const TRUSTED_HOST_PATTERNS = [
  /^(?:www\.)?outfitxpert\.com$/i,
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]+)*\.vercel\.app$/i,
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]+)*\.run\.app$/i,
];

function isTrustedPublicHost(host) {
  if (!host || host.includes('/') || host.includes('@') || host.includes(':')) return false;
  return TRUSTED_HOST_PATTERNS.some((re) => re.test(host));
}

export function resolvePublicOrigin(req) {
  const envUrl = (process.env.PUBLIC_SITE_URL || process.env.CANONICAL_SITE_URL || '').trim();
  if (envUrl && /^https:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }

  const forwardedHost = String(req?.headers?.['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  const hostHeader = String(req?.headers?.host || '')
    .split(',')[0]
    .trim();
  const host = (forwardedHost || hostHeader).toLowerCase();

  if (!host || host === 'outfitxpert.com' || host === 'www.outfitxpert.com') {
    return DEFAULT_CANONICAL_ORIGIN;
  }

  if (isTrustedPublicHost(host)) {
    return `https://${host}`;
  }

  return DEFAULT_CANONICAL_ORIGIN;
}

export function resolveRequestOriginForFetch(req) {
  const vercelUrl = String(process.env.VERCEL_URL || '').trim().toLowerCase();
  if (vercelUrl && isTrustedPublicHost(vercelUrl)) {
    return `https://${vercelUrl}`;
  }

  const forwardedHost = String(req?.headers?.['x-forwarded-host'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const hostHeader = String(req?.headers?.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const host = forwardedHost || hostHeader;

  if (host && isTrustedPublicHost(host)) {
    return `https://${host}`;
  }

  return DEFAULT_CANONICAL_ORIGIN;
}

function decodeFirestoreValue(val) {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const items = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return items.map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    const out = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDocument(docJson, fallbackId = '') {
  const fields = docJson?.fields || {};
  const decoded = {};
  for (const [k, v] of Object.entries(fields)) {
    decoded[k] = decodeFirestoreValue(v);
  }
  if (!decoded.id && typeof docJson?.name === 'string') {
    const segments = docJson.name.split('/');
    decoded.id = segments[segments.length - 1] || fallbackId;
  }
  if (!decoded.id && fallbackId) {
    decoded.id = fallbackId;
  }
  return decoded;
}

export async function fetchProductByIdFromFirestore(productId) {
  const cleanId = String(productId || '').trim();
  if (!PRODUCT_ID_RE.test(cleanId)) return null;

  const cached = productCache.get(cleanId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.product;
  }

  const { projectId, databaseId } = getFirebaseIds();
  const encodedDb = encodeURIComponent(databaseId);
  const encodedId = encodeURIComponent(cleanId);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodedDb}/documents/products/${encodedId}`;

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      if (res.status === 404) {
        productCache.set(cleanId, { product: null, expiresAt: Date.now() + 30 * 1000 });
      }
      return null;
    }
    const json = await res.json();
    const product = decodeFirestoreDocument(json, cleanId);
    if (!product || !product.name) return null;

    productCache.set(cleanId, { product, expiresAt: Date.now() + CACHE_TTL_MS });
    return product;
  } catch (err) {
    console.warn('[SEO] Firestore REST product fetch failed:', err?.message || err);
    return null;
  }
}

export async function resolveProductForSeo(slugOrId) {
  const raw = String(slugOrId || '').trim();
  if (!raw) return null;

  // 1. Fast path: extract embedded ID (e.g., beige-linen-shirt--prod-1794911206693 -> prod-1794911206693)
  const candidateId = extractProductIdFromSlug(raw);
  if (candidateId) {
    const direct = await fetchProductByIdFromFirestore(candidateId);
    if (direct) return direct;
  }

  // 2. Fallback: slug-only match (bounded query)
  const targetSlug = slugify(raw);
  if (!targetSlug) return null;

  try {
    const { projectId, databaseId } = getFirebaseIds();
    const encodedDb = encodeURIComponent(databaseId);
    const listUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodedDb}/documents/products?pageSize=200&mask.fieldPaths=id&mask.fieldPaths=name`;
    const res = await fetch(listUrl, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const json = await res.json();
    const docs = Array.isArray(json?.documents) ? json.documents : [];
    for (const d of docs) {
      const p = decodeFirestoreDocument(d);
      if (p?.name && slugify(p.name) === targetSlug && p.id) {
        return await fetchProductByIdFromFirestore(p.id);
      }
    }
  } catch (_) {
    // Ignore fallback failure
  }
  return null;
}

function getImageExtensionForMime(mimeType) {
  const lower = String(mimeType || '').toLowerCase();
  if (lower === 'image/png') return 'png';
  if (lower === 'image/webp') return 'webp';
  if (lower === 'image/gif') return 'gif';
  if (lower === 'image/avif') return 'avif';
  return 'jpg';
}

function extractImageDimensions(buffer, mimeType) {
  try {
    if (!buffer || buffer.length < 24) return null;
    const lower = String(mimeType || '').toLowerCase();

    // PNG: width @ 16..19, height @ 20..23
    if (
      lower === 'image/png' &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      if (width > 0 && height > 0) return { width, height };
    }

    // JPEG: scan SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15 markers
    if ((lower === 'image/jpeg' || lower === 'image/jpg') && buffer[0] === 0xff && buffer[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset++;
          continue;
        }
        while (offset < buffer.length && buffer[offset] === 0xff) offset++;
        if (offset >= buffer.length) break;
        const marker = buffer[offset++];
        // Standalone markers without length
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          continue;
        }
        if (offset + 2 > buffer.length) break;
        const segmentLength = buffer.readUInt16BE(offset);
        if (segmentLength < 2) break;
        const isSof =
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf);
        if (isSof && offset + 7 <= buffer.length) {
          const height = buffer.readUInt16BE(offset + 3);
          const width = buffer.readUInt16BE(offset + 5);
          if (width > 0 && height > 0) return { width, height };
        }
        offset += segmentLength;
      }
    }
  } catch (_) {
    // Non-fatal dimension parsing error
  }
  return null;
}

export function extractPrimaryProductImage(product) {
  if (!product || !Array.isArray(product.images)) return null;
  const raw = product.images.find((img) => typeof img === 'string' && img.trim().length > 0);
  if (!raw) return null;

  const trimmed = raw.trim();

  // Base64 Data URI stored in Firestore
  const dataUriMatch = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/i);
  if (dataUriMatch) {
    const mimeType = dataUriMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataUriMatch[1].toLowerCase();
    const base64Body = dataUriMatch[2].replace(/\s+/g, '');
    const buffer = Buffer.from(base64Body, 'base64');
    if (buffer.length === 0) return null;
    const ext = getImageExtensionForMime(mimeType);
    const dims = extractImageDimensions(buffer, mimeType);
    const etag = `"${crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 16)}"`;
    return {
      kind: 'buffer',
      buffer,
      mimeType,
      ext,
      width: dims?.width || null,
      height: dims?.height || null,
      etag,
    };
  }

  // External HTTP(S) URL
  if (/^https?:\/\//i.test(trimmed)) {
    const secureUrl = trimmed.replace(/^http:\/\//i, 'https://');
    return {
      kind: 'url',
      url: secureUrl,
      mimeType: null,
      ext: null,
      width: null,
      height: null,
      etag: null,
    };
  }

  // Relative path stored in DB (never use favicon/logo)
  if (trimmed.startsWith('/') && !/favicon|apple-touch-icon/i.test(trimmed)) {
    return {
      kind: 'relative',
      path: trimmed,
      mimeType: null,
      ext: null,
      width: null,
      height: null,
      etag: null,
    };
  }

  return null;
}

export function buildProductSeoMetadata(product, siteOrigin) {
  const origin = String(siteOrigin || DEFAULT_CANONICAL_ORIGIN).replace(/\/+$/, '');
  const productName = String(product.name || '').trim();
  const pageTitle = `${productName} | ${BRAND_NAME}`;

  const rawDesc = String(product.description || '')
    .replace(/Premium atelier product\./gi, 'Premium OX product.')
    .replace(/Premium atelier product/gi, 'Premium OX product')
    .replace(/\s+/g, ' ')
    .trim();

  const description = (
    rawDesc ||
    (product.subtitle ? `${productName} — ${String(product.subtitle).trim()}.` : `${productName} by ${BRAND_NAME}.`)
  ).slice(0, 300);

  const canonicalUrl = `${origin}/product/${generateProductSlug(product)}`;
  const primaryImage = extractPrimaryProductImage(product);

  let imageUrl = null;
  let imageType = null;
  let imageWidth = null;
  let imageHeight = null;

  if (primaryImage) {
    if (primaryImage.kind === 'buffer') {
      imageUrl = `${origin}/api/product-image/${encodeURIComponent(product.id)}.${primaryImage.ext}`;
      imageType = primaryImage.mimeType;
      imageWidth = primaryImage.width;
      imageHeight = primaryImage.height;
    } else if (primaryImage.kind === 'url') {
      imageUrl = primaryImage.url;
    } else if (primaryImage.kind === 'relative') {
      imageUrl = `${origin}${primaryImage.path}`;
    }
  }

  const priceINR = Number(product.retailPriceINR) > 0
    ? Number(product.retailPriceINR)
    : Number(product.priceUSD) > 0
    ? Number(product.priceUSD)
    : null;

  const stockCount = typeof product.stockCount === 'number' ? product.stockCount : null;
  const inStock = stockCount === null ? true : stockCount > 0;

  return {
    productId: product.id,
    productName,
    pageTitle,
    description,
    canonicalUrl,
    imageUrl,
    imageType,
    imageWidth,
    imageHeight,
    priceINR,
    inStock,
    sku: product.sku ? String(product.sku).trim() : String(product.id),
    category: product.category ? String(product.category).trim() : undefined,
  };
}

export function injectProductSeoIntoHtml(baseHtml, product, siteOrigin) {
  if (!baseHtml || !product) return baseHtml;

  const meta = buildProductSeoMetadata(product, siteOrigin);

  // Strip existing static/generic SEO, OpenGraph, Twitter, canonical, and prior product JSON-LD tags
  let cleaned = baseHtml
    .replace(/<title>[\s\S]*?<\/title>\s*/gi, '')
    .replace(/<meta\s+[^>]*name=["']description["'][^>]*\/?>\s*/gi, '')
    .replace(/<meta\s+[^>]*property=["'](?:og|product):[^"']+["'][^>]*\/?>\s*/gi, '')
    .replace(/<meta\s+[^>]*name=["']twitter:[^"']+["'][^>]*\/?>\s*/gi, '')
    .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*\/?>\s*/gi, '')
    .replace(/<script\s+[^>]*id=["']ox-product-jsonld["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const tags = [
    `<title>${escapeHtml(meta.pageTitle)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta property="og:type" content="product" />`,
    `<meta property="og:site_name" content="${escapeHtml(BRAND_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.pageTitle)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
  ];

  if (meta.imageUrl) {
    tags.push(`<meta property="og:image" content="${escapeHtml(meta.imageUrl)}" />`);
    tags.push(`<meta property="og:image:secure_url" content="${escapeHtml(meta.imageUrl)}" />`);
    if (meta.imageType) {
      tags.push(`<meta property="og:image:type" content="${escapeHtml(meta.imageType)}" />`);
    }
    if (meta.imageWidth && meta.imageHeight) {
      tags.push(`<meta property="og:image:width" content="${meta.imageWidth}" />`);
      tags.push(`<meta property="og:image:height" content="${meta.imageHeight}" />`);
    }
    tags.push(`<meta property="og:image:alt" content="${escapeHtml(meta.productName)}" />`);
  }

  tags.push(`<meta property="product:brand" content="${escapeHtml(BRAND_NAME)}" />`);
  tags.push(`<meta property="product:availability" content="${meta.inStock ? 'in stock' : 'out of stock'}" />`);

  if (meta.priceINR !== null) {
    tags.push(`<meta property="product:price:amount" content="${meta.priceINR}" />`);
    tags.push(`<meta property="product:price:currency" content="INR" />`);
    tags.push(`<meta property="og:price:amount" content="${meta.priceINR}" />`);
    tags.push(`<meta property="og:price:currency" content="INR" />`);
  }

  tags.push(`<meta name="twitter:card" content="summary_large_image" />`);
  tags.push(`<meta name="twitter:title" content="${escapeHtml(meta.pageTitle)}" />`);
  tags.push(`<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`);
  if (meta.imageUrl) {
    tags.push(`<meta name="twitter:image" content="${escapeHtml(meta.imageUrl)}" />`);
    tags.push(`<meta name="twitter:image:alt" content="${escapeHtml(meta.productName)}" />`);
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: meta.productName,
    description: meta.description,
    sku: meta.sku,
    url: meta.canonicalUrl,
    brand: {
      '@type': 'Brand',
      name: BRAND_NAME,
    },
    ...(meta.imageUrl ? { image: [meta.imageUrl] } : {}),
    ...(meta.category ? { category: meta.category } : {}),
    ...(meta.priceINR !== null
      ? {
          offers: {
            '@type': 'Offer',
            url: meta.canonicalUrl,
            priceCurrency: 'INR',
            price: String(meta.priceINR),
            availability: meta.inStock
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
          },
        }
      : {}),
  };

  const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  tags.push(`<script id="ox-product-jsonld" type="application/ld+json">${safeJsonLd}</script>`);

  const injection = `\n    ${tags.join('\n    ')}\n`;

  // Insert immediately after <meta name="viewport" ...> or <head>
  if (/<meta\s+[^>]*name=["']viewport["'][^>]*\/?>/i.test(cleaned)) {
    return cleaned.replace(/(<meta\s+[^>]*name=["']viewport["'][^>]*\/?>)/i, `$1${injection}`);
  }
  return cleaned.replace(/<head([^>]*)>/i, `<head$1>${injection}`);
}
