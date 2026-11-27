/**
 * Safe LocalStorage utility that gracefully handles QuotaExceededError
 * and browser storage restrictions without throwing unhandled exceptions.
 */

export const safeSetItem = (key: string, value: string): boolean => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error: any) {
    const isQuotaError =
      error?.name === 'QuotaExceededError' ||
      error?.code === 22 ||
      error?.code === 1014 ||
      error?.number === -2147024882 ||
      error?.message?.includes?.('quota');

    if (isQuotaError) {
      console.warn(`[Storage Warning] Storage quota exceeded when writing key "${key}". Performing cleanup...`);
      try {
        // Attempt to clean non-critical cached keys
        const nonCriticalKeys = [
          'ox_cache_orders',
          'ox_cache_settings_rzp',
          'ox_cache_settings_delivery',
          'dessaint_cache_orders',
          'dessaint_cache_settings_rzp',
          'dessaint_cache_settings_delivery',
        ];
        nonCriticalKeys.forEach((k) => {
          if (k !== key) {
            localStorage.removeItem(k);
          }
        });

        // Retry saving after cleanup
        localStorage.setItem(key, value);
        return true;
      } catch (retryError) {
        try {
          // Never leave stale outdated data under this key if the latest write exceeded quota
          localStorage.removeItem(key);
        } catch (_) {}
        console.warn(`[Storage Warning] Could not persist key "${key}" to localStorage due to size limits.`, retryError);
        return false;
      }
    } else {
      console.warn(`[Storage Warning] Failed to save key "${key}" to localStorage:`, error);
      return false;
    }
  }
};

export const safeGetItem = (key: string): string | null => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch (error) {
    console.warn(`[Storage Warning] Failed to read key "${key}" from localStorage:`, error);
    return null;
  }
};

export const safeRemoveItem = (key: string): void => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch (error) {
    console.warn(`[Storage Warning] Failed to remove key "${key}" from localStorage:`, error);
  }
};
