import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeFirestore, getFirestore, setLogLevel, Firestore, doc, getDocFromServer } from 'firebase/firestore';
import {
  initializeAuth,
  getAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  onAuthStateChanged,
  User,
  Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Silence non-critical internal connection retry notices from SDK
try {
  setLogLevel('error');
} catch (_) {}

// Global lifecycle error suppression for transient IndexedDB closure during tab backgrounding/hiding
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = (reason?.message || String(reason || '')).toLowerCase();
    if (
      msg.includes('database is closing') ||
      msg.includes('database is hidden') ||
      msg.includes('closing/hidden') ||
      msg.includes('indexeddb')
    ) {
      event.preventDefault();
      event.stopPropagation();
      console.warn('[Benign Lifecycle Event] Suppressed transient IndexedDB closure:', reason);
    }
  });
}

// Initialize Firebase App
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Initialize Firestore with robust long-polling connection settings to prevent WebChannel/streaming failures in iframes and proxies
export const db: Firestore = (() => {
  const dbId = firebaseConfig.firestoreDatabaseId || undefined;
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      dbId
    );
  } catch (_) {
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
})();

// Initialize Auth with localStorage persistence and popup redirect resolver
export const auth: Auth = (() => {
  if (typeof window !== 'undefined') {
    try {
      return initializeAuth(app, {
        persistence: [browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
        popupRedirectResolver: browserPopupRedirectResolver,
      });
    } catch (_) {
      return getAuth(app);
    }
  }
  return getAuth(app);
})();

/**
 * Verifies live Firestore connectivity against /test/connection on boot.
 */
export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

/**
 * Get or create a persistent guest session ID for anonymous shopping wishlists/carts.
 */
export const getOrCreateGuestUid = (): string => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return `guest-${Date.now()}`;
  }
  let guestId = localStorage.getItem('ox_guest_uid') || localStorage.getItem('dessaint_guest_uid');
  if (!guestId) {
    guestId = `guest-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    localStorage.setItem('ox_guest_uid', guestId);
  }
  return guestId;
};

// Wait for initial Firebase Auth state resolution without fabricating a fake User object
export const initAuth = (): Promise<User | null> => {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      resolve(user);
    });
  });
};
