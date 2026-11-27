/**
 * Customer Address Autofill & Secure Persistence Service
 *
 * Provides isolated, secure retention and autofill of customer delivery details
 * associated strictly with the active customer account / session.
 * Ensures customer personal data is never exposed or shared across accounts.
 */

export interface SavedCustomerAddress {
  customerName: string;
  email: string;
  mobileNumber: string;
  houseNumberAndStreet: string; // House/door number and street address
  areaLocality: string; // Area / locality
  landmark?: string; // Landmark
  city: string;
  state: string;
  pincode: string;
  country: string;
  savedAt: string;
  userId?: string;
}

const isStorageAvailable = (): boolean => {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
};

/**
 * Computes a secure, isolated storage key unique to the authenticated customer or session.
 */
export const getCustomerStorageKey = (
  user?: { uid?: string; email?: string | null; isAnonymous?: boolean } | null
): string => {
  if (user && !user.isAnonymous && user.email) {
    return `ox_saved_addr_email_${user.email.toLowerCase().trim()}`;
  }
  if (user && user.uid && !user.isAnonymous) {
    return `ox_saved_addr_uid_${user.uid}`;
  }
  if (user && user.uid) {
    return `ox_saved_addr_session_${user.uid}`;
  }
  if (isStorageAvailable()) {
    const guestId = localStorage.getItem('ox_guest_uid') || localStorage.getItem('dessaint_guest_uid');
    if (guestId) return `ox_saved_addr_session_${guestId}`;
  }
  return 'ox_saved_addr_guest_session';
};

/**
 * Loads saved address for the current authenticated customer or session.
 * Never returns data belonging to a different customer account.
 */
export const loadCustomerSavedAddress = (
  user?: { uid?: string; email?: string | null; isAnonymous?: boolean } | null
): SavedCustomerAddress | null => {
  if (!isStorageAvailable()) return null;

  try {
    const key = getCustomerStorageKey(user);
    const raw = localStorage.getItem(key);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as SavedCustomerAddress;
    if (!parsed || typeof parsed !== 'object') return null;

    // Strict account isolation guard:
    // If the authenticated customer has an email, verify the saved address belongs to the same email
    if (user && !user.isAnonymous && user.email) {
      const activeEmail = user.email.toLowerCase().trim();
      if (parsed.email && parsed.email.toLowerCase().trim() !== activeEmail) {
        // Discrepancy detected: do not leak cross-account data
        return null;
      }
    }

    return parsed;
  } catch (err) {
    console.error('[CustomerAddressService] Error loading saved address:', err);
    return null;
  }
};

/**
 * Saves or updates delivery details securely for the current authenticated customer.
 */
export const saveCustomerAddress = (
  address: Omit<SavedCustomerAddress, 'savedAt'>,
  user?: { uid?: string; email?: string | null; isAnonymous?: boolean } | null
): boolean => {
  if (!isStorageAvailable()) return false;

  try {
    const key = getCustomerStorageKey(user);
    const record: SavedCustomerAddress = {
      ...address,
      savedAt: new Date().toISOString(),
      userId: user?.uid || address.userId,
    };

    localStorage.setItem(key, JSON.stringify(record));
    return true;
  } catch (err) {
    console.error('[CustomerAddressService] Error saving customer address:', err);
    return false;
  }
};

/**
 * Clears saved delivery details for the current customer.
 */
export const clearCustomerSavedAddress = (
  user?: { uid?: string; email?: string | null; isAnonymous?: boolean } | null
): boolean => {
  if (!isStorageAvailable()) return false;

  try {
    const key = getCustomerStorageKey(user);
    localStorage.removeItem(key);
    return true;
  } catch (err) {
    console.error('[CustomerAddressService] Error clearing saved address:', err);
    return false;
  }
};
