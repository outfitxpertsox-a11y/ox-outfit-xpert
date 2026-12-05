import {
  extractProductIdFromSlug,
  fetchProductByIdFromFirestore,
  extractPrimaryProductImage,
  resolvePublicOrigin,
} from './_productSeo.mjs';

function extractIdFromRequest(req: any): string {
  const qId = req?.query?.id;
  if (typeof qId === 'string' && qId.trim()) return qId.trim();
  if (Array.isArray(qId) && qId[0]) return String(qId[0]).trim();

  const rawUrl = String(req?.url || '');
  const pathname = rawUrl.split('?')[0] || '';
  const match = pathname.match(/\/api\/product-image\/([^/?#]+)/i);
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
    const rawId = extractIdFromRequest(req);
    const productId = extractProductIdFromSlug(rawId);

    if (!productId) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Invalid product ID');
      return;
    }

    const product = await fetchProductByIdFromFirestore(productId);
    if (!product) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Product not found');
      return;
    }

    const primaryImage = extractPrimaryProductImage(product);
    if (!primaryImage) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Product image not available');
      return;
    }

    if (primaryImage.kind === 'url') {
      res.statusCode = 302;
      res.setHeader('Location', primaryImage.url);
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      res.end();
      return;
    }

    if (primaryImage.kind === 'relative') {
      const origin = resolvePublicOrigin(req);
      res.statusCode = 302;
      res.setHeader('Location', `${origin}${primaryImage.path}`);
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      res.end();
      return;
    }

    if (primaryImage.etag && req?.headers?.['if-none-match'] === primaryImage.etag) {
      res.statusCode = 304;
      res.end();
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', primaryImage.mimeType);
    res.setHeader('Content-Length', String(primaryImage.buffer.length));
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (primaryImage.etag) {
      res.setHeader('ETag', primaryImage.etag);
    }

    if (req?.method === 'HEAD') {
      res.end();
      return;
    }

    res.end(primaryImage.buffer);
  } catch (err: any) {
    console.error('[SEO product-image error]', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Internal server error');
  }
}
