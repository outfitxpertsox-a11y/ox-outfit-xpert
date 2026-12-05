import fs from 'fs';
import path from 'path';
import {
  resolveProductForSeo,
  resolvePublicOrigin,
  resolveRequestOriginForFetch,
  injectProductSeoIntoHtml,
} from './_productSeo.mjs';

let cachedBaseHtml: string | null = null;
let cachedBaseHtmlAt = 0;
const HTML_CACHE_TTL_MS = 5 * 60 * 1000;

async function getSpaIndexHtml(req: any): Promise<string | null> {
  if (cachedBaseHtml && Date.now() - cachedBaseHtmlAt < HTML_CACHE_TTL_MS) {
    return cachedBaseHtml;
  }

  // 1. Try local built dist/index.html if present in the bundle
  const localCandidates = [
    path.resolve(process.cwd(), 'dist', 'index.html'),
    path.resolve(process.cwd(), 'index.html'),
  ];
  for (const candidate of localCandidates) {
    try {
      if (fs.existsSync(candidate)) {
        const html = fs.readFileSync(candidate, 'utf8');
        if (html && html.includes('<div id="root">')) {
          cachedBaseHtml = html;
          cachedBaseHtmlAt = Date.now();
          return html;
        }
      }
    } catch (_) {}
  }

  // 2. Fetch static index.html from the same Vercel deployment CDN
  try {
    const fetchOrigin = resolveRequestOriginForFetch(req);
    const res = await fetch(`${fetchOrigin}/index.html`, {
      headers: { Accept: 'text/html' },
    });
    if (res.ok) {
      const html = await res.text();
      if (html && html.includes('<div id="root">')) {
        cachedBaseHtml = html;
        cachedBaseHtmlAt = Date.now();
        return html;
      }
    }
  } catch (err: any) {
    console.warn('[SEO] Failed to fetch base index.html:', err?.message || err);
  }

  return cachedBaseHtml;
}

function extractSlugFromRequest(req: any): string {
  const querySlug = req?.query?.slug || req?.query?.product || req?.query?.p;
  if (typeof querySlug === 'string' && querySlug.trim()) {
    return querySlug.trim();
  }
  if (Array.isArray(querySlug) && querySlug[0]) {
    return String(querySlug[0]).trim();
  }

  const rawUrl = String(req?.url || '');
  const pathname = rawUrl.split('?')[0] || '';
  const match = pathname.match(/^\/(?:product|p)\/([^/?#]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch (_) {
      return match[1].trim();
    }
  }
  return '';
}

export default async function handler(req: any, res: any) {
  try {
    const baseHtml = await getSpaIndexHtml(req);
    if (!baseHtml) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Unable to load storefront HTML.');
      return;
    }

    const slug = extractSlugFromRequest(req);
    const siteOrigin = resolvePublicOrigin(req);
    const product = slug ? await resolveProductForSeo(slug) : null;

    const finalHtml = product
      ? injectProductSeoIntoHtml(baseHtml, product, siteOrigin)
      : baseHtml;

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    res.end(finalHtml);
  } catch (err: any) {
    console.error('[SEO product-page error]', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Internal server error');
  }
}
