import { collection, getDocs, limit, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { POSTransaction } from '../types';
import { resolveBillCustomer } from '../services/posService';
import { OperationType, handleFirestoreError } from '../services/firestoreService';
import { safeGetItem, safeSetItem } from './storage';

export interface POSCustomerRecord {
  key: string;
  name: string;
  phone: string;
  phoneDigits: string;
  local10Digits: string;
  visits: number;
  lastSeenAt: string;
  source: 'POS' | 'ONLINE' | 'SAVED';
}

const STORAGE_KEY = 'ox_pos_customer_directory_v1';
const MAX_CACHED_CUSTOMERS = 500;

let onlineCustomersCache: POSCustomerRecord[] | null = null;
let onlineCustomersPromise: Promise<POSCustomerRecord[]> | null = null;

export function extractDigits(value: string): string {
  return String(value || '').replace(/\D/g, '');
}

/**
 * Normalizes phone digits to a canonical 10-digit Indian local number when possible
 * (strips leading 91 or 0), otherwise returns all digits.
 */
export function normalizeLocalPhoneDigits(value: string): string {
  const digits = extractDigits(value);
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

function buildCustomerKey(name: string, phone: string): string {
  const localDigits = normalizeLocalPhoneDigits(phone);
  if (localDigits.length >= 5) {
    return `ph:${localDigits}`;
  }
  const cleanName = name.trim().toLowerCase();
  return cleanName ? `nm:${cleanName}` : '';
}

function isPlaceholderName(name: string): boolean {
  const n = name.trim().toLowerCase();
  return !n || n === 'walk-in guest' || n === 'walk-in customer' || n === 'guest' || n === 'customer';
}

export function loadSavedPOSCustomers(): POSCustomerRecord[] {
  try {
    const raw = safeGetItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c) => c && typeof c === 'object' && (c.name || c.phone))
      .map((c) => {
        const phone = String(c.phone || '').trim();
        const name = String(c.name || '').trim();
        const phoneDigits = extractDigits(phone);
        const local10Digits = normalizeLocalPhoneDigits(phone);
        return {
          key: String(c.key || buildCustomerKey(name, phone)),
          name,
          phone,
          phoneDigits,
          local10Digits,
          visits: Math.max(1, Number(c.visits) || 1),
          lastSeenAt: String(c.lastSeenAt || ''),
          source: (c.source === 'ONLINE' || c.source === 'POS' ? c.source : 'SAVED') as POSCustomerRecord['source'],
        };
      })
      .filter((c) => Boolean(c.key));
  } catch {
    return [];
  }
}

export function persistPOSCustomers(records: POSCustomerRecord[]): void {
  try {
    const trimmed = records.slice(0, MAX_CACHED_CUSTOMERS);
    safeSetItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Storage full or unavailable
  }
}

export function upsertSavedPOSCustomer(
  existingList: POSCustomerRecord[],
  nameInput: string,
  phoneInput: string,
  source: POSCustomerRecord['source'] = 'SAVED'
): POSCustomerRecord[] {
  const name = nameInput.trim();
  const phone = phoneInput.trim();
  const key = buildCustomerKey(name, phone);
  if (!key) return existingList;

  const phoneDigits = extractDigits(phone);
  const local10Digits = normalizeLocalPhoneDigits(phone);
  const nowIso = new Date().toISOString();

  const next = [...existingList];
  const idx = next.findIndex((c) => c.key === key || (local10Digits.length >= 10 && c.local10Digits === local10Digits));

  if (idx >= 0) {
    const prev = next[idx];
    next[idx] = {
      ...prev,
      key: prev.key || key,
      name: !isPlaceholderName(name) ? name : prev.name,
      phone: phone || prev.phone,
      phoneDigits: phoneDigits || prev.phoneDigits,
      local10Digits: local10Digits || prev.local10Digits,
      visits: prev.visits + 1,
      lastSeenAt: nowIso,
      source: source === 'SAVED' ? prev.source : source,
    };
  } else {
    next.unshift({
      key,
      name,
      phone,
      phoneDigits,
      local10Digits,
      visits: 1,
      lastSeenAt: nowIso,
      source,
    });
  }

  persistPOSCustomers(next);
  return next;
}

/**
 * Merges locally saved customers, live POS transactions, and once-fetched online orders
 * into a single deduplicated customer directory sorted by recency & visits.
 */
export function mergeCustomerDirectories(
  savedCustomers: POSCustomerRecord[],
  posTransactions: POSTransaction[],
  onlineCustomers: POSCustomerRecord[]
): POSCustomerRecord[] {
  const map = new Map<string, POSCustomerRecord>();

  const addRecord = (
    nameRaw: string,
    phoneRaw: string,
    lastSeenAt: string,
    source: POSCustomerRecord['source'],
    visitsIncrement = 1
  ) => {
    const name = String(nameRaw || '').trim();
    const phone = String(phoneRaw || '').trim();
    if (isPlaceholderName(name) && extractDigits(phone).length < 5) return;

    const key = buildCustomerKey(name, phone);
    if (!key) return;

    const phoneDigits = extractDigits(phone);
    const local10Digits = normalizeLocalPhoneDigits(phone);
    const existing = map.get(key);

    if (existing) {
      const incomingTime = lastSeenAt ? Date.parse(lastSeenAt) || 0 : 0;
      const existingTime = existing.lastSeenAt ? Date.parse(existing.lastSeenAt) || 0 : 0;
      const incomingNewer = incomingTime >= existingTime;

      existing.visits += visitsIncrement;
      if (incomingNewer && !isPlaceholderName(name)) {
        existing.name = name;
      } else if (isPlaceholderName(existing.name) && !isPlaceholderName(name)) {
        existing.name = name;
      }
      if (!existing.phone && phone) {
        existing.phone = phone;
        existing.phoneDigits = phoneDigits;
        existing.local10Digits = local10Digits;
      }
      if (incomingNewer && lastSeenAt) {
        existing.lastSeenAt = lastSeenAt;
      }
    } else {
      map.set(key, {
        key,
        name: isPlaceholderName(name) ? '' : name,
        phone,
        phoneDigits,
        local10Digits,
        visits: Math.max(1, visitsIncrement),
        lastSeenAt: lastSeenAt || '',
        source,
      });
    }
  };

  for (const c of savedCustomers) {
    addRecord(c.name, c.phone, c.lastSeenAt, c.source, Math.max(1, c.visits));
  }

  for (const txn of posTransactions) {
    const resolved = resolveBillCustomer(txn);
    addRecord(resolved.customerName, resolved.customerPhone, txn.timestamp || '', 'POS', 1);
  }

  for (const c of onlineCustomers) {
    addRecord(c.name, c.phone, c.lastSeenAt, 'ONLINE', Math.max(1, c.visits));
  }

  return Array.from(map.values()).sort((a, b) => {
    const tA = a.lastSeenAt ? Date.parse(a.lastSeenAt) || 0 : 0;
    const tB = b.lastSeenAt ? Date.parse(b.lastSeenAt) || 0 : 0;
    if (tB !== tA) return tB - tA;
    return b.visits - a.visits;
  });
}

/**
 * Fetches up to 200 existing online order customers ONCE per browser session
 * to enrich Store Billing auto-fill without repeated Firestore reads.
 */
export async function fetchOnlineCustomersOnce(): Promise<POSCustomerRecord[]> {
  if (onlineCustomersCache) return onlineCustomersCache;
  if (onlineCustomersPromise) return onlineCustomersPromise;

  onlineCustomersPromise = (async () => {
    try {
      const snap = await getDocs(query(collection(db, 'orders'), limit(200)));
      const map = new Map<string, POSCustomerRecord>();
      snap.docs.forEach((d) => {
        const data = d.data() as any;
        const name = String(data.customerName || '').trim();
        const phone = String(data.phone || '').trim();
        const key = buildCustomerKey(name, phone);
        if (!key) return;
        const existing = map.get(key);
        const lastSeenAt = String(data.createdAt || data.date || '');
        if (existing) {
          existing.visits += 1;
          if (!existing.name && !isPlaceholderName(name)) existing.name = name;
          if (!existing.phone && phone) {
            existing.phone = phone;
            existing.phoneDigits = extractDigits(phone);
            existing.local10Digits = normalizeLocalPhoneDigits(phone);
          }
        } else {
          map.set(key, {
            key,
            name: isPlaceholderName(name) ? '' : name,
            phone,
            phoneDigits: extractDigits(phone),
            local10Digits: normalizeLocalPhoneDigits(phone),
            visits: 1,
            lastSeenAt,
            source: 'ONLINE',
          });
        }
      });
      onlineCustomersCache = Array.from(map.values());
      return onlineCustomersCache;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'orders');
      return [];
    } finally {
      onlineCustomersPromise = null;
    }
  })();

  return onlineCustomersPromise;
}

/**
 * Searches saved customers:
 * - Phone mode: triggers once >= 5 digits are entered (prefix matches prioritized).
 * - Name mode: triggers once >= 2 characters are entered (prefix & word matches prioritized).
 */
export function searchPOSCustomers(
  customers: POSCustomerRecord[],
  rawQuery: string,
  mode: 'phone' | 'name',
  maxResults = 6
): POSCustomerRecord[] {
  if (mode === 'phone') {
    const queryDigits = normalizeLocalPhoneDigits(rawQuery);
    const rawDigits = extractDigits(rawQuery);
    const activeDigits = queryDigits.length >= 5 ? queryDigits : rawDigits;
    if (activeDigits.length < 5) return [];

    const scored: { customer: POSCustomerRecord; score: number }[] = [];
    for (const c of customers) {
      if (!c.phoneDigits && !c.local10Digits) continue;
      const localMatch = c.local10Digits;
      const rawMatch = c.phoneDigits;

      if (localMatch === activeDigits || rawMatch === rawDigits) {
        scored.push({ customer: c, score: 100 });
      } else if (localMatch.startsWith(activeDigits) || rawMatch.startsWith(rawDigits)) {
        scored.push({ customer: c, score: 80 });
      } else if (localMatch.includes(activeDigits) || rawMatch.includes(rawDigits)) {
        scored.push({ customer: c, score: 50 });
      }
    }

    return scored
      .sort((a, b) => b.score - a.score || b.customer.visits - a.customer.visits)
      .slice(0, maxResults)
      .map((s) => s.customer);
  }

  // Name search mode
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];

  const scored: { customer: POSCustomerRecord; score: number }[] = [];
  for (const c of customers) {
    const nameLower = c.name.trim().toLowerCase();
    if (!nameLower) continue;

    if (nameLower === q) {
      scored.push({ customer: c, score: 100 });
    } else if (nameLower.startsWith(q)) {
      scored.push({ customer: c, score: 85 });
    } else if (nameLower.split(/\s+/).some((word) => word.startsWith(q))) {
      scored.push({ customer: c, score: 70 });
    } else if (nameLower.includes(q)) {
      scored.push({ customer: c, score: 45 });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || b.customer.visits - a.customer.visits)
    .slice(0, maxResults)
    .map((s) => s.customer);
}

/**
 * Finds an exact phone match when a full 10+ digit phone number is entered.
 */
export function findExactPhoneCustomer(
  customers: POSCustomerRecord[],
  phoneInput: string
): POSCustomerRecord | null {
  const local = normalizeLocalPhoneDigits(phoneInput);
  if (local.length < 10) return null;
  return customers.find((c) => c.local10Digits === local && Boolean(c.name)) || null;
}
