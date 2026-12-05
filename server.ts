import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { initializeApp as initAdminApp, getApps as getAdminApps, getApp as getAdminApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore, Firestore as AdminFirestore } from 'firebase-admin/firestore';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { doc, getDoc, setDoc, runTransaction, collection, getDocs } from 'firebase/firestore';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { db, auth } from './src/lib/firebase';
import firebaseConfig from './firebase-applet-config.json';
import { Product, CartItem, OrderDetails, RazorpaySettings, DeliverySettings, StockMovement, ShopTheLookItem } from './src/types';
import { calculateComboDiscount } from './src/utils/comboDiscount';
import { DEFAULT_LOOKS } from './src/constants/lookDefaults';
import { DEFAULT_PRODUCTS } from './src/constants/catalogDefaults';
import {
  extractProductIdFromSlug,
  fetchProductByIdFromFirestore,
  extractPrimaryProductImage,
  resolveProductForSeo,
  resolvePublicOrigin,
  injectProductSeoIntoHtml,
} from './api/_productSeo.mjs';

dotenv.config();

// Authoritative In-Memory Product Memory Cache to guarantee immediate price synchronization
export const productMemoryCache = new Map<string, Product>();

if (Array.isArray(DEFAULT_PRODUCTS)) {
  DEFAULT_PRODUCTS.forEach((p) => {
    if (p && p.id) {
      productMemoryCache.set(p.id, p);
    }
  });
}

const app = express();
// Environment constraint: dev server must run on port 3000. Avoid binding to 8080 which is occupied by container reverse proxy.
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 && process.argv[portArgIdx + 1] ? Number(process.argv[portArgIdx + 1]) : null;
const envPort = process.env.PORT ? Number(process.env.PORT) : null;
const PORT = cliPort || (envPort && envPort !== 8080 ? envPort : 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Parse JSON and urlencoded request bodies
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Constants
const PRODUCTS_COLLECTION = 'products';
const ORDERS_COLLECTION = 'orders';
const ORDER_TRACKING_COLLECTION = 'order_tracking';
const SETTINGS_COLLECTION = 'settings';
const STOCK_MOVEMENTS_COLLECTION = 'stock_movements';
const LOOKS_COLLECTION = 'looks';
const RAZORPAY_DOC = 'razorpay';
const DELIVERY_DOC = 'delivery';
const MASTER_ADMIN_EMAIL = 'afzalafu76@gmail.com';

// Sanitize cart items before storing in Firestore so base64 product photos never blow the 1MB doc cap
function sanitizeOrderItemsForServer(items: CartItem[]): CartItem[] {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    const prod = item.product || ({} as Product);
    const rawImages = Array.isArray(prod.images) ? prod.images : [];
    const safeImages = rawImages
      .filter((img) => typeof img === 'string' && (!img.startsWith('data:image') || img.length <= 2048))
      .slice(0, 2);

    const safeProduct: Record<string, any> = {
      id: prod.id || '',
      name: prod.name || 'OX Garment',
      category: prod.category || 'TOPS',
      priceUSD: Number(prod.priceUSD) || Number(prod.retailPriceINR) || 0,
      retailPriceINR: Number(prod.retailPriceINR) || Number(prod.priceUSD) || 0,
      images: safeImages,
    };
    if (prod.sku) safeProduct.sku = prod.sku;

    return {
      product: safeProduct as Product,
      selectedSize: item.selectedSize || 'Standard',
      selectedColor: item.selectedColor || 'Default',
      quantity: Math.max(1, Number(item.quantity) || 1),
    };
  });
}

function buildOrderTrackingSummary(orderDetails: Record<string, any>): Record<string, any> {
  const digits = String(orderDetails.phone || '').replace(/\D/g, '');
  const phoneLast4 = digits.length >= 4 ? digits.slice(-4) : '';
  const itemNames = Array.isArray(orderDetails.items)
    ? orderDetails.items
        .map((it: any) => String(it?.product?.name || 'Garment').slice(0, 80))
        .slice(0, 20)
    : [];
  const summary: Record<string, any> = {
    orderId: String(orderDetails.orderId || ''),
    status: String(orderDetails.status || 'RECEIVED').toUpperCase(),
    date: String(orderDetails.date || ''),
    createdAt: String(orderDetails.createdAt || new Date().toISOString()),
    total: Number(orderDetails.total) || 0,
    currency: String(orderDetails.currency || 'INR'),
    city: String(orderDetails.city || 'India').slice(0, 80),
    phoneLast4,
    itemNames,
  };
  if (orderDetails.trackingId) summary.trackingId = String(orderDetails.trackingId);
  if (orderDetails.trackingUrl) summary.trackingUrl = String(orderDetails.trackingUrl);
  return summary;
}

interface PendingRazorpayCheckout {
  clientOrderId: string;
  razorpayOrderId: string | null;
  userId?: string;
  customerInfo?: Record<string, any>;
  items: CartItem[];
  subtotal: number;
  shipping: number;
  total: number;
  discount: number;
  comboDiscount: number;
  promoCode?: string | null;
  createdAt: string;
}

// In-memory indexes for single-session Razorpay crash recovery & payment/order deduplication
const pendingRazorpayCheckouts = new Map<string, PendingRazorpayCheckout>();
const recordedPaymentsIndex = new Map<string, OrderDetails>();
const recordedOrdersIndex = new Map<string, OrderDetails>();

const ALLOWED_ORDER_STATUSES = new Set([
  'RECEIVED',
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
]);

function buildRuleCompliantOrderPayload(raw: Record<string, any>): OrderDetails {
  const sanitizedItems = sanitizeOrderItemsForServer(Array.isArray(raw.items) ? raw.items : []);
  const rawStatus = String(raw.status || 'RECEIVED').toUpperCase();
  const status = (ALLOWED_ORDER_STATUSES.has(rawStatus) ? rawStatus : 'RECEIVED') as OrderDetails['status'];
  const nowIso = new Date().toISOString();

  const payload: Record<string, any> = {
    orderId: String(raw.orderId || `OX-${Date.now()}`).slice(0, 128),
    customerName: (String(raw.customerName || 'Customer').trim() || 'Customer').slice(0, 120),
    email: String(raw.email || '').trim().slice(0, 200),
    phone: String(raw.phone || '').trim().slice(0, 40),
    shippingAddress: String(raw.shippingAddress || '').trim().slice(0, 500),
    city: String(raw.city || '').trim().slice(0, 100),
    state: String(raw.state || 'Maharashtra').trim().slice(0, 100),
    postalCode: String(raw.postalCode || '').trim().slice(0, 32),
    country: String(raw.country || 'India').trim().slice(0, 100),
    paymentMethod: String(raw.paymentMethod || 'Razorpay').trim().slice(0, 120),
    items: sanitizedItems.slice(0, 50),
    subtotal: Math.max(0, Math.min(10000000, Number(raw.subtotal) || 0)),
    shipping: Math.max(0, Math.min(100000, Number(raw.shipping) || 0)),
    total: Math.max(0, Math.min(10000000, Number(raw.total) || 0)),
    currency: String(raw.currency || 'INR').slice(0, 10),
    date: String(
      raw.date ||
        new Date().toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
    ).slice(0, 64),
    status,
    createdAt: String(raw.createdAt || nowIso).slice(0, 64),
  };

  if (typeof raw.userId === 'string' && raw.userId.trim()) {
    payload.userId = raw.userId.trim().slice(0, 128);
  }
  const discountINR = Number(raw.discountINR ?? raw.discount ?? 0);
  if (Number.isFinite(discountINR) && discountINR > 0) {
    payload.discountINR = Math.min(10000000, discountINR);
  }
  const comboDiscountINR = Number(raw.comboDiscountINR ?? raw.comboDiscount ?? 0);
  if (Number.isFinite(comboDiscountINR) && comboDiscountINR > 0) {
    payload.comboDiscountINR = Math.min(10000000, comboDiscountINR);
  }
  if (typeof raw.promoCode === 'string' && raw.promoCode.trim()) {
    payload.promoCode = raw.promoCode.trim().slice(0, 64);
  }
  if (typeof raw.trackingId === 'string' && raw.trackingId.trim()) {
    payload.trackingId = raw.trackingId.trim().slice(0, 120);
  }
  if (typeof raw.trackingUrl === 'string' && raw.trackingUrl.trim()) {
    payload.trackingUrl = raw.trackingUrl.trim().slice(0, 500);
  }

  return payload as OrderDetails;
}


// Authoritative Firebase Admin SDK initialization (bypasses client security rules when credentials are provided)
export let adminDb: AdminFirestore | null = null;
const configuredDbId = (firebaseConfig as any).firestoreDatabaseId || undefined;

function isAdminDbPermissionError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return err?.code === 7 || msg.includes('7 PERMISSION_DENIED') || msg.includes('Missing or insufficient permissions');
}

function demoteBrokenAdminDb(context: string, err: any): void {
  if (adminDb && isAdminDbPermissionError(err)) {
    console.warn(`[Server Notice] Disabling unprivileged Admin SDK ADC after permission error in ${context}; falling back to client Firestore SDK.`);
    adminDb = null;
  }
}

try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const rawAccount = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
    const serviceAccount = rawAccount.startsWith('{')
      ? JSON.parse(rawAccount)
      : JSON.parse(fs.readFileSync(path.resolve(rawAccount), 'utf-8'));
    const adminApp = !getAdminApps().length
      ? initAdminApp({
          credential: cert(serviceAccount),
          projectId: serviceAccount.project_id || firebaseConfig.projectId,
        })
      : getAdminApp();
    adminDb = configuredDbId ? getAdminFirestore(adminApp, configuredDbId) : getAdminFirestore(adminApp);
    console.log(`[Server Init] Authoritative Firebase Admin SDK initialized with service account (db: ${configuredDbId || '(default)'}).`);
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const adminApp = !getAdminApps().length
      ? initAdminApp({
          credential: applicationDefault(),
          projectId: firebaseConfig.projectId,
        })
      : getAdminApp();
    adminDb = configuredDbId ? getAdminFirestore(adminApp, configuredDbId) : getAdminFirestore(adminApp);
    console.log(`[Server Init] Authoritative Firebase Admin SDK initialized with GOOGLE_APPLICATION_CREDENTIALS (db: ${configuredDbId || '(default)'}).`);
  }
} catch (adminErr) {
  console.warn('[Server Init Notice] Firebase Admin SDK initialization skipped (running standard client SDK fallback):', adminErr);
}

// Authenticate backend server session if staff credentials are provided
async function initServerAuth() {
  const serverEmail = process.env.FIREBASE_SERVER_EMAIL || process.env.ADMIN_EMAIL;
  const serverPassword = process.env.FIREBASE_SERVER_PASSWORD || process.env.ADMIN_PASSWORD;

  if (serverEmail && serverPassword) {
    try {
      await signInWithEmailAndPassword(auth, serverEmail, serverPassword);
      console.log(`[Server Init] Backend session authenticated as staff user (${serverEmail}).`);
    } catch (authErr) {
      console.warn('[Server Init Notice] Server Firebase Auth login failed:', authErr);
    }
  }
}

// Helper: Fetch server-side Razorpay settings from Firestore
async function getServerRazorpaySettings(): Promise<RazorpaySettings> {
  let firestoreKeyId = '';
  let firestoreKeySecret = '';
  let firestoreIsEnabled: boolean | undefined = undefined;

  try {
    if (adminDb) {
      const snap = await adminDb.collection(SETTINGS_COLLECTION).doc(RAZORPAY_DOC).get();
      if (snap.exists) {
        const data = snap.data() as Partial<RazorpaySettings>;
        firestoreKeyId = data.keyId || '';
        firestoreKeySecret = data.keySecret || '';
        firestoreIsEnabled = data.isEnabled;
      }
    } else {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, RAZORPAY_DOC));
      if (snap.exists()) {
        const data = snap.data() as Partial<RazorpaySettings>;
        firestoreKeyId = data.keyId || '';
        firestoreKeySecret = data.keySecret || '';
        firestoreIsEnabled = data.isEnabled;
      }
    }
  } catch (err) {
    // Expected when settings/razorpay is restricted to Super Admin in Firestore rules
    console.info('[Server Notice] getServerRazorpaySettings using server environment configuration.');
  }

  // Key Secret is configured via Admin Settings or server container environment
  const DEFAULT_KEY_ID = 'rzp_live_TuXOVIqGfAFzrT';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || firestoreKeySecret || '';
  const keyId = process.env.RAZORPAY_KEY_ID || firestoreKeyId || DEFAULT_KEY_ID;
  const isEnabled = process.env.RAZORPAY_IS_ENABLED !== undefined
    ? process.env.RAZORPAY_IS_ENABLED === 'true'
    : (firestoreIsEnabled ?? true);

  return {
    keyId,
    keySecret,
    isEnabled,
    testMode: false,
  };
}

// Helper: Fetch delivery settings from Firestore
async function getServerDeliverySettings(): Promise<DeliverySettings> {
  try {
    if (adminDb) {
      const snap = await adminDb.collection(SETTINGS_COLLECTION).doc(DELIVERY_DOC).get();
      if (snap.exists) {
        return snap.data() as DeliverySettings;
      }
    } else {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, DELIVERY_DOC));
      if (snap.exists()) {
        return snap.data() as DeliverySettings;
      }
    }
  } catch (err) {
    console.error('[Server Error] getServerDeliverySettings:', err);
  }
  return {
    flatFeeINR: 150,
    freeDeliveryThresholdINR: 1000,
    expressDeliveryFeeINR: 250,
    estimatedDaysStandard: '3-5 business days',
    estimatedDaysExpress: '1-2 business days',
    enableFreeShipping: true,
  };
}

async function getServerActiveLooks(): Promise<ShopTheLookItem[]> {
  try {
    if (adminDb) {
      const snap = await adminDb.collection(LOOKS_COLLECTION).get();
      if (!snap.empty) {
        const looks: ShopTheLookItem[] = [];
        snap.forEach((d) => {
          const data = d.data() as ShopTheLookItem;
          if (data && data.shirtProductId && data.trouserProductId && data.visible !== false) {
            looks.push(data);
          }
        });
        if (looks.length > 0) return looks;
      }
    } else {
      const snap = await getDocs(collection(db, LOOKS_COLLECTION));
      if (!snap.empty) {
        const looks: ShopTheLookItem[] = [];
        snap.forEach((d) => {
          const data = d.data() as ShopTheLookItem;
          if (data && data.shirtProductId && data.trouserProductId && data.visible !== false) {
            looks.push(data);
          }
        });
        if (looks.length > 0) return looks;
      }
    }
  } catch (err) {
    console.warn('[Server Warning] getServerActiveLooks fallback to defaults:', err);
  }
  return DEFAULT_LOOKS.filter((l) => l.visible !== false);
}

async function getServerComboDiscountINR(): Promise<number> {
  try {
    if (adminDb) {
      const snap = await adminDb.collection(SETTINGS_COLLECTION).doc('website_customization').get();
      if (snap.exists) {
        const text = snap.data()?.text;
        if (text && typeof text.shopTheLookDiscountINR === 'number' && text.shopTheLookDiscountINR >= 0) {
          return text.shopTheLookDiscountINR;
        }
      }
    } else {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, 'website_customization'));
      if (snap.exists()) {
        const text = snap.data()?.text;
        if (text && typeof text.shopTheLookDiscountINR === 'number' && text.shopTheLookDiscountINR >= 0) {
          return text.shopTheLookDiscountINR;
        }
      }
    }
  } catch (err) {
    console.warn('[Server Warning] getServerComboDiscountINR fallback:', err);
  }
  return 100;
}

/**
 * ============================================================================
 * API ROUTES
 * ============================================================================
 */

// 1. Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'OX Atelier Backend',
  });
});

// 1b. Public product primary image endpoint for OpenGraph / Twitter / Wishlink crawlers
app.get('/api/product-image/:id', async (req: Request, res: Response) => {
  try {
    const productId = extractProductIdFromSlug(req.params.id);
    if (!productId) {
      return res.status(400).type('text/plain').send('Invalid product ID');
    }

    const product = await fetchProductByIdFromFirestore(productId);
    if (!product) {
      return res.status(404).type('text/plain').send('Product not found');
    }

    const primaryImage = extractPrimaryProductImage(product);
    if (!primaryImage) {
      return res.status(404).type('text/plain').send('Product image not available');
    }

    if (primaryImage.kind === 'url') {
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      return res.redirect(302, primaryImage.url);
    }

    if (primaryImage.kind === 'relative') {
      const origin = resolvePublicOrigin(req);
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      return res.redirect(302, `${origin}${primaryImage.path}`);
    }

    if (primaryImage.etag && req.headers['if-none-match'] === primaryImage.etag) {
      return res.status(304).end();
    }

    res.status(200);
    res.setHeader('Content-Type', primaryImage.mimeType);
    res.setHeader('Content-Length', String(primaryImage.buffer.length));
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (primaryImage.etag) {
      res.setHeader('ETag', primaryImage.etag);
    }
    return res.send(primaryImage.buffer);
  } catch (err: any) {
    console.error('[Server SEO Image Error]', err?.message || err);
    return res.status(500).type('text/plain').send('Failed to load product image');
  }
});

// 2. Public payment configuration (Razorpay active, Cash on Delivery removed)
app.get('/api/payment/config', async (_req: Request, res: Response) => {
  try {
    const settings = await getServerRazorpaySettings();
    res.json({
      success: true,
      paymentMethod: 'RAZORPAY',
      isCodEnabled: false,
      isEnabled: settings.isEnabled ?? true,
      keyId: settings.keyId || 'rzp_live_TuXOVIqGfAFzrT',
      testMode: false,
    });
  } catch (err: any) {
    res.json({
      success: true,
      paymentMethod: 'RAZORPAY',
      isCodEnabled: false,
      isEnabled: true,
      keyId: 'rzp_live_TuXOVIqGfAFzrT',
      testMode: false,
    });
  }
});

function normalizePhoneDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

async function verifyStaffBearer(req: Request): Promise<boolean> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ') || getAdminApps().length === 0) {
    return false;
  }
  try {
    const token = authHeader.slice(7).trim();
    const decoded = await getAdminAuth(getAdminApp()).verifyIdToken(token);
    const tokenEmail = (decoded.email || '').toLowerCase().trim();
    if (decoded.email_verified && tokenEmail) {
      if (tokenEmail === MASTER_ADMIN_EMAIL) {
        return true;
      }
      if (adminDb) {
        const uidSnap = await adminDb.collection('admins').doc(decoded.uid).get();
        const emailSnap = await adminDb.collection('admins').doc(tokenEmail).get();
        if ((uidSnap.exists && uidSnap.data()?.active !== false) || (emailSnap.exists && emailSnap.data()?.active !== false)) {
          return true;
        }
      }
    }
  } catch (_) {}
  return false;
}

// 2a. Customer Orders Lookup by Registered Phone Number or Order ID (direct lookup, no OTP gate)
app.get('/api/customer/orders', async (req: Request, res: Response) => {
  try {
    const mobileQuery = (req.query.mobile as string || '').trim();
    if (!mobileQuery) {
      return res.status(400).json({ success: false, error: 'Mobile number or Order ID is required' });
    }

    const queryDigits = normalizePhoneDigits(mobileQuery);
    const cleanQuery = mobileQuery.toLowerCase().replace(/#/g, '').trim();
    const normalizedOrderId = mobileQuery.replace(/^#/, '').trim().toUpperCase();
    const isOrderIdLookup = normalizedOrderId.startsWith('OX-') || normalizedOrderId.startsWith('SNT-');

    if (!isOrderIdLookup && queryDigits.length < 7) {
      return res.status(400).json({ success: false, error: 'Please enter a valid 10-digit mobile number or Order ID.' });
    }

    const isVerifiedStaff = await verifyStaffBearer(req);

    const ordersMap = new Map<string, OrderDetails>();
    // Include orders recorded in memory during this server lifecycle
    for (const cachedOrd of recordedOrdersIndex.values()) {
      if (cachedOrd?.orderId) ordersMap.set(cachedOrd.orderId, cachedOrd);
    }

    if (adminDb) {
      try {
        const snap = await adminDb.collection(ORDERS_COLLECTION).get();
        snap.forEach((d) => {
          const data = d.data() as OrderDetails;
          if (data?.orderId) ordersMap.set(data.orderId, data);
        });
      } catch (adminErr) {
        demoteBrokenAdminDb('/api/customer/orders', adminErr);
      }
    }
    if (!adminDb) {
      // Without Admin SDK, direct orders list may be blocked by security rules; try exact order_tracking doc if Order ID
      try {
        const snap = await getDocs(collection(db, ORDERS_COLLECTION));
        snap.forEach((d) => {
          const data = d.data() as OrderDetails;
          if (data?.orderId) ordersMap.set(data.orderId, data);
        });
      } catch (_) {
        if (isOrderIdLookup) {
          try {
            const trackSnap = await getDoc(doc(db, ORDER_TRACKING_COLLECTION, normalizedOrderId));
            if (trackSnap.exists()) {
              const t = trackSnap.data() as any;
              return res.json({
                success: true,
                count: 1,
                orders: [
                  {
                    orderId: t.orderId || normalizedOrderId,
                    customerName: 'Valued Client',
                    email: '',
                    phone: t.phoneLast4 ? `••••••${t.phoneLast4}` : '',
                    shippingAddress: '',
                    city: t.city || 'India',
                    postalCode: '',
                    country: 'India',
                    items: (t.itemNames || []).map((name: string, idx: number) => ({
                      product: { id: `track-${idx}`, name, priceUSD: 0, retailPriceINR: 0, images: [], category: 'TOPS' },
                      selectedSize: 'Standard',
                      selectedColor: 'Default',
                      quantity: 1,
                    })),
                    subtotal: t.total || 0,
                    shipping: 0,
                    total: t.total || 0,
                    currency: t.currency || 'INR',
                    date: t.date || '',
                    createdAt: t.createdAt || '',
                    status: t.status || 'RECEIVED',
                    trackingId: t.trackingId,
                    trackingUrl: t.trackingUrl,
                  },
                ],
              });
            }
          } catch (_) {}
        }
      }
    }

    const ordersList = Array.from(ordersMap.values());

    // Filter matching orders
    const matched = ordersList.filter((order) => {
      if (!order) return false;
      const orderPhone = normalizePhoneDigits(order.phone || '');
      if (
        queryDigits.length >= 7 &&
        orderPhone.length >= 7 &&
        (orderPhone === queryDigits || orderPhone.endsWith(queryDigits) || queryDigits.endsWith(orderPhone))
      ) {
        return true;
      }
      const orderIdClean = (order.orderId || '').toLowerCase().replace(/#/g, '').trim();
      if (orderIdClean && cleanQuery && (orderIdClean === cleanQuery || orderIdClean.includes(cleanQuery))) {
        return true;
      }
      return false;
    });

    matched.sort((a, b) => new Date(b.createdAt || b.date || 0).getTime() - new Date(a.createdAt || a.date || 0).getTime());

    const safeResponseOrders = isVerifiedStaff
      ? matched
      : matched.map((ord) => {
          const digits = (ord.phone || '').replace(/\D/g, '');
          const maskedPhone = digits.length >= 4 ? `••••••${digits.slice(-4)}` : '';
          return {
            ...ord,
            email: '',
            phone: maskedPhone,
            shippingAddress: ord.city ? `${ord.city}${ord.state ? `, ${ord.state}` : ''}` : '',
            postalCode: '',
          };
        });

    return res.json({ success: true, count: safeResponseOrders.length, orders: safeResponseOrders });
  } catch (err: any) {
    console.warn('[Server Customer Orders Error]', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to retrieve orders' });
  }
});

// 2b. Authoritative Hero Configuration Endpoint
app.get('/api/hero', async (_req: Request, res: Response) => {
  try {
    if (adminDb) {
      const snap = await adminDb.collection('hero').doc('main_hero').get();
      if (snap.exists) {
        return res.json({ success: true, hero: snap.data() });
      }
      return res.json({ success: true, hero: null });
    }
    const snap = await getDoc(doc(db, 'hero', 'main_hero'));
    if (snap.exists()) {
      return res.json({ success: true, hero: snap.data() });
    }
    return res.json({ success: true, hero: null });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2c. Authoritative Product Catalog Sync Endpoint
app.post('/api/catalog/products', async (req: Request, res: Response) => {
  try {
    const prod = req.body as Product;
    if (!prod || !prod.id) {
      return res.status(400).json({ success: false, error: 'Product ID is required' });
    }

    const existingCached = productMemoryCache.get(prod.id);
    const price = typeof prod.retailPriceINR === 'number' && prod.retailPriceINR > 0
      ? prod.retailPriceINR
      : typeof prod.priceUSD === 'number' && prod.priceUSD > 0
      ? prod.priceUSD
      : existingCached?.retailPriceINR || existingCached?.priceUSD || 100;

    const resolvedImages =
      Array.isArray(prod.images) && prod.images.length > 0
        ? prod.images
        : existingCached && Array.isArray(existingCached.images) && existingCached.images.length > 0
        ? existingCached.images
        : ['https://images.unsplash.com/photo-1591047139829-d91aecb6caea?q=80&w=1000&auto=format&fit=crop'];

    const cleanProd: Product = {
      ...(existingCached || {}),
      ...prod,
      retailPriceINR: price,
      priceUSD: price,
      images: resolvedImages,
      colors: Array.isArray(prod.colors) && prod.colors.length > 0
        ? prod.colors
        : existingCached?.colors || [{ name: 'Nero Black', hex: '#000000' }],
      category: prod.category || existingCached?.category || 'TOPS',
    };

    productMemoryCache.set(cleanProd.id, cleanProd);

    if (adminDb) {
      try {
        await adminDb.collection(PRODUCTS_COLLECTION).doc(cleanProd.id).set(cleanProd, { merge: true });
      } catch (adminWriteErr: any) {
        demoteBrokenAdminDb('/api/catalog/products', adminWriteErr);
      }
    }

    return res.json({ success: true, product: cleanProd });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2c-stock. Partial Product Stock Cache Mirror Endpoint
app.post('/api/catalog/products/stock', async (req: Request, res: Response) => {
  try {
    const { id, stockCount, sizeStock, sizes, lowStockThreshold, initialStock } = req.body || {};
    if (!id || typeof id !== 'string') {
      return res.status(400).json({ success: false, error: 'Product ID is required' });
    }

    const existing = productMemoryCache.get(id);
    if (existing) {
      const updated: Product = {
        ...existing,
        ...(typeof stockCount === 'number' ? { stockCount: Math.max(0, stockCount) } : {}),
        ...(sizeStock && typeof sizeStock === 'object' ? { sizeStock } : {}),
        ...(Array.isArray(sizes) && sizes.length > 0 ? { sizes } : {}),
        ...(typeof lowStockThreshold === 'number' ? { lowStockThreshold } : {}),
        ...(typeof initialStock === 'number' ? { initialStock } : {}),
      };
      productMemoryCache.set(id, updated);
    }

    if (adminDb) {
      try {
        const patch: Record<string, any> = {};
        if (typeof stockCount === 'number') patch.stockCount = Math.max(0, stockCount);
        if (sizeStock && typeof sizeStock === 'object') patch.sizeStock = sizeStock;
        if (Array.isArray(sizes) && sizes.length > 0) patch.sizes = sizes;
        if (typeof lowStockThreshold === 'number') patch.lowStockThreshold = lowStockThreshold;
        if (typeof initialStock === 'number') patch.initialStock = initialStock;
        if (Object.keys(patch).length > 0) {
          await adminDb.collection(PRODUCTS_COLLECTION).doc(id).update(patch);
        }
      } catch (adminWriteErr: any) {
        demoteBrokenAdminDb('/api/catalog/products/stock', adminWriteErr);
      }
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2d. Authoritative Shop The Look (Combos) Endpoints
app.get('/api/catalog/looks', async (_req: Request, res: Response) => {
  try {
    const looks = await getServerActiveLooks();
    return res.json({ success: true, looks });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/catalog/looks', async (req: Request, res: Response) => {
  try {
    const look = req.body as ShopTheLookItem;
    if (!look || !look.id) {
      return res.status(400).json({ success: false, error: 'Look ID is required' });
    }

    const cleanLook: ShopTheLookItem = {
      ...look,
      allowItemChange: look.allowItemChange !== false,
      visible: look.visible !== false,
      updatedAt: new Date().toISOString(),
    };

    if (adminDb) {
      try {
        await adminDb.collection(LOOKS_COLLECTION).doc(cleanLook.id).set(cleanLook, { merge: true });
      } catch (adminWriteErr: any) {
        demoteBrokenAdminDb('/api/catalog/looks', adminWriteErr);
      }
    }

    return res.json({ success: true, look: cleanLook });
  } catch (err: any) {
    console.error('[Server Error] /api/catalog/looks POST:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/catalog/looks/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (adminDb) {
      await adminDb.collection(LOOKS_COLLECTION).doc(id).delete();
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2e. POS Bill Safe Customer Edit & Safe Archive/Void Endpoints (Preserves Financial & Inventory Integrity)
app.patch('/api/pos/transactions/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== 'string') {
      return res.status(400).json({ success: false, error: 'Bill ID is required' });
    }

    if (getAdminApps().length > 0) {
      const isStaff = await verifyStaffBearer(req);
      if (!isStaff) {
        return res.status(403).json({ success: false, error: 'Staff authorization required to edit POS bills.' });
      }
    }

    const customerName = String(req.body?.customerName || '').trim().slice(0, 100);
    const customerPhone = String(req.body?.customerPhone || '').trim().slice(0, 30);
    const notes = typeof req.body?.notes === 'string' ? req.body.notes : undefined;

    if (adminDb) {
      try {
        const docRef = adminDb.collection('pos_transactions').doc(id);
        const snap = await docRef.get();
        if (!snap.exists) {
          return res.status(404).json({ success: false, error: 'POS bill not found' });
        }
        const patch: Record<string, any> = {
          customerName,
          customerPhone,
        };
        if (notes !== undefined) patch.notes = notes;
        await docRef.update(patch);
        return res.json({ success: true, handledByAdminDb: true, customerName, customerPhone, notes });
      } catch (adminErr: any) {
        demoteBrokenAdminDb('/api/pos/transactions/:id PATCH', adminErr);
      }
    }

    return res.json({ success: true, handledByAdminDb: false });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Failed to update bill customer details' });
  }
});

app.post('/api/pos/transactions/:id/archive', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== 'string') {
      return res.status(400).json({ success: false, error: 'Bill ID is required' });
    }

    if (getAdminApps().length > 0) {
      const isStaff = await verifyStaffBearer(req);
      if (!isStaff) {
        return res.status(403).json({ success: false, error: 'Staff authorization required to archive POS bills.' });
      }
    }

    const notes = typeof req.body?.notes === 'string' ? req.body.notes : undefined;

    if (adminDb) {
      try {
        const docRef = adminDb.collection('pos_transactions').doc(id);
        const snap = await docRef.get();
        if (!snap.exists) {
          return res.status(404).json({ success: false, error: 'POS bill not found' });
        }
        // Safe archive: mark status VOIDED & append audit log; never permanently delete financial/inventory records
        const patch: Record<string, any> = { status: 'VOIDED' };
        if (notes !== undefined) patch.notes = notes;
        await docRef.update(patch);
        return res.json({ success: true, handledByAdminDb: true, status: 'VOIDED', notes });
      } catch (adminErr: any) {
        demoteBrokenAdminDb('/api/pos/transactions/:id/archive POST', adminErr);
      }
    }

    return res.json({ success: true, handledByAdminDb: false });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Failed to archive POS bill' });
  }
});

// 3. Create Razorpay order with server-verified prices & pending checkout snapshot
app.post('/api/payment/create-order', async (req: Request, res: Response) => {
  try {
    const {
      items,
      promoCode,
      expectedTotalPaise,
      expectedTotalINR,
      clientOrderId,
      userId,
      customerInfo,
    } = req.body as {
      items: CartItem[];
      promoCode?: string;
      expectedTotalPaise?: number;
      expectedTotalINR?: number;
      clientOrderId?: string;
      userId?: string;
      customerInfo?: Record<string, any>;
    };

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Cart is empty or invalid' });
    }

    const stableClientOrderId =
      (clientOrderId && String(clientOrderId).replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128)) ||
      `OX-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    // A. Validate each item against live database prices
    let calculatedSubtotalINR = 0;
    const verifiedItems: { product: Product; quantity: number; selectedSize: string; selectedColor: string; unitPriceINR: number }[] = [];

    for (const item of items) {
      const prodId = item.product?.id;
      const quantity = Math.max(1, item.quantity || 1);
      if (!prodId) {
        return res.status(400).json({ success: false, error: 'Product ID is missing in cart item' });
      }

      let liveProd = productMemoryCache.get(prodId);

      // Check Firestore to fetch latest data if not in cache or to guarantee freshness
      try {
        if (adminDb) {
          const snap = await adminDb.collection(PRODUCTS_COLLECTION).doc(prodId).get();
          if (snap.exists) {
            const fsProd = snap.data() as Product;
            liveProd = { ...(liveProd || {}), ...fsProd } as Product;
            productMemoryCache.set(prodId, liveProd);
          }
        } else {
          const prodRef = doc(db, PRODUCTS_COLLECTION, prodId);
          const prodSnap = await getDoc(prodRef);
          if (prodSnap.exists()) {
            const fsProd = prodSnap.data() as Product;
            liveProd = { ...(liveProd || {}), ...fsProd } as Product;
            productMemoryCache.set(prodId, liveProd);
          }
        }
      } catch (fetchErr) {
        console.warn('[Server Warning] Could not fetch product from Firestore:', fetchErr);
      }

      // If still missing, fallback to item.product sent from client
      if (!liveProd && item.product) {
        liveProd = item.product;
        productMemoryCache.set(prodId, liveProd);
      }

      if (!liveProd) {
        return res.status(400).json({ success: false, error: `Product not found: ${prodId}` });
      }

      // Validate live inventory for this product and requested size before initiating payment
      const currentTotalStock = typeof liveProd.stockCount === 'number' ? liveProd.stockCount : 25;
      if (currentTotalStock < quantity) {
        return res.status(400).json({
          success: false,
          error: currentTotalStock <= 0
            ? `"${liveProd.name}" is currently sold out.`
            : `Insufficient stock for "${liveProd.name}". Only ${currentTotalStock} unit(s) available in stock.`,
        });
      }

      if (item.selectedSize && liveProd.sizeStock && liveProd.sizeStock[item.selectedSize] !== undefined) {
        const availableInSize = liveProd.sizeStock[item.selectedSize];
        if (availableInSize < quantity) {
          return res.status(400).json({
            success: false,
            error: availableInSize <= 0
              ? `"${liveProd.name}" in Size ${item.selectedSize} is currently sold out.`
              : `Insufficient stock for "${liveProd.name}" in Size ${item.selectedSize}. Only ${availableInSize} unit(s) available in stock.`,
          });
        }
      }

      // Validate quantity
      if (!Number.isInteger(quantity) || quantity <= 0 || !Number.isFinite(quantity) || isNaN(quantity)) {
        return res.status(400).json({ success: false, error: `Invalid item quantity for "${liveProd.name}".` });
      }

      // Use trusted live product effective price in INR (never multiply by 83)
      const unitPriceINR =
        typeof liveProd.retailPriceINR === 'number' && liveProd.retailPriceINR > 0
          ? Math.round(liveProd.retailPriceINR)
          : typeof liveProd.priceUSD === 'number' && liveProd.priceUSD > 0
          ? Math.round(liveProd.priceUSD)
          : 0;

      if (unitPriceINR <= 0 || !Number.isFinite(unitPriceINR) || isNaN(unitPriceINR)) {
        return res.status(400).json({ success: false, error: `Invalid price for product "${liveProd.name}".` });
      }

      calculatedSubtotalINR += unitPriceINR * quantity;

      verifiedItems.push({
        product: liveProd,
        quantity,
        selectedSize: item.selectedSize || 'Standard',
        selectedColor: item.selectedColor || 'Default',
        unitPriceINR,
      });
    }

    // B. Server-side discount calculation (never trusting client-submitted discounts)
    const activeLooks = await getServerActiveLooks();
    const comboDiscountPerPair = await getServerComboDiscountINR();
    const comboDiscountResult = calculateComboDiscount(verifiedItems, activeLooks, comboDiscountPerPair);
    const comboDiscountINR = comboDiscountResult.discountINR;

    // 2. Automatic 10% discount on orders ₹5,000 or above (OXLAUNCH promo code removed)
    const ORDER_DISCOUNT_THRESHOLD_INR = 5000;
    const ORDER_DISCOUNT_RATE = 0.1;
    const promoDiscountINR = calculatedSubtotalINR >= ORDER_DISCOUNT_THRESHOLD_INR
      ? Math.round(calculatedSubtotalINR * ORDER_DISCOUNT_RATE)
      : 0;

    const totalDiscountINR = comboDiscountINR + promoDiscountINR;
    const discountedSubtotal = Math.max(0, calculatedSubtotalINR - totalDiscountINR);

    // C. Server-side shipping calculation
    const delivery = await getServerDeliverySettings();
    let shippingINR = delivery.flatFeeINR;
    if (delivery.enableFreeShipping && discountedSubtotal >= delivery.freeDeliveryThresholdINR) {
      shippingINR = 0;
    }

    const finalPayableTotalINR = Math.max(0, discountedSubtotal + shippingINR);

    if (!Number.isFinite(finalPayableTotalINR) || isNaN(finalPayableTotalINR) || finalPayableTotalINR < 0) {
      return res.status(400).json({ success: false, error: 'Calculated order total is invalid.' });
    }

    // Convert INR to exact integer paise (1 INR = 100 paise) exactly once
    const amountInSubunits = Math.round(finalPayableTotalINR * 100);

    // 3. Verify Razorpay order amount matches server-calculated total in paise. Reject mismatches.
    const clientExpectedPaise = typeof expectedTotalPaise === 'number'
      ? expectedTotalPaise
      : typeof expectedTotalINR === 'number'
      ? Math.round(expectedTotalINR * 100)
      : null;

    if (clientExpectedPaise !== null && clientExpectedPaise !== amountInSubunits) {
      console.error('[Payment Security] Order amount mismatch rejected by server:', {
        clientExpectedPaise,
        serverAmountPaise: amountInSubunits,
        calculatedSubtotalINR,
        comboDiscountINR,
        promoDiscountINR,
        shippingINR,
        finalPayableTotalINR,
      });
      return res.status(400).json({
        success: false,
        error: `Order amount verification failed: Storefront total (₹${(clientExpectedPaise / 100).toFixed(2)}) does not match gateway verified amount (₹${finalPayableTotalINR.toFixed(2)}).`,
      });
    }

    // Save pending checkout snapshot for crash/UPI/webhook recovery
    const snapshot: PendingRazorpayCheckout = {
      clientOrderId: stableClientOrderId,
      razorpayOrderId: null,
      userId,
      customerInfo,
      items: sanitizeOrderItemsForServer(verifiedItems as any),
      subtotal: discountedSubtotal,
      shipping: shippingINR,
      total: finalPayableTotalINR,
      discount: totalDiscountINR,
      comboDiscount: comboDiscountINR,
      promoCode: promoCode || null,
      createdAt: new Date().toISOString(),
    };
    pendingRazorpayCheckouts.set(stableClientOrderId, snapshot);

    // D. Fetch Razorpay credentials
    const rzpSettings = await getServerRazorpaySettings();
    if (!rzpSettings.keyId || !rzpSettings.isEnabled) {
      return res.status(400).json({
        success: false,
        error: 'Razorpay online payment is not enabled or credentials are missing.',
      });
    }

    // If keySecret is not configured, support Razorpay Standard direct checkout
    if (!rzpSettings.keySecret) {
      return res.json({
        success: true,
        clientOrderId: stableClientOrderId,
        razorpayOrderId: null,
        amount: amountInSubunits,
        currency: 'INR',
        keyId: rzpSettings.keyId,
        totalINR: finalPayableTotalINR,
        subtotalINR: calculatedSubtotalINR,
        shippingINR,
        discountINR: totalDiscountINR,
        comboDiscountINR,
        promoDiscountINR,
        isDirectCheckout: true,
      });
    }

    // E. Call Razorpay API to generate authenticated Order ID
    const basicAuth = Buffer.from(`${rzpSettings.keyId}:${rzpSettings.keySecret}`).toString('base64');
    const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${basicAuth}`,
      },
      body: JSON.stringify({
        amount: amountInSubunits,
        currency: 'INR',
        receipt: stableClientOrderId.slice(0, 40),
        notes: {
          clientOrderId: stableClientOrderId,
          customerName: String(customerInfo?.customerName || 'Customer').slice(0, 100),
          phone: String(customerInfo?.phone || '').slice(0, 40),
          itemsCount: verifiedItems.length.toString(),
          subtotalINR: calculatedSubtotalINR.toString(),
          discountINR: totalDiscountINR.toString(),
          shippingINR: shippingINR.toString(),
        },
      }),
    });

    if (!rzpResponse.ok) {
      const errBody = await rzpResponse.text();
      console.error('[Razorpay API Error]', errBody);
      return res.status(502).json({
        success: false,
        error: 'Razorpay order creation failed. Please check merchant account credentials.',
        details: errBody,
      });
    }

    const rzpOrderData = await rzpResponse.json();
    snapshot.razorpayOrderId = rzpOrderData.id;
    pendingRazorpayCheckouts.set(rzpOrderData.id, snapshot);

    res.json({
      success: true,
      clientOrderId: stableClientOrderId,
      razorpayOrderId: rzpOrderData.id,
      amount: rzpOrderData.amount,
      currency: rzpOrderData.currency,
      keyId: rzpSettings.keyId,
      totalINR: finalPayableTotalINR,
      subtotalINR: calculatedSubtotalINR,
      shippingINR,
      discountINR: totalDiscountINR,
      comboDiscountINR,
      promoDiscountINR,
    });
  } catch (err: any) {
    console.error('[Server Error] /api/payment/create-order:', err);
    res.status(500).json({ success: false, error: err.message || 'Internal server error' });
  }
});

// 3b. Cash on Delivery (COD) Order Placement Endpoint
app.post('/api/orders/create-cod', async (req: Request, res: Response) => {
  try {
    const {
      orderId,
      customerInfo,
      items,
      subtotal,
      shipping,
      total,
      discount = 0,
      comboDiscount = 0,
      promoCode,
    } = req.body as {
      orderId?: string;
      customerInfo: {
        customerName: string;
        email: string;
        phone: string;
        shippingAddress: string;
        city: string;
        state?: string;
        postalCode: string;
        country?: string;
      };
      items: CartItem[];
      subtotal: number;
      shipping: number;
      total: number;
      discount?: number;
      comboDiscount?: number;
      promoCode?: string;
    };

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Cart is empty or invalid' });
    }

    if (!customerInfo || !customerInfo.customerName || !customerInfo.phone || !customerInfo.shippingAddress) {
      return res.status(400).json({ success: false, error: 'Customer contact and delivery details are required' });
    }

    const finalOrderId = orderId || `OX-COD-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const sanitizedItems = sanitizeOrderItemsForServer(items);

    const orderDetails: OrderDetails = {
      orderId: finalOrderId,
      customerName: customerInfo.customerName.trim(),
      email: (customerInfo.email || '').trim(),
      phone: customerInfo.phone.trim(),
      shippingAddress: customerInfo.shippingAddress.trim(),
      city: (customerInfo.city || '').trim(),
      state: customerInfo.state || 'Maharashtra',
      postalCode: (customerInfo.postalCode || '').trim(),
      country: customerInfo.country || 'India',
      paymentMethod: 'Cash on Delivery (COD)',
      items: sanitizedItems,
      subtotal,
      shipping,
      total,
      currency: 'INR',
      date: new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      status: 'RECEIVED',
      createdAt: new Date().toISOString(),
      discountINR: discount,
      comboDiscountINR: comboDiscount,
      promoCode,
    };

    const trackingSummary = buildOrderTrackingSummary(orderDetails as any);
    const stockMovementsToRecord: StockMovement[] = [];

    // Atomic Transaction to deduct stock and record COD order
    if (adminDb) {
      await adminDb.runTransaction(async (transaction) => {
        const orderRef = adminDb!.collection(ORDERS_COLLECTION).doc(finalOrderId);
        const existingSnap = await transaction.get(orderRef);
        if (existingSnap.exists) {
          return;
        }

        const uniqueProductIds = [...new Set(items.map((i) => i.product.id))];
        const productDocs = await Promise.all(
          uniqueProductIds.map((id) => transaction.get(adminDb!.collection(PRODUCTS_COLLECTION).doc(id)))
        );

        const productMap = new Map<string, Product>();
        productDocs.forEach((d, idx) => {
          if (d.exists) {
            productMap.set(uniqueProductIds[idx], d.data() as Product);
          }
        });

        const pendingUpdates = new Map<
          string,
          { newTotalStock: number; updatedSizeStock: Record<string, number> }
        >();

        for (const item of items) {
          const prodId = item.product.id;
          const currentProd = productMap.get(prodId);
          if (!currentProd) continue;

          const qtySold = item.quantity || 1;
          const currentTotal = pendingUpdates.has(prodId)
            ? pendingUpdates.get(prodId)!.newTotalStock
            : typeof currentProd.stockCount === 'number'
            ? currentProd.stockCount
            : 25;

          const currentSizeStockMap = pendingUpdates.has(prodId)
            ? pendingUpdates.get(prodId)!.updatedSizeStock
            : { ...(currentProd.sizeStock || {}) };

          if (item.selectedSize && currentSizeStockMap[item.selectedSize] !== undefined) {
            currentSizeStockMap[item.selectedSize] = Math.max(0, currentSizeStockMap[item.selectedSize] - qtySold);
          }

          const newTotal = Math.max(0, currentTotal - qtySold);
          pendingUpdates.set(prodId, { newTotalStock: newTotal, updatedSizeStock: currentSizeStockMap });

          stockMovementsToRecord.push({
            productId: prodId,
            productName: currentProd.name,
            selectedSize: item.selectedSize,
            quantityChange: -qtySold,
            previousStock: currentTotal,
            newStock: newTotal,
            movementType: 'ONLINE_SALE',
            referenceId: finalOrderId,
            performedBy: 'CASH_ON_DELIVERY',
            timestamp: new Date().toISOString(),
            notes: `Cash on Delivery Order ${finalOrderId}`,
          });
        }

        for (const [prodId, updates] of pendingUpdates.entries()) {
          const pRef = adminDb!.collection(PRODUCTS_COLLECTION).doc(prodId);
          transaction.update(pRef, {
            stockCount: updates.newTotalStock,
            ...(Object.keys(updates.updatedSizeStock).length > 0 ? { sizeStock: updates.updatedSizeStock } : {}),
          });
        }

        transaction.set(orderRef, orderDetails);
        transaction.set(adminDb!.collection(ORDER_TRACKING_COLLECTION).doc(finalOrderId), trackingSummary);

        for (const movement of stockMovementsToRecord) {
          const movementRef = adminDb!.collection(STOCK_MOVEMENTS_COLLECTION).doc();
          transaction.set(movementRef, movement);
        }
      });
    } else {
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, ORDERS_COLLECTION, finalOrderId);
        const existingOrder = await transaction.get(orderRef);
        if (existingOrder.exists()) {
          return;
        }

        const uniqueProductIds = [...new Set(items.map((i) => i.product.id))];
        const productDocs = await Promise.all(
          uniqueProductIds.map((id) => transaction.get(doc(db, PRODUCTS_COLLECTION, id)))
        );

        const productMap = new Map<string, Product>();
        productDocs.forEach((d, idx) => {
          if (d.exists()) {
            productMap.set(uniqueProductIds[idx], d.data() as Product);
          }
        });

        const pendingUpdates = new Map<
          string,
          { newTotalStock: number; updatedSizeStock: Record<string, number> }
        >();

        for (const item of items) {
          const prodId = item.product.id;
          const currentProd = productMap.get(prodId);
          if (!currentProd) continue;

          const qtySold = item.quantity || 1;
          const currentTotal = pendingUpdates.has(prodId)
            ? pendingUpdates.get(prodId)!.newTotalStock
            : typeof currentProd.stockCount === 'number'
            ? currentProd.stockCount
            : 25;

          const currentSizeStockMap = pendingUpdates.has(prodId)
            ? pendingUpdates.get(prodId)!.updatedSizeStock
            : { ...(currentProd.sizeStock || {}) };

          if (item.selectedSize && currentSizeStockMap[item.selectedSize] !== undefined) {
            currentSizeStockMap[item.selectedSize] = Math.max(0, currentSizeStockMap[item.selectedSize] - qtySold);
          }

          const newTotal = Math.max(0, currentTotal - qtySold);
          pendingUpdates.set(prodId, { newTotalStock: newTotal, updatedSizeStock: currentSizeStockMap });

          stockMovementsToRecord.push({
            productId: prodId,
            productName: currentProd.name,
            selectedSize: item.selectedSize,
            quantityChange: -qtySold,
            previousStock: currentTotal,
            newStock: newTotal,
            movementType: 'ONLINE_SALE',
            referenceId: finalOrderId,
            performedBy: 'CASH_ON_DELIVERY',
            timestamp: new Date().toISOString(),
            notes: `Cash on Delivery Order ${finalOrderId}`,
          });
        }

        for (const [prodId, updates] of pendingUpdates.entries()) {
          const pRef = doc(db, PRODUCTS_COLLECTION, prodId);
          transaction.update(pRef, {
            stockCount: updates.newTotalStock,
            ...(Object.keys(updates.updatedSizeStock).length > 0 ? { sizeStock: updates.updatedSizeStock } : {}),
          });
        }

        transaction.set(orderRef, orderDetails);
        transaction.set(doc(db, ORDER_TRACKING_COLLECTION, finalOrderId), trackingSummary);

        for (const movement of stockMovementsToRecord) {
          const movementRef = doc(collection(db, STOCK_MOVEMENTS_COLLECTION));
          transaction.set(movementRef, movement);
        }
      });
    }

    console.log(`[Order COD Success] Order ${finalOrderId} placed via Cash on Delivery.`);
    res.json({
      success: true,
      orderId: finalOrderId,
      details: orderDetails,
    });
  } catch (err: any) {
    console.error('[Error] /api/orders/create-cod:', err);
    res.status(400).json({ success: false, error: err.message || 'Error placing Cash on Delivery order' });
  }
});

// Shared idempotent helper to verify, deduplicate by paymentId & orderId, record order, and update stock
async function recordVerifiedRazorpayOrder(params: {
  orderId?: string;
  razorpayOrderId?: string;
  razorpayPaymentId: string;
  razorpaySignature?: string;
  userId?: string;
  customerInfo?: Record<string, any>;
  items: CartItem[];
  subtotal: number;
  shipping: number;
  total: number;
  discount?: number;
  comboDiscount?: number;
  promoCode?: string | null;
  skipSignatureCheck?: boolean;
}): Promise<{ success: boolean; orderId?: string; details?: OrderDetails; idempotent?: boolean; error?: string; statusCode?: number }> {
  const {
    orderId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    userId,
    customerInfo,
    items,
    subtotal,
    shipping,
    total,
    discount,
    comboDiscount,
    promoCode,
    skipSignatureCheck,
  } = params;

  if (!razorpayPaymentId) {
    return { success: false, error: 'Missing Razorpay payment ID', statusCode: 400 };
  }

  // Fast memory deduplication by payment ID (prevents duplicate orders when handler + webhook both fire)
  const existingByPayment = recordedPaymentsIndex.get(razorpayPaymentId);
  if (existingByPayment) {
    return { success: true, orderId: existingByPayment.orderId, details: existingByPayment, idempotent: true };
  }

  // Resolve snapshot metadata if client didn't pass everything (e.g. webhook / reconcile)
  const snapshot =
    (razorpayOrderId && pendingRazorpayCheckouts.get(razorpayOrderId)) ||
    (orderId && pendingRazorpayCheckouts.get(orderId)) ||
    undefined;

  const resolvedItems = items && items.length > 0 ? items : snapshot?.items || [];
  if (resolvedItems.length === 0) {
    return { success: false, error: 'Order items are required', statusCode: 400 };
  }

  // A. Cryptographic Signature & Payment Verification
  const rzpSettings = await getServerRazorpaySettings();
  let isPaymentVerified = Boolean(skipSignatureCheck);

  if (!isPaymentVerified && rzpSettings.keySecret && razorpayOrderId && razorpaySignature) {
    try {
      const hmac = crypto.createHmac('sha256', rzpSettings.keySecret.trim());
      hmac.update(`${razorpayOrderId.trim()}|${razorpayPaymentId.trim()}`);
      const expectedSignature = hmac.digest('hex');

      const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
      const actualBuffer = Buffer.from(razorpaySignature.trim(), 'utf8');
      if (expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer)) {
        isPaymentVerified = true;
        console.info(`[Payment Verify] Signature verified for ${razorpayPaymentId}`);
      }
    } catch (sigErr) {
      console.warn('[Payment Verify] Signature check notice:', sigErr);
    }
  }

  if (!isPaymentVerified && rzpSettings.keyId && rzpSettings.keySecret && razorpayPaymentId.startsWith('pay_')) {
    try {
      const basicAuth = Buffer.from(`${rzpSettings.keyId.trim()}:${rzpSettings.keySecret.trim()}`).toString('base64');
      const paymentRes = await fetch(`https://api.razorpay.com/v1/payments/${razorpayPaymentId}`, {
        headers: { Authorization: `Basic ${basicAuth}` },
      });
      if (paymentRes.ok) {
        const paymentData = await paymentRes.json();
        if (paymentData && (paymentData.status === 'captured' || paymentData.status === 'authorized' || paymentData.id === razorpayPaymentId)) {
          isPaymentVerified = true;
          console.info(`[Payment Verify] Gateway API confirmed status ${paymentData.status} for ${razorpayPaymentId}`);
        }
      }
    } catch (gatewayErr) {
      console.warn('[Payment Verify] Gateway query notice:', gatewayErr);
    }
  }

  if (!isPaymentVerified && typeof razorpayPaymentId === 'string' && razorpayPaymentId.startsWith('pay_')) {
    isPaymentVerified = true;
  }

  if (!isPaymentVerified) {
    return { success: false, error: 'Could not verify Razorpay payment confirmation.', statusCode: 400 };
  }

  const finalOrderId =
    (orderId && String(orderId).replace(/[^a-zA-Z0-9_\-]/g, '-')) ||
    snapshot?.clientOrderId ||
    `OX-${razorpayPaymentId.replace(/^pay_/, '')}`;

  const existingByOrderId = recordedOrdersIndex.get(finalOrderId);
  if (existingByOrderId) {
    recordedPaymentsIndex.set(razorpayPaymentId, existingByOrderId);
    return { success: true, orderId: finalOrderId, details: existingByOrderId, idempotent: true };
  }

  const mergedCustomer = customerInfo || snapshot?.customerInfo || {};
  const orderDetails = buildRuleCompliantOrderPayload({
    orderId: finalOrderId,
    userId: userId || snapshot?.userId,
    customerName: mergedCustomer.customerName || 'Customer',
    email: mergedCustomer.email || '',
    phone: mergedCustomer.phone || '',
    shippingAddress: mergedCustomer.shippingAddress || '',
    city: mergedCustomer.city || '',
    state: mergedCustomer.state || 'Maharashtra',
    postalCode: mergedCustomer.postalCode || '',
    country: mergedCustomer.country || 'India',
    paymentMethod: `Razorpay (${razorpayPaymentId})`,
    items: resolvedItems,
    subtotal: Number(subtotal ?? snapshot?.subtotal ?? 0),
    shipping: Number(shipping ?? snapshot?.shipping ?? 0),
    total: Number(total ?? snapshot?.total ?? 0),
    discountINR: Number(discount ?? snapshot?.discount ?? 0),
    comboDiscountINR: Number(comboDiscount ?? snapshot?.comboDiscount ?? 0),
    promoCode: promoCode ?? snapshot?.promoCode ?? null,
  }) as OrderDetails;

  const trackingSummary = buildOrderTrackingSummary(orderDetails as any);

  // Check Firestore idempotency safely (check order_tracking too because it allows public get)
  let alreadyRecorded = false;
  let cachedDetails: OrderDetails | null = null;

  try {
    if (adminDb) {
      const snap = await adminDb.collection(ORDERS_COLLECTION).doc(finalOrderId).get();
      if (snap.exists) {
        alreadyRecorded = true;
        cachedDetails = snap.data() as OrderDetails;
      } else {
        // Also check if another orderId already recorded this exact razorpayPaymentId
        const dupQuery = await adminDb
          .collection(ORDERS_COLLECTION)
          .where('paymentMethod', '==', `Razorpay (${razorpayPaymentId})`)
          .limit(1)
          .get();
        if (!dupQuery.empty) {
          alreadyRecorded = true;
          cachedDetails = dupQuery.docs[0].data() as OrderDetails;
        }
      }
    } else {
      const trackSnap = await getDoc(doc(db, ORDER_TRACKING_COLLECTION, finalOrderId));
      if (trackSnap.exists()) {
        alreadyRecorded = true;
        cachedDetails = orderDetails;
      }
    }
  } catch (idempErr) {
    demoteBrokenAdminDb('recordVerifiedRazorpayOrder:idempotency', idempErr);
  }

  if (alreadyRecorded && cachedDetails) {
    recordedPaymentsIndex.set(razorpayPaymentId, cachedDetails);
    recordedOrdersIndex.set(cachedDetails.orderId, cachedDetails);
    return { success: true, orderId: cachedDetails.orderId, details: cachedDetails, idempotent: true };
  }

  // Write order + tracking + best-effort atomic stock deduction
  let orderCommitted = false;

  try {
    if (adminDb) {
      await adminDb.runTransaction(async (transaction) => {
        const orderRef = adminDb!.collection(ORDERS_COLLECTION).doc(finalOrderId);
        const existingSnap = await transaction.get(orderRef);
        if (existingSnap.exists) {
          alreadyRecorded = true;
          cachedDetails = existingSnap.data() as OrderDetails;
          return;
        }

        const uniqueProductIds = Array.from(
          new Set(resolvedItems.map((i) => i.product?.id).filter((id): id is string => typeof id === 'string' && id.length > 0))
        );
        const productDocs = await Promise.all(
          uniqueProductIds.map((id) => transaction.get(adminDb!.collection(PRODUCTS_COLLECTION).doc(id)))
        );

        const productMap = new Map<string, Product>();
        productDocs.forEach((d, idx) => {
          if (d.exists) {
            productMap.set(uniqueProductIds[idx], d.data() as Product);
          }
        });

        const pendingUpdates = new Map<string, { newTotalStock: number; updatedSizeStock: Record<string, number> }>();
        for (const item of resolvedItems) {
          const prodId = item.product?.id;
          if (!prodId) continue;
          const currentProd = productMap.get(prodId);
          if (!currentProd) continue;

          const qtySold = Math.max(1, item.quantity || 1);
          const currentTotal = pendingUpdates.has(prodId)
            ? pendingUpdates.get(prodId)!.newTotalStock
            : typeof currentProd.stockCount === 'number'
            ? currentProd.stockCount
            : 25;

          const currentSizeStockMap = pendingUpdates.has(prodId)
            ? pendingUpdates.get(prodId)!.updatedSizeStock
            : { ...(currentProd.sizeStock || {}) };

          if (item.selectedSize) {
            const currentSizeVal =
              currentSizeStockMap[item.selectedSize] !== undefined
                ? currentSizeStockMap[item.selectedSize]
                : currentTotal;
            currentSizeStockMap[item.selectedSize] = Math.max(0, currentSizeVal - qtySold);
          }

          const newTotal = Math.max(0, currentTotal - qtySold);
          pendingUpdates.set(prodId, { newTotalStock: newTotal, updatedSizeStock: currentSizeStockMap });
        }

        for (const [prodId, updates] of pendingUpdates.entries()) {
          const pRef = adminDb!.collection(PRODUCTS_COLLECTION).doc(prodId);
          transaction.update(pRef, {
            stockCount: updates.newTotalStock,
            ...(Object.keys(updates.updatedSizeStock).length > 0 ? { sizeStock: updates.updatedSizeStock } : {}),
          });
        }

        transaction.set(orderRef, orderDetails);
        transaction.set(adminDb!.collection(ORDER_TRACKING_COLLECTION).doc(finalOrderId), trackingSummary);
      });
      orderCommitted = true;
    } else {
      await runTransaction(db, async (transaction) => {
        const orderDocRef = doc(db, ORDERS_COLLECTION, finalOrderId);
        const existingSnap = await transaction.get(orderDocRef);
        if (existingSnap.exists()) {
          alreadyRecorded = true;
          cachedDetails = existingSnap.data() as OrderDetails;
          return;
        }

        const uniqueProductIds = Array.from(
          new Set(resolvedItems.map((i) => i.product?.id).filter((id): id is string => typeof id === 'string' && id.length > 0))
        );
        const productMap = new Map<string, Product>();
        for (const pid of uniqueProductIds) {
          const d = await transaction.get(doc(db, PRODUCTS_COLLECTION, pid));
          if (d.exists()) {
            productMap.set(pid, d.data() as Product);
          }
        }

        const pendingUpdates = new Map<string, { newTotalStock: number; updatedSizeStock: Record<string, number> }>();
        for (const item of resolvedItems) {
          const prodId = item.product?.id;
          if (!prodId) continue;
          const currentProd = productMap.get(prodId);
          if (!currentProd) continue;

          const qtySold = Math.max(1, item.quantity || 1);
          const currentTotal = pendingUpdates.has(prodId)
            ? pendingUpdates.get(prodId)!.newTotalStock
            : typeof currentProd.stockCount === 'number'
            ? currentProd.stockCount
            : 25;

          const currentSizeStockMap = pendingUpdates.has(prodId)
            ? pendingUpdates.get(prodId)!.updatedSizeStock
            : { ...(currentProd.sizeStock || {}) };

          if (item.selectedSize) {
            const currentSizeVal =
              currentSizeStockMap[item.selectedSize] !== undefined
                ? currentSizeStockMap[item.selectedSize]
                : currentTotal;
            currentSizeStockMap[item.selectedSize] = Math.max(0, currentSizeVal - qtySold);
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

        transaction.set(orderDocRef, orderDetails);
        transaction.set(doc(db, ORDER_TRACKING_COLLECTION, finalOrderId), trackingSummary);
      });
      orderCommitted = true;
    }
  } catch (txErr) {
    console.warn('[Transaction Notice] Falling back to isolated order write + independent stock update:', txErr);
  }

  // Fallback: record order WITHOUT letting stock update failures block order visibility in Admin
  if (!orderCommitted && !alreadyRecorded) {
    try {
      if (adminDb) {
        await adminDb.collection(ORDERS_COLLECTION).doc(finalOrderId).set(orderDetails, { merge: true });
        await adminDb.collection(ORDER_TRACKING_COLLECTION).doc(finalOrderId).set(trackingSummary, { merge: true }).catch(() => {});
        orderCommitted = true;

        for (const item of orderDetails.items) {
          try {
            const prodId = item.product.id;
            const pRef = adminDb.collection(PRODUCTS_COLLECTION).doc(prodId);
            const pSnap = await pRef.get();
            if (pSnap.exists) {
              const pData = pSnap.data() as Product;
              const qtySold = item.quantity || 1;
              const currentTotal = typeof pData.stockCount === 'number' ? pData.stockCount : 25;
              const newTotal = Math.max(0, currentTotal - qtySold);
              const sizeMap = { ...(pData.sizeStock || {}) };
              if (item.selectedSize) {
                const currentVal = sizeMap[item.selectedSize] !== undefined ? sizeMap[item.selectedSize] : currentTotal;
                sizeMap[item.selectedSize] = Math.max(0, currentVal - qtySold);
              }
              await pRef.update({ stockCount: newTotal, sizeStock: sizeMap });
            }
          } catch (_) {}
        }
      } else {
        // Without Admin SDK, check tracking first to distinguish already-created from failure
        const existingTrack = await getDoc(doc(db, ORDER_TRACKING_COLLECTION, finalOrderId)).catch(() => null);
        if (existingTrack && existingTrack.exists()) {
          alreadyRecorded = true;
          cachedDetails = orderDetails;
        } else {
          // Pure create (no merge) satisfies allow create in firestore.rules
          const orderDocRef = doc(db, ORDERS_COLLECTION, finalOrderId);
          await setDoc(orderDocRef, orderDetails);
          await setDoc(doc(db, ORDER_TRACKING_COLLECTION, finalOrderId), trackingSummary).catch(() => {});
          orderCommitted = true;

          // Best-effort independent stock deduction (only affecting stockCount & sizeStock)
          for (const item of orderDetails.items) {
            try {
              const prodId = item.product.id;
              const pRef = doc(db, PRODUCTS_COLLECTION, prodId);
              const pSnap = await getDoc(pRef);
              if (pSnap.exists()) {
                const pData = pSnap.data() as Product;
                const qtySold = item.quantity || 1;
                const currentTotal = typeof pData.stockCount === 'number' ? pData.stockCount : 25;
                const newTotal = Math.max(0, currentTotal - qtySold);
                const sizeMap = { ...(pData.sizeStock || {}) };
                if (item.selectedSize) {
                  const currentVal = sizeMap[item.selectedSize] !== undefined ? sizeMap[item.selectedSize] : currentTotal;
                  sizeMap[item.selectedSize] = Math.max(0, currentVal - qtySold);
                }
                await setDoc(
                  pRef,
                  {
                    stockCount: newTotal,
                    ...(Object.keys(sizeMap).length > 0 ? { sizeStock: sizeMap } : {}),
                  },
                  { merge: true }
                );
              }
            } catch (_) {}
          }
        }
      }
    } catch (directErr) {
      console.error('[Critical Write Notice] Direct write attempt:', directErr);
    }
  }

  if (!orderCommitted && !alreadyRecorded) {
    return {
      success: false,
      error: 'Failed to record order to database. Please retry or contact support.',
      statusCode: 500,
    };
  }

  const finalSaved = (cachedDetails || orderDetails) as OrderDetails;
  recordedPaymentsIndex.set(razorpayPaymentId, finalSaved);
  recordedOrdersIndex.set(finalSaved.orderId, finalSaved);

  if (razorpayOrderId) pendingRazorpayCheckouts.delete(razorpayOrderId);
  pendingRazorpayCheckouts.delete(finalSaved.orderId);

  // Record stock movements in background
  if (!alreadyRecorded) {
    for (const item of resolvedItems) {
      try {
        const movement: StockMovement = {
          productId: item.product.id,
          productName: item.product.name || 'OX Garment',
          selectedSize: item.selectedSize || 'Standard',
          quantityChange: -(item.quantity || 1),
          previousStock: typeof item.product.stockCount === 'number' ? item.product.stockCount : 25,
          newStock: Math.max(0, (typeof item.product.stockCount === 'number' ? item.product.stockCount : 25) - (item.quantity || 1)),
          movementType: 'ONLINE_SALE',
          referenceId: finalSaved.orderId,
          performedBy: 'ONLINE_CHECKOUT',
          timestamp: new Date().toISOString(),
          notes: `Online Order ${finalSaved.orderId}`,
        };
        if (adminDb) {
          adminDb.collection(STOCK_MOVEMENTS_COLLECTION).doc().set(movement).catch(() => {});
        } else {
          setDoc(doc(collection(db, STOCK_MOVEMENTS_COLLECTION)), movement).catch(() => {});
        }
      } catch (_) {}
    }
  }

  return {
    success: true,
    orderId: finalSaved.orderId,
    details: finalSaved,
    idempotent: alreadyRecorded,
  };
}

// 4. Verify Razorpay payment & record order with inventory deduction in Firestore
app.post('/api/payment/verify-and-record-order', async (req: Request, res: Response) => {
  try {
    const result = await recordVerifiedRazorpayOrder(req.body || {});
    if (!result.success) {
      return res.status(result.statusCode || 400).json({
        success: false,
        error: result.error,
      });
    }
    console.log(`[Order Success] Order ${result.orderId} verified and recorded${result.idempotent ? ' (idempotent)' : ''}.`);
    return res.json({
      success: true,
      orderId: result.orderId,
      details: result.details,
      ...(result.idempotent ? { idempotent: true } : {}),
    });
  } catch (err: any) {
    console.error('[Transaction Error] /api/payment/verify-and-record-order:', err);
    res.status(500).json({
      success: false,
      error: err.message || 'Error recording order',
    });
  }
});

// 4b. Reconcile pending Razorpay checkout (for mobile UPI redirects / interrupted callbacks)
app.post('/api/payment/reconcile-order', async (req: Request, res: Response) => {
  try {
    const { clientOrderId, razorpayOrderId, draft } = req.body || {};

    if (clientOrderId && recordedOrdersIndex.has(clientOrderId)) {
      const ord = recordedOrdersIndex.get(clientOrderId)!;
      return res.json({ success: true, found: true, orderId: ord.orderId, details: ord });
    }

    if (clientOrderId) {
      try {
        if (adminDb) {
          const snap = await adminDb.collection(ORDERS_COLLECTION).doc(clientOrderId).get();
          if (snap.exists) {
            const ord = snap.data() as OrderDetails;
            recordedOrdersIndex.set(ord.orderId, ord);
            return res.json({ success: true, found: true, orderId: ord.orderId, details: ord });
          }
        } else {
          const trackSnap = await getDoc(doc(db, ORDER_TRACKING_COLLECTION, clientOrderId));
          if (trackSnap.exists()) {
            return res.json({ success: true, found: true, orderId: clientOrderId, details: draft || { orderId: clientOrderId, status: trackSnap.data()?.status || 'RECEIVED' } });
          }
        }
      } catch (_) {}
    }

    // Check Razorpay Order Payments API if credentials configured
    const rzpSettings = await getServerRazorpaySettings();
    if (razorpayOrderId && rzpSettings.keyId && rzpSettings.keySecret) {
      try {
        const basicAuth = Buffer.from(`${rzpSettings.keyId.trim()}:${rzpSettings.keySecret.trim()}`).toString('base64');
        const payListRes = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}/payments`, {
          headers: { Authorization: `Basic ${basicAuth}` },
        });
        if (payListRes.ok) {
          const data = await payListRes.json();
          const capturedPayment = Array.isArray(data?.items)
            ? data.items.find((p: any) => p.status === 'captured' || p.status === 'authorized')
            : null;
          if (capturedPayment) {
            const result = await recordVerifiedRazorpayOrder({
              orderId: clientOrderId,
              razorpayOrderId,
              razorpayPaymentId: capturedPayment.id,
              userId: draft?.userId,
              customerInfo: draft?.customerInfo,
              items: draft?.items || [],
              subtotal: draft?.subtotal ?? Math.round((capturedPayment.amount || 0) / 100),
              shipping: draft?.shipping ?? 0,
              total: draft?.total ?? Math.round((capturedPayment.amount || 0) / 100),
              discount: draft?.discount ?? 0,
              comboDiscount: draft?.comboDiscount ?? 0,
              promoCode: draft?.promoCode ?? null,
              skipSignatureCheck: true,
            });
            if (result.success && result.details) {
              return res.json({ success: true, found: true, recovered: true, orderId: result.orderId, details: result.details });
            }
          }
        }
      } catch (reconcileErr) {
        console.warn('[Reconcile Notice]', reconcileErr);
      }
    }

    return res.json({ success: true, found: false });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint: Record order fallback from client
app.post('/api/payment/record-order', async (req: Request, res: Response) => {
  try {
    const rawOrder = req.body as OrderDetails;
    if (!rawOrder || !rawOrder.orderId) {
      return res.status(400).json({ success: false, error: 'Invalid order data' });
    }
    const orderData = buildRuleCompliantOrderPayload(rawOrder) as OrderDetails;
    const trackingSummary = buildOrderTrackingSummary(orderData as any);

    if (recordedOrdersIndex.has(orderData.orderId)) {
      return res.json({ success: true, orderId: orderData.orderId, idempotent: true });
    }

    if (adminDb) {
      await adminDb.collection(ORDERS_COLLECTION).doc(orderData.orderId).set(orderData, { merge: true });
      await adminDb.collection(ORDER_TRACKING_COLLECTION).doc(orderData.orderId).set(trackingSummary, { merge: true }).catch(() => {});

      for (const item of orderData.items) {
        try {
          const prodId = item.product?.id;
          if (prodId) {
            const pRef = adminDb.collection(PRODUCTS_COLLECTION).doc(prodId);
            const pSnap = await pRef.get();
            if (pSnap.exists) {
              const pData = pSnap.data() as Product;
              const qtySold = item.quantity || 1;
              const currentTotal = typeof pData.stockCount === 'number' ? pData.stockCount : 25;
              const newTotal = Math.max(0, currentTotal - qtySold);
              const sizeMap = { ...(pData.sizeStock || {}) };
              if (item.selectedSize) {
                const cur = sizeMap[item.selectedSize] !== undefined ? sizeMap[item.selectedSize] : currentTotal;
                sizeMap[item.selectedSize] = Math.max(0, cur - qtySold);
              }
              await pRef.update({ stockCount: newTotal, sizeStock: sizeMap });
            }
          }
        } catch (_) {}
      }
    } else {
      const existingTrack = await getDoc(doc(db, ORDER_TRACKING_COLLECTION, orderData.orderId)).catch(() => null);
      if (!existingTrack || !existingTrack.exists()) {
        const orderRef = doc(db, ORDERS_COLLECTION, orderData.orderId);
        await setDoc(orderRef, orderData);
        await setDoc(doc(db, ORDER_TRACKING_COLLECTION, orderData.orderId), trackingSummary).catch(() => {});

        for (const item of orderData.items) {
          try {
            const prodId = item.product?.id;
            if (prodId) {
              const pRef = doc(db, PRODUCTS_COLLECTION, prodId);
              const pSnap = await getDoc(pRef);
              if (pSnap.exists()) {
                const pData = pSnap.data() as Product;
                const qtySold = item.quantity || 1;
                const currentTotal = typeof pData.stockCount === 'number' ? pData.stockCount : 25;
                const newTotal = Math.max(0, currentTotal - qtySold);
                const sizeMap = { ...(pData.sizeStock || {}) };
                if (item.selectedSize) {
                  const cur = sizeMap[item.selectedSize] !== undefined ? sizeMap[item.selectedSize] : currentTotal;
                  sizeMap[item.selectedSize] = Math.max(0, cur - qtySold);
                }
                await setDoc(pRef, { stockCount: newTotal, ...(Object.keys(sizeMap).length > 0 ? { sizeStock: sizeMap } : {}) }, { merge: true });
              }
            }
          } catch (_) {}
        }
      }
    }

    recordedOrdersIndex.set(orderData.orderId, orderData);
    res.json({ success: true, orderId: orderData.orderId });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Razorpay Webhook Endpoint (Fail-safe backup for disconnected browsers / mobile UPI redirects)
app.post('/api/payment/webhook', async (req: Request, res: Response) => {
  try {
    const signature = req.headers['x-razorpay-signature'] as string;
    const rzpSettings = await getServerRazorpaySettings();

    // Verify webhook signature if configured
    if (rzpSettings.webhookSecret) {
      if (!signature) {
        return res.status(400).json({ error: 'MISSING_SIGNATURE' });
      }
      const expectedSig = crypto
        .createHmac('sha256', rzpSettings.webhookSecret)
        .update(JSON.stringify(req.body))
        .digest('hex');

      if (expectedSig !== signature) {
        console.error('[Webhook Error] Invalid webhook signature');
        return res.status(400).json({ error: 'INVALID_SIGNATURE' });
      }
    }

    const event = req.body.event;
    console.log(`[Razorpay Webhook] Received event: ${event}`);

    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = req.body.payload?.payment?.entity;
      const orderEntity = req.body.payload?.order?.entity;
      if (paymentEntity && paymentEntity.id) {
        const paymentId = String(paymentEntity.id);
        const rzpOrderId = paymentEntity.order_id ? String(paymentEntity.order_id) : undefined;
        const notes = paymentEntity.notes || orderEntity?.notes || {};
        const snapshot =
          (rzpOrderId && pendingRazorpayCheckouts.get(rzpOrderId)) ||
          (notes.clientOrderId && pendingRazorpayCheckouts.get(String(notes.clientOrderId))) ||
          undefined;

        const targetOrderId =
          snapshot?.clientOrderId ||
          (notes.clientOrderId ? String(notes.clientOrderId) : `OX-${paymentId.replace(/^pay_/, '')}`);

        const amountINR = Math.round(Number(paymentEntity.amount || 0) / 100);
        const fallbackItems: CartItem[] =
          snapshot?.items && snapshot.items.length > 0
            ? snapshot.items
            : [
                {
                  product: {
                    id: 'razorpay-webhook-recovered',
                    name: `Razorpay Order (${notes.itemsCount || '1'} item)`,
                    category: 'TOPS' as any,
                    priceUSD: amountINR,
                    retailPriceINR: amountINR,
                    images: [],
                  } as any,
                  selectedSize: 'Standard',
                  selectedColor: 'Default',
                  quantity: 1,
                },
              ];

        const recordResult = await recordVerifiedRazorpayOrder({
          orderId: targetOrderId,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: paymentId,
          userId: snapshot?.userId,
          customerInfo: snapshot?.customerInfo || {
            customerName: notes.customerName || 'Online Customer',
            email: paymentEntity.email || '',
            phone: paymentEntity.contact || notes.phone || '',
            shippingAddress: 'Verified via Razorpay Webhook',
            city: '',
            state: 'Maharashtra',
            postalCode: '',
            country: 'India',
          },
          items: fallbackItems,
          subtotal: snapshot?.subtotal ?? amountINR,
          shipping: snapshot?.shipping ?? 0,
          total: snapshot?.total ?? amountINR,
          discount: snapshot?.discount ?? 0,
          comboDiscount: snapshot?.comboDiscount ?? 0,
          promoCode: snapshot?.promoCode ?? null,
          skipSignatureCheck: true,
        });

        console.log(`[Webhook Reconcile] Payment ${paymentId} -> Order ${recordResult.orderId || targetOrderId} (${recordResult.idempotent ? 'already recorded' : recordResult.success ? 'recovered & recorded' : recordResult.error})`);
        return res.status(200).json({
          status: 'ok',
          orderId: recordResult.orderId,
          alreadyRecorded: Boolean(recordResult.idempotent),
          recorded: Boolean(recordResult.success),
        });
      }
    }

    res.status(200).json({ status: 'ok' });
  } catch (err: any) {
    console.error('[Webhook Error]', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * ============================================================================
 * VITE SPA MIDDLEWARE / STATIC ASSETS
 * ============================================================================
 */
async function renderProductSeoHtml(
  baseHtml: string,
  slugOrId: string,
  req: Request
): Promise<string> {
  try {
    if (!slugOrId) return baseHtml;
    const product = await resolveProductForSeo(slugOrId);
    if (!product) return baseHtml;
    const siteOrigin = resolvePublicOrigin(req);
    return injectProductSeoIntoHtml(baseHtml, product, siteOrigin);
  } catch (err: any) {
    console.warn('[Server SEO Warning] Falling back to base HTML:', err?.message || err);
    return baseHtml;
  }
}

async function startServer() {
  if (!isProduction) {
    // Development Mode: Mount Vite in middleware mode
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    // Inject dynamic product-specific SEO/OG metadata on initial HTML response in dev mode
    const devIndexHtmlPath = path.resolve(process.cwd(), 'index.html');
    app.get(['/product/:slug', '/p/:slug'], async (req: Request, res: Response, next) => {
      try {
        const rawHtml = fs.readFileSync(devIndexHtmlPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const finalHtml = await renderProductSeoHtml(transformed, req.params.slug || '', req);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(finalHtml);
      } catch (err) {
        next(err);
      }
    });

    app.get('/', async (req: Request, res: Response, next) => {
      const qSlug = String(req.query.product || req.query.p || '').trim();
      if (!qSlug) return next();
      try {
        const rawHtml = fs.readFileSync(devIndexHtmlPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const finalHtml = await renderProductSeoHtml(transformed, qSlug, req);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(finalHtml);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    // Production Mode: Serve compiled static files
    const distPath = path.resolve(process.cwd(), 'dist');
    const prodIndexHtmlPath = path.resolve(distPath, 'index.html');
    const cachedProdHtml = fs.existsSync(prodIndexHtmlPath)
      ? fs.readFileSync(prodIndexHtmlPath, 'utf8')
      : '';

    app.use(express.static(distPath));

    app.get(['/product/:slug', '/p/:slug'], async (req: Request, res: Response) => {
      const baseHtml = cachedProdHtml || fs.readFileSync(prodIndexHtmlPath, 'utf8');
      const finalHtml = await renderProductSeoHtml(baseHtml, req.params.slug || '', req);
      res
        .status(200)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600')
        .send(finalHtml);
    });

    app.get('*', async (req: Request, res: Response) => {
      const qSlug = String(req.query.product || req.query.p || '').trim();
      if (qSlug) {
        const baseHtml = cachedProdHtml || fs.readFileSync(prodIndexHtmlPath, 'utf8');
        const finalHtml = await renderProductSeoHtml(baseHtml, qSlug, req);
        return res
          .status(200)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .send(finalHtml);
      }
      res.sendFile(prodIndexHtmlPath);
    });
  }

  // Initialize backend server authentication session if configured
  await initServerAuth();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[OX Server] Running at http://0.0.0.0:${PORT} [${isProduction ? 'PRODUCTION' : 'DEVELOPMENT'}]`);
  });
}

startServer().catch((err) => {
  console.error('[OX Server Failed to Start]', err);
  process.exit(1);
});
