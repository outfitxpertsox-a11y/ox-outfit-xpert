import React, { useState, useEffect, useRef } from 'react';
import { CURRENCIES } from './data/products';
import { Product, Category, Currency, CartItem, WishlistItem, OrderDetails, CategoryItem, HeroConfig, ProductReview, StorefrontSortOption, ShopTheLookItem } from './types';
import { Header } from './components/Header';
import { HeroLanding } from './components/HeroLanding';
import { NavigationDrawer } from './components/NavigationDrawer';
import { SearchModal } from './components/SearchModal';
import { SettingsModal } from './components/SettingsModal';
import { ProductCard } from './components/ProductCard';
import { ProductQuickViewModal } from './components/ProductQuickViewModal';
import { ProductDetailPage } from './components/ProductDetailPage';
import { SizeGuideModal } from './components/SizeGuideModal';
import { ShoppingBagDrawer } from './components/ShoppingBagDrawer';
import { WishlistDrawer } from './components/WishlistDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { EditorialCategoryGrid } from './components/EditorialCategoryGrid';
import { ShopTheLookSection } from './components/ShopTheLookSection';
import { BestSellerCarousel } from './components/BestSellerCarousel';
import { Footer } from './components/Footer';
import { Sparkles, SlidersHorizontal, Check, ArrowLeft, Plus, Lock, ArrowUpDown, Loader2, RefreshCw } from 'lucide-react';
import { initAuth, auth, db, testConnection, getOrCreateGuestUid } from './lib/firebase';
import { onAuthStateChanged, User, signOut } from 'firebase/auth';
import { collection, getDocs, getDoc, doc } from 'firebase/firestore';
import { extractProductSlugFromUrl, extractProductIdFromSlug, findProductByIdentifier, getProductUrl } from './utils/productUrl';
import { extractLookSlugFromUrl, findLookByIdentifier, getLookUrl } from './utils/lookUrl';
import { ShopTheLookModal } from './components/ShopTheLookModal';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminAuthModal } from './components/AdminAuthModal';
import { POSTerminal } from './components/pos/POSTerminal';
import {
  subscribeToProducts,
  fetchProductByIdFromFirestore,
  syncWishlistToFirestore,
  saveOrderToFirestore,
  subscribeToWishlist,
  subscribeToHeroConfig,
  subscribeToCategories,
  subscribeToReviews,
  subscribeToStorefrontSortSettings,
  subscribeToWebsiteCustomization,
  subscribeToLooks,
  syncAdminUserUid,
  isFirestoreQuotaOrOfflineError,
  DEFAULT_WEBSITE_CUSTOMIZATION,
  DEFAULT_HERO,
} from './services/firestoreService';
import {
  isMockOrFallbackProduct,
  filterAuthoritativeProducts,
} from './constants/catalogDefaults';
import { WebsiteCustomizationSettings } from './types';
import { getProductEffectivePriceINR } from './services/posService';
import {
  getProductVariantStock,
  normalizeColorName,
  getTotalCartQtyForVariant,
  sanitizeAndDeduplicateCart,
} from './utils/cartUtils';
import {
  loadSavedCartFromStorage,
  saveCartToStorage,
  clearCartStorage,
} from './utils/cartStorage';

// Helper to check in-store offline billing counter access URL (/billing or /pos)
const checkIsBillingPath = () => {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  const h = window.location.hash.toLowerCase();
  const s = window.location.search.toLowerCase();
  return (
    p === '/billing' ||
    p.startsWith('/billing/') ||
    p === '/pos' ||
    p.startsWith('/pos/') ||
    h === '#billing' ||
    h.startsWith('#/billing') ||
    h === '#pos' ||
    h.startsWith('#/pos') ||
    s.includes('billing') ||
    s.includes('pos')
  );
};

// Helper to check secret admin access URL
const checkIsAdminPath = () => {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  const h = window.location.hash.toLowerCase();
  const s = window.location.search.toLowerCase();
  return (
    p === '/adminraaz' ||
    p.startsWith('/adminraaz/') ||
    p === '/admin' ||
    p.startsWith('/admin/') ||
    p === '/adminra' ||
    h === '#adminraaz' ||
    h.startsWith('#/adminraaz') ||
    h === '#admin' ||
    h.startsWith('#/admin') ||
    s.includes('adminraaz') ||
    s.includes('admin')
  );
};

export default function App() {
  // State management - live database sources
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [guestUid] = useState<string>(() => getOrCreateGuestUid());
  const [isAdminAuthModalOpen, setIsAdminAuthModalOpen] = useState(false);
  const [isAdminSessionActive, setIsAdminSessionActive] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      sessionStorage.getItem('ox_admin_session') === 'active' ||
      sessionStorage.getItem('dessaint_admin_session') === 'active'
    );
  });
  const [productsList, setProductsList] = useState<Product[]>(() => {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('ox_cache_products');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            const clean = parsed.filter(
              (p) => p && p.id && !isMockOrFallbackProduct(p) && p.dataSource === 'firestore_live'
            );
            const withImagesCount = clean.filter(
              (p) => Array.isArray(p.images) && p.images.some((img: unknown) => typeof img === 'string' && img.trim().length > 0)
            ).length;
            if (clean.length > 0 && withImagesCount >= Math.max(1, Math.floor(clean.length * 0.8))) {
              return clean;
            }
          }
        } catch (_) {}
      }
    }
    return [];
  });
  const [categoriesList, setCategoriesList] = useState<CategoryItem[]>(() => {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('ox_cache_categories');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.filter((c) => c && c.id);
          }
        } catch (_) {}
      }
    }
    return [];
  });
  const [looksList, setLooksList] = useState<ShopTheLookItem[]>(() => {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('ox_cache_looks');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (_) {}
      }
    }
    return [];
  });
  const [isProductsLoading, setIsProductsLoading] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('ox_cache_products');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            const clean = parsed.filter(
              (p) => p && p.id && !isMockOrFallbackProduct(p) && p.dataSource === 'firestore_live'
            );
            const withImagesCount = clean.filter(
              (p) => Array.isArray(p.images) && p.images.some((img: unknown) => typeof img === 'string' && img.trim().length > 0)
            ).length;
            if (clean.length > 0 && withImagesCount >= Math.max(1, Math.floor(clean.length * 0.8))) {
              return false;
            }
          }
        } catch (_) {}
      }
    }
    return true;
  });
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogRetryCount, setCatalogRetryCount] = useState<number>(0);
  const [userId, setUserId] = useState<string | null>(guestUid);
  const [userStaffRole, setUserStaffRole] = useState<'SUPER_ADMIN' | 'BILLING_STAFF' | null>(null);
  const [isResolvingRole, setIsResolvingRole] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'home' | 'category' | 'admin' | 'billing' | 'product'>(() => {
    if (checkIsBillingPath()) return 'billing';
    if (checkIsAdminPath()) return 'admin';
    if (typeof window !== 'undefined') {
      const productSlug = extractProductSlugFromUrl();
      if (productSlug) return 'product';
      const params = new URLSearchParams(window.location.search);
      if (params.get('category')) return 'category';
    }
    return 'home';
  });
  const [hasLiveProductsLoaded, setHasLiveProductsLoaded] = useState<boolean>(false);
  const [activeProductSlug, setActiveProductSlug] = useState<string | null>(() => extractProductSlugFromUrl());
  const [activeProduct, setActiveProduct] = useState<Product | null>(() => {
    const initialSlug = extractProductSlugFromUrl();
    if (!initialSlug) return null;
    return findProductByIdentifier(initialSlug, productsList) || null;
  });
  const [isProductLoading, setIsProductLoading] = useState<boolean>(() => {
    const initialSlug = extractProductSlugFromUrl();
    if (!initialSlug) return false;
    return !findProductByIdentifier(initialSlug, productsList);
  });
  const [isProductNotFound, setIsProductNotFound] = useState<boolean>(false);
  const [activeLook, setActiveLook] = useState<ShopTheLookItem | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<Category>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const catParam = params.get('category');
      if (catParam) return decodeURIComponent(catParam) as Category;
    }
    return 'ALL';
  });
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>(() => {
    if (typeof window !== 'undefined') {
      const saved = (localStorage.getItem('ox_currency') || localStorage.getItem('dessaint_currency')) as Currency;
      if (saved && CURRENCIES[saved]) return saved;
    }
    return 'INR';
  });
  const [gridCols, setGridCols] = useState<number>(3);
  const [sortBy, setSortBy] = useState<StorefrontSortOption>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('ox_cache_settings_sort');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.defaultSort) return parsed.defaultSort;
        }
      } catch (_) {}
    }
    return 'featured';
  });
  const userSelectedSortRef = useRef<boolean>(false);

  // Hero config state - initialize from cache or authoritative DEFAULT_HERO to eliminate image flash
  const [heroConfig, setHeroConfig] = useState<HeroConfig>(() => {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('ox_cache_hero');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          // Prevent stale cached hero configs containing the old Unsplash hero image from flashing
          if (parsed && parsed.imageUrl && !parsed.imageUrl.includes('photo-1509631179647')) {
            return parsed;
          }
        } catch (_) {}
      }
    }
    return DEFAULT_HERO;
  });

  // Website Customization (Visibility & Text) state - initialize from cache or defaults
  const [websiteCustomization, setWebsiteCustomization] = useState<WebsiteCustomizationSettings>(() => {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('ox_cache_website_customization');
      if (cached) {
        try {
          return JSON.parse(cached);
        } catch (_) {}
      }
    }
    return DEFAULT_WEBSITE_CUSTOMIZATION;
  });

  // Live user cart state - initialized synchronously from persistent storage to prevent quantity drops or empty flashes
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    if (typeof window !== 'undefined') {
      return loadSavedCartFromStorage();
    }
    return [];
  });
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([]);
  const [reviewsList, setReviewsList] = useState<ProductReview[]>([]);

  // Overlay Controls
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isGlobalSizeGuideOpen, setIsGlobalSizeGuideOpen] = useState(false);

  // Quick View Product Modal State
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  // Toast Notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Scroll detection
  const [isScrolled, setIsScrolled] = useState(false);
  const catalogRef = useRef<HTMLDivElement>(null);

  // Prevent background page scrolling when any modal or full-screen drawer is active
  const isAnyModalActive = Boolean(
    quickViewProduct ||
    isMenuOpen ||
    isSearchOpen ||
    isSettingsOpen ||
    isCartOpen ||
    isWishlistOpen ||
    isCheckoutOpen ||
    isGlobalSizeGuideOpen
  );

  useEffect(() => {
    if (isAnyModalActive) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.removeProperty('overflow');
      document.documentElement.style.removeProperty('overflow');
    }

    return () => {
      document.body.style.removeProperty('overflow');
      document.documentElement.style.removeProperty('overflow');
    };
  }, [isAnyModalActive, viewMode]);

  // Flags to prevent remote updates from echoing back as new writes to Firestore
  const isRemoteWishlistUpdateRef = useRef(false);
  const isInitialWishlistMountRef = useRef(true);

  // Initialize Firebase Auth state listener & Firestore Live Sync
  useEffect(() => {
    let unsubscribeWishlist: (() => void) | undefined;

    testConnection();

    // Listen to real-time Firebase Auth state changes
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setIsAuthReady(true);

      const effectiveUid = user?.uid || guestUid;
      setUserId(effectiveUid);

      if (unsubscribeWishlist) {
        unsubscribeWishlist();
      }
      unsubscribeWishlist = subscribeToWishlist(effectiveUid, (remoteWishlist) => {
        if (remoteWishlist) {
          isRemoteWishlistUpdateRef.current = true;
          setWishlistItems(remoteWishlist);
        }
      });

      if (!user || user.isAnonymous || !user.email) {
        setIsAdminSessionActive(false);
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('ox_admin_session');
          sessionStorage.removeItem('dessaint_admin_session');
          sessionStorage.removeItem('ox_admin_email');
        }
      }
    });

    initAuth();

    // Real-time live Firestore subscriptions for products, categories, and hero
    const unsubProducts = subscribeToProducts(
      (prods, meta) => {
        const clean = (prods || []).filter((p) => p && p.id && !isMockOrFallbackProduct(p));
        setProductsList(clean);
        setCatalogError(null);
        setIsProductsLoading(false);
        if (meta?.isLive) {
          setHasLiveProductsLoaded(true);
        }
      },
      (err) => {
        setIsProductsLoading(false);
        setHasLiveProductsLoaded(true);
        setCatalogError(
          isFirestoreQuotaOrOfflineError(err)
            ? 'Live catalog is temporarily paused due to database capacity limits. Please retry shortly.'
            : 'The product catalog is temporarily unavailable.'
        );
      }
    );

    const unsubCategories = subscribeToCategories((cats) => {
      const clean = (cats || []).filter((c) => c && c.id);
      setCategoriesList(clean);
    });

    const unsubHero = subscribeToHeroConfig((hero) => {
      if (hero) setHeroConfig(hero);
    });

    const unsubReviews = subscribeToReviews((revs) => {
      setReviewsList(revs || []);
    });

    const unsubSortSettings = subscribeToStorefrontSortSettings((sortSettings) => {
      if (sortSettings && sortSettings.defaultSort && !userSelectedSortRef.current) {
        setSortBy(sortSettings.defaultSort);
      }
    });

    const unsubWebsiteCustomization = subscribeToWebsiteCustomization((settings) => {
      if (settings) {
        setWebsiteCustomization(settings);
      }
    });

    const unsubLooks = subscribeToLooks((looks) => {
      setLooksList(looks || []);
    });

    return () => {
      unsubAuth();
      if (unsubscribeWishlist) unsubscribeWishlist();
      unsubProducts();
      unsubCategories();
      unsubHero();
      unsubReviews();
      unsubSortSettings();
      unsubWebsiteCustomization();
      unsubLooks();
    };
  }, [catalogRetryCount]);

  // Save Cart to local browser storage whenever modified
  useEffect(() => {
    saveCartToStorage(cartItems, userId);
  }, [cartItems, userId]);

  // Re-synchronize product references in cart whenever product catalog updates to keep stock and price live
  useEffect(() => {
    if (productsList && productsList.length > 0) {
      setCartItems((currentCart) => {
        if (!currentCart || currentCart.length === 0) return currentCart;
        let hasChanges = false;
        const updated = currentCart.map((item) => {
          const liveProd = productsList.find((p) => p.id === item.product.id);
          if (liveProd) {
            const livePrice =
              typeof liveProd.retailPriceINR === 'number' && liveProd.retailPriceINR > 0
                ? liveProd.retailPriceINR
                : typeof liveProd.priceUSD === 'number' && liveProd.priceUSD > 0
                ? liveProd.priceUSD
                : item.product.retailPriceINR ?? item.product.priceUSD ?? 0;
            const currentItemPrice = item.product.retailPriceINR ?? item.product.priceUSD ?? 0;
            const priceChanged = livePrice !== currentItemPrice;
            const stockChanged = liveProd.stockCount !== item.product.stockCount;
            if (priceChanged || stockChanged || liveProd !== item.product) {
              hasChanges = true;
              return {
                ...item,
                product: {
                  ...item.product,
                  ...liveProd,
                  retailPriceINR: livePrice,
                  priceUSD: livePrice,
                },
              };
            }
          }
          return item;
        });
        return hasChanges ? updated : currentCart;
      });
    }
  }, [productsList]);

  // Sync Wishlist to Firestore only when locally modified by user
  useEffect(() => {
    if (isInitialWishlistMountRef.current) {
      isInitialWishlistMountRef.current = false;
      return;
    }
    if (isRemoteWishlistUpdateRef.current) {
      isRemoteWishlistUpdateRef.current = false;
      return;
    }
    if (userId) {
      syncWishlistToFirestore(userId, wishlistItems);
    }
  }, [wishlistItems, userId]);

  useEffect(() => {
    const handleUrlChange = () => {
      if (checkIsBillingPath()) {
        setViewMode('billing');
      } else if (checkIsAdminPath()) {
        setViewMode('admin');
      } else {
        const productSlug = extractProductSlugFromUrl();
        if (productSlug) {
          setActiveProductSlug(productSlug);
          const found = findProductByIdentifier(productSlug, productsList);
          if (found) {
            setActiveProduct(found);
            setIsProductNotFound(false);
            setIsProductLoading(false);
          } else {
            setActiveProduct(null);
            setIsProductNotFound(false);
            setIsProductLoading(true);
          }
          setViewMode('product');
        } else if (viewMode === 'admin' || viewMode === 'billing' || viewMode === 'product') {
          setActiveProductSlug(null);
          setIsProductNotFound(false);
          setIsProductLoading(false);
          const params = new URLSearchParams(window.location.search);
          const cat = params.get('category');
          if (cat) {
            setSelectedCategory(decodeURIComponent(cat) as Category);
            setViewMode('category');
          } else {
            setViewMode('home');
          }
        }
      }
    };

    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, [viewMode, productsList]);

  // Resolve staff role (SUPER_ADMIN vs BILLING_STAFF) from Firestore
  useEffect(() => {
    if (!currentUser || currentUser.isAnonymous || !currentUser.email || currentUser.emailVerified === false) {
      setUserStaffRole(null);
      setIsResolvingRole(false);
      return;
    }
    const cleanEmail = currentUser.email.toLowerCase().trim();
    if (cleanEmail === 'afzalafu76@gmail.com') {
      setUserStaffRole('SUPER_ADMIN');
      setIsResolvingRole(false);
      syncAdminUserUid(currentUser.uid, cleanEmail);
      return;
    }

    let cancelled = false;
    setIsResolvingRole(true);

    const resolveRole = async () => {
      const classifyRole = (rawRole: unknown): 'SUPER_ADMIN' | 'BILLING_STAFF' => {
        const normalized = String(rawRole || '').toUpperCase().trim();
        return normalized === 'BILLING_STAFF' || normalized === 'CASHIER' ? 'BILLING_STAFF' : 'SUPER_ADMIN';
      };

      try {
        // 1. Direct document check by UID
        try {
          const uidSnap = await getDoc(doc(db, 'admins', currentUser.uid));
          if (!cancelled && uidSnap.exists() && uidSnap.data()?.active !== false) {
            setUserStaffRole(classifyRole(uidSnap.data()?.role));
            syncAdminUserUid(currentUser.uid, cleanEmail);
            return;
          }
        } catch (_) {}

        // 2. Direct document check by email
        try {
          const emailSnap = await getDoc(doc(db, 'admins', cleanEmail));
          if (!cancelled && emailSnap.exists() && emailSnap.data()?.active !== false) {
            setUserStaffRole(classifyRole(emailSnap.data()?.role));
            syncAdminUserUid(currentUser.uid, cleanEmail);
            return;
          }
        } catch (_) {}

        // 3. Fallback scan collection (strictly no automatic promotion on empty)
        try {
          const snapshot = await getDocs(collection(db, 'admins'));
          if (cancelled) return;
          const match = snapshot.docs.find((d) => {
            const data = d.data();
            return (data.email || '').toLowerCase().trim() === cleanEmail && data.active !== false;
          });
          if (match) {
            setUserStaffRole(classifyRole(match.data().role));
            syncAdminUserUid(currentUser.uid, cleanEmail);
          } else {
            setUserStaffRole(null);
          }
        } catch (err) {
          console.warn('Staff role check error:', err);
          if (!cancelled) setUserStaffRole(null);
        }
      } finally {
        if (!cancelled) setIsResolvingRole(false);
      }
    };

    resolveRole();
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  // Ensure scrolling to top when switching views or selecting category
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [viewMode, selectedCategory]);

  // Authoritatively resolve shared product links:
  // 1) Instant match from live/cached catalog if already present
  // 2) Fast single-document Firestore fetch by extracted ID (loads in ~200ms without waiting for all 43 products)
  // 3) Only confirm PRODUCT NOT FOUND after both direct lookup and live catalog sync confirm it does not exist
  useEffect(() => {
    if (viewMode !== 'product') return;

    const slug = activeProductSlug || extractProductSlugFromUrl();
    if (!slug) {
      setActiveProduct(null);
      setIsProductLoading(false);
      setIsProductNotFound(true);
      return;
    }

    const catalogMatch = findProductByIdentifier(slug, productsList);
    if (catalogMatch) {
      setActiveProduct(catalogMatch);
      setIsProductNotFound(false);
      setIsProductLoading(false);
      return;
    }

    let cancelled = false;
    const candidateId = extractProductIdFromSlug(slug);

    // If we already resolved this exact product directly by ID, keep showing it while the full catalog finishes syncing
    if (activeProduct && candidateId && activeProduct.id.toLowerCase() === candidateId.toLowerCase()) {
      setIsProductNotFound(false);
      setIsProductLoading(false);
      return;
    }

    setIsProductNotFound(false);
    setIsProductLoading(true);

    if (candidateId) {
      if (hasLiveProductsLoaded && !catalogError) {
        // Authoritative live Firestore catalog already contains all products and did not include this slug/ID
        setActiveProduct(null);
        setIsProductNotFound(true);
        setIsProductLoading(false);
        return;
      }

      fetchProductByIdFromFirestore(candidateId).then(({ product }) => {
        if (cancelled) return;
        if (product) {
          setActiveProduct(product);
          setIsProductNotFound(false);
          setIsProductLoading(false);
        } else if (hasLiveProductsLoaded) {
          setActiveProduct(null);
          setIsProductNotFound(true);
          setIsProductLoading(false);
        }
      });
    } else if (hasLiveProductsLoaded) {
      // Name-only slug: live catalog is fully loaded and no product matched
      setActiveProduct(null);
      setIsProductNotFound(true);
      setIsProductLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [productsList, hasLiveProductsLoaded, catalogError, viewMode, activeProductSlug]);

  // Keep activeLook synchronized with URL (/look/:slug or ?look=...) on load, refresh, and live Firestore updates
  useEffect(() => {
    const lookSlug = extractLookSlugFromUrl();
    if (lookSlug && looksList.length > 0) {
      const matched = findLookByIdentifier(lookSlug, looksList);
      if (matched && matched.visible !== false) {
        setActiveLook(matched);
      } else if (!matched && !isProductsLoading) {
        setActiveLook(null);
      }
    }
  }, [looksList, isProductsLoading]);

  // Update browser document title based on current viewMode & product/look/category
  useEffect(() => {
    if (activeLook) {
      document.title = `${activeLook.name} | Shop The Look | OX - Outfit Xpert`;
    } else if (viewMode === 'product' && activeProduct) {
      document.title = `${activeProduct.name} | OX - Outfit Xpert`;
    } else if (viewMode === 'category') {
      document.title = `${selectedCategory} Collection | OX - Outfit Xpert`;
    } else {
      document.title = 'OX - Outfit Xpert';
    }
  }, [viewMode, activeProduct, activeLook, selectedCategory]);

  // Handle browser back / forward navigation seamlessly between product, looks, categories, modals, and homepage
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (quickViewProduct) {
        setQuickViewProduct(null);
        return;
      }
      if (isGlobalSizeGuideOpen) {
        setIsGlobalSizeGuideOpen(false);
        return;
      }
      if (checkIsBillingPath()) {
        setActiveLook(null);
        setViewMode('billing');
        return;
      }
      if (checkIsAdminPath()) {
        setActiveLook(null);
        setViewMode('admin');
        return;
      }

      const lookSlug = extractLookSlugFromUrl();
      if (lookSlug) {
        const matchedLook = findLookByIdentifier(lookSlug, looksList);
        if (matchedLook) {
          setActiveLook(matchedLook);
          return;
        }
      } else if (activeLook) {
        setActiveLook(null);
      }

      const productSlug = extractProductSlugFromUrl();
      if (productSlug) {
        setActiveProductSlug(productSlug);
        const found = findProductByIdentifier(productSlug, productsList);
        if (found) {
          setActiveProduct(found);
          setIsProductNotFound(false);
          setIsProductLoading(false);
        } else {
          setActiveProduct(null);
          setIsProductNotFound(false);
          setIsProductLoading(true);
        }
        setViewMode('product');
        return;
      }

      if (event.state && event.state.viewMode === 'category' && event.state.category) {
        setSelectedCategory(event.state.category);
        setViewMode('category');
      } else {
        const params = new URLSearchParams(window.location.search);
        const catParam = params.get('category');
        if (catParam) {
          setSelectedCategory(decodeURIComponent(catParam) as Category);
          setViewMode('category');
        } else {
          setViewMode('home');
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [quickViewProduct, isGlobalSizeGuideOpen, productsList, looksList, activeLook]);

  // Support Android hardware back & browser history for quickViewProduct
  useEffect(() => {
    if (quickViewProduct) {
      if (typeof window !== 'undefined' && window.history.pushState) {
        window.history.pushState({ modal: 'quickview', id: quickViewProduct.id }, '');
      }
    }
  }, [quickViewProduct]);

  // Support Android hardware back & browser history for isGlobalSizeGuideOpen
  useEffect(() => {
    if (isGlobalSizeGuideOpen) {
      if (typeof window !== 'undefined' && window.history.pushState) {
        window.history.pushState({ modal: 'sizeguide' }, '');
      }
    }
  }, [isGlobalSizeGuideOpen]);

  useEffect(() => {
    const handleScroll = () => {
      if (viewMode === 'category') {
        setIsScrolled(true);
        return;
      }
      if (!websiteCustomization.visibility.heroBanner) {
        setIsScrolled(true);
        return;
      }
      const categoryEl = document.getElementById('editorial-category-grid') || document.getElementById('catalog') || document.getElementById('storefront-products-section');
      if (categoryEl) {
        const rect = categoryEl.getBoundingClientRect();
        // Only activate white header when the category section enters the header area
        setIsScrolled(rect.top <= 80);
      } else {
        setIsScrolled(window.scrollY > 80);
      }
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [viewMode, websiteCustomization.visibility.heroBanner]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  const handleRetryCatalog = () => {
    setIsProductsLoading(true);
    setCatalogError(null);
    setCatalogRetryCount((c) => c + 1);
  };

  const handleScrollToBegin = () => {
    document.getElementById('editorial-category-grid')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSelectCurrency = (curr: Currency) => {
    setSelectedCurrency(curr);
    if (typeof window !== 'undefined') {
      localStorage.setItem('ox_currency', curr);
    }
  };

  const currencyConfig = CURRENCIES[selectedCurrency];

  // Robust category matching rule: matches by slug, name, normalized slug/name, category ID, or umbrella tokens
  const isProductInCategory = (product: Product, selCat: Category): boolean => {
    if (!product || !product.id || !product.name) return false;
    // Guard product visibility
    if (product.active === false || product.visible === false) return false;

    if (!selCat || selCat === 'ALL') return true;
    if (selCat === 'LIMITED') return Boolean(product.isLimitedDrop);
    if (selCat === 'NEW' || selCat === 'NEW ARRIVALS') return Boolean(product.isNewArrival);

    const clean = (s?: string | null) =>
      (s || '').toString().trim().toUpperCase().replace(/[-_\s]+/g, ' ');

    const target = clean(selCat);
    const pCat = clean(product.category);
    const pName = clean(product.name);

    // 1. Direct or normalized match (e.g. 'DESIGNER SHIRTS' === 'DESIGNER SHIRTS')
    if (pCat === target || (product.category && product.category === selCat)) {
      return true;
    }

    // 2. Match against dynamic categories list (by ID, slug, or name)
    const matchedCategory = categoriesList.find((c) => {
      const cId = (c.id || '').trim();
      return (
        cId === selCat ||
        clean(c.id) === target ||
        clean(c.slug) === target ||
        clean(c.name) === target
      );
    });

    if (matchedCategory) {
      const cId = matchedCategory.id;
      const cSlug = clean(matchedCategory.slug);
      const cName = clean(matchedCategory.name);
      if (
        product.category === cId ||
        pCat === cSlug ||
        pCat === cName ||
        pCat.replace(/\s+/g, '') === cSlug.replace(/\s+/g, '') ||
        pCat.replace(/\s+/g, '') === cName.replace(/\s+/g, '')
      ) {
        return true;
      }
    }

    // 3. Broad / umbrella category matching (e.g. clicking 'SHIRTS' matches all shirt types)
    if (target === 'SHIRT' || target === 'SHIRTS') {
      return pCat.includes('SHIRT') || pName.includes('SHIRT');
    }
    if (target === 'POLO' || target === 'POLOS') {
      return pCat.includes('POLO') || pName.includes('POLO');
    }
    if (
      target === 'TROUSER' ||
      target === 'TROUSERS' ||
      target === 'PANT' ||
      target === 'PANTS' ||
      target === 'BOTTOMS'
    ) {
      return (
        pCat.includes('TROUSER') ||
        pCat.includes('PANT') ||
        pCat.includes('GURKHA') ||
        pName.includes('TROUSER') ||
        pName.includes('GURKHA')
      );
    }
    if (target === 'OVERSIZED' || target === 'TEE' || target === 'TEES') {
      return pCat.includes('OVERSIZED') || pCat.includes('TEE') || pName.includes('TEE');
    }
    if (target === 'LINEN' || target === 'LINENS') {
      return pCat.includes('LINEN') || pName.includes('LINEN');
    }
    if (target === 'PRINTED' || target === 'PRINTS') {
      return pCat.includes('PRINT') || pName.includes('PRINT');
    }
    if (target === 'GURKHA' || target === 'GURKHAS') {
      return pCat.includes('GURKHA') || pName.includes('GURKHA');
    }
    if (target === 'EMBROIDERY' || target === 'EMBROIDERED') {
      return pCat.includes('EMBROIDERY') || pName.includes('EMBROIDERY');
    }
    if (target === 'SOLID' || target === 'SOLID COLOUR' || target === 'SOLID COLOR') {
      return pCat.includes('SOLID') || pName.includes('SATIN') || pName.includes('CRUSHED');
    }

    // 4. Token subset match: every significant word in target exists in product's category
    const targetWords = target.split(' ').filter((w) => w.length > 2);
    if (
      targetWords.length > 0 &&
      targetWords.every((tw) => pCat.includes(tw) || pName.includes(tw))
    ) {
      return true;
    }

    return false;
  };

  // Authoritative storefront categories: all verified categories, ordered by displayOrder
  const visibleCategories = React.useMemo(() => {
    const sourceList = Array.isArray(categoriesList) ? categoriesList : [];

    return sourceList
      .filter((category) => {
        if (!category || !category.id) return false;
        if (category.active === false || category.visible === false) return false;
        return true;
      })
      .slice()
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }, [categoriesList]);

  // Categories visible specifically on the homepage editorial sections
  const homepageCategories = React.useMemo(() => {
    return visibleCategories.filter((c) => c.showOnHomepage !== false);
  }, [visibleCategories]);

  // Filtering and sorting products for storefront views
  const filteredProducts = productsList.filter((p) => {
    return isProductInCategory(p, selectedCategory);
  }).sort((a, b) => {
    if (sortBy === 'price-asc') {
      const priceA = getProductEffectivePriceINR(a);
      const priceB = getProductEffectivePriceINR(b);
      if (priceA !== priceB) return priceA - priceB;
      return a.name.localeCompare(b.name);
    }
    if (sortBy === 'price-desc') {
      const priceA = getProductEffectivePriceINR(a);
      const priceB = getProductEffectivePriceINR(b);
      if (priceA !== priceB) return priceB - priceA;
      return a.name.localeCompare(b.name);
    }
    if (sortBy === 'newest') {
      if (Boolean(b.isNewArrival) !== Boolean(a.isNewArrival)) {
        return (b.isNewArrival ? 1 : 0) - (a.isNewArrival ? 1 : 0);
      }
      return a.name.localeCompare(b.name);
    }
    // Default Order ('featured')
    if (Boolean(b.featured) !== Boolean(a.featured)) {
      return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
    }
    return a.name.localeCompare(b.name);
  });

  // Only products explicitly marked as Best Seller for the Home page Best Sellers section
  const bestSellerProducts = productsList.filter((p) => Boolean(p.isBestSeller));

  // Cart operations
  const handleAddToCart = (product: Product, size: string, color: string, quantityToAdd: number = 1) => {
    const qtyToAdd = Math.max(1, quantityToAdd);
    // 1. Calculate max available stock for this variant
    const availableStock = getProductVariantStock(product, size);

    if (availableStock <= 0) {
      showToast(`Size ${size} for ${product.name} is currently out of stock`);
      return;
    }

    const normColor = normalizeColorName(color, product);

    // 2. Check existing total quantity in cart for this product and size
    const currentQtyInCart = getTotalCartQtyForVariant(cartItems, product.id, size);

    if (currentQtyInCart >= availableStock) {
      if (availableStock === 1) {
        showToast(`Only 1 left in stock. You have already added the maximum quantity to your cart.`);
      } else {
        showToast(`Only ${availableStock} left in stock. You can only add up to ${availableStock} items.`);
      }
      return;
    }

    const actualQtyToAdd = Math.min(qtyToAdd, availableStock - currentQtyInCart);

    setCartItems((prev) => {
      // Atomic guard inside functional state updater against fast concurrent clicks
      const totalInCartForSize = getTotalCartQtyForVariant(prev, product.id, size);
      if (totalInCartForSize >= availableStock) {
        return prev;
      }

      const existingIdx = prev.findIndex(
        (i) =>
          i.product.id === product.id &&
          i.selectedSize === size &&
          normalizeColorName(i.selectedColor, i.product).toLowerCase() === normColor.toLowerCase()
      );

      if (existingIdx > -1) {
        const copy = [...prev];
        const currentQty = copy[existingIdx].quantity;
        const remainingStock = availableStock - (totalInCartForSize - currentQty);
        const nextQty = Math.min(currentQty + actualQtyToAdd, remainingStock);
        if (nextQty <= currentQty) return prev;

        copy[existingIdx] = {
          ...copy[existingIdx],
          selectedColor: normColor,
          quantity: nextQty,
        };
        return copy;
      }

      return [...prev, { product, selectedSize: size, selectedColor: normColor, quantity: actualQtyToAdd }];
    });

    showToast(`Added ${actualQtyToAdd > 1 ? `${actualQtyToAdd}x ` : ''}${product.name} (${size}) to Cart`);
  };

  const handleQuickAddToCart = (product: Product) => {
    const defaultSize = product.sizes && product.sizes.length > 0 ? product.sizes[0] : 'M';
    handleAddToCart(product, defaultSize, normalizeColorName(product.colors?.[0]?.name, product));
  };

  const handleAddComboToCart = (shirt: Product, shirtSize: string, trouser: Product, trouserSize: string) => {
    const shirtColor = normalizeColorName(shirt.colors?.[0]?.name, shirt);
    const trouserColor = normalizeColorName(trouser.colors?.[0]?.name, trouser);
    handleAddToCart(shirt, shirtSize, shirtColor);
    handleAddToCart(trouser, trouserSize, trouserColor);
  };

  const handleUpdateCartQty = (index: number, newQty: number) => {
    if (newQty <= 0) {
      handleRemoveFromCart(index);
      return;
    }
    const item = cartItems[index];
    if (!item) return;

    // Check stock limit for this item
    const availableStock = getProductVariantStock(item.product, item.selectedSize);

    if (newQty > availableStock) {
      if (availableStock === 1) {
        showToast(`Only 1 left in stock for size ${item.selectedSize}.`);
      } else {
        showToast(`Only ${availableStock} left in stock. You can only add up to ${availableStock} items.`);
      }
      return;
    }

    setCartItems((prev) => {
      if (!prev[index]) return prev;
      const copy = [...prev];
      copy[index] = {
        ...copy[index],
        quantity: Math.min(newQty, availableStock),
      };
      return copy;
    });
  };

  const handleRemoveFromCart = (index: number) => {
    setCartItems((prev) => prev.filter((_, i) => i !== index));
    showToast('Item removed from cart');
  };

  // Wishlist operations
  const handleToggleWishlist = (product: Product) => {
    setWishlistItems((prev) => {
      const exists = prev.some((i) => i.product.id === product.id);
      if (exists) {
        showToast(`Removed ${product.name} from wishlist`);
        return prev.filter((i) => i.product.id !== product.id);
      } else {
        showToast(`Saved ${product.name} to wishlist`);
        return [...prev, { product, addedAt: new Date().toISOString() }];
      }
    });
  };

  const handleSelectProduct = (product: Product) => {
    const productUrl = getProductUrl(product);
    setActiveProduct(product);
    setActiveProductSlug(productUrl.replace(/^\/product\//, ''));
    setIsProductNotFound(false);
    setIsProductLoading(false);
    setViewMode('product');
    if (typeof window !== 'undefined' && window.history.pushState) {
      window.history.pushState(
        { viewMode: 'product', productId: product.id },
        '',
        productUrl
      );
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  const handleProductBack = () => {
    // Return to previous page if within the same website session, otherwise navigate directly to homepage
    if (typeof window !== 'undefined' && window.history.state && window.history.length > 1) {
      window.history.back();
    } else {
      if (typeof window !== 'undefined' && window.history.pushState) {
        window.history.pushState(null, '', '/');
      }
      setIsScrolled(false);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      setViewMode('home');
    }
  };

  const handleSelectProductById = (id: string) => {
    const found = productsList.find((p) => p.id === id);
    if (found) {
      handleSelectProduct(found);
    }
  };

  const handleSelectLook = (look: ShopTheLookItem) => {
    setActiveLook(look);
    if (typeof window !== 'undefined' && window.history.pushState) {
      window.history.pushState(
        { viewMode: 'look', lookId: look.id },
        '',
        getLookUrl(look)
      );
    }
  };

  const handleCloseLook = () => {
    if (
      typeof window !== 'undefined' &&
      window.history.state?.viewMode === 'look' &&
      window.history.length > 1
    ) {
      window.history.back();
    } else {
      if (typeof window !== 'undefined' && window.history.pushState) {
        window.history.pushState(null, '', '/');
      }
      setActiveLook(null);
    }
  };

  const handleOrderComplete = (details: OrderDetails) => {
    setCartItems([]);
    clearCartStorage(userId);
    showToast(`Order #${details.orderId} confirmed! Receipt sent to your email.`);
  };

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  const handleSelectCategoryAndNavigate = (cat: Category) => {
    if (cat === 'ALL') {
      setSelectedCategory('ALL');
      setViewMode('home');
      const el = document.getElementById('storefront-products-section') || document.getElementById('catalog');
      el?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (typeof window !== 'undefined' && window.history.pushState) {
      window.history.pushState({ viewMode: 'category', category: cat }, '', `?category=${encodeURIComponent(cat)}`);
    }
    setSelectedCategory(cat);
    setViewMode('category');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  const handleCategoryBack = () => {
    // Return to previous page if within the same website session, otherwise navigate directly to homepage
    if (typeof window !== 'undefined' && window.history.state && window.history.length > 1) {
      window.history.back();
    } else {
      if (typeof window !== 'undefined' && window.history.pushState) {
        window.history.pushState(null, '', window.location.pathname);
      }
      setIsScrolled(false);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      setViewMode('home');
    }
  };

  const handleRequestAdminAccess = () => {
    // Strictly require active Firebase-authenticated non-anonymous verified email session
    const hasValidFirebaseAdmin = Boolean(
      isAdminSessionActive &&
      currentUser &&
      !currentUser.isAnonymous &&
      currentUser.email &&
      currentUser.email.trim().length > 0 &&
      currentUser.emailVerified !== false
    );

    if (hasValidFirebaseAdmin) {
      setViewMode('admin');
    } else {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('ox_admin_session');
        sessionStorage.removeItem('dessaint_admin_session');
        sessionStorage.removeItem('ox_admin_email');
      }
      setIsAdminSessionActive(false);
      setIsAdminAuthModalOpen(true);
    }
  };

  const handleAdminAuthSuccess = (role?: 'SUPER_ADMIN' | 'BILLING_STAFF', emailUsed?: string) => {
    setIsAdminSessionActive(true);
    const resolvedEmail = emailUsed || currentUser?.email || 'afzalafu76@gmail.com';
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('ox_admin_session', 'active');
      sessionStorage.setItem('ox_admin_email', resolvedEmail);
    }
    if (role) {
      setUserStaffRole(role);
    } else if (resolvedEmail.toLowerCase().trim() === 'afzalafu76@gmail.com') {
      setUserStaffRole('SUPER_ADMIN');
    }
    setIsAdminAuthModalOpen(false);
    setViewMode('admin');
    showToast('Administrator authenticated successfully.');
  };

  const handleExitAdmin = async () => {
    setIsAdminSessionActive(false);
    setUserStaffRole(null);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('ox_admin_session');
      sessionStorage.removeItem('dessaint_admin_session');
      sessionStorage.removeItem('ox_admin_email');
      if (checkIsAdminPath()) {
        window.history.pushState({}, '', '/');
      }
    }
    try {
      await signOut(auth);
    } catch (_) {}
    setViewMode('home');
  };

  // If viewMode is admin, wait for Firebase Auth resolution then verify authenticated non-anonymous verified email + role
  if (viewMode === 'admin') {
    if (!isAuthReady) {
      return (
        <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center p-4 text-neutral-300 font-mono text-xs gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
          <span>VERIFYING ADMIN SESSION...</span>
        </div>
      );
    }

    const isFullyAuthorizedAdmin = Boolean(
      isAdminSessionActive &&
      currentUser &&
      !currentUser.isAnonymous &&
      currentUser.email &&
      currentUser.email.trim().length > 0 &&
      currentUser.emailVerified !== false
    );

    if (!isFullyAuthorizedAdmin) {
      return (
        <div className="min-h-screen bg-neutral-950 flex items-center justify-center p-4">
          <AdminAuthModal
            isOpen={true}
            targetPortal="admin"
            onSuccess={(role, email) => {
              handleAdminAuthSuccess(role, email);
            }}
            onCancel={handleExitAdmin}
          />
        </div>
      );
    }

    if (isResolvingRole) {
      return (
        <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center p-4 text-neutral-300 font-mono text-xs gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
          <span>CHECKING STAFF PERMISSIONS...</span>
        </div>
      );
    }

    // Role Enforcement: Billing staff cannot access the Admin page, and unauthorized emails are blocked!
    if (userStaffRole === 'BILLING_STAFF') {
      return (
        <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center p-6 text-center text-white font-mono">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 shadow-lg shadow-amber-500/10">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold uppercase tracking-wider mb-2 font-serif">
            ADMIN ACCESS RESTRICTED
          </h2>
          <p className="text-xs text-neutral-400 max-w-md mb-6 leading-relaxed">
            Your account (<span className="text-neutral-200">{currentUser?.email}</span>) is assigned as{' '}
            <span className="text-emerald-400 font-bold">BILLING STAFF</span>.
            Billing staff accounts can only access the in-store <span className="text-white font-bold">/billing</span> terminal and cannot access the Admin page.
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <button
              onClick={() => {
                if (typeof window !== 'undefined' && window.history.pushState) {
                  window.history.pushState(null, '', '/billing');
                }
                setViewMode('billing');
              }}
              className="px-6 py-2.5 bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-md"
            >
              Open /billing Terminal
            </button>
            <button
              onClick={handleExitAdmin}
              className="px-5 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer"
            >
              Exit to Storefront
            </button>
          </div>
        </div>
      );
    }

    if (!userStaffRole) {
      return (
        <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center p-6 text-center text-white font-mono">
          <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 mb-4">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold uppercase tracking-wider mb-2 font-serif">
            ACCOUNT NOT AUTHORIZED
          </h2>
          <p className="text-xs text-neutral-400 max-w-md mb-6 leading-relaxed">
            Google Account (<span className="text-neutral-200">{currentUser?.email}</span>) is not listed as an active administrator. Please sign in with an authorized account.
          </p>
          <button
            onClick={handleExitAdmin}
            className="px-6 py-2.5 bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-md"
          >
            Sign Out &amp; Return
          </button>
        </div>
      );
    }

    return <AdminDashboard onBackToStore={handleExitAdmin} currency={currencyConfig} />;
  }

  // Dedicated In-Store / Offline Store Billing Terminal (/billing or /pos)
  if (viewMode === 'billing') {
    if (!isAuthReady) {
      return (
        <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center p-4 text-neutral-300 font-mono text-xs gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
          <span>VERIFYING BILLING SESSION...</span>
        </div>
      );
    }

    const isStaffAuthenticated = Boolean(
      isAdminSessionActive &&
      currentUser &&
      !currentUser.isAnonymous &&
      currentUser.email &&
      currentUser.email.trim().length > 0 &&
      currentUser.emailVerified !== false
    );

    if (!isStaffAuthenticated) {
      return (
        <div className="min-h-screen bg-neutral-950 flex items-center justify-center p-4">
          <AdminAuthModal
            isOpen={true}
            targetPortal="billing"
            portalLabel="LOCAL STORE BILLING"
            title="Cashier & Billing Login"
            onSuccess={(role, email) => {
              const emailUsed = email || currentUser?.email || '';
              if (role) setUserStaffRole(role);
              else if (emailUsed.toLowerCase().trim() === 'afzalafu76@gmail.com') setUserStaffRole('SUPER_ADMIN');
              sessionStorage.setItem('ox_admin_session', 'active');
              sessionStorage.setItem('ox_admin_email', emailUsed);
              setIsAdminSessionActive(true);
            }}
            onCancel={() => {
              if (typeof window !== 'undefined' && window.history.pushState) {
                window.history.pushState(null, '', '/');
              }
              setViewMode('home');
            }}
          />
        </div>
      );
    }

    if (isResolvingRole) {
      return (
        <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center p-4 text-neutral-300 font-mono text-xs gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
          <span>CHECKING STAFF PERMISSIONS...</span>
        </div>
      );
    }

    if (!userStaffRole) {
      return (
        <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center p-6 text-center text-white font-mono">
          <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 mb-4">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold uppercase tracking-wider mb-2 font-serif">
            STAFF ACCESS REQUIRED
          </h2>
          <p className="text-xs text-neutral-400 max-w-md mb-6 leading-relaxed">
            Google Account (<span className="text-neutral-200">{currentUser?.email}</span>) is not listed in the authorized staff directory.
          </p>
          <button
            onClick={handleExitAdmin}
            className="px-6 py-2.5 bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-md"
          >
            Sign Out &amp; Return
          </button>
        </div>
      );
    }

    return (
      <POSTerminal
        products={productsList}
        onExitPOS={() => {
          if (typeof window !== 'undefined' && window.history.pushState) {
            window.history.pushState(null, '', '/');
          }
          setViewMode('home');
        }}
        onLogout={async () => {
          try {
            await signOut(auth);
          } catch (_) {}
          sessionStorage.removeItem('ox_admin_session');
          sessionStorage.removeItem('dessaint_admin_session');
          sessionStorage.removeItem('ox_admin_email');
          setIsAdminSessionActive(false);
          setUserStaffRole(null);
        }}
        cashierName={currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Store Cashier'}
        cashierUid={currentUser?.uid || 'pos-terminal-01'}
        cashierRole={userStaffRole}
      />
    );
  }

  return (
    <div className="min-h-screen bg-white text-neutral-900 font-sans antialiased selection:bg-black selection:text-white">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-neutral-900 text-white px-4 py-3 rounded-xl shadow-2xl font-mono text-xs font-semibold flex items-center space-x-2 border border-neutral-700 animate-bounce">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Header Overlay (Storefront & Category Views) */}
      {viewMode !== 'product' && (
        <Header
          onOpenMenu={() => setIsMenuOpen(true)}
          onOpenSearch={() => setIsSearchOpen(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenWishlist={() => setIsWishlistOpen(true)}
          onOpenCart={() => setIsCartOpen(true)}
          cartCount={totalCartCount}
          wishlistCount={wishlistItems.length}
          isScrolled={viewMode === 'category' ? true : isScrolled}
          isCategoryPage={viewMode === 'category'}
          onBack={handleCategoryBack}
          onLogoClick={() => {
            if (viewMode === 'home') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              if (typeof window !== 'undefined' && window.history.pushState) {
                window.history.pushState(null, '', '/');
              }
              setIsScrolled(false);
              window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
              setViewMode('home');
            }
          }}
        />
      )}

      {viewMode === 'product' ? (
        /* Dedicated Product Detail Page View */
        <div className="min-h-screen bg-[#faf8f5] text-neutral-900">
          <ProductDetailPage
            product={activeProduct}
            notFound={isProductNotFound}
            isLoading={isProductLoading || (!activeProduct && !isProductNotFound)}
            currency={currencyConfig}
            isWishlisted={activeProduct ? wishlistItems.some((i) => i.product.id === activeProduct.id) : false}
            onToggleWishlist={handleToggleWishlist}
            onAddToCart={handleAddToCart}
            cartItems={cartItems}
            cartCount={totalCartCount}
            onOpenCart={() => setIsCartOpen(true)}
            onOpenSearch={() => setIsSearchOpen(true)}
            onBack={handleProductBack}
            onSelectCategory={handleSelectCategoryAndNavigate}
            onSelectProduct={handleSelectProduct}
            allProducts={productsList}
          />
          <div className="mt-16 sm:mt-24">
            <Footer
              onOpenAdmin={handleRequestAdminAccess}
              onOpenSizeGuide={() => setIsGlobalSizeGuideOpen(true)}
            />
          </div>
        </div>
      ) : viewMode === 'home' ? (
        <>
          {/* Hero Full Screen Landing Experience */}
          {websiteCustomization.visibility.heroBanner && (
            <HeroLanding
              heroImageUrl={heroConfig.imageUrl}
              categories={homepageCategories}
              onScrollToBegin={handleScrollToBegin}
              onQuickInspectHeroItem={() => {
                if (productsList.length > 0) {
                  setQuickViewProduct(productsList[0]);
                }
              }}
              onSelectCategory={handleSelectCategoryAndNavigate}
              scrollButtonText={websiteCustomization.text.heroScrollButtonText}
              viewCategoriesText={websiteCustomization.text.heroViewCategoriesText}
              inspectButtonText={websiteCustomization.text.heroInspectButtonText}
            />
          )}

          {/* Main Content Wrapper */}
          <div className={`relative z-10 bg-white text-neutral-900 ${websiteCustomization.visibility.heroBanner ? 'border-t border-neutral-200 shadow-2xl' : 'pt-20'}`}>
            {/* OX Editorial Category Section from Live Database */}
            {websiteCustomization.visibility.categoryGrid && homepageCategories.length > 0 && (
              <EditorialCategoryGrid
                categories={homepageCategories}
                onSelectCategory={handleSelectCategoryAndNavigate}
                tagText={websiteCustomization.text.categorySectionTag}
                headingText={websiteCustomization.text.categorySectionHeading}
                descriptionText={websiteCustomization.text.categorySectionDescription}
              />
            )}

            {/* Shop The Look Carousel */}
            {websiteCustomization.visibility.shopTheLook !== false && (
              isProductsLoading ? (
                <section id="shop-the-look-section" className="py-10 sm:py-14 px-4 sm:px-8 max-w-7xl mx-auto border-t border-neutral-200">
                  <div className="flex items-center justify-between gap-3 sm:gap-6 mb-6 sm:mb-8">
                    <h2 className="text-base xs:text-lg sm:text-2xl md:text-3xl font-bold uppercase tracking-wider sm:tracking-[0.16em] text-neutral-900 font-serif whitespace-nowrap shrink-0 leading-none">
                      {websiteCustomization.text.shopTheLookHeading || 'SHOP THE LOOK'}
                    </h2>
                  </div>
                  <div className="flex space-x-4 sm:space-x-6 overflow-hidden -mx-4 px-4 sm:mx-0 sm:px-0">
                    {[0, 1, 2].map((idx) => (
                      <div key={idx} className="w-[280px] sm:w-[320px] md:w-[350px] shrink-0 rounded-2xl border border-neutral-200 bg-neutral-50 overflow-hidden">
                        <div className="aspect-[3/4] w-full bg-neutral-100 flex items-center justify-center relative">
                          <div className="w-6 h-6 border-2 border-neutral-300 border-t-neutral-800 rounded-full animate-spin" />
                        </div>
                        <div className="p-4 space-y-2.5">
                          <div className="h-3 w-20 bg-neutral-200/80 rounded animate-pulse" />
                          <div className="h-5 w-28 bg-neutral-200/80 rounded animate-pulse" />
                          <div className="h-10 w-full bg-neutral-200/70 rounded-xl animate-pulse" />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ) : looksList.length > 0 ? (
                <ShopTheLookSection
                  looks={looksList}
                  products={productsList}
                  currency={currencyConfig}
                  onAddToCart={handleAddToCart}
                  onAddComboToCart={handleAddComboToCart}
                  onOpenCart={() => setIsCartOpen(true)}
                  onSelectLook={handleSelectLook}
                  headingText={websiteCustomization.text.shopTheLookHeading}
                  discountAmountINR={websiteCustomization.text.shopTheLookDiscountINR ?? 100}
                  badgeText={websiteCustomization.text.shopTheLookBadgeText}
                />
              ) : null
            )}

            {/* Main Catalog Section on Home - Best Sellers Carousel */}
            {websiteCustomization.visibility.bestSellers && (
              isProductsLoading ? (
                <main id="catalog" ref={catalogRef} className="py-10 sm:py-14 px-4 sm:px-8 max-w-7xl mx-auto border-t border-neutral-200">
                  <div className="text-center border-b border-neutral-200 pb-4 mb-6">
                    <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-[0.2em] text-neutral-900 text-center mb-1.5">
                      {websiteCustomization.text.bestSellersHeading || 'BEST SELLERS'}
                    </h2>
                  </div>
                  <div className="flex gap-4 sm:gap-6 overflow-hidden -mx-4 px-4 sm:mx-0 sm:px-0">
                    {[0, 1, 2, 3].map((idx) => (
                      <div key={idx} className="w-[88vw] sm:w-[45vw] md:w-[32vw] lg:w-[24vw] flex-shrink-0 flex flex-col">
                        <div className="aspect-[3/4] w-full bg-neutral-100 rounded-xl overflow-hidden mb-3 flex items-center justify-center relative">
                          <div className="w-6 h-6 border-2 border-neutral-300 border-t-neutral-800 rounded-full animate-spin" />
                        </div>
                        <div className="flex items-center justify-between gap-2 px-0.5">
                          <div className="h-3.5 w-3/5 bg-neutral-200/80 rounded animate-pulse" />
                          <div className="h-3.5 w-14 bg-neutral-200/80 rounded animate-pulse" />
                        </div>
                        <div className="h-2.5 w-2/5 bg-neutral-100 rounded animate-pulse mt-2 mx-0.5" />
                      </div>
                    ))}
                  </div>
                </main>
              ) : bestSellerProducts.length > 0 ? (
                <main id="catalog" ref={catalogRef} className="py-10 sm:py-14 px-4 sm:px-8 max-w-7xl mx-auto border-t border-neutral-200">
                  <BestSellerCarousel
                    products={bestSellerProducts}
                    currency={currencyConfig}
                    wishlistItems={wishlistItems}
                    onToggleWishlist={handleToggleWishlist}
                    onQuickView={(p) => handleSelectProduct(p)}
                    onQuickAddToCart={handleQuickAddToCart}
                    headingText={websiteCustomization.text.bestSellersHeading}
                    descriptionText={websiteCustomization.text.bestSellersDescription}
                  />
                </main>
              ) : null
            )}

            {/* Storefront Products Catalogue Section on Home */}
            {websiteCustomization.visibility.ourProducts && (
              <section id="storefront-products-section" className="py-8 sm:py-12 px-4 sm:px-8 max-w-7xl mx-auto border-t border-neutral-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 mb-6 border-b border-neutral-200">
                  <div className="flex items-center gap-3">
                    <h2 className="text-xl sm:text-2xl md:text-3xl font-bold uppercase tracking-[0.2em] text-neutral-900 font-serif">
                      {websiteCustomization.text.ourProductsHeading}
                    </h2>
                    <span className="text-xs font-mono tracking-wider uppercase text-neutral-400">
                      ({filteredProducts.length} {filteredProducts.length === 1 ? 'PIECE' : 'PIECES'})
                    </span>
                  </div>

                  {/* Minimal Storefront Sort by Price Control */}
                  <div className="flex items-center space-x-2 bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2 shadow-2xs hover:border-neutral-300 transition-colors">
                    <ArrowUpDown className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
                    <label htmlFor="storefront-sort-by-price-select" className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                      {websiteCustomization.text.sortLabel}
                    </label>
                    <select
                      id="storefront-sort-by-price-select"
                      aria-label="SORT BY PRICE"
                      value={sortBy === 'price-asc' ? 'price-asc' : sortBy === 'price-desc' ? 'price-desc' : 'featured'}
                      onChange={(e) => {
                        userSelectedSortRef.current = true;
                        const val = e.target.value;
                        if (val === 'price-asc') {
                          setSortBy('price-asc');
                        } else if (val === 'price-desc') {
                          setSortBy('price-desc');
                        } else {
                          setSortBy('featured');
                        }
                      }}
                      className="bg-transparent text-neutral-900 text-xs font-semibold uppercase tracking-wider focus:outline-none cursor-pointer"
                    >
                      <option value="featured">Default Order</option>
                      <option value="price-asc">Price: Low to High</option>
                      <option value="price-desc">Price: High to Low</option>
                    </select>
                  </div>
                </div>

                {/* Product Grid */}
                {isProductsLoading ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3 sm:gap-x-6 gap-y-8 sm:gap-y-10">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
                      <div key={idx} className="flex flex-col">
                        <div className="aspect-[3/4] w-full bg-neutral-100 rounded-xl overflow-hidden mb-3 flex items-center justify-center relative">
                          <div className="w-6 h-6 border-2 border-neutral-300 border-t-neutral-800 rounded-full animate-spin" />
                        </div>
                        <div className="flex items-center justify-between gap-2 px-0.5">
                          <div className="h-3.5 w-3/5 bg-neutral-200/80 rounded animate-pulse" />
                          <div className="h-3.5 w-14 bg-neutral-200/80 rounded animate-pulse" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : catalogError && productsList.length === 0 ? (
                  <div className="py-16 px-4 text-center max-w-md mx-auto">
                    <div className="w-10 h-10 rounded-full bg-neutral-100 flex items-center justify-center mx-auto mb-3 text-neutral-800 border border-neutral-200">
                      <RefreshCw className="w-4 h-4" />
                    </div>
                    <h3 className="text-xs sm:text-sm font-bold font-serif uppercase tracking-widest text-neutral-900 mb-1.5">
                      Catalog Temporarily Unavailable
                    </h3>
                    <p className="text-xs text-neutral-500 font-sans leading-relaxed mb-5">
                      {catalogError}
                    </p>
                    <button
                      onClick={handleRetryCatalog}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-black text-white text-[11px] font-mono font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors cursor-pointer shadow-xs active:scale-95"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Retry Connection
                    </button>
                  </div>
                ) : filteredProducts.length > 0 ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3 sm:gap-x-6 gap-y-8 sm:gap-y-10">
                    {filteredProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        currency={currencyConfig}
                        isWishlisted={wishlistItems.some((i) => i.product.id === product.id)}
                        onToggleWishlist={handleToggleWishlist}
                        onQuickView={(p) => handleSelectProduct(p)}
                        onQuickAddToCart={handleQuickAddToCart}
                        hideSubtitle={true}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="py-16 text-center max-w-md mx-auto">
                    <p className="text-neutral-500 text-sm font-sans">
                      {websiteCustomization.text.catalogEmptyMessage}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* Footer */}
            <Footer
              onOpenAdmin={handleRequestAdminAccess}
              onOpenSizeGuide={() => setIsGlobalSizeGuideOpen(true)}
            />
          </div>
        </>
      ) : (
        /* Dedicated Category Page View (clean product grid right below header) */
        <div className="min-h-screen bg-white text-neutral-900 pt-18 sm:pt-22 pb-16">
          <div className="px-4 sm:px-8 max-w-7xl mx-auto">
            {/* Category Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 mb-4 border-b border-neutral-200">
              <div className="flex items-center gap-3">
                <h1
                  style={{ whiteSpace: 'nowrap', wordBreak: 'keep-all' }}
                  className="category-single-line text-lg sm:text-2xl md:text-3xl font-bold uppercase tracking-[0.2em] text-neutral-900 whitespace-nowrap truncate max-w-full font-serif"
                >
                  {selectedCategory === 'ALL'
                    ? websiteCustomization.text.ourProductsHeading
                    : selectedCategory === 'NEW' || selectedCategory === 'NEW ARRIVALS'
                    ? 'NEW ARRIVALS'
                    : `${(categoriesList.find((c) => (c.slug || c.name) === selectedCategory || c.id === selectedCategory)?.name || selectedCategory.replace(/_/g, ' '))} COLLECTION`}
                </h1>
                <span className="text-xs font-mono tracking-wider uppercase text-neutral-400">
                  ({filteredProducts.length} {filteredProducts.length === 1 ? 'PIECE' : 'PIECES'})
                </span>
              </div>

              {/* Minimal Storefront Sort by Price Control */}
              <div className="flex items-center space-x-2 bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2 shadow-2xs hover:border-neutral-300 transition-colors">
                <ArrowUpDown className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
                <label htmlFor="storefront-category-sort-by-price" className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                  {websiteCustomization.text.sortLabel}
                </label>
                <select
                  id="storefront-category-sort-by-price"
                  aria-label="SORT BY PRICE"
                  value={sortBy === 'price-asc' ? 'price-asc' : sortBy === 'price-desc' ? 'price-desc' : 'featured'}
                  onChange={(e) => {
                    userSelectedSortRef.current = true;
                    const val = e.target.value;
                    if (val === 'price-asc') {
                      setSortBy('price-asc');
                    } else if (val === 'price-desc') {
                      setSortBy('price-desc');
                    } else {
                      setSortBy('featured');
                    }
                  }}
                  className="bg-transparent text-neutral-900 text-xs font-semibold uppercase tracking-wider focus:outline-none cursor-pointer"
                >
                  <option value="featured">Default Order</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
              </div>
            </div>

            {isProductsLoading ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3 sm:gap-x-6 gap-y-8 sm:gap-y-10">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
                  <div key={idx} className="flex flex-col">
                    <div className="aspect-[3/4] w-full bg-neutral-100 rounded-xl overflow-hidden mb-3 flex items-center justify-center relative">
                      <div className="w-6 h-6 border-2 border-neutral-300 border-t-neutral-800 rounded-full animate-spin" />
                    </div>
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <div className="h-3.5 w-3/5 bg-neutral-200/80 rounded animate-pulse" />
                      <div className="h-3.5 w-14 bg-neutral-200/80 rounded animate-pulse" />
                    </div>
                    <div className="h-2.5 w-2/5 bg-neutral-100 rounded animate-pulse mt-2 mx-0.5" />
                  </div>
                ))}
              </div>
            ) : catalogError && productsList.length === 0 ? (
              <div className="py-24 px-4 text-center max-w-md mx-auto">
                <div className="w-10 h-10 rounded-full bg-neutral-100 flex items-center justify-center mx-auto mb-3 text-neutral-800 border border-neutral-200">
                  <RefreshCw className="w-4 h-4" />
                </div>
                <h3 className="text-xs sm:text-sm font-bold font-serif uppercase tracking-widest text-neutral-900 mb-1.5">
                  Collection Temporarily Unavailable
                </h3>
                <p className="text-xs text-neutral-500 font-sans leading-relaxed mb-5">
                  {catalogError}
                </p>
                <button
                  onClick={handleRetryCatalog}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-black text-white text-[11px] font-mono font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors cursor-pointer shadow-xs active:scale-95"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry Connection
                </button>
              </div>
            ) : filteredProducts.length > 0 ? (
              /* Product Grid - 2 columns on mobile matching screenshot */
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3 sm:gap-x-6 gap-y-8 sm:gap-y-10">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    currency={currencyConfig}
                    isWishlisted={wishlistItems.some((i) => i.product.id === product.id)}
                    onToggleWishlist={handleToggleWishlist}
                    onQuickView={(p) => handleSelectProduct(p)}
                    onQuickAddToCart={handleQuickAddToCart}
                  />
                ))}
              </div>
            ) : (
              <div className="py-24 text-center max-w-md mx-auto">
                <p className="text-neutral-500 text-sm font-sans">
                  {websiteCustomization.text.categoryEmptyMessage.includes('{category}')
                    ? websiteCustomization.text.categoryEmptyMessage.replace('{category}', selectedCategory)
                    : websiteCustomization.text.categoryEmptyMessage}
                </p>
              </div>
            )}
          </div>

          <div className="mt-20">
            <Footer
              onOpenAdmin={handleRequestAdminAccess}
              onOpenSizeGuide={() => setIsGlobalSizeGuideOpen(true)}
            />
          </div>
        </div>
      )}


      {/* Navigation Menu Drawer */}
      <NavigationDrawer
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        categories={visibleCategories}
        onSelectCategory={handleSelectCategoryAndNavigate}
        onOpenAdmin={handleRequestAdminAccess}
        onOpenSizeGuide={() => setIsGlobalSizeGuideOpen(true)}
        onOpenLookbook={() => {
          setViewMode('home');
          setTimeout(() => {
            catalogRef.current?.scrollIntoView({ behavior: 'smooth' });
          }, 100);
        }}
      />

      {/* Search Modal */}
      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        products={productsList}
        currency={currencyConfig}
        onSelectProduct={(p) => {
          setIsSearchOpen(false);
          handleSelectProduct(p);
        }}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        selectedCurrency={selectedCurrency}
        onSelectCurrency={handleSelectCurrency}
        gridCols={gridCols}
        onChangeGridCols={setGridCols}
      />

      {/* Product Quick View & Detail Modal */}
      <ProductQuickViewModal
        product={quickViewProduct}
        isOpen={!!quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        onLogoClick={() => {
          setQuickViewProduct(null);
          setIsScrolled(false);
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          setViewMode('home');
        }}
        currency={currencyConfig}
        reviews={reviewsList}
        isWishlisted={
          quickViewProduct
            ? wishlistItems.some((i) => i.product.id === quickViewProduct.id)
            : false
        }
        onToggleWishlist={handleToggleWishlist}
        onAddToCart={handleAddToCart}
        cartItems={cartItems}
        cartCount={totalCartCount}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenSearch={() => setIsSearchOpen(true)}
      />

      {/* Shopping Bag Drawer */}
      <ShoppingBagDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cartItems={cartItems}
        allProducts={productsList}
        currency={currencyConfig}
        onUpdateQuantity={handleUpdateCartQty}
        onRemoveItem={handleRemoveFromCart}
        looks={looksList}
        comboDiscountAmountINR={websiteCustomization.text.shopTheLookDiscountINR ?? 100}
        onProceedToCheckout={() => {
          setIsCheckoutOpen(true);
        }}
      />

      {/* Wishlist Drawer */}
      <WishlistDrawer
        isOpen={isWishlistOpen}
        onClose={() => setIsWishlistOpen(false)}
        wishlistItems={wishlistItems}
        currency={currencyConfig}
        onRemoveFromWishlist={handleToggleWishlist}
        onQuickView={(p) => {
          setIsWishlistOpen(false);
          handleSelectProduct(p);
        }}
      />

      {/* Checkout Modal */}
      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        cartItems={cartItems}
        allProducts={productsList}
        currency={currencyConfig}
        currentUser={currentUser}
        onOrderComplete={handleOrderComplete}
        comboDiscountAmountINR={websiteCustomization.text.shopTheLookDiscountINR ?? 100}
      />

      {/* Admin Authentication Modal */}
      <AdminAuthModal
        isOpen={isAdminAuthModalOpen}
        onSuccess={handleAdminAuthSuccess}
        onCancel={() => setIsAdminAuthModalOpen(false)}
      />

      {/* Global Size & Measurement Guide Modal */}
      <SizeGuideModal
        isOpen={isGlobalSizeGuideOpen}
        onClose={() => setIsGlobalSizeGuideOpen(false)}
      />

      {/* URL-Routed Shop The Look Detail Page Modal (/look/:slug) */}
      <ShopTheLookModal
        look={activeLook}
        shirtProduct={activeLook ? productsList.find((p) => p.id === activeLook.shirtProductId) || null : null}
        trouserProduct={activeLook ? productsList.find((p) => p.id === activeLook.trouserProductId) || null : null}
        allProducts={productsList}
        isOpen={Boolean(activeLook)}
        onClose={handleCloseLook}
        currency={currencyConfig}
        onAddToCart={handleAddToCart}
        onAddComboToCart={handleAddComboToCart}
        onOpenCart={() => setIsCartOpen(true)}
        discountAmountINR={websiteCustomization.text.shopTheLookDiscountINR ?? 100}
        badgeText={websiteCustomization.text.shopTheLookBadgeText}
      />

    </div>
  );
}
