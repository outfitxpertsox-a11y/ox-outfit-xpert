import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Package,
  ShoppingBag,
  Image as ImageIcon,
  FolderTree,
  CreditCard,
  Banknote,
  Truck,
  Plus,
  Edit3,
  Trash2,
  Save,
  CheckCircle,
  Clock,
  ArrowLeft,
  X,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  AlertCircle,
  UploadCloud,
  LogOut,
  UserCog,
  Users,
  KeyRound,
  Mail,
  UserCheck,
  Shield,
  Inbox,
  CheckCircle2,
  XCircle,
  PackageCheck,
  RotateCcw,
  Phone,
  Search,
  MapPin,
  Download,
  Copy,
  MessageSquare,
  Calendar,
  ChevronRight,
  Filter,
  User,
  FileText,
  PhoneCall,
  ChevronLeft,
  Layers,
  Tag,
  Check,
  Boxes,
  TrendingUp,
  BarChart3,
  Receipt,
  Store,
  ArrowUpDown,
  Loader2,
  SlidersHorizontal,
  Eye,
  EyeOff,
  Type,
  Printer,
  Database,
} from 'lucide-react';
import { StoreSettingsManager } from './StoreSettingsManager';
import { OnlineOrderReceiptModal } from './OnlineOrderReceiptModal';
import { BackupImportModal } from './BackupImportModal';
import { auth } from '../lib/firebase';
import {
  signOut,
  createUserWithEmailAndPassword,
  updatePassword,
} from 'firebase/auth';
import {
  Product,
  OrderDetails,
  CategoryItem,
  RazorpaySettings,
  DeliverySettings,
  HeroConfig,
  Category,
  CurrencyConfig,
  AdminUser,
  StoreContactSettings,
  StorefrontSortOption,
  StorefrontSortSettings,
  WebsiteCustomizationSettings,
  WebsiteSectionVisibility,
  WebsiteTextSettings,
  ShopTheLookItem,
} from '../types';
import {
  subscribeToProducts,
  saveProductToFirestore,
  deleteProductFromFirestore,
  subscribeToOrders,
  saveOrderToFirestore,
  updateOrderStatusInFirestore,
  subscribeToCategories,
  saveCategoryToFirestore,
  deleteCategoryFromFirestore,
  bulkUpdateProductDescriptionsForCategory,
  bulkUpdateProductSubtitlesForCategory,
  subscribeToWebsiteCustomization,
  saveWebsiteCustomizationToFirestore,
  DEFAULT_WEBSITE_CUSTOMIZATION,
  getRazorpaySettingsFromFirestore,
  saveRazorpaySettingsToFirestore,
  getDeliverySettingsFromFirestore,
  saveDeliverySettingsToFirestore,
  subscribeToDeliverySettings,
  subscribeToHeroConfig,
  saveHeroConfigToFirestore,
  DEFAULT_HERO,
  subscribeToAdminUsers,
  saveAdminUserToFirestore,
  deleteAdminUserFromFirestore,
  subscribeToContactSettings,
  saveContactSettingsToFirestore,
  DEFAULT_CONTACT,
  subscribeToStorefrontSortSettings,
  saveStorefrontSortSettingsToFirestore,
  subscribeToLooks,
  fetchLooksFromFirestore,
  getLastFirestoreError,
  clearLastFirestoreError,
} from '../services/firestoreService';
import { compressImageFile } from '../utils/imageCompressor';
import { StockManagement } from './StockManagement';
import { ReportsManagement } from './ReportsManagement';
import { ShopTheLookManager } from './ShopTheLookManager';
import {
  generateCustomerDirectoryPDF,
  generateIndividualCustomerPDF,
} from '../utils/customerPdfGenerator';
import { WebsitePagesAndLayoutManager } from './WebsitePagesAndLayoutManager';

interface AdminDashboardProps {
  onBackToStore: () => void;
  currency: CurrencyConfig;
}

export type AdminTab = 'products' | 'orders' | 'customers' | 'stock' | 'reports' | 'store_settings' | 'hero' | 'categories' | 'shop_the_look' | 'razorpay' | 'delivery' | 'admins' | 'contact' | 'website_customization';
export type OrderStatusSubTab = 'RECEIVED' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface CustomerProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  shippingAddress: string;
  city: string;
  postalCode: string;
  country: string;
  totalOrders: number;
  totalSpentINR: number;
  totalSpentUSD: number;
  orders: OrderDetails[];
  firstOrderDate: string;
  lastOrderDate: string;
  latestStatus?: string;
  latestOrderId?: string;
  paymentMethods: string[];
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onBackToStore, currency }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [orderSubTab, setOrderSubTab] = useState<OrderStatusSubTab>('RECEIVED');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastIsError, setToastIsError] = useState<boolean>(false);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ordersLoadError, setOrdersLoadError] = useState<string | null>(null);

  // ORDER SHIPPING & DTDC WHATSAPP STATE
  const [shippingModalOrder, setShippingModalOrder] = useState<OrderDetails | null>(null);
  const [shippingTrackingId, setShippingTrackingId] = useState<string>('');
  const [shippingError, setShippingError] = useState<string | null>(null);
  const [isSubmittingShipment, setIsSubmittingShipment] = useState<boolean>(false);

  // ORDER SEARCH BY MOBILE NUMBER OR ORDER ID
  const [orderSearchInput, setOrderSearchInput] = useState<string>('');
  const [appliedOrderSearch, setAppliedOrderSearch] = useState<string>('');
  const [showAllSearchResults, setShowAllSearchResults] = useState<boolean>(true);

  const handleOrderSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = orderSearchInput.trim();
    setAppliedOrderSearch(query);
    if (query) {
      setShowAllSearchResults(true);
    }
  };

  const handleClearOrderSearch = () => {
    setOrderSearchInput('');
    setAppliedOrderSearch('');
    setShowAllSearchResults(true);
  };

  // Tab Navigation Horizontal Scrolling State & Ref
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollTabsLeft, setCanScrollTabsLeft] = useState(false);
  const [canScrollTabsRight, setCanScrollTabsRight] = useState(true);
  const [tabsScrollProgress, setTabsScrollProgress] = useState(0);

  const updateTabsScrollState = useCallback(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollTabsLeft(scrollLeft > 4);
    setCanScrollTabsRight(scrollLeft < scrollWidth - clientWidth - 4);
    const maxScroll = scrollWidth - clientWidth;
    setTabsScrollProgress(maxScroll > 0 ? Math.min(100, Math.max(0, (scrollLeft / maxScroll) * 100)) : 0);
  }, []);

  const handleScrollTabs = (direction: 'left' | 'right') => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const scrollAmount = Math.max(280, el.clientWidth * 0.5);
    el.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
  };

  // Auto-scroll the active tab into center view when selected
  useEffect(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const activeBtn = el.querySelector<HTMLElement>(`[data-tab-id="${activeTab}"]`);
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [activeTab]);

  // Handle scroll and resize event listeners, plus mouse wheel vertical-to-horizontal conversion
  useEffect(() => {
    const el = tabsScrollRef.current;
    if (!el) return;

    updateTabsScrollState();
    el.addEventListener('scroll', updateTabsScrollState, { passive: true });
    window.addEventListener('resize', updateTabsScrollState);

    const handleTabsWheel = (e: WheelEvent) => {
      if (e.deltaY !== 0 && e.deltaX === 0) {
        e.preventDefault();
        el.scrollBy({
          left: e.deltaY * 1.5,
          behavior: 'auto',
        });
      }
    };
    el.addEventListener('wheel', handleTabsWheel, { passive: false });

    return () => {
      el.removeEventListener('scroll', updateTabsScrollState);
      window.removeEventListener('resize', updateTabsScrollState);
      el.removeEventListener('wheel', handleTabsWheel);
    };
  }, [updateTabsScrollState]);

  // Customers Tab State
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [customerSortBy, setCustomerSortBy] = useState<'recent' | 'spent-desc' | 'orders-desc' | 'name-asc'>('recent');
  const [selectedCustomerForModal, setSelectedCustomerForModal] = useState<CustomerProfile | null>(null);
  const [printableOnlineOrder, setPrintableOnlineOrder] = useState<OrderDetails | null>(null);
  const [isBackupImportOpen, setIsBackupImportOpen] = useState(false);

  // Firestore Data State
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<OrderDetails[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [looks, setLooks] = useState<ShopTheLookItem[]>([]);
  const [heroConfig, setHeroConfig] = useState<HeroConfig>(DEFAULT_HERO);

  const [razorpaySettings, setRazorpaySettings] = useState<RazorpaySettings>({
    keyId: 'rzp_live_TuXOVIqGfAFzrT',
    keySecret: '',
    isEnabled: true,
    testMode: false,
  });
  const [showKeySecret, setShowKeySecret] = useState(false);
  const [isSavingRazorpay, setIsSavingRazorpay] = useState(false);

  const [deliverySettings, setDeliverySettings] = useState<DeliverySettings>({
    flatFeeINR: 250,
    freeDeliveryThresholdINR: 5000,
    expressDeliveryFeeINR: 500,
    estimatedDaysStandard: '3 - 5 Business Days',
    estimatedDaysExpress: '1 - 2 Business Days',
    enableFreeShipping: true,
  });

  const [contactSettings, setContactSettings] = useState<StoreContactSettings>(DEFAULT_CONTACT);

  // Storefront Product Sorting Preference State
  const [adminStorefrontSort, setAdminStorefrontSort] = useState<StorefrontSortOption>('featured');
  const [isSavingSortSettings, setIsSavingSortSettings] = useState(false);
  const [sortSettingsSaved, setSortSettingsSaved] = useState(false);

  // Admin Management State
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [editingAdmin, setEditingAdmin] = useState<Partial<AdminUser & { password?: string }> | null>(null);
  const [isNewAdmin, setIsNewAdmin] = useState(false);
  const [adminFormLoading, setAdminFormLoading] = useState(false);

  // Modal / Editing States
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [isNewProduct, setIsNewProduct] = useState(false);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [productSaveError, setProductSaveError] = useState<string | null>(null);
  const [customSizeInput, setCustomSizeInput] = useState('');
  const [newProductImageUrl, setNewProductImageUrl] = useState('');
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Partial<CategoryItem> | null>(null);
  const [isNewCategory, setIsNewCategory] = useState(false);

  // Autocomplete focus & optional attributes states
  const [activeAutocompleteField, setActiveAutocompleteField] = useState<'name' | 'sellingPrice' | 'costPrice' | 'sku' | null>(null);
  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#000000');
  const [quickSizeAllocationQty, setQuickSizeAllocationQty] = useState(10);

  // 1. Product Name Autocomplete Suggestions
  const productNameSuggestions = useMemo(() => {
    if (!editingProduct) return [];
    const query = (editingProduct.name || '').trim().toLowerCase();
    if (!query) {
      return products.slice(0, 6);
    }
    return products
      .filter((p) => p.name && p.name.toLowerCase().includes(query))
      .slice(0, 8);
  }, [products, editingProduct?.name]);

  // 2. Selling Price Autocomplete Suggestions
  const sellingPriceSuggestions = useMemo(() => {
    const pricesSet = new Set<number>();
    products.forEach((p) => {
      const price = p.retailPriceINR || p.priceUSD;
      if (price && typeof price === 'number') pricesSet.add(price);
    });
    // Add standard apparel retail benchmarks if list is short
    [799, 999, 1199, 1299, 1499, 1999, 2499, 2999].forEach((p) => pricesSet.add(p));
    const sorted = Array.from(pricesSet).sort((a, b) => a - b);
    const queryStr = editingProduct?.priceUSD !== undefined && editingProduct?.priceUSD !== null ? String(editingProduct.priceUSD) : '';
    if (!queryStr) return sorted.slice(0, 8);
    return sorted.filter((p) => String(p).includes(queryStr)).slice(0, 8);
  }, [products, editingProduct?.priceUSD]);

  // 3. Wholesale Cost Price Autocomplete Suggestions
  const costPriceSuggestions = useMemo(() => {
    const costsSet = new Set<number>();
    products.forEach((p) => {
      if (typeof p.costPriceINR === 'number' && p.costPriceINR > 0) {
        costsSet.add(p.costPriceINR);
      }
    });
    [350, 420, 500, 650, 750, 850, 1100, 1250].forEach((c) => costsSet.add(c));
    const sorted = Array.from(costsSet).sort((a, b) => a - b);
    const queryStr = editingProduct?.costPriceINR !== undefined && editingProduct?.costPriceINR !== null ? String(editingProduct.costPriceINR) : '';
    if (!queryStr) return sorted.slice(0, 8);
    return sorted.filter((c) => String(c).includes(queryStr)).slice(0, 8);
  }, [products, editingProduct?.costPriceINR]);

  // 4. Product SKU Autocomplete Suggestions
  const skuSuggestions = useMemo(() => {
    const query = (editingProduct?.sku || '').trim().toUpperCase();
    const withSku = products.filter((p) => Boolean(p.sku));
    if (!query) return withSku.slice(0, 8);
    return withSku.filter((p) => p.sku!.toUpperCase().includes(query)).slice(0, 8);
  }, [products, editingProduct?.sku]);

  // Live duplicate SKU detection
  const duplicateSkuProduct = useMemo(() => {
    if (!editingProduct?.sku?.trim()) return null;
    const currentEntered = editingProduct.sku.trim().toUpperCase();
    return products.find(
      (p) => p.id !== editingProduct.id && p.sku && p.sku.trim().toUpperCase() === currentEntered
    );
  }, [products, editingProduct?.sku, editingProduct?.id]);
  const [itemToDelete, setItemToDelete] = useState<{
    type: 'product' | 'category' | 'admin';
    id: string;
    name: string;
  } | null>(null);

  // Bulk Category Description Update State & Handlers
  const [bulkConfirmData, setBulkConfirmData] = useState<{
    category: CategoryItem;
    description: string;
    matchingProducts: Product[];
  } | null>(null);
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  // Helper: Find matching products for a category using robust matching rule
  const getProductsForCategory = (cat: CategoryItem): Product[] => {
    const catSlug = (cat.slug || '').trim().toUpperCase();
    const catName = (cat.name || '').trim().toUpperCase();
    const catId = (cat.id || '').trim();

    return products.filter((p) => {
      const pCat = (p.category || '').toString().trim().toUpperCase();
      const pCatNormalized = pCat.replace(/\s+/g, '_');
      const catSlugNormalized = catSlug.replace(/\s+/g, '_');
      const catNameNormalized = catName.replace(/\s+/g, '_');

      return (
        pCat === catSlug ||
        pCat === catName ||
        pCatNormalized === catSlugNormalized ||
        pCatNormalized === catNameNormalized ||
        p.category === catId
      );
    });
  };

  const handleInitiateBulkApply = (cat: CategoryItem, currentDraftDescription?: string) => {
    const descToApply = (currentDraftDescription !== undefined ? currentDraftDescription : cat.description)?.trim();

    if (!descToApply) {
      showNotification('Please enter and save a category description first before applying to products.');
      return;
    }

    const matching = getProductsForCategory(cat);
    if (matching.length === 0) {
      showNotification(`No products currently belong to the "${cat.name}" category (0 products affected). Update aborted.`);
      return;
    }

    setBulkConfirmData({
      category: cat,
      description: descToApply,
      matchingProducts: matching,
    });
  };

  const handleConfirmBulkApply = async () => {
    if (!bulkConfirmData) return;
    setIsBulkUpdating(true);
    try {
      const res = await bulkUpdateProductDescriptionsForCategory(
        bulkConfirmData.category,
        bulkConfirmData.description
      );
      if (res.success) {
        showNotification(
          `Successfully updated description on ${res.count} product${res.count > 1 ? 's' : ''} in "${bulkConfirmData.category.name}"!`
        );
        setBulkConfirmData(null);
      } else {
        showNotification(`Bulk update failed: ${res.error || 'Unknown error'}`);
      }
    } catch (err: any) {
      showNotification(`Bulk update failed: ${err?.message || 'Error occurred'}`);
    } finally {
      setIsBulkUpdating(false);
    }
  };

  // ============================================================
  // TASK 1: CATEGORY CONTENT MANAGER & SUBTITLES STATE & HANDLERS
  // ============================================================
  const [selectedContentCategoryId, setSelectedContentCategoryId] = useState<string>('');
  const [contentCategoryDescription, setContentCategoryDescription] = useState<string>('');
  const [contentCategorySubtitle, setContentCategorySubtitle] = useState<string>('');
  const [isSavingCategoryContent, setIsSavingCategoryContent] = useState<boolean>(false);

  // Bulk Subtitle Confirmation State
  const [bulkSubtitleConfirmData, setBulkSubtitleConfirmData] = useState<{
    category: CategoryItem;
    subtitle: string;
    matchingProducts: Product[];
    defaultCount: number;
    overrideCount: number;
    overwriteOverrides: boolean;
  } | null>(null);
  const [isBulkUpdatingSubtitles, setIsBulkUpdatingSubtitles] = useState(false);

  const [websiteCustomization, setWebsiteCustomization] = useState<WebsiteCustomizationSettings>(DEFAULT_WEBSITE_CUSTOMIZATION);
  const [isSavingWebsiteCustomization, setIsSavingWebsiteCustomization] = useState(false);
  const [websiteCustomizerSection, setWebsiteCustomizerSection] = useState<'pages_layout' | 'sections_visibility' | 'text_labels'>('pages_layout');

  // Auto-initialize selectedContentCategoryId when categories load
  useEffect(() => {
    if (categories.length > 0) {
      if (!selectedContentCategoryId || !categories.some((c) => c.id === selectedContentCategoryId)) {
        const first = categories[0];
        setSelectedContentCategoryId(first.id);
        setContentCategoryDescription(first.description || '');
        setContentCategorySubtitle(first.defaultSubtitle || '');
      }
    }
  }, [categories, selectedContentCategoryId]);

  const handleSelectContentCategory = (catId: string) => {
    setSelectedContentCategoryId(catId);
    const cat = categories.find((c) => c.id === catId);
    if (cat) {
      setContentCategoryDescription(cat.description || '');
      setContentCategorySubtitle(cat.defaultSubtitle || '');
    }
  };

  const getCategoryDefaultSubtitle = (catValue: any): string => {
    if (!catValue) return '';
    const catStr = String(catValue).trim().toUpperCase();
    const found = categories.find((c) => {
      const cSlug = (c.slug || '').trim().toUpperCase();
      const cName = (c.name || '').trim().toUpperCase();
      return c.id === catValue || cSlug === catStr || cName === catStr;
    });
    return found?.defaultSubtitle || '';
  };

  const handleSaveCategoryContent = async () => {
    const targetCat = categories.find((c) => c.id === selectedContentCategoryId);
    if (!targetCat) {
      showNotification('Please select a valid category first.');
      return;
    }
    setIsSavingCategoryContent(true);
    try {
      const updatedCat: CategoryItem = {
        ...targetCat,
        description: contentCategoryDescription.trim(),
        defaultSubtitle: contentCategorySubtitle.trim(),
      };
      const ok = await saveCategoryToFirestore(updatedCat);
      if (ok) {
        showNotification(`Saved changes for category "${targetCat.name}".`);
      } else {
        showNotification('Failed to save category changes.');
      }
    } catch (err: any) {
      showNotification('Error saving category: ' + err.message);
    } finally {
      setIsSavingCategoryContent(false);
    }
  };

  const handleInitiateBulkSubtitleApply = (cat: CategoryItem, customSubtitle?: string) => {
    const subtitleToApply = (customSubtitle !== undefined ? customSubtitle : (cat.defaultSubtitle || contentCategorySubtitle))?.trim();
    if (!subtitleToApply) {
      showNotification('Please enter a default product subtitle first before applying.');
      return;
    }
    const matching = getProductsForCategory(cat);
    if (matching.length === 0) {
      showNotification(`No products currently belong to the "${cat.name}" category (0 products affected).`);
      return;
    }
    const overrideCount = matching.filter((p) => p.subtitleOverride === true).length;
    const defaultCount = matching.length - overrideCount;

    setBulkSubtitleConfirmData({
      category: cat,
      subtitle: subtitleToApply,
      matchingProducts: matching,
      defaultCount,
      overrideCount,
      overwriteOverrides: false,
    });
  };

  const handleConfirmBulkSubtitleApply = async () => {
    if (!bulkSubtitleConfirmData) return;
    setIsBulkUpdatingSubtitles(true);
    try {
      const res = await bulkUpdateProductSubtitlesForCategory(
        bulkSubtitleConfirmData.category,
        bulkSubtitleConfirmData.subtitle,
        bulkSubtitleConfirmData.overwriteOverrides
      );
      if (res.success) {
        showNotification(
          `Successfully applied subtitle to ${res.count} product${res.count === 1 ? '' : 's'} in "${bulkSubtitleConfirmData.category.name}"!`
        );
        if (bulkSubtitleConfirmData.category.defaultSubtitle !== bulkSubtitleConfirmData.subtitle) {
          await saveCategoryToFirestore({
            ...bulkSubtitleConfirmData.category,
            defaultSubtitle: bulkSubtitleConfirmData.subtitle,
          });
        }
        setBulkSubtitleConfirmData(null);
      } else {
        showNotification(res.error || 'Failed to update product subtitles.');
      }
    } catch (err: any) {
      showNotification('Error applying product subtitles: ' + err.message);
    } finally {
      setIsBulkUpdatingSubtitles(false);
    }
  };

  // ============================================================
  // TASK 2 & 3: WEBSITE CUSTOMIZATION (VISIBILITY & TEXT) HANDLERS
  // ============================================================
  const handleSaveWebsiteCustomization = async () => {
    setIsSavingWebsiteCustomization(true);
    try {
      const ok = await saveWebsiteCustomizationToFirestore(websiteCustomization);
      if (ok) {
        showNotification('Website visibility and text settings saved successfully.');
      } else {
        showNotification(getLastFirestoreError() || 'Failed to save website customization settings.', true);
      }
    } catch (err: any) {
      showNotification('Error saving settings: ' + err.message, true);
    } finally {
      setIsSavingWebsiteCustomization(false);
    }
  };

  const handleToggleSectionVisibility = async (
    key: keyof WebsiteSectionVisibility,
    label: string
  ) => {
    const previous = websiteCustomization;
    const currentValue = key === 'shopTheLook'
      ? websiteCustomization.visibility.shopTheLook !== false
      : Boolean(websiteCustomization.visibility[key]);
    const nextValue = !currentValue;
    const nextSettings: WebsiteCustomizationSettings = {
      ...websiteCustomization,
      visibility: {
        ...websiteCustomization.visibility,
        [key]: nextValue,
      },
    };
    setWebsiteCustomization(nextSettings);
    const ok = await saveWebsiteCustomizationToFirestore(nextSettings);
    if (ok) {
      showNotification(`✓ Saved: "${label}" is now ${nextValue ? 'VISIBLE' : 'HIDDEN'} on storefront.`);
    } else {
      setWebsiteCustomization(previous);
      showNotification(getLastFirestoreError() || `Failed to update visibility for "${label}".`, true);
    }
  };

  const handleResetWebsiteCustomization = async () => {
    if (window.confirm('Reset all website section visibility and text settings back to original defaults?')) {
      setIsSavingWebsiteCustomization(true);
      try {
        const ok = await saveWebsiteCustomizationToFirestore(DEFAULT_WEBSITE_CUSTOMIZATION);
        if (ok) {
          setWebsiteCustomization(DEFAULT_WEBSITE_CUSTOMIZATION);
          showNotification('Website settings reset to defaults.');
        } else {
          showNotification(getLastFirestoreError() || 'Failed to reset website settings.', true);
        }
      } catch (err: any) {
        showNotification('Error resetting settings: ' + err.message, true);
      } finally {
        setIsSavingWebsiteCustomization(false);
      }
    }
  };

  // Predefined Standard Apparel & Numeric Sizes
  const APPAREL_LETTER_SIZES = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
  const APPAREL_NUMERIC_SIZES = ['30', '32', '34', '36', '38'];

  const showNotification = (msg: string, isError?: boolean) => {
    const inferredError =
      isError ??
      /\b(failed|error|permission|denied|cannot|exceeds|expired|required|unable|timed out|timeout|invalid)\b/i.test(msg);
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToastIsError(inferredError);
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimeoutRef.current = null;
    }, inferredError ? 6000 : 4000);
  };

  // Subscriptions & Initial Loads
  useEffect(() => {
    const unsubProducts = subscribeToProducts((prods) => setProducts(prods));
    const unsubOrders = subscribeToOrders(
      (ords) => {
        setOrders(ords);
        setOrdersLoadError(null);
      },
      (err) => {
        const raw = err?.message || String(err || '');
        if (raw.toLowerCase().includes('permission') || err?.code === 'permission-denied') {
          setOrdersLoadError(
            'Unable to read live customer orders: Firestore denied access for this session. Please click Logout and re-authenticate with your authorized Google admin account.'
          );
        } else {
          setOrdersLoadError(`Failed to sync live orders: ${raw || 'Network/database issue'}`);
        }
      }
    );
    const unsubCats = subscribeToCategories((cats) => setCategories(cats));
    const unsubHero = subscribeToHeroConfig((hero) => setHeroConfig(hero));
    const unsubAdmins = subscribeToAdminUsers((adminsList) => {
      const currentEmail = (auth.currentUser?.email || '').toLowerCase().trim();
      const isMasterSuperAdmin = currentEmail === 'afzalafu76@gmail.com';
      if (isMasterSuperAdmin) {
        if (adminsList.length === 0 && auth.currentUser?.email) {
          const primaryAdmin: AdminUser = {
            id: auth.currentUser.uid || 'admin-primary',
            email: auth.currentUser.email,
            name: auth.currentUser.displayName || 'Primary Administrator',
            role: 'SUPER_ADMIN',
            active: true,
            createdAt: new Date().toISOString(),
            lastLogin: new Date().toISOString(),
            note: 'Master Administrator Account',
          };
          saveAdminUserToFirestore(primaryAdmin);
        }
        const existingEmailDocIds = new Set(
          adminsList
            .filter((a) => a.id && a.email && a.id === a.email.toLowerCase().trim() && a.active !== false)
            .map((a) => a.id)
        );
        adminsList.forEach((adm) => {
          const admEmail = (adm.email || '').toLowerCase().trim();
          if (admEmail && adm.id !== admEmail && !existingEmailDocIds.has(admEmail)) {
            saveAdminUserToFirestore(adm);
          }
        });
      }
      setAdminUsers(adminsList);
    });

    getRazorpaySettingsFromFirestore().then((res) => setRazorpaySettings(res));
    const unsubDelivery = subscribeToDeliverySettings((res) => setDeliverySettings(res));
    const unsubContact = subscribeToContactSettings((res) => setContactSettings(res));
    const unsubSort = subscribeToStorefrontSortSettings((sortSettings) => {
      if (sortSettings && sortSettings.defaultSort) {
        setAdminStorefrontSort(sortSettings.defaultSort);
      }
    });

    const unsubCustomization = subscribeToWebsiteCustomization((settings) => {
      if (settings) {
        setWebsiteCustomization(settings);
      }
    });

    const unsubLooks = subscribeToLooks((items) => setLooks(items || []));

    return () => {
      unsubProducts();
      unsubOrders();
      unsubCats();
      unsubLooks();
      unsubHero();
      unsubAdmins();
      unsubDelivery();
      unsubContact();
      unsubSort();
      unsubCustomization();
    };
  }, []);

  // --- Handlers ---
  const handleSaveStorefrontSort = async () => {
    setIsSavingSortSettings(true);
    try {
      const ok = await saveStorefrontSortSettingsToFirestore({
        defaultSort: adminStorefrontSort,
        updatedBy: auth.currentUser?.email || 'admin',
      });
      if (ok) {
        setSortSettingsSaved(true);
        showNotification('Storefront default product sorting saved successfully!');
        setTimeout(() => setSortSettingsSaved(false), 3000);
      } else {
        showNotification(getLastFirestoreError() || 'Failed to save storefront sorting preference.', true);
      }
    } catch (err: any) {
      showNotification(err.message || 'Error saving sorting preference.', true);
    } finally {
      setIsSavingSortSettings(false);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const success = await saveContactSettingsToFirestore(contactSettings);
    if (success) {
      showNotification('Store Contact & WhatsApp settings saved successfully!');
    } else {
      showNotification(getLastFirestoreError() || 'Failed to save contact settings. Please try again.', true);
    }
  };
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || isSavingProduct) return;

    if (isUploadingImages) {
      const msg = 'Please wait for image optimization to finish before saving.';
      setProductSaveError(msg);
      showNotification(msg, true);
      return;
    }

    if (!editingProduct.name?.trim() || editingProduct.priceUSD === undefined || editingProduct.priceUSD === null || Number(editingProduct.priceUSD) <= 0) {
      const msg = 'Product name and a valid selling price are required.';
      setProductSaveError(msg);
      showNotification(msg, true);
      return;
    }

    // 1. Enforce unique SKU check across products
    if (editingProduct.sku?.trim()) {
      const enteredSku = editingProduct.sku.trim().toUpperCase();
      const duplicate = products.find(
        (p) => p.id !== editingProduct.id && p.sku && p.sku.trim().toUpperCase() === enteredSku
      );
      if (duplicate) {
        const msg = `Cannot save: SKU "${enteredSku}" is already assigned to "${duplicate.name}". Each product must have a unique SKU.`;
        setProductSaveError(msg);
        showNotification(msg, true);
        return;
      }
    }

    setProductSaveError(null);
    setIsSavingProduct(true);

    try {
      // 2. Compute size-wise inventory and total stock count
      const activeSizes = editingProduct.sizes || [];
      const cleanSizeStock: Record<string, number> = {};
      let calculatedStockCount = 0;

      if (activeSizes.length > 0) {
        activeSizes.forEach((sz) => {
          const qty = Math.max(0, Number(editingProduct.sizeStock?.[sz]) || 0);
          cleanSizeStock[sz] = qty;
          calculatedStockCount += qty;
        });
      } else {
        calculatedStockCount = Math.max(0, Number(editingProduct.stockCount) || 0);
      }

      const sellingPrice = Number(editingProduct.retailPriceINR ?? editingProduct.priceUSD) || 100;
      const catDefaultSub = getCategoryDefaultSubtitle(editingProduct.category);
      const finalSubtitle = editingProduct.subtitle?.trim() || catDefaultSub || 'OX Luxury Apparel';
      const isOverride = Boolean(editingProduct.subtitle?.trim() && editingProduct.subtitle.trim() !== catDefaultSub);

      const existingCatalogProd = editingProduct.id
        ? products.find((p) => p.id === editingProduct.id)
        : undefined;
      const resolvedImages =
        editingProduct.images && editingProduct.images.length > 0
          ? editingProduct.images
          : existingCatalogProd?.images && existingCatalogProd.images.length > 0
          ? existingCatalogProd.images
          : ['https://images.unsplash.com/photo-1591047139829-d91aecb6caea?q=80&w=1000&auto=format&fit=crop'];

      const prodToSave: Product = {
        id: editingProduct.id || `prod-${Date.now()}`,
        name: editingProduct.name.trim(),
        subtitle: finalSubtitle,
        subtitleOverride: editingProduct.subtitleOverride !== undefined ? editingProduct.subtitleOverride : isOverride,
        priceUSD: sellingPrice,
        retailPriceINR: sellingPrice,
        costPriceINR: editingProduct.costPriceINR !== undefined && editingProduct.costPriceINR !== null && editingProduct.costPriceINR !== ('' as any)
          ? Number(editingProduct.costPriceINR)
          : undefined,
        sku: editingProduct.sku?.trim().toUpperCase() || undefined,
        barcode: editingProduct.barcode?.trim() || undefined,
        category: (editingProduct.category as Category) || 'TOPS',
        images: resolvedImages,
        description: editingProduct.description?.trim() || 'Premium OX product.',
        details: editingProduct.details && editingProduct.details.length > 0
          ? editingProduct.details.filter((d) => {
              const c = (d || '').trim().toLowerCase();
              return c !== '100% combed cotton' && c !== 'precision tailoring';
            })
          : [],
        fabric: editingProduct.fabric?.trim() || undefined,
        fit: editingProduct.fit?.trim() || undefined,
        sizes: activeSizes,
        colors: editingProduct.colors && editingProduct.colors.length > 0
          ? editingProduct.colors
          : [{ name: 'Nero Black', hex: '#000000' }],
        stockCount: calculatedStockCount,
        sizeStock: activeSizes.length > 0 ? cleanSizeStock : undefined,
        lowStockThreshold: Number(editingProduct.lowStockThreshold) || 5,
        hsnCode: editingProduct.hsnCode?.trim() || undefined,
        taxRate: Number(editingProduct.taxRate) || 5,
        initialStock: editingProduct.initialStock ?? calculatedStockCount,
        isNewArrival: Boolean(editingProduct.isNewArrival),
        isBestSeller: Boolean(editingProduct.isBestSeller),
        isLimitedDrop: Boolean(editingProduct.isLimitedDrop),
        featured: Boolean(editingProduct.featured),
      };

      // Guard against Firestore 1MB doc limit before writing
      try {
        const approxBytes = new TextEncoder().encode(JSON.stringify(prodToSave)).length;
        if (approxBytes > 1_000_000) {
          const msg = `Cannot save: Product images/data (${Math.round(approxBytes / 1024)} KB) exceed Firestore's 1 MB limit. Please remove some photos or upload smaller images.`;
          setProductSaveError(msg);
          showNotification(msg, true);
          return;
        }
      } catch (_) {}

      const success = await saveProductToFirestore(prodToSave, { isNew: isNewProduct });
      if (success) {
        setEditingProduct(null);
        setActiveAutocompleteField(null);
        setProductSaveError(null);
        showNotification(
          isNewProduct
            ? `Saved Successfully! Product "${prodToSave.name}" added.`
            : `Saved Successfully! Product "${prodToSave.name}" updated.`
        );
      } else {
        const errMsg =
          getLastFirestoreError() ||
          'Failed to save product to database. Check your permissions or network connection.';
        setProductSaveError(errMsg);
        showNotification(errMsg, true);
      }
    } catch (err: any) {
      const errMsg = err?.message || getLastFirestoreError() || 'Unexpected error while saving product.';
      setProductSaveError(errMsg);
      showNotification(errMsg, true);
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    const { type, id, name } = itemToDelete;
    if (type === 'category') {
      const prevCats = categories;
      setCategories((prev) => prev.filter((c) => c.id !== id));
      const success = await deleteCategoryFromFirestore(id);
      if (success) {
        showNotification(`Category "${name}" deleted from database`);
      } else {
        setCategories(prevCats);
        showNotification(getLastFirestoreError() || `Failed to delete category "${name}"`, true);
      }
    } else if (type === 'admin') {
      const prevAdmins = adminUsers;
      setAdminUsers((prev) => prev.filter((a) => a.id !== id));
      const success = await deleteAdminUserFromFirestore(id);
      if (success) {
        showNotification(`Admin account "${name}" deleted successfully`);
      } else {
        setAdminUsers(prevAdmins);
        showNotification(getLastFirestoreError() || `Failed to delete admin "${name}"`, true);
      }
    } else {
      const prevProducts = products;
      setProducts((prev) => prev.filter((p) => p.id !== id));
      const success = await deleteProductFromFirestore(id);
      if (success) {
        showNotification(`Product "${name}" deleted from database`);
      } else {
        setProducts(prevProducts);
        showNotification(getLastFirestoreError() || `Failed to delete product "${name}"`, true);
      }
    }
    setItemToDelete(null);
  };

  const handleDeleteProduct = (prod: Product) => {
    setItemToDelete({
      type: 'product',
      id: prod.id,
      name: prod.name,
    });
  };

  const handleDeleteCategory = (cat: CategoryItem) => {
    setItemToDelete({
      type: 'category',
      id: cat.id,
      name: cat.name,
    });
  };

  const handleUpdateOrderStatus = async (orderId: string, newStatus: OrderDetails['status']) => {
    const success = await updateOrderStatusInFirestore(orderId, newStatus);
    if (success) {
      if (newStatus === 'CONFIRMED') {
        showNotification(`Order #${orderId} confirmed and moved to Confirmed Orders!`);
      } else if (newStatus === 'SHIPPED') {
        showNotification(`Order #${orderId} dispatched and moved to Order Shipped!`);
      } else if (newStatus === 'DELIVERED') {
        showNotification(`Order #${orderId} marked as Delivered!`);
      } else if (newStatus === 'CANCELLED') {
        showNotification(`Order #${orderId} moved to Cancelled Orders.`);
      } else if (newStatus === 'RECEIVED') {
        showNotification(`Order #${orderId} restored to Order Received.`);
      } else {
        showNotification(`Order status updated to ${newStatus}`);
      }
    } else {
      showNotification(getLastFirestoreError() || 'Failed to update order status', true);
    }
  };

  // ==========================================
  // DTDC SHIPPING & WHATSAPP REDIRECT HELPERS
  // ==========================================
  const DTDC_TRACKING_URL = 'https://www.dtdc.com/track-your-shipment/';

  const buildWhatsAppShippingMessage = (order: OrderDetails, trackingId: string): string => {
    const itemsList = (order.items || [])
      .map((item, idx) => {
        const name = item.product?.name || (item as any).name || 'Product';
        const size = item.selectedSize ? ` (Size: ${item.selectedSize})` : '';
        const qty = item.quantity || 1;
        const rawItemPrice = typeof (item as any).price === 'number'
          ? (item as any).price
          : (item.product?.priceUSD || 0);
        const itemTotalINR = Math.round(rawItemPrice * (order.currency === 'USD' ? currency.rate : 1) * qty);
        const priceStr = itemTotalINR > 0 ? ` - ₹${itemTotalINR.toLocaleString('en-IN')}` : '';
        return `${idx + 1}. *${name}*${size} × ${qty}${priceStr}`;
      })
      .join('\n');

    const addressParts = [
      order.shippingAddress,
      order.city,
      order.state,
      order.postalCode,
    ].filter(Boolean);
    const deliveryAddress = addressParts.join(', ');

    return `*OX - Outfit Xpert* 📦✨

Hello *${order.customerName || 'Valued Customer'}*,
Your order was shipped! 🚀

🚚 *DTDC Courier Tracking Details:*
• *Tracking ID:* ${trackingId}
• *Tracking Link:* ${DTDC_TRACKING_URL}

📋 *Order Details:*
• *Order ID:* #${order.orderId}
• *Date:* ${order.date || 'Recent'}
• *Total Paid:* ₹${order.total ? order.total.toLocaleString('en-IN') : '0'}

🛍️ *Product Details:*
${itemsList || '• Items in shipment'}

📍 *Delivery Address:*
${deliveryAddress || 'Address on file'}

Thank you for choosing *OX - Outfit Xpert*!`;
  };

  const getWhatsAppRedirectUrl = (order: OrderDetails, trackingId: string): string => {
    const message = buildWhatsAppShippingMessage(order, trackingId);
    const rawPhone = order.phone || '';
    const digits = rawPhone.replace(/\D/g, '');
    let sanitizedPhone = digits;
    if (digits.length === 10) {
      sanitizedPhone = `91${digits}`;
    } else if (digits.length === 11 && digits.startsWith('0')) {
      sanitizedPhone = `91${digits.slice(1)}`;
    } else if (digits.length === 12 && digits.startsWith('91')) {
      sanitizedPhone = digits;
    }

    if (sanitizedPhone) {
      return `https://wa.me/${sanitizedPhone}?text=${encodeURIComponent(message)}`;
    }
    return `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
  };

  const handleOpenShipOrderModal = (order: OrderDetails) => {
    setShippingModalOrder(order);
    setShippingTrackingId(order.trackingId || '');
    setShippingError(null);
  };

  const handleConfirmShipOrder = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!shippingModalOrder) return;

    const trimmedTrackingId = shippingTrackingId.trim();
    if (!trimmedTrackingId) {
      setShippingError('Please enter the DTDC tracking ID / AWB number before proceeding.');
      return;
    }

    setIsSubmittingShipment(true);
    setShippingError(null);
    try {
      const success = await updateOrderStatusInFirestore(shippingModalOrder.orderId, 'SHIPPED', {
        trackingId: trimmedTrackingId,
        trackingUrl: DTDC_TRACKING_URL,
      });

      if (success) {
        showNotification(`Order #${shippingModalOrder.orderId} marked as SHIPPED with Tracking ID: ${trimmedTrackingId}`);
        const waUrl = getWhatsAppRedirectUrl(shippingModalOrder, trimmedTrackingId);

        // Open WhatsApp in new window / tab
        const win = window.open(waUrl, '_blank');
        if (!win) {
          window.location.href = waUrl;
        }

        setShippingModalOrder(null);
        setShippingTrackingId('');
      } else {
        setShippingError(getLastFirestoreError() || 'Failed to update order status in database. Please try again.');
      }
    } catch (err: any) {
      console.error('Shipment error:', err);
      setShippingError('An error occurred while updating shipment: ' + (err?.message || ''));
    } finally {
      setIsSubmittingShipment(false);
    }
  };

  const handleSaveHeroConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const success = await saveHeroConfigToFirestore(heroConfig);
    if (success) {
      showNotification('Fullscreen Homepage Hero image & text updated in database!');
    } else {
      showNotification(getLastFirestoreError() || 'Failed to save hero config to database', true);
    }
  };

  // Helper for image upload with automatic client-side compression & optimization
  const handleImageFileUpload = async (file: File, callback: (base64: string) => void) => {
    if (!file.type.startsWith('image/')) {
      showNotification('Please select a valid image file.', true);
      return;
    }
    try {
      // Compress and resize image to web-optimized size (<85KB)
      const compressedBase64 = await compressImageFile(file, {
        maxWidth: 800,
        maxHeight: 800,
        quality: 0.72,
        mimeType: 'image/jpeg',
        maxBytes: 85_000,
      });
      callback(compressedBase64);
      showNotification('Image optimized & uploaded successfully!');
    } catch (err: any) {
      if (file.size <= 300_000) {
        const reader = new FileReader();
        reader.onload = (event) => {
          if (event.target?.result) {
            callback(event.target.result as string);
            showNotification('Image uploaded successfully!');
          }
        };
        reader.onerror = () => showNotification('Failed to read image file.', true);
        reader.readAsDataURL(file);
      } else {
        showNotification(err?.message || 'Image is too large or unsupported to compress. Please upload a smaller JPG or PNG.', true);
      }
    }
  };

  // Multiple Image files processor for products
  const handleMultipleImageFileUpload = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArray.length === 0) {
      showNotification('Please select valid image file(s).', true);
      return;
    }
    setIsUploadingImages(true);
    setProductSaveError(null);
    try {
      const compressedResults: string[] = [];
      for (const file of fileArray) {
        try {
          const dataUrl = await compressImageFile(file, {
            maxWidth: 850,
            maxHeight: 1050,
            quality: 0.72,
            mimeType: 'image/jpeg',
            maxBytes: 75_000,
          });
          if (dataUrl) compressedResults.push(dataUrl);
        } catch (fileErr: any) {
          if (file.size <= 250_000) {
            const rawUrl = await new Promise<string | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = (e) => resolve((e.target?.result as string) || null);
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(file);
            });
            if (rawUrl) compressedResults.push(rawUrl);
          } else {
            showNotification(
              `Skipped "${file.name}": ${fileErr?.message || 'Could not compress image cleanly.'}`,
              true
            );
          }
        }
      }

      if (compressedResults.length > 0) {
        setEditingProduct((prev) => {
          if (!prev) return prev;
          const current = prev.images || [];
          return {
            ...prev,
            images: [...current, ...compressedResults],
          };
        });
        showNotification(`Added ${compressedResults.length} optimized photo(s) to product gallery!`);
      }
    } catch (err: any) {
      showNotification(err?.message || 'Failed to process image files.', true);
    } finally {
      setIsUploadingImages(false);
    }
  };

  // Product size management helpers
  const handleToggleProductSize = (size: string) => {
    if (!editingProduct) return;
    const current = editingProduct.sizes || [];
    const isRemoving = current.includes(size);
    const updated = isRemoving
      ? current.filter((s) => s !== size)
      : [...current, size];

    const updatedSizeStock = { ...(editingProduct.sizeStock || {}) };
    if (isRemoving) {
      delete updatedSizeStock[size];
    } else {
      if (updatedSizeStock[size] === undefined) {
        updatedSizeStock[size] = 5;
      }
    }
    const updatedStockCount = updated.reduce(
      (sum, s) => sum + (Number(updatedSizeStock[s]) || 0),
      0
    );

    setEditingProduct({
      ...editingProduct,
      sizes: updated,
      sizeStock: updatedSizeStock,
      stockCount: updatedStockCount,
    });
  };

  const handleUpdateSizeStock = (size: string, quantity: number) => {
    if (!editingProduct) return;
    const cleanQty = Math.max(0, quantity);
    const updatedSizeStock = { ...(editingProduct.sizeStock || {}), [size]: cleanQty };
    const currentSizes = editingProduct.sizes || [];
    const updatedStockCount = currentSizes.reduce(
      (sum, s) => sum + (Number(updatedSizeStock[s]) || 0),
      0
    );
    setEditingProduct({
      ...editingProduct,
      sizeStock: updatedSizeStock,
      stockCount: updatedStockCount,
    });
  };

  const handleQuickAllocateAllSizes = (unitsPerSize: number) => {
    if (!editingProduct || !editingProduct.sizes || editingProduct.sizes.length === 0) {
      showNotification('Please enable at least one size first');
      return;
    }
    const cleanQty = Math.max(0, unitsPerSize);
    const updatedSizeStock: Record<string, number> = {};
    editingProduct.sizes.forEach((s) => {
      updatedSizeStock[s] = cleanQty;
    });
    const updatedStockCount = cleanQty * editingProduct.sizes.length;
    setEditingProduct({
      ...editingProduct,
      sizeStock: updatedSizeStock,
      stockCount: updatedStockCount,
    });
    showNotification(`Set all ${editingProduct.sizes.length} sizes to ${cleanQty} pcs each (${updatedStockCount} total units)`);
  };

  const handleAddCustomSize = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!customSizeInput.trim() || !editingProduct) return;
    const cleanSize = customSizeInput.trim().toUpperCase();
    const current = editingProduct.sizes || [];
    if (!current.includes(cleanSize)) {
      const updatedSizes = [...current, cleanSize];
      const updatedSizeStock = { ...(editingProduct.sizeStock || {}), [cleanSize]: 5 };
      const updatedStockCount = updatedSizes.reduce(
        (sum, s) => sum + (Number(updatedSizeStock[s]) || 0),
        0
      );
      setEditingProduct({
        ...editingProduct,
        sizes: updatedSizes,
        sizeStock: updatedSizeStock,
        stockCount: updatedStockCount,
      });
      showNotification(`Added size "${cleanSize}" with 5 units`);
    } else {
      showNotification(`Size "${cleanSize}" is already enabled`);
    }
    setCustomSizeInput('');
  };

  const handleToggleAllLetterSizes = () => {
    if (!editingProduct) return;
    const current = editingProduct.sizes || [];
    const hasAll = APPAREL_LETTER_SIZES.every((s) => current.includes(s));
    if (hasAll) {
      // Deselect all letter sizes
      const remaining = current.filter((s) => !APPAREL_LETTER_SIZES.includes(s));
      const updatedSizeStock = { ...(editingProduct.sizeStock || {}) };
      APPAREL_LETTER_SIZES.forEach((s) => delete updatedSizeStock[s]);
      const updatedStockCount = remaining.reduce(
        (sum, s) => sum + (Number(updatedSizeStock[s]) || 0),
        0
      );
      setEditingProduct({
        ...editingProduct,
        sizes: remaining,
        sizeStock: updatedSizeStock,
        stockCount: updatedStockCount,
      });
    } else {
      // Enable all letter sizes
      const merged = Array.from(new Set([...current, ...APPAREL_LETTER_SIZES]));
      const updatedSizeStock = { ...(editingProduct.sizeStock || {}) };
      APPAREL_LETTER_SIZES.forEach((s) => {
        if (updatedSizeStock[s] === undefined) updatedSizeStock[s] = 5;
      });
      const updatedStockCount = merged.reduce(
        (sum, s) => sum + (Number(updatedSizeStock[s]) || 0),
        0
      );
      setEditingProduct({
        ...editingProduct,
        sizes: merged,
        sizeStock: updatedSizeStock,
        stockCount: updatedStockCount,
      });
    }
  };

  const handleToggleAllNumericSizes = () => {
    if (!editingProduct) return;
    const current = editingProduct.sizes || [];
    const hasAll = APPAREL_NUMERIC_SIZES.every((s) => current.includes(s));
    if (hasAll) {
      // Deselect all numeric sizes
      const remaining = current.filter((s) => !APPAREL_NUMERIC_SIZES.includes(s));
      const updatedSizeStock = { ...(editingProduct.sizeStock || {}) };
      APPAREL_NUMERIC_SIZES.forEach((s) => delete updatedSizeStock[s]);
      const updatedStockCount = remaining.reduce(
        (sum, s) => sum + (Number(updatedSizeStock[s]) || 0),
        0
      );
      setEditingProduct({
        ...editingProduct,
        sizes: remaining,
        sizeStock: updatedSizeStock,
        stockCount: updatedStockCount,
      });
    } else {
      // Enable all numeric sizes
      const merged = Array.from(new Set([...current, ...APPAREL_NUMERIC_SIZES]));
      const updatedSizeStock = { ...(editingProduct.sizeStock || {}) };
      APPAREL_NUMERIC_SIZES.forEach((s) => {
        if (updatedSizeStock[s] === undefined) updatedSizeStock[s] = 5;
      });
      const updatedStockCount = merged.reduce(
        (sum, s) => sum + (Number(updatedSizeStock[s]) || 0),
        0
      );
      setEditingProduct({
        ...editingProduct,
        sizes: merged,
        sizeStock: updatedSizeStock,
        stockCount: updatedStockCount,
      });
    }
  };

  const handleClearAllSizes = () => {
    if (!editingProduct) return;
    setEditingProduct({ ...editingProduct, sizes: [], sizeStock: {}, stockCount: 0 });
  };

  // Optional Attributes: Colors & Highlights helpers
  const handleAddColorToProduct = () => {
    if (!editingProduct) return;
    const cleanName = newColorName.trim();
    if (!cleanName) {
      showNotification('Please enter a color name (e.g. Nero Black, Bone White)');
      return;
    }
    const currentColors = editingProduct.colors || [];
    if (currentColors.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
      showNotification(`Color "${cleanName}" is already listed`);
      return;
    }
    setEditingProduct({
      ...editingProduct,
      colors: [...currentColors, { name: cleanName, hex: newColorHex || '#000000' }],
    });
    setNewColorName('');
    showNotification(`Added color "${cleanName}"`);
  };

  const handleRemoveColorFromProduct = (colorName: string) => {
    if (!editingProduct) return;
    const currentColors = editingProduct.colors || [];
    setEditingProduct({
      ...editingProduct,
      colors: currentColors.filter((c) => c.name !== colorName),
    });
  };

  // Product photo gallery management helpers
  const handleAddImageUrlToProduct = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newProductImageUrl.trim() || !editingProduct) return;
    const current = editingProduct.images || [];
    setEditingProduct({
      ...editingProduct,
      images: [...current, newProductImageUrl.trim()],
    });
    setNewProductImageUrl('');
    showNotification('Image URL added to product gallery');
  };

  const handleRemoveProductImage = (idxToRemove: number) => {
    if (!editingProduct) return;
    const current = editingProduct.images || [];
    setEditingProduct({
      ...editingProduct,
      images: current.filter((_, idx) => idx !== idxToRemove),
    });
    showNotification('Photo removed from product gallery');
  };

  const handleSetCoverProductImage = (idxToCover: number) => {
    if (!editingProduct) return;
    const current = [...(editingProduct.images || [])];
    if (idxToCover <= 0 || idxToCover >= current.length) return;
    const [selected] = current.splice(idxToCover, 1);
    current.unshift(selected);
    setEditingProduct({ ...editingProduct, images: current });
    showNotification('Cover photo updated');
  };

  const handleMoveProductImage = (fromIdx: number, toIdx: number) => {
    if (!editingProduct) return;
    const current = [...(editingProduct.images || [])];
    if (toIdx < 0 || toIdx >= current.length) return;
    const [item] = current.splice(fromIdx, 1);
    current.splice(toIdx, 0, item);
    setEditingProduct({ ...editingProduct, images: current });
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory || !editingCategory.name?.trim()) {
      showNotification('Please enter a category name');
      return;
    }
    if (!editingCategory.image || !editingCategory.image.trim()) {
      showNotification('Please provide or upload an image for the category');
      return;
    }

    const catId = editingCategory.id && editingCategory.id.trim().length > 0
      ? editingCategory.id.trim()
      : `cat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const singleLineName = editingCategory.name.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();

    const catToSave: CategoryItem = {
      id: catId,
      name: singleLineName,
      slug: (editingCategory.slug || singleLineName).replace(/\s+/g, '_'),
      image: editingCategory.image.trim(),
      description: editingCategory.description ? editingCategory.description.trim() : '',
      defaultSubtitle: editingCategory.defaultSubtitle ? editingCategory.defaultSubtitle.trim() : '',
    };

    const success = await saveCategoryToFirestore(catToSave);
    if (success) {
      showNotification(isNewCategory ? `Category "${catToSave.name}" created in database!` : `Category "${catToSave.name}" updated in database!`);
      setEditingCategory(null);
    } else {
      showNotification(getLastFirestoreError() || `Failed to save category to database`, true);
    }
  };

  const handleSaveRazorpay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!razorpaySettings.keyId.trim()) {
      showNotification('Please enter a valid Razorpay Key ID', true);
      return;
    }
    setIsSavingRazorpay(true);
    try {
      const success = await saveRazorpaySettingsToFirestore(razorpaySettings);
      if (success) {
        showNotification(
          razorpaySettings.isEnabled
            ? 'Razorpay credentials saved & online payments ACTIVATED!'
            : 'Razorpay credentials saved (Payment gateway inactive).'
        );
      } else {
        showNotification(getLastFirestoreError() || 'Failed to save Razorpay settings to database.', true);
      }
    } catch (err: any) {
      showNotification('Error saving Razorpay: ' + (err?.message || 'Unknown error'), true);
    } finally {
      setIsSavingRazorpay(false);
    }
  };

  const handleSaveDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    const success = await saveDeliverySettingsToFirestore(deliverySettings);
    if (success) {
      showNotification('Delivery fee settings saved to Firestore!');
    } else {
      showNotification(getLastFirestoreError() || 'Failed to save delivery settings', true);
    }
  };

  const handleSaveAdminUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin || !editingAdmin.email?.trim()) {
      showNotification('Email is required for administrator');
      return;
    }

    setAdminFormLoading(true);
    try {
      const email = editingAdmin.email.toLowerCase().trim();
      let createdUid = '';
      const authMethod = editingAdmin.authProvider || 'google';
      const password = editingAdmin.password;

      // If creating with Password Credentials and password is provided, create Firebase Auth account
      if (authMethod === 'password') {
        if (isNewAdmin && password) {
          if (password.length < 6) {
            showNotification('Password must be at least 6 characters');
            setAdminFormLoading(false);
            return;
          }
          try {
            const userCred = await createUserWithEmailAndPassword(auth, email, password);
            if (userCred && userCred.user && userCred.user.uid) {
              createdUid = userCred.user.uid;
            }
          } catch (authErr: any) {
            console.warn('Auth creation notice:', authErr);
          }
        }

        // If editing current logged in user and password provided, update auth password
        if (!isNewAdmin && password && auth.currentUser && auth.currentUser.email?.toLowerCase() === email) {
          try {
            await updatePassword(auth.currentUser, password);
          } catch (pwErr) {
            console.warn('Password update notice:', pwErr);
          }
        }
      }

      const adminId = editingAdmin.id || createdUid || email;

      const adminToSave: AdminUser = {
        id: adminId,
        email: email,
        name: editingAdmin.name?.trim() || email.split('@')[0],
        role: editingAdmin.role || 'MANAGER',
        authProvider: authMethod,
        active: true,
        createdAt: editingAdmin.createdAt || new Date().toISOString(),
        lastLogin: editingAdmin.lastLogin || new Date().toISOString(),
        note: editingAdmin.note?.trim() || '',
      };

      const success = await saveAdminUserToFirestore(adminToSave);
      if (success) {
        if (isNewAdmin) {
          showNotification(
            authMethod === 'google'
              ? `Google Administrator "${email}" authorized! They can now log in via "Continue with Google".`
              : `Administrator "${email}" created successfully!`
          );
        } else {
          showNotification(`Admin "${email}" updated!`);
        }
        setEditingAdmin(null);
      } else {
        showNotification(getLastFirestoreError() || 'Failed to save administrator to Firestore', true);
      }
    } catch (err: any) {
      console.error(err);
      showNotification(err.message || 'Error saving administrator');
    } finally {
      setAdminFormLoading(false);
    }
  };

  const handleDeleteAdmin = (admin: AdminUser) => {
    setItemToDelete({
      type: 'admin',
      id: admin.id,
      name: admin.email,
    });
  };

  // Aggregated Customer Profiles from Live Orders
  const customerProfiles = useMemo(() => {
    const map = new Map<string, CustomerProfile>();

    orders.forEach((order) => {
      const rawEmail = (order.email || '').trim();
      const rawPhone = (order.phone || '').trim();
      const rawName = (order.customerName || '').trim();

      // Key priority: email -> phone -> name -> orderId
      const key =
        (rawEmail ? rawEmail.toLowerCase() : '') ||
        (rawPhone ? `phone_${rawPhone.replace(/\D/g, '')}` : '') ||
        (rawName ? `name_${rawName.toLowerCase()}` : '') ||
        order.orderId;

      const orderAmountINR =
        order.currency === 'USD'
          ? Math.round((Number(order.total) || 0) * currency.rate)
          : Math.round(Number(order.total) || 0);

      const orderAmountUSD =
        order.currency === 'USD'
          ? Number(order.total) || 0
          : (Number(order.total) || 0) / currency.rate;

      const existing = map.get(key);

      if (existing) {
        existing.totalOrders += 1;
        existing.totalSpentINR += orderAmountINR;
        existing.totalSpentUSD += orderAmountUSD;
        existing.orders.push(order);

        // Keep most complete customer information
        if (rawName && (!existing.name || existing.name === 'Anonymous Customer' || existing.name === 'Valued Customer')) {
          existing.name = rawName;
        }
        if (rawPhone && (existing.phone === 'N/A' || !existing.phone)) {
          existing.phone = rawPhone;
        }
        if (order.shippingAddress && (existing.shippingAddress === 'N/A' || !existing.shippingAddress)) {
          existing.shippingAddress = order.shippingAddress;
          existing.city = order.city || existing.city;
          existing.postalCode = order.postalCode || existing.postalCode;
          existing.country = order.country || existing.country;
        }
        if (order.paymentMethod && !existing.paymentMethods.includes(order.paymentMethod)) {
          existing.paymentMethods.push(order.paymentMethod);
        }
        if (order.date && order.date > existing.lastOrderDate) {
          existing.lastOrderDate = order.date;
          existing.latestStatus = order.status;
          existing.latestOrderId = order.orderId;
        }
        if (order.date && order.date < existing.firstOrderDate) {
          existing.firstOrderDate = order.date;
        }
      } else {
        map.set(key, {
          id: key,
          name: rawName || 'Valued Customer',
          email: rawEmail || 'N/A',
          phone: rawPhone || 'N/A',
          shippingAddress: order.shippingAddress || 'N/A',
          city: order.city || 'N/A',
          postalCode: order.postalCode || '',
          country: order.country || 'India',
          totalOrders: 1,
          totalSpentINR: orderAmountINR,
          totalSpentUSD: orderAmountUSD,
          orders: [order],
          firstOrderDate: order.date || 'Recent',
          lastOrderDate: order.date || 'Recent',
          latestStatus: order.status || 'RECEIVED',
          latestOrderId: order.orderId,
          paymentMethods: order.paymentMethod ? [order.paymentMethod] : [],
        });
      }
    });

    return Array.from(map.values());
  }, [orders, currency.rate]);

  // Filtered and Sorted Customer Profiles
  const filteredCustomers = useMemo(() => {
    let list = customerProfiles.filter((cust) => {
      if (!customerSearchQuery.trim()) return true;
      const q = customerSearchQuery.toLowerCase().trim();
      return (
        cust.name.toLowerCase().includes(q) ||
        cust.email.toLowerCase().includes(q) ||
        cust.phone.toLowerCase().includes(q) ||
        cust.shippingAddress.toLowerCase().includes(q) ||
        cust.city.toLowerCase().includes(q) ||
        cust.postalCode.toLowerCase().includes(q) ||
        (cust.latestOrderId && cust.latestOrderId.toLowerCase().includes(q))
      );
    });

    return list.sort((a, b) => {
      if (customerSortBy === 'spent-desc') return b.totalSpentINR - a.totalSpentINR;
      if (customerSortBy === 'orders-desc') return b.totalOrders - a.totalOrders;
      if (customerSortBy === 'name-asc') return a.name.localeCompare(b.name);
      return (b.lastOrderDate || '').localeCompare(a.lastOrderDate || '');
    });
  }, [customerProfiles, customerSearchQuery, customerSortBy]);

  // Total Customer Lifetime Stats
  const customerStats = useMemo(() => {
    const totalRevenueINR = customerProfiles.reduce((sum, c) => sum + c.totalSpentINR, 0);
    const repeatCustomers = customerProfiles.filter((c) => c.totalOrders > 1).length;
    const avgOrderValueINR =
      orders.length > 0 ? Math.round(totalRevenueINR / orders.length) : 0;

    return {
      totalCustomers: customerProfiles.length,
      repeatCustomers,
      totalRevenueINR,
      avgOrderValueINR,
    };
  }, [customerProfiles, orders.length]);

  const handleExportCustomersCSV = () => {
    if (customerProfiles.length === 0) {
      showNotification('No customer records available to export.');
      return;
    }
    const headers = [
      'Customer Name',
      'Email Address',
      'Mobile Number',
      'Street Address',
      'City',
      'Postal Code',
      'Country',
      'Total Orders Placed',
      'Total Spent (INR)',
      'Latest Order ID',
      'Latest Status',
      'First Order Date',
      'Last Order Date',
    ];
    const rows = customerProfiles.map((c) => [
      `"${(c.name || '').replace(/"/g, '""')}"`,
      `"${(c.email || '').replace(/"/g, '""')}"`,
      `"${(c.phone || '').replace(/"/g, '""')}"`,
      `"${(c.shippingAddress || '').replace(/"/g, '""')}"`,
      `"${(c.city || '').replace(/"/g, '""')}"`,
      `"${(c.postalCode || '').replace(/"/g, '""')}"`,
      `"${(c.country || '').replace(/"/g, '""')}"`,
      c.totalOrders,
      c.totalSpentINR,
      `"${c.latestOrderId || ''}"`,
      `"${c.latestStatus || ''}"`,
      `"${c.firstOrderDate || ''}"`,
      `"${c.lastOrderDate || ''}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `OX_Customers_Directory_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotification('Customer Directory CSV exported successfully!');
  };

  const handleExportCustomersPDF = () => {
    if (customerProfiles.length === 0) {
      showNotification('No customer records available to export.');
      return;
    }
    try {
      generateCustomerDirectoryPDF(customerProfiles, customerStats);
      showNotification('Customer Directory PDF downloaded successfully!');
    } catch (err: any) {
      console.error('Error generating Customer Directory PDF:', err);
      showNotification('Failed to generate Customer Directory PDF');
    }
  };

  const handleDownloadSingleCustomerPDF = (customer: CustomerProfile) => {
    try {
      generateIndividualCustomerPDF(customer, currency.rate);
      showNotification(`Downloaded PDF Dossier for ${customer.name}!`);
    } catch (err: any) {
      console.error('Error generating Customer Dossier PDF:', err);
      showNotification('Failed to generate Customer PDF');
    }
  };

  const handleCopyCustomerInfo = (customer: CustomerProfile) => {
    const text = `CUSTOMER DETAILS\nName: ${customer.name}\nEmail: ${customer.email}\nMobile: ${customer.phone}\nAddress: ${customer.shippingAddress}, ${customer.city} ${customer.postalCode}, ${customer.country}\nTotal Orders: ${customer.totalOrders}\nTotal Spent: ₹${customer.totalSpentINR.toLocaleString('en-IN')}`;
    navigator.clipboard.writeText(text);
    showNotification(`Copied ${customer.name}'s contact details to clipboard!`);
  };

  const handleCopyAllCustomers = () => {
    if (customerProfiles.length === 0) {
      showNotification('No customer records to copy.');
      return;
    }
    const text = customerProfiles
      .map(
        (c, i) =>
          `${i + 1}. ${c.name} | Email: ${c.email} | Mobile: ${c.phone} | Address: ${c.shippingAddress}, ${c.city} ${c.postalCode}, ${c.country} | Orders: ${c.totalOrders} | Spent: ₹${c.totalSpentINR.toLocaleString('en-IN')}`
      )
      .join('\n\n');
    navigator.clipboard.writeText(text);
    showNotification(`Copied ${customerProfiles.length} customer records to clipboard!`);
  };

  return (
    <div className="min-h-screen bg-neutral-900 text-neutral-100 font-sans">
      {/* Top Admin Header */}
      <header className="border-b border-neutral-800 bg-black/80 backdrop-blur-md sticky top-0 z-40 px-4 sm:px-8 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <button
            onClick={onBackToStore}
            className="flex items-center space-x-2 text-xs font-mono text-neutral-400 hover:text-white transition-colors bg-neutral-800 px-3 py-1.5 rounded-lg border border-neutral-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">RETURN TO STORE</span>
          </button>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-mono bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded uppercase tracking-wider">
                ADMIN CONSOLE
              </span>
            </div>
            <h1 className="text-xl font-serif font-medium tracking-wider text-white mt-0.5">
              OX ATELIER CONTROL
            </h1>
          </div>
        </div>

        {/* Live Status indicator & Logout */}
        <div className="flex items-center space-x-2 sm:space-x-3">
          <button
            type="button"
            onClick={() => setIsBackupImportOpen(true)}
            className="flex items-center space-x-1.5 bg-neutral-800 hover:bg-neutral-700 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer"
            title="Backup all website data (without images) or import from another website"
          >
            <Database className="w-3.5 h-3.5" />
            <span>BACKUP &amp; IMPORT</span>
          </button>
          <a
            href="/billing"
            className="flex items-center space-x-1.5 bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-amber-500/30 px-3 py-1.5 rounded-lg text-xs font-mono transition-colors"
            title="Open Local Offline Store Billing Terminal (/billing)"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">STORE BILLING</span>
          </a>
          <div className="hidden md:flex items-center space-x-2 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 rounded-full text-xs font-mono text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>FIRESTORE LIVE</span>
          </div>
          <button
            onClick={async () => {
              try {
                await signOut(auth);
              } catch (e) {
                console.error(e);
              }
              onBackToStore();
            }}
            className="flex items-center space-x-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white px-3 py-1.5 rounded-lg border border-neutral-700 font-mono text-xs transition-colors cursor-pointer"
            title="Sign out from admin session"
          >
            <LogOut className="w-3.5 h-3.5 text-amber-400" />
            <span>LOGOUT</span>
          </button>
        </div>
      </header>

      {/* Toast Notification (z-[100] so it always appears above modals) */}
      {toastMessage && (
        <div
          className={`fixed top-20 right-6 z-[100] text-white px-5 py-3 rounded-xl shadow-2xl font-mono text-xs flex items-center space-x-2 border max-w-md ${
            toastIsError
              ? 'bg-red-600 border-red-400'
              : 'bg-emerald-600 border-emerald-400'
          }`}
        >
          {toastIsError ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle className="w-4 h-4 shrink-0" />}
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Navigation Tabs - Horizontally Scrollable Full Edge-to-Edge with Arrows and Slider Indicator */}
      <div className="border-b border-neutral-800 bg-neutral-950/90 px-2 sm:px-4 py-2.5 sticky top-[69px] z-30 backdrop-blur-md w-full">
        <div className="w-full">
          {/* Tabs bar with subtle left/right arrows */}
          <div className="relative flex items-center gap-1.5 sm:gap-2 w-full">
            {/* Left Scroll Arrow */}
            <button
              type="button"
              onClick={() => handleScrollTabs('left')}
              disabled={!canScrollTabsLeft}
              className="p-2 sm:p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-800 hover:border-neutral-700 disabled:opacity-20 disabled:cursor-not-allowed transition-all shadow-md shrink-0 cursor-pointer active:scale-95"
              aria-label="Scroll tabs left"
              title="Previous tabs"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Scrollable Container with custom visible scrollbar and touch/wheel support */}
            <div
              ref={tabsScrollRef}
              tabIndex={0}
              className="flex-1 flex space-x-2 sm:space-x-4 overflow-x-auto py-2 scroll-smooth select-none focus:outline-none [scrollbar-width:thin] [scrollbar-color:#525252_#171717] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-track]:bg-neutral-950/80 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-neutral-700 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-amber-400"
            >
              {[
                { id: 'products', label: '1. PRODUCT LISTING', icon: Package, count: products.length },
                { id: 'orders', label: '2. ORDERS MANAGEMENT', icon: ShoppingBag, count: orders.length },
                { id: 'customers', label: '3. CUSTOMERS', icon: Users, count: customerProfiles.length },
                { id: 'stock', label: '4. STOCK MANAGEMENT', icon: Boxes, count: products.length },
                { id: 'reports', label: '5. SALES & REVENUE REPORTS', icon: TrendingUp },
                { id: 'store_settings', label: '6. STORE SETTINGS & BILLING INFO', icon: Store },
                { id: 'hero', label: '7. FULLSCREEN HERO', icon: ImageIcon },
                { id: 'categories', label: '8. CATEGORIES & CONTENT', icon: FolderTree, count: categories.length },
                { id: 'shop_the_look', label: '9. SHOP THE LOOK', icon: Sparkles, count: looks.length },
                { id: 'razorpay', label: '10. RAZORPAY SETUP', icon: CreditCard },
                { id: 'delivery', label: '11. DELIVERY FEE', icon: Truck },
                { id: 'admins', label: '12. MANAGE ADMINS', icon: UserCog, count: adminUsers.length },
                { id: 'contact', label: '13. STORE CONTACT & WHATSAPP', icon: PhoneCall },
                { id: 'website_customization', label: '14. WEBSITE CONTENT & VISIBILITY', icon: SlidersHorizontal },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    data-tab-id={tab.id}
                    onClick={() => setActiveTab(tab.id as AdminTab)}
                    className={`flex items-center space-x-2 px-3.5 sm:px-4 py-2.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-neutral-100 text-neutral-900 font-bold shadow-lg scale-102 ring-2 ring-white/20'
                        : 'text-neutral-400 hover:text-white hover:bg-neutral-800/80 border border-neutral-800/60'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span
                        className={`ml-1 px-1.5 py-0.5 text-[10px] rounded-full font-bold ${
                          isActive ? 'bg-neutral-900 text-white' : 'bg-neutral-800 text-neutral-300'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Right Scroll Arrow */}
            <button
              type="button"
              onClick={() => handleScrollTabs('right')}
              disabled={!canScrollTabsRight}
              className="p-2 sm:p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-800 hover:border-neutral-700 disabled:opacity-20 disabled:cursor-not-allowed transition-all shadow-md shrink-0 cursor-pointer active:scale-95"
              aria-label="Scroll tabs right"
              title="Next tabs"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Visible Slider Indicator / Progress Bar below tabs */}
          <div className="w-full bg-neutral-900/90 h-1 rounded-full overflow-hidden mt-1.5 px-0.5">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-amber-300 rounded-full transition-all duration-150"
              style={{
                width: '18%',
                marginLeft: `${(tabsScrollProgress * 0.82)}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Page Contents */}
      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-8">
        {/* ================= PAGE: SALES & REVENUE REPORTS ================= */}
        {activeTab === 'reports' && (
          <ReportsManagement
            orders={orders}
            products={products}
            currency={currency}
            onShowNotification={showNotification}
          />
        )}

        {/* ================= PAGE: STORE PROFILE & SETTINGS ================= */}
        {activeTab === 'store_settings' && (
          <div className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800">
            <StoreSettingsManager onShowNotification={showNotification} />
          </div>
        )}

        {/* ================= PAGE: STOCK MANAGEMENT ================= */}
        {activeTab === 'stock' && (
          <StockManagement
            products={products}
            orders={orders}
            currency={currency}
            onShowNotification={showNotification}
          />
        )}
        {/* ================= PAGE 1: PRODUCT LISTING ================= */}
        {activeTab === 'products' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-neutral-950 p-6 rounded-2xl border border-neutral-800">
              <div>
                <h2 className="text-xl font-serif text-white uppercase tracking-wider">Product Catalog Management</h2>
                <p className="text-xs font-mono text-neutral-400 mt-1">
                  Add, modify, and manage inventory live in Firestore database.
                </p>
              </div>
              <button
                onClick={() => {
                  setEditingProduct({
                    name: '',
                    subtitle: '',
                    priceUSD: 2499,
                    retailPriceINR: 2499,
                    category: 'TOPS',
                    images: ['https://images.unsplash.com/photo-1591047139829-d91aecb6caea?q=80&w=1000&auto=format&fit=crop'],
                    description: '',
                    details: [],
                    fabric: '',
                    fit: '',
                    sizes: ['S', 'M', 'L', 'XL'],
                    sizeStock: { S: 5, M: 5, L: 5, XL: 5 },
                    stockCount: 20,
                    colors: [{ name: 'Nero Black', hex: '#000000' }],
                    lowStockThreshold: 5,
                    taxRate: 5,
                  });
                  setIsNewProduct(true);
                  setProductSaveError(null);
                  setActiveAutocompleteField(null);
                }}
                className="flex items-center justify-center space-x-2 bg-neutral-100 text-neutral-900 font-mono text-xs font-bold px-5 py-3 rounded-xl hover:bg-white transition-all shadow-md uppercase tracking-wider"
              >
                <Plus className="w-4 h-4" />
                <span>ADD NEW PRODUCT</span>
              </button>
            </div>

            {/* Storefront Product Sorting Preference Control */}
            <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <ArrowUpDown className="w-4 h-4 text-amber-400" />
                  <label htmlFor="admin-storefront-sort-select" className="text-sm font-bold text-white uppercase tracking-wider">
                    Storefront Product Sorting
                  </label>
                </div>
                <p className="text-xs text-neutral-400 font-sans">
                  Choose the default product sorting order displayed to customers across the storefront catalogue.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  id="admin-storefront-sort-select"
                  value={adminStorefrontSort}
                  onChange={(e) => setAdminStorefrontSort(e.target.value as StorefrontSortOption)}
                  className="bg-neutral-900 border border-neutral-700 text-white text-xs font-mono px-3.5 py-2.5 rounded-xl focus:outline-none focus:border-amber-400 cursor-pointer uppercase tracking-wider"
                >
                  <option value="featured">1. Default / Manual Product Order</option>
                  <option value="price-asc">2. Price: Low to High</option>
                  <option value="price-desc">3. Price: High to Low</option>
                  <option value="newest">4. Newest First</option>
                </select>

                <button
                  type="button"
                  id="btn-save-storefront-sort-settings"
                  disabled={isSavingSortSettings}
                  onClick={handleSaveStorefrontSort}
                  className="flex items-center space-x-2 bg-amber-400 hover:bg-amber-300 text-black font-mono text-xs font-bold px-5 py-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50 shadow-md uppercase tracking-wider"
                >
                  {isSavingSortSettings ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : sortSettingsSaved ? (
                    <Check className="w-3.5 h-3.5 text-black" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{sortSettingsSaved ? 'SAVED!' : 'Save Settings'}</span>
                </button>
              </div>
            </div>

            {/* Products Table / Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {products.map((prod) => {
                return (
                  <div
                    key={prod.id}
                    className="bg-neutral-950 border border-neutral-800 rounded-2xl overflow-hidden hover:border-neutral-700 transition-all flex flex-col group"
                  >
                    <div className="relative aspect-[3/4] bg-neutral-900 overflow-hidden">
                      <img
                        src={prod.images?.[0] || 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?q=80&w=400'}
                        alt={prod.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute top-3 left-3 flex flex-wrap gap-1">
                        <span className="bg-black/80 text-white font-mono text-[10px] px-2 py-0.5 rounded border border-neutral-700 uppercase">
                          {prod.category}
                        </span>
                        {prod.isBestSeller && (
                          <span className="bg-amber-400 text-black font-mono text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                            BEST SELLER
                          </span>
                        )}
                        {prod.isNewArrival && !prod.isBestSeller && (
                          <span className="bg-neutral-800 text-white font-mono text-[10px] px-2 py-0.5 rounded uppercase border border-neutral-700">
                            NEW
                          </span>
                        )}
                        {prod.isLimitedDrop && !prod.isBestSeller && (
                          <span className="bg-amber-500/90 text-black font-mono text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                            LIMITED
                          </span>
                        )}
                      </div>
                      <div className="absolute top-3 right-3 bg-black/80 text-amber-400 font-mono text-xs font-bold px-2.5 py-1 rounded-lg border border-neutral-700">
                        ₹{Math.round(prod.priceUSD * currency.rate).toLocaleString('en-IN')}
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div>
                        <h3 className="font-serif text-lg text-white uppercase tracking-wider">{prod.name}</h3>
                        <p className="text-xs font-mono text-neutral-400 line-clamp-1 mt-0.5">{prod.subtitle}</p>
                        <div className="flex items-center justify-between text-[11px] font-mono text-neutral-500 mt-3 pt-3 border-t border-neutral-900">
                          <span>Stock: {prod.stockCount ?? 20} pcs</span>
                          <span>Sizes: {prod.sizes?.join(', ')}</span>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2 pt-2">
                        <button
                          onClick={() => {
                            const initialSizeStock = { ...(prod.sizeStock || {}) };
                            const activeSizes = prod.sizes || [];
                            if (activeSizes.length > 0 && Object.keys(initialSizeStock).length === 0) {
                              const total = typeof prod.stockCount === 'number' ? prod.stockCount : 20;
                              const perSize = Math.floor(total / activeSizes.length);
                              const rem = total % activeSizes.length;
                              activeSizes.forEach((sz, idx) => {
                                initialSizeStock[sz] = perSize + (idx === 0 ? rem : 0);
                              });
                            }
                            setEditingProduct({
                              ...prod,
                              sizeStock: initialSizeStock,
                              colors: prod.colors && prod.colors.length > 0 ? prod.colors : [{ name: 'Nero Black', hex: '#000000' }],
                              details: prod.details && prod.details.length > 0
                                ? prod.details.filter((d) => {
                                    const c = (d || '').trim().toLowerCase();
                                    return c !== '100% combed cotton' && c !== 'precision tailoring';
                                  })
                                : [],
                            });
                            setIsNewProduct(false);
                            setProductSaveError(null);
                            setActiveAutocompleteField(null);
                          }}
                          className="flex-1 flex items-center justify-center space-x-1.5 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-xs py-2.5 rounded-xl border border-neutral-700 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-neutral-300" />
                          <span>EDIT</span>
                        </button>
                        <button
                          onClick={() => handleDeleteProduct(prod)}
                          className="px-3 py-2.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl border border-red-500/20 transition-colors"
                          title="Delete Product"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= PAGE 2: ORDER MANAGEMENT (5 STAGES PIPELINE) ================= */}
        {activeTab === 'orders' && (() => {
          const filterBySearch = (o: OrderDetails) => {
            if (!appliedOrderSearch) return true;
            const q = appliedOrderSearch.toLowerCase().trim();
            const idOnlyQuery = q.replace(/^#/, '');
            const digitsQuery = q.replace(/\D/g, '');

            const idMatch = (o.orderId || '').toLowerCase().includes(idOnlyQuery);
            const phoneClean = (o.phone || '').replace(/\D/g, '');
            const phoneMatch = digitsQuery.length > 0
              ? phoneClean.includes(digitsQuery)
              : (o.phone || '').toLowerCase().includes(q);
            const nameMatch = (o.customerName || '').toLowerCase().includes(q);
            const trackingMatch = o.trackingId ? o.trackingId.toLowerCase().includes(q) : false;

            return idMatch || phoneMatch || nameMatch || trackingMatch;
          };

          const matchingAllOrders = orders.filter(filterBySearch);
          const normStatus = (o: OrderDetails) => String(o.status || 'RECEIVED').toUpperCase().trim();
          const receivedOrders = matchingAllOrders.filter((o) => {
            const st = normStatus(o);
            return st === 'RECEIVED' || st === 'PENDING';
          });
          const confirmedOrders = matchingAllOrders.filter((o) => {
            const st = normStatus(o);
            return st === 'CONFIRMED' || st === 'PROCESSING';
          });
          const shippedOrders = matchingAllOrders.filter((o) => normStatus(o) === 'SHIPPED');
          const deliveredOrders = matchingAllOrders.filter((o) => normStatus(o) === 'DELIVERED');
          const cancelledOrders = matchingAllOrders.filter((o) => normStatus(o) === 'CANCELLED');

          const subTabsConfig = [
            {
              id: 'RECEIVED' as const,
              label: '1. ORDER RECEIVED',
              count: receivedOrders.length,
              icon: Inbox,
              color: 'text-amber-400',
              activeClass: 'bg-amber-400 text-black border-amber-400 font-bold shadow-lg',
              description: 'All new orders placed by customers stream here first. Review details and click "Confirm Order" to move it to the Confirmed queue.',
            },
            {
              id: 'CONFIRMED' as const,
              label: '2. CONFIRMED ORDER',
              count: confirmedOrders.length,
              icon: CheckCircle2,
              color: 'text-blue-400',
              activeClass: 'bg-blue-500 text-white border-blue-500 font-bold shadow-lg',
              description: 'Orders confirmed by atelier. Pack items and click "Order Shipped" once dispatched to move them to the Shipped queue.',
            },
            {
              id: 'SHIPPED' as const,
              label: '3. ORDER SHIPPED',
              count: shippedOrders.length,
              icon: Truck,
              color: 'text-indigo-400',
              activeClass: 'bg-indigo-500 text-white border-indigo-500 font-bold shadow-lg',
              description: 'Orders in transit with courier. Once safely delivered to the customer, click "Order Delivered" to mark completed.',
            },
            {
              id: 'DELIVERED' as const,
              label: '4. ORDER DELIVERED',
              count: deliveredOrders.length,
              icon: PackageCheck,
              color: 'text-emerald-400',
              activeClass: 'bg-emerald-500 text-black border-emerald-500 font-bold shadow-lg',
              description: 'All successfully completed and fulfilled customer orders.',
            },
            {
              id: 'CANCELLED' as const,
              label: '5. ORDER CANCELLED',
              count: cancelledOrders.length,
              icon: XCircle,
              color: 'text-red-400',
              activeClass: 'bg-red-600 text-white border-red-500 font-bold shadow-lg',
              description: 'Orders that were cancelled. Can be restored back to Received queue if needed.',
            },
          ];

          const stageList =
            orderSubTab === 'RECEIVED'
              ? receivedOrders
              : orderSubTab === 'CONFIRMED'
              ? confirmedOrders
              : orderSubTab === 'SHIPPED'
              ? shippedOrders
              : orderSubTab === 'DELIVERED'
              ? deliveredOrders
              : cancelledOrders;

          const currentList = (appliedOrderSearch && showAllSearchResults)
            ? matchingAllOrders
            : stageList;

          const currentTabInfo = subTabsConfig.find((t) => t.id === orderSubTab) || subTabsConfig[0];

          return (
            <div className="space-y-6">
              {ordersLoadError && (
                <div className="p-4 rounded-2xl bg-red-500/15 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono text-red-200">
                  <div className="flex items-start space-x-2.5">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{ordersLoadError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await signOut(auth);
                      } catch (_) {}
                      onBackToStore();
                    }}
                    className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg font-bold uppercase tracking-wider shrink-0 cursor-pointer"
                  >
                    Sign Out & Re-login
                  </button>
                </div>
              )}
              {/* Header Title Banner with Search Bar & Search Button */}
              <div className="bg-neutral-950 p-5 sm:p-6 rounded-2xl border border-neutral-800 flex flex-col xl:flex-row xl:items-center justify-between gap-4 shadow-xl">
                <div>
                  <h2 className="text-xl font-serif text-white uppercase tracking-wider">Live Customer Orders Pipeline</h2>
                  <p className="text-xs font-mono text-neutral-400 mt-1">
                    Manage the 5-stage order fulfillment workflow in real-time.
                  </p>
                </div>

                {/* Search Bar Form with Search Button */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 font-mono text-xs w-full xl:w-auto">
                  <form
                    onSubmit={handleOrderSearch}
                    className="relative flex items-center flex-1 sm:w-80 md:w-96"
                  >
                    <Search className="w-4 h-4 absolute left-3.5 text-neutral-500 pointer-events-none" />
                    <input
                      type="text"
                      value={orderSearchInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOrderSearchInput(val);
                        if (!val.trim() && appliedOrderSearch) {
                          setAppliedOrderSearch('');
                        }
                      }}
                      placeholder="Search mobile number or order ID..."
                      className="w-full bg-neutral-900 border border-neutral-700/80 hover:border-neutral-600 rounded-xl pl-10 pr-9 py-2.5 text-white placeholder:text-neutral-500 text-xs focus:outline-none focus:border-amber-400 transition-colors shadow-inner"
                    />
                    {orderSearchInput && (
                      <button
                        type="button"
                        onClick={handleClearOrderSearch}
                        className="absolute right-3 text-neutral-400 hover:text-white p-1 rounded transition-colors cursor-pointer"
                        title="Clear search text"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </form>

                  {/* SEARCH BUTTON */}
                  <button
                    type="button"
                    onClick={handleOrderSearch}
                    className="px-4 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer active:scale-95 shrink-0"
                    title="Click to search orders by mobile number or order ID"
                  >
                    <Search className="w-4 h-4" />
                    <span>SEARCH</span>
                  </button>

                  {/* Total / Matches Counter Badge */}
                  <div className="bg-neutral-900 px-3.5 py-2.5 rounded-xl border border-neutral-800 text-neutral-400 text-center shrink-0">
                    {appliedOrderSearch ? (
                      <span>
                        MATCHES:{' '}
                        <strong className="text-amber-400 font-bold">{matchingAllOrders.length}</strong>
                      </span>
                    ) : (
                      <span>
                        TOTAL ORDERS:{' '}
                        <strong className="text-white font-bold">{orders.length}</strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Active Search Results Indicator Bar */}
              {appliedOrderSearch && (
                <div className="bg-amber-400/10 border border-amber-400/30 px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs font-mono shadow-md">
                  <div className="flex items-center space-x-2 text-neutral-200">
                    <Search className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      Filtered by:{' '}
                      <strong className="text-amber-300 font-bold">"{appliedOrderSearch}"</strong>
                    </span>
                    <span className="text-neutral-400">
                      • Found <strong className="text-white">{matchingAllOrders.length}</strong> {matchingAllOrders.length === 1 ? 'order' : 'orders'} across pipeline
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAllSearchResults(!showAllSearchResults)}
                      className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white rounded-lg border border-neutral-700 transition-colors cursor-pointer text-[11px]"
                    >
                      {showAllSearchResults
                        ? `Viewing All ${matchingAllOrders.length} Matches (Click to Filter by Stage)`
                        : `Viewing Stage "${currentTabInfo.label}" (Click to View All)`}
                    </button>
                    <button
                      type="button"
                      onClick={handleClearOrderSearch}
                      className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-amber-300 hover:text-amber-200 rounded-lg border border-amber-500/30 transition-colors flex items-center gap-1 cursor-pointer text-[11px]"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>CLEAR SEARCH</span>
                    </button>
                  </div>
                </div>
              )}

              {/* The 5 Pipeline Options Sub-Tabs Bar */}
              <div className="bg-neutral-950 p-2.5 rounded-2xl border border-neutral-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                  {subTabsConfig.map((sub) => {
                    const SubIcon = sub.icon;
                    const isSelected = !showAllSearchResults && orderSubTab === sub.id;
                    return (
                      <button
                        key={sub.id}
                        onClick={() => {
                          setOrderSubTab(sub.id);
                          if (showAllSearchResults) {
                            setShowAllSearchResults(false);
                          }
                        }}
                        className={`flex items-center justify-between p-3.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all border ${
                          isSelected
                            ? sub.activeClass
                            : 'bg-neutral-900/80 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                        }`}
                      >
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <SubIcon className={`w-4 h-4 flex-shrink-0 ${isSelected ? '' : sub.color}`} />
                          <span className="truncate font-semibold">{sub.label}</span>
                        </div>
                        <span
                          className={`ml-2 px-2 py-0.5 text-[11px] rounded-full font-bold flex-shrink-0 ${
                            isSelected
                              ? 'bg-black/30 text-current'
                              : 'bg-neutral-800 text-neutral-300 border border-neutral-700'
                          }`}
                        >
                          {sub.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Current Active Pipeline Description Bar */}
              <div className="bg-neutral-950/70 px-5 py-3 rounded-xl border border-neutral-800/80 flex items-center justify-between text-xs font-mono">
                <div className="flex items-center space-x-2">
                  <span className="text-neutral-400">VIEW:</span>
                  <span className="text-white font-bold">
                    {appliedOrderSearch && showAllSearchResults
                      ? `ALL SEARCH MATCHES (${matchingAllOrders.length})`
                      : currentTabInfo.label}
                  </span>
                  <span className="text-neutral-500 hidden md:inline">
                    — {appliedOrderSearch && showAllSearchResults
                      ? 'Displaying all orders matching your search query across all 5 pipeline stages'
                      : currentTabInfo.description}
                  </span>
                </div>
                <div className="text-neutral-400">
                  COUNT: <span className="text-white font-bold">{currentList.length}</span>
                </div>
              </div>

              {/* Orders List for Current Sub-Tab */}
              {currentList.length === 0 ? (
                <div className="text-center py-20 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-3">
                  {appliedOrderSearch ? (
                    <>
                      <Search className="w-12 h-12 text-amber-500/60 mx-auto" />
                      <p className="font-mono text-sm text-neutral-200">
                        No orders found matching "{appliedOrderSearch}" in {showAllSearchResults ? 'the entire database' : currentTabInfo.label}.
                      </p>
                      {matchingAllOrders.length > 0 && !showAllSearchResults && (
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() => setShowAllSearchResults(true)}
                            className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-black font-mono font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-md cursor-pointer"
                          >
                            View {matchingAllOrders.length} Match(es) Found in Other Stages
                          </button>
                        </div>
                      )}
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={handleClearOrderSearch}
                          className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 font-mono text-xs uppercase tracking-wider rounded-xl border border-neutral-700 transition-colors cursor-pointer"
                        >
                          Clear Search Filter
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <currentTabInfo.icon className="w-12 h-12 text-neutral-600 mx-auto" />
                      <p className="font-mono text-sm text-neutral-400">No orders in "{currentTabInfo.label}".</p>
                      <p className="font-mono text-xs text-neutral-600">
                        {orderSubTab === 'RECEIVED'
                          ? 'New orders placed by customers at checkout will stream here live.'
                          : `Orders moved to ${currentTabInfo.label} will appear here.`}
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {currentList.map((ord) => {
                    const status = ord.status || 'RECEIVED';
                    const effectiveStage = (appliedOrderSearch && showAllSearchResults)
                      ? (status === 'CONFIRMED' || status === 'PROCESSING'
                          ? 'CONFIRMED'
                          : status === 'SHIPPED'
                          ? 'SHIPPED'
                          : status === 'DELIVERED'
                          ? 'DELIVERED'
                          : status === 'CANCELLED'
                          ? 'CANCELLED'
                          : 'RECEIVED')
                      : orderSubTab;

                    return (
                      <div
                        key={ord.orderId}
                        className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 hover:border-neutral-700 transition-all space-y-5 shadow-lg"
                      >
                        {/* Order Header & Action Transition Buttons */}
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-neutral-900">
                          <div>
                            <div className="flex items-center space-x-3">
                              <span className="font-mono text-sm font-bold text-amber-400">#{ord.orderId}</span>
                              <span className="text-xs font-mono text-neutral-500">{ord.date}</span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase border ${
                                  status === 'DELIVERED'
                                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                    : status === 'SHIPPED'
                                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30'
                                    : status === 'CONFIRMED' || status === 'PROCESSING'
                                    ? 'bg-blue-500/20 text-blue-400 border-blue-500/30'
                                    : status === 'CANCELLED'
                                    ? 'bg-red-500/20 text-red-400 border-red-500/30'
                                    : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                                }`}
                              >
                                {status === 'RECEIVED' ? 'ORDER RECEIVED' : status}
                              </span>
                            </div>
                            <h3 className="font-serif text-base text-white mt-1.5">{ord.customerName}</h3>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-neutral-400 mt-0.5">
                              <span>{ord.email}</span>
                              {ord.phone && (
                                <span className="flex items-center space-x-1 text-neutral-300">
                                  <Phone className="w-3 h-3 text-emerald-400" />
                                  <span className="font-semibold text-white">{ord.phone}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {/* ACTION BUTTONS BASED ON 5 OPTIONS */}
                          <div className="flex flex-wrap items-center gap-2.5">
                            {/* Print Online Order Bill (Same format as Store Billing Customer Bill) */}
                            <button
                              type="button"
                              onClick={() => setPrintableOnlineOrder(ord)}
                              className="px-3.5 py-2.5 bg-white hover:bg-neutral-200 text-black font-mono font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-sm flex items-center space-x-1.5 cursor-pointer"
                              title="Preview, print, or WhatsApp customer bill for this online order"
                            >
                              <Printer className="w-4 h-4" />
                              <span>PRINT BILL</span>
                            </button>

                            {/* 1. In ORDER RECEIVED stage: Button to Confirm or Cancel */}
                            {effectiveStage === 'RECEIVED' && (
                              <>
                                <button
                                  onClick={() => handleUpdateOrderStatus(ord.orderId, 'CONFIRMED')}
                                  className="px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-black font-mono font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center space-x-2 cursor-pointer hover:scale-105 active:scale-95"
                                  title="Confirm this order and move it to Confirmed Orders tab"
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>CONFIRM ORDER</span>
                                </button>
                                <button
                                  onClick={() => handleUpdateOrderStatus(ord.orderId, 'CANCELLED')}
                                  className="px-3.5 py-2.5 bg-neutral-900 hover:bg-red-950/60 text-neutral-400 hover:text-red-400 font-mono text-xs uppercase tracking-wider rounded-xl transition-colors border border-neutral-800 hover:border-red-900 flex items-center space-x-1.5 cursor-pointer"
                                  title="Cancel this order"
                                >
                                  <XCircle className="w-4 h-4" />
                                  <span>CANCEL ORDER</span>
                                </button>
                              </>
                            )}

                            {/* 2. In CONFIRMED ORDER stage: Button to Ship or Cancel */}
                            {effectiveStage === 'CONFIRMED' && (
                              <>
                                <button
                                  onClick={() => handleOpenShipOrderModal(ord)}
                                  className="px-4 py-2.5 bg-blue-500 hover:bg-blue-400 text-white font-mono font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center space-x-2 cursor-pointer hover:scale-105 active:scale-95"
                                  title="Enter DTDC Tracking ID, mark order as shipped, and send tracking details to customer on WhatsApp"
                                >
                                  <Truck className="w-4 h-4" />
                                  <span>ORDER SHIPPED</span>
                                </button>
                                <button
                                  onClick={() => handleUpdateOrderStatus(ord.orderId, 'CANCELLED')}
                                  className="px-3.5 py-2.5 bg-neutral-900 hover:bg-red-950/60 text-neutral-400 hover:text-red-400 font-mono text-xs uppercase tracking-wider rounded-xl transition-colors border border-neutral-800 hover:border-red-900 flex items-center space-x-1.5 cursor-pointer"
                                  title="Cancel this order"
                                >
                                  <XCircle className="w-4 h-4" />
                                  <span>CANCEL ORDER</span>
                                </button>
                              </>
                            )}

                            {/* 3. In ORDER SHIPPED stage: Button to Deliver or Cancel, plus DTDC Tracking Details */}
                            {effectiveStage === 'SHIPPED' && (
                              <div className="flex flex-wrap items-center gap-2">
                                {ord.trackingId && (
                                  <div className="flex items-center space-x-2 bg-neutral-900/90 border border-neutral-800 px-3 py-2 rounded-xl text-xs font-mono">
                                    <span className="text-neutral-500 uppercase font-semibold">DTDC AWB:</span>
                                    <span className="text-amber-400 font-bold">{ord.trackingId}</span>
                                    <a
                                      href="https://www.dtdc.com/track-your-shipment/"
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-blue-400 hover:text-blue-300 underline text-[11px] ml-1 flex items-center gap-0.5"
                                    >
                                      <span>Track</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const waUrl = getWhatsAppRedirectUrl(ord, ord.trackingId || '');
                                        const win = window.open(waUrl, '_blank');
                                        if (!win) window.location.href = waUrl;
                                      }}
                                      className="text-emerald-400 hover:text-emerald-300 font-bold text-[11px] underline ml-1.5 cursor-pointer flex items-center gap-1"
                                      title="Resend WhatsApp tracking notification to customer"
                                    >
                                      <MessageSquare className="w-3 h-3" />
                                      <span>WhatsApp</span>
                                    </button>
                                  </div>
                                )}
                                <button
                                  onClick={() => handleUpdateOrderStatus(ord.orderId, 'DELIVERED')}
                                  className="px-4 py-2.5 bg-emerald-400 hover:bg-emerald-300 text-black font-mono font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center space-x-2 cursor-pointer hover:scale-105 active:scale-95"
                                  title="Mark order as delivered and move it to Order Delivered tab"
                                >
                                  <PackageCheck className="w-4 h-4" />
                                  <span>ORDER DELIVERED</span>
                                </button>
                                <button
                                  onClick={() => handleUpdateOrderStatus(ord.orderId, 'CANCELLED')}
                                  className="px-3.5 py-2.5 bg-neutral-900 hover:bg-red-950/60 text-neutral-400 hover:text-red-400 font-mono text-xs uppercase tracking-wider rounded-xl transition-colors border border-neutral-800 hover:border-red-900 flex items-center space-x-1.5 cursor-pointer"
                                  title="Cancel this order"
                                >
                                  <XCircle className="w-4 h-4" />
                                  <span>CANCEL</span>
                                </button>
                              </div>
                            )}

                            {/* 4. In ORDER DELIVERED stage: Fulfilled Badge */}
                            {effectiveStage === 'DELIVERED' && (
                              <div className="flex items-center space-x-2 px-3.5 py-2 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400 font-mono text-xs font-bold">
                                <CheckCircle className="w-4 h-4" />
                                <span>DELIVERED & COMPLETED</span>
                              </div>
                            )}

                            {/* 5. In ORDER CANCELLED stage: Restore Button */}
                            {effectiveStage === 'CANCELLED' && (
                              <button
                                onClick={() => handleUpdateOrderStatus(ord.orderId, 'RECEIVED')}
                                className="px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white font-mono text-xs uppercase tracking-wider rounded-xl transition-colors border border-neutral-700 flex items-center space-x-1.5 cursor-pointer"
                                title="Restore order back to Order Received"
                              >
                                <RotateCcw className="w-4 h-4 text-amber-400" />
                                <span>RESTORE TO RECEIVED</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Items & Shipping Details */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs font-mono">
                          <div className="md:col-span-2 space-y-2">
                            <span className="text-neutral-500 uppercase tracking-wider block">PURCHASED ITEMS:</span>
                            <div className="space-y-2">
                              {ord.items?.map((item, idx) => {
                                const catalogMatch = products.find((p) => p.id === item.product?.id);
                                const thumbImg = item.product?.images?.[0] || catalogMatch?.images?.[0];
                                const unitPrice = Number(
                                  (item as any).price ??
                                  item.product?.retailPriceINR ??
                                  item.product?.priceUSD ??
                                  catalogMatch?.retailPriceINR ??
                                  catalogMatch?.priceUSD ??
                                  0
                                );
                                return (
                                  <div key={idx} className="flex items-center justify-between bg-neutral-900 p-3 rounded-xl border border-neutral-800/80">
                                    <div className="flex items-center space-x-3">
                                      {thumbImg && (
                                        <img
                                          src={thumbImg}
                                          alt=""
                                          className="w-10 h-10 object-cover rounded-lg bg-black"
                                        />
                                      )}
                                      <div>
                                        <p className="font-serif text-sm text-white">{item.product?.name || catalogMatch?.name || 'Garment'}</p>
                                        <p className="text-[11px] text-neutral-400">
                                          Size: {item.selectedSize} | Color: {item.selectedColor} | Qty: {item.quantity}
                                        </p>
                                      </div>
                                    </div>
                                    <span className="font-bold text-white">
                                      ₹{Math.round(unitPrice * (ord.currency === 'USD' ? currency.rate : 1) * (item.quantity || 1)).toLocaleString('en-IN')}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          <div className="bg-neutral-900 p-4 rounded-xl border border-neutral-800 space-y-2">
                            <span className="text-neutral-500 uppercase tracking-wider block">SHIPPING DESTINATION:</span>
                            <p className="text-white font-medium">{ord.shippingAddress}</p>
                            <p className="text-neutral-400">{ord.city}, {ord.postalCode}, {ord.country}</p>
                            {ord.paymentMethod && (
                              <p className="text-[11px] text-neutral-500 pt-1">Payment: {ord.paymentMethod}</p>
                            )}
                            <div className="pt-2 border-t border-neutral-800 flex justify-between items-center text-sm font-bold text-amber-400">
                              <span>TOTAL PAID:</span>
                              <span>₹{Math.round(ord.total * (ord.currency === 'USD' ? currency.rate : 1)).toLocaleString('en-IN')}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* ================= PAGE 3: CUSTOMERS DIRECTORY ================= */}
        {activeTab === 'customers' && (
          <div className="space-y-6">
            {/* Header & Stats Banner */}
            <div className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] font-mono bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded uppercase tracking-wider">
                      FIRESTORE CUSTOMER DIRECTORY
                    </span>
                  </div>
                  <h2 className="text-xl font-serif text-white uppercase tracking-wider mt-1">
                    Customers & Delivery Addresses
                  </h2>
                  <p className="text-xs font-mono text-neutral-400 mt-1">
                    Complete records of all customers who ordered on the website with names, emails, mobile numbers, and delivery addresses.
                  </p>
                </div>

                {/* Quick Action Buttons */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    onClick={handleCopyAllCustomers}
                    disabled={customerProfiles.length === 0}
                    className="flex items-center space-x-1.5 px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 text-neutral-300 hover:text-white rounded-xl border border-neutral-700 font-mono text-xs transition-colors cursor-pointer"
                    title="Copy all customer records to clipboard"
                  >
                    <Copy className="w-3.5 h-3.5 text-neutral-400" />
                    <span>COPY ALL DATA</span>
                  </button>
                  <button
                    id="btn-download-customers-pdf"
                    onClick={handleExportCustomersPDF}
                    disabled={customerProfiles.length === 0}
                    className="flex items-center space-x-2 px-4 py-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:opacity-40 text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg hover:shadow-amber-500/20 active:scale-95 cursor-pointer"
                    title="Download complete Customer Directory & Address Dossier as PDF"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>DOWNLOAD PDF</span>
                  </button>
                  <button
                    onClick={handleExportCustomersCSV}
                    disabled={customerProfiles.length === 0}
                    className="flex items-center space-x-1.5 px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 text-neutral-300 hover:text-white rounded-xl border border-neutral-700 font-mono text-xs transition-colors cursor-pointer"
                    title="Export customer list as CSV spreadsheet"
                  >
                    <Download className="w-3.5 h-3.5 text-neutral-400" />
                    <span>EXPORT CSV</span>
                  </button>
                </div>
              </div>

              {/* 4 Metric Stats Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-neutral-800/80">
                <div className="bg-neutral-900/80 p-3.5 rounded-xl border border-neutral-800">
                  <div className="flex items-center justify-between text-neutral-400 text-[11px] font-mono uppercase">
                    <span>TOTAL CUSTOMERS</span>
                    <Users className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-2xl font-serif font-bold text-white mt-1">
                    {customerStats.totalCustomers}
                  </div>
                  <span className="text-[10px] font-mono text-neutral-500">Unique buyers in database</span>
                </div>

                <div className="bg-neutral-900/80 p-3.5 rounded-xl border border-neutral-800">
                  <div className="flex items-center justify-between text-neutral-400 text-[11px] font-mono uppercase">
                    <span>REPEAT VIP CLIENTS</span>
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-2xl font-serif font-bold text-emerald-400 mt-1">
                    {customerStats.repeatCustomers}
                  </div>
                  <span className="text-[10px] font-mono text-neutral-500">Placed 2+ orders</span>
                </div>

                <div className="bg-neutral-900/80 p-3.5 rounded-xl border border-neutral-800">
                  <div className="flex items-center justify-between text-neutral-400 text-[11px] font-mono uppercase">
                    <span>LIFETIME SPEND</span>
                    <CreditCard className="w-4 h-4 text-blue-400" />
                  </div>
                  <div className="text-2xl font-serif font-bold text-white mt-1">
                    ₹{customerStats.totalRevenueINR.toLocaleString('en-IN')}
                  </div>
                  <span className="text-[10px] font-mono text-neutral-500">Total customer revenue</span>
                </div>

                <div className="bg-neutral-900/80 p-3.5 rounded-xl border border-neutral-800">
                  <div className="flex items-center justify-between text-neutral-400 text-[11px] font-mono uppercase">
                    <span>AVG ORDER VALUE</span>
                    <Sparkles className="w-4 h-4 text-amber-300" />
                  </div>
                  <div className="text-2xl font-serif font-bold text-amber-300 mt-1">
                    ₹{customerStats.avgOrderValueINR.toLocaleString('en-IN')}
                  </div>
                  <span className="text-[10px] font-mono text-neutral-500">Per order placed</span>
                </div>
              </div>
            </div>

            {/* Search & Sort Filter Bar */}
            <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800 flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="relative w-full md:w-96">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input
                  type="text"
                  placeholder="Search customer name, email, mobile, address, city..."
                  value={customerSearchQuery}
                  onChange={(e) => setCustomerSearchQuery(e.target.value)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl pl-10 pr-4 py-2.5 text-xs font-mono text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                />
                {customerSearchQuery && (
                  <button
                    onClick={() => setCustomerSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-3 w-full md:w-auto justify-between md:justify-end">
                <div className="flex items-center space-x-2 text-xs font-mono text-neutral-400">
                  <Filter className="w-3.5 h-3.5 text-neutral-500" />
                  <span className="hidden sm:inline">SORT BY:</span>
                  <select
                    value={customerSortBy}
                    onChange={(e) => setCustomerSortBy(e.target.value as any)}
                    className="bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="recent">Most Recent Order</option>
                    <option value="spent-desc">Highest Spend (INR)</option>
                    <option value="orders-desc">Most Orders Count</option>
                    <option value="name-asc">Customer Name (A-Z)</option>
                  </select>
                </div>
                <div className="text-xs font-mono text-neutral-400">
                  <span>SHOWING: </span>
                  <span className="text-amber-400 font-bold">{filteredCustomers.length}</span>
                  <span className="text-neutral-500"> / {customerProfiles.length}</span>
                </div>
              </div>
            </div>

            {/* Customers List Render */}
            {filteredCustomers.length === 0 ? (
              <div className="text-center py-20 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-4">
                <div className="w-16 h-16 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center mx-auto text-neutral-500">
                  <Users className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-base font-serif text-white uppercase tracking-wider">
                    {customerProfiles.length === 0
                      ? 'No Customer Orders Yet'
                      : 'No Matching Customers Found'}
                  </h3>
                  <p className="font-mono text-xs text-neutral-400 max-w-md mx-auto mt-1">
                    {customerProfiles.length === 0
                      ? 'Customer profiles are automatically created and updated as soon as customers checkout and place orders.'
                      : `No customer records matched "${customerSearchQuery}". Try clearing your search filter.`}
                  </p>
                </div>
                {customerSearchQuery && (
                  <button
                    onClick={() => setCustomerSearchQuery('')}
                    className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-xs rounded-xl border border-neutral-700 cursor-pointer"
                  >
                    CLEAR SEARCH
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {filteredCustomers.map((cust) => {
                  const initials = cust.name
                    .split(' ')
                    .map((n) => n[0])
                    .filter(Boolean)
                    .slice(0, 2)
                    .join('')
                    .toUpperCase() || 'CU';

                  const isVip = cust.totalOrders >= 2;
                  const cleanPhone = cust.phone ? cust.phone.replace(/\D/g, '') : '';

                  return (
                    <div
                      key={cust.id}
                      className="bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-2xl p-6 transition-all shadow-md space-y-5"
                    >
                      {/* Top Header Row */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-900 pb-4">
                        <div className="flex items-center space-x-3.5">
                          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500/30 to-amber-700/30 border border-amber-500/40 text-amber-300 flex items-center justify-center font-mono font-bold text-base shadow-inner flex-shrink-0">
                            {initials}
                          </div>
                          <div>
                            <div className="flex items-center space-x-2.5 flex-wrap">
                              <h3 className="text-base sm:text-lg font-serif font-medium text-white tracking-wide">
                                {cust.name}
                              </h3>
                              {isVip && (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40">
                                  <Sparkles className="w-3 h-3" />
                                  <span>VIP CLIENT ({cust.totalOrders} ORDERS)</span>
                                </span>
                              )}
                              {!isVip && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono bg-neutral-800 text-neutral-400 border border-neutral-700">
                                  1 ORDER
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-mono text-neutral-500 block mt-0.5">
                              First Order: {cust.firstOrderDate} • Last Active: {cust.lastOrderDate}
                            </span>
                          </div>
                        </div>

                        {/* Order & Spend Summary Badges */}
                        <div className="flex items-center space-x-3 font-mono text-xs">
                          <div className="bg-neutral-900 px-3.5 py-2 rounded-xl border border-neutral-800 text-right">
                            <span className="text-[10px] text-neutral-500 block uppercase">LIFETIME SPENT</span>
                            <span className="text-amber-400 font-bold text-sm">
                              ₹{cust.totalSpentINR.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <button
                            onClick={() => setSelectedCustomerForModal(cust)}
                            className="flex items-center space-x-1.5 px-3.5 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl border border-neutral-700 font-mono text-xs uppercase tracking-wider transition-all hover:border-amber-400/50 cursor-pointer"
                          >
                            <span>VIEW ORDERS ({cust.totalOrders})</span>
                            <ChevronRight className="w-4 h-4 text-amber-400" />
                          </button>
                        </div>
                      </div>

                      {/* Customer Details: Email, Mobile, Address 3-Column Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-xs">
                        {/* Column 1: Contact Information */}
                        <div className="bg-neutral-900/60 p-4 rounded-xl border border-neutral-800/80 space-y-2.5">
                          <div className="text-[11px] text-neutral-500 uppercase tracking-wider font-semibold flex items-center justify-between">
                            <span>CONTACT DETAILS</span>
                            <User className="w-3.5 h-3.5 text-neutral-400" />
                          </div>

                          {/* Email */}
                          <div className="space-y-1">
                            <span className="text-[10px] text-neutral-500 block">EMAIL ADDRESS:</span>
                            <div className="flex items-center justify-between bg-black/40 p-2 rounded-lg border border-neutral-800">
                              <a
                                href={`mailto:${cust.email}`}
                                className="text-white hover:text-amber-400 truncate flex items-center space-x-1.5 max-w-[200px]"
                                title="Send email"
                              >
                                <Mail className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                                <span className="truncate">{cust.email}</span>
                              </a>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(cust.email);
                                  showNotification(`Copied email: ${cust.email}`);
                                }}
                                className="text-neutral-500 hover:text-white p-1"
                                title="Copy email"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {/* Mobile Phone */}
                          <div className="space-y-1">
                            <span className="text-[10px] text-neutral-500 block">MOBILE NUMBER:</span>
                            <div className="flex items-center justify-between bg-black/40 p-2 rounded-lg border border-neutral-800">
                              <a
                                href={cust.phone !== 'N/A' ? `tel:${cust.phone}` : undefined}
                                className="text-white hover:text-amber-400 truncate flex items-center space-x-1.5"
                                title="Call customer"
                              >
                                <Phone className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                                <span>{cust.phone}</span>
                              </a>
                              <div className="flex items-center space-x-1">
                                {cleanPhone && (
                                  <a
                                    href={`https://wa.me/${cleanPhone}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-emerald-400 hover:text-emerald-300 p-1 text-[10px] font-bold"
                                    title="Open WhatsApp chat"
                                  >
                                    WA
                                  </a>
                                )}
                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText(cust.phone);
                                    showNotification(`Copied phone: ${cust.phone}`);
                                  }}
                                  className="text-neutral-500 hover:text-white p-1"
                                  title="Copy phone"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Column 2: Full Shipping Address */}
                        <div className="bg-neutral-900/60 p-4 rounded-xl border border-neutral-800/80 space-y-2.5">
                          <div className="text-[11px] text-neutral-500 uppercase tracking-wider font-semibold flex items-center justify-between">
                            <span>DELIVERY ADDRESS</span>
                            <MapPin className="w-3.5 h-3.5 text-amber-400" />
                          </div>

                          <div className="bg-black/40 p-3 rounded-lg border border-neutral-800 space-y-1 relative">
                            <span className="text-[10px] text-neutral-500 block">STREET ADDRESS:</span>
                            <p className="text-white font-medium text-xs leading-relaxed">
                              {cust.shippingAddress}
                            </p>
                            <div className="text-neutral-400 text-[11px] pt-1">
                              <span>{cust.city}</span>
                              {cust.postalCode && <span>, {cust.postalCode}</span>}
                              {cust.country && <span>, {cust.country}</span>}
                            </div>
                            <button
                              onClick={() => {
                                const fullAddr = `${cust.shippingAddress}, ${cust.city} ${cust.postalCode}, ${cust.country}`;
                                navigator.clipboard.writeText(fullAddr);
                                showNotification(`Copied address for ${cust.name}`);
                              }}
                              className="absolute top-2 right-2 text-neutral-500 hover:text-white p-1"
                              title="Copy full address"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Column 3: Orders History & Quick Actions */}
                        <div className="bg-neutral-900/60 p-4 rounded-xl border border-neutral-800/80 space-y-2.5 flex flex-col justify-between">
                          <div className="space-y-2">
                            <div className="text-[11px] text-neutral-500 uppercase tracking-wider font-semibold flex items-center justify-between">
                              <span>LATEST ACTIVITY</span>
                              <Clock className="w-3.5 h-3.5 text-neutral-400" />
                            </div>

                            <div className="bg-black/40 p-2.5 rounded-lg border border-neutral-800 space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] text-neutral-500">LATEST ORDER:</span>
                                <span className="text-white font-bold">{cust.latestOrderId}</span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] text-neutral-500">STATUS:</span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    cust.latestStatus === 'DELIVERED'
                                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                      : cust.latestStatus === 'SHIPPED'
                                      ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                                      : cust.latestStatus === 'CONFIRMED'
                                      ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                                      : cust.latestStatus === 'CANCELLED'
                                      ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                                      : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                  }`}
                                >
                                  {cust.latestStatus || 'RECEIVED'}
                                </span>
                              </div>
                              {cust.paymentMethods.length > 0 && (
                                <div className="flex items-center justify-between pt-1 border-t border-neutral-800/80">
                                  <span className="text-[10px] text-neutral-500">PAYMENT:</span>
                                  <div className="flex items-center space-x-1">
                                    {cust.paymentMethods.map((pm, i) => (
                                      <span
                                        key={i}
                                        className="bg-neutral-800 text-neutral-300 px-1.5 py-0.5 rounded text-[9px] uppercase font-bold"
                                      >
                                        {pm}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Action Footer Buttons */}
                          <div className="grid grid-cols-3 gap-1.5 pt-1">
                            <button
                              onClick={() => handleCopyCustomerInfo(cust)}
                              className="py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white rounded-lg border border-neutral-700 font-mono text-[11px] transition-colors flex items-center justify-center space-x-1 cursor-pointer"
                              title="Copy customer contact info"
                            >
                              <Copy className="w-3 h-3 text-neutral-400" />
                              <span>COPY</span>
                            </button>
                            <button
                              onClick={() => handleDownloadSingleCustomerPDF(cust)}
                              className="py-2 bg-neutral-800 hover:bg-neutral-700 text-amber-300 hover:text-amber-200 rounded-lg border border-amber-500/30 font-mono text-[11px] font-bold transition-colors flex items-center justify-center space-x-1 cursor-pointer"
                              title="Download Individual Customer PDF Dossier & History"
                            >
                              <FileText className="w-3 h-3 text-amber-400" />
                              <span>PDF</span>
                            </button>
                            <button
                              onClick={() => setSelectedCustomerForModal(cust)}
                              className="py-2 bg-amber-400 hover:bg-amber-300 text-black font-bold rounded-lg font-mono text-[11px] uppercase tracking-wider transition-colors flex items-center justify-center space-x-1 cursor-pointer"
                            >
                              <span>DETAILS</span>
                              <ChevronRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= PAGE 4: FULLSCREEN IMAGE UPLOADER ================= */}
        {activeTab === 'hero' && (
          <div className="space-y-6">
            <div className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800">
              <h2 className="text-xl font-serif text-white uppercase tracking-wider">Homepage Fullscreen Hero Banner</h2>
              <p className="text-xs font-mono text-neutral-400 mt-1">
                Upload or change the main high-fashion landing image and headlines for your storefront.
              </p>
            </div>

            <form onSubmit={handleSaveHeroConfig} className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Image Input & Form */}
              <div className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800 space-y-5">
                <div>
                  <label className="block text-xs font-mono text-neutral-400 uppercase tracking-wider mb-2">
                    FULLSCREEN HERO IMAGE
                  </label>

                  {/* Drag & drop or click file uploader */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        handleImageFileUpload(e.dataTransfer.files[0], (base64) => {
                          setHeroConfig({ ...heroConfig, imageUrl: base64 });
                        });
                      }
                    }}
                    className="border-2 border-dashed border-neutral-700 hover:border-amber-400 rounded-xl p-4 text-center bg-black/40 mb-3"
                  >
                    <label className="cursor-pointer flex flex-col items-center justify-center">
                      <UploadCloud className="w-6 h-6 text-amber-400 mb-1" />
                      <span className="text-white text-xs font-mono">
                        Drop high-res image or <span className="text-amber-400 underline">Upload File</span>
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            handleImageFileUpload(e.target.files[0], (base64) => {
                              setHeroConfig({ ...heroConfig, imageUrl: base64 });
                            });
                          }
                        }}
                      />
                    </label>
                  </div>

                  <input
                    type="text"
                    required
                    value={heroConfig.imageUrl}
                    onChange={(e) => setHeroConfig({ ...heroConfig, imageUrl: e.target.value })}
                    placeholder="Or enter image URL (https://...)"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                {/* Preset Fashion Images */}
                <div>
                  <span className="text-[11px] font-mono text-neutral-500 uppercase block mb-2">
                    SELECT FROM HIGH FASHION ATELIER PRESETS:
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      'https://images.unsplash.com/photo-1509631179647-0177331693ae?q=80&w=2000&auto=format&fit=crop',
                      'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?q=80&w=2000&auto=format&fit=crop',
                      'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?q=80&w=2000&auto=format&fit=crop',
                      'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?q=80&w=2000&auto=format&fit=crop',
                    ].map((imgUrl, i) => (
                      <button
                        type="button"
                        key={i}
                        onClick={() => setHeroConfig({ ...heroConfig, imageUrl: imgUrl })}
                        className={`aspect-square rounded-lg overflow-hidden border-2 transition-all ${
                          heroConfig.imageUrl === imgUrl ? 'border-amber-400 scale-95' : 'border-neutral-800 opacity-60 hover:opacity-100'
                        }`}
                      >
                        <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-400 uppercase tracking-wider mb-2">
                    MAIN TITLE (BRAND NAME)
                  </label>
                  <input
                    type="text"
                    required
                    value={heroConfig.title}
                    onChange={(e) => setHeroConfig({ ...heroConfig, title: e.target.value })}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-400 uppercase tracking-wider mb-2">
                    SUBTITLE / TAGLINE
                  </label>
                  <input
                    type="text"
                    value={heroConfig.subtitle}
                    onChange={(e) => setHeroConfig({ ...heroConfig, subtitle: e.target.value })}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono text-neutral-400 uppercase tracking-wider mb-2">
                      BADGE / SEASON TEXT
                    </label>
                    <input
                      type="text"
                      value={heroConfig.badgeText}
                      onChange={(e) => setHeroConfig({ ...heroConfig, badgeText: e.target.value })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono text-neutral-400 uppercase tracking-wider mb-2">
                      CTA BUTTON TEXT
                    </label>
                    <input
                      type="text"
                      value={heroConfig.buttonText}
                      onChange={(e) => setHeroConfig({ ...heroConfig, buttonText: e.target.value })}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-4 bg-amber-400 text-black font-mono font-bold text-xs uppercase tracking-widest rounded-xl hover:bg-amber-300 transition-colors shadow-lg flex items-center justify-center space-x-2"
                >
                  <Save className="w-4 h-4" />
                  <span>SAVE HERO TO FIRESTORE</span>
                </button>
              </div>

              {/* Live Preview Card */}
              <div className="space-y-3">
                <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider block">
                  LIVE HERO PREVIEW:
                </span>
                <div className="relative aspect-[9/12] w-full rounded-2xl overflow-hidden border border-neutral-800 shadow-2xl bg-neutral-950 flex flex-col justify-end p-8">
                  <img
                    src={heroConfig.imageUrl}
                    alt="Hero preview"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />

                  <div className="relative z-10 space-y-3 text-center sm:text-left">
                    <span className="inline-block bg-white/20 backdrop-blur-md text-white font-mono text-[10px] px-3 py-1 rounded-full uppercase tracking-widest border border-white/20">
                      {heroConfig.badgeText}
                    </span>
                    <h1 className="text-3xl font-serif text-white uppercase tracking-widest font-normal">
                      {heroConfig.title}
                    </h1>
                    <p className="text-xs font-mono text-neutral-300 tracking-wider uppercase">
                      {heroConfig.subtitle}
                    </p>
                    <button className="mt-2 px-6 py-3 bg-white text-black font-mono font-bold text-xs tracking-widest uppercase rounded-full">
                      {heroConfig.buttonText}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* ================= PAGE 8: CATEGORIES & CONTENT MANAGER ================= */}
        {activeTab === 'categories' && (
          <div className="space-y-8">
            {/* TASK 1: CATEGORY CONTENT MANAGER */}
            <div className="bg-neutral-950 p-6 sm:p-8 rounded-2xl border border-neutral-800 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-800/80 pb-5">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] font-mono bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded uppercase tracking-wider font-bold">
                      ADMIN CUSTOMIZATION
                    </span>
                    <span className="text-xs font-mono text-neutral-400">
                      • Category Descriptions & Default Product Subtitles
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-serif text-white uppercase tracking-wider mt-1.5 flex items-center space-x-2.5">
                    <FolderTree className="w-5 h-5 text-amber-400" />
                    <span>Category Content Manager</span>
                  </h2>
                  <p className="text-xs font-mono text-neutral-400 mt-1 max-w-2xl">
                    Configure each category's storefront page description and default product subtitle without editing code.
                  </p>
                </div>

                <button
                  onClick={() => {
                    setEditingCategory({
                      name: '',
                      slug: '',
                      image: '',
                      description: '',
                      defaultSubtitle: '',
                    });
                    setIsNewCategory(true);
                  }}
                  className="flex items-center justify-center space-x-2 bg-neutral-100 hover:bg-white text-neutral-900 font-mono text-xs font-bold px-5 py-3 rounded-xl transition-all shadow-md uppercase tracking-wider shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>CREATE CATEGORY</span>
                </button>
              </div>

              {/* 1. Category Selector */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-mono font-bold text-neutral-300 uppercase tracking-wider">
                    1. SELECT CATEGORY TO CUSTOMIZE:
                  </label>
                  <span className="text-[11px] font-mono text-neutral-500">
                    {categories.length} {categories.length === 1 ? 'Category Available' : 'Categories Available'}
                  </span>
                </div>

                {categories.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                    {categories.map((c) => {
                      const isSelected = c.id === selectedContentCategoryId;
                      const prodCount = getProductsForCategory(c).length;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectContentCategory(c.id)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? 'bg-amber-400/15 border-amber-400 text-white shadow-lg ring-1 ring-amber-400/40'
                              : 'bg-neutral-900/60 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                          }`}
                        >
                          <span className="font-serif text-xs font-bold tracking-wider uppercase truncate block">
                            {c.name}
                          </span>
                          <div className="flex items-center justify-between mt-2 pt-2 border-t border-neutral-800/60 text-[10px] font-mono">
                            <span className={isSelected ? 'text-amber-400 font-bold' : 'text-neutral-500'}>
                              {prodCount} {prodCount === 1 ? 'piece' : 'pieces'}
                            </span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-amber-400" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-xl text-neutral-400 font-mono text-xs">
                    No categories created yet. Click "CREATE CATEGORY" above to add one.
                  </div>
                )}
              </div>

              {/* Active Category Editing Form */}
              {(() => {
                const activeCategory = categories.find((c) => c.id === selectedContentCategoryId) || categories[0];
                if (!activeCategory) return null;
                const matchingProds = getProductsForCategory(activeCategory);

                return (
                  <div className="bg-neutral-900/80 border border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-800 pb-3">
                      <div className="flex items-center space-x-3">
                        <span className="text-xs font-mono text-amber-400 uppercase tracking-wider font-bold">
                          Selected Category:
                        </span>
                        <span className="text-base font-serif text-white font-bold uppercase tracking-wider">
                          {activeCategory.name}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-neutral-800 text-neutral-300 text-[10px] font-mono font-semibold">
                          {matchingProds.length} Products
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-neutral-500">
                        Internal ID: {activeCategory.slug || activeCategory.name}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {/* 2. Category Description */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-mono font-bold text-neutral-300 uppercase tracking-wider flex items-center space-x-1.5">
                            <FileText className="w-3.5 h-3.5 text-amber-400" />
                            <span>2. CATEGORY DESCRIPTION</span>
                          </label>
                          <span className="text-[10px] font-mono text-neutral-500">
                            {contentCategoryDescription.length} characters
                          </span>
                        </div>
                        <textarea
                          rows={4}
                          value={contentCategoryDescription}
                          onChange={(e) => setContentCategoryDescription(e.target.value)}
                          placeholder="e.g. Crafted from fine woven linens, tailored for an effortless contemporary fit."
                          className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono resize-y leading-relaxed"
                        />
                        <p className="text-[11px] font-mono text-neutral-400 leading-normal">
                          Displayed on the <span className="text-neutral-200 font-semibold">{activeCategory.name}</span> storefront page right beneath the heading.
                        </p>
                      </div>

                      {/* 3. Default Product Subtitle */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-mono font-bold text-neutral-300 uppercase tracking-wider flex items-center space-x-1.5">
                            <Type className="w-3.5 h-3.5 text-amber-400" />
                            <span>3. DEFAULT PRODUCT SUBTITLE</span>
                          </label>
                          <span className="text-[10px] font-mono text-neutral-500">
                            {contentCategorySubtitle.length} characters
                          </span>
                        </div>
                        <input
                          type="text"
                          value={contentCategorySubtitle}
                          onChange={(e) => setContentCategorySubtitle(e.target.value)}
                          placeholder="e.g. Atelier Heavyweight Drop"
                          className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono"
                        />
                        <p className="text-[11px] font-mono text-neutral-400 leading-normal">
                          Default subtitle shown on product cards and quick view modals for items in this category. New products automatically inherit this.
                        </p>
                      </div>
                    </div>

                    {/* Actions for this category */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-neutral-800">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* 5. Apply to All Products button */}
                        <button
                          type="button"
                          onClick={() => handleInitiateBulkSubtitleApply(activeCategory, contentCategorySubtitle)}
                          disabled={!contentCategorySubtitle.trim()}
                          className="px-4 py-2.5 bg-amber-400/10 hover:bg-amber-400/20 disabled:opacity-40 disabled:cursor-not-allowed text-amber-300 hover:text-amber-200 border border-amber-400/30 font-mono text-xs rounded-xl transition-all font-bold uppercase tracking-wider flex items-center space-x-2 cursor-pointer shadow-sm"
                          title="Apply this subtitle to all products in this category"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                          <span>APPLY SUBTITLE TO ALL PRODUCTS ({matchingProds.length})</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleInitiateBulkApply(activeCategory, contentCategoryDescription)}
                          disabled={!contentCategoryDescription.trim()}
                          className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-300 hover:text-white border border-neutral-700 font-mono text-xs rounded-xl transition-all font-bold uppercase tracking-wider flex items-center space-x-2 cursor-pointer"
                          title="Apply description to all products in this category"
                        >
                          <FileText className="w-3.5 h-3.5 text-neutral-400" />
                          <span>APPLY DESCRIPTION TO PRODUCTS</span>
                        </button>
                      </div>

                      {/* 4. Save Changes button */}
                      <button
                        type="button"
                        onClick={handleSaveCategoryContent}
                        disabled={isSavingCategoryContent}
                        className="px-6 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:opacity-50 text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center space-x-2 cursor-pointer shrink-0"
                      >
                        {isSavingCategoryContent ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>SAVING...</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-4 h-4" />
                            <span>SAVE CHANGES</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* CATEGORY VISUAL TILES & BANNER MANAGEMENT */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-serif text-white uppercase tracking-wider">All Category Cards & Banners</h3>
                  <p className="text-xs font-mono text-neutral-400">
                    Preview and configure banner images, descriptions, and subtitles across all categories.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {categories.map((cat) => {
                  const matchingProducts = getProductsForCategory(cat);
                  const hasDesc = Boolean(cat.description && cat.description.trim().length > 0);
                  const hasSub = Boolean(cat.defaultSubtitle && cat.defaultSubtitle.trim().length > 0);

                  return (
                    <div key={cat.id} className="bg-neutral-950 border border-neutral-800 rounded-2xl overflow-hidden space-y-3 p-5 flex flex-col justify-between">
                      <div className="space-y-3">
                        <div className="aspect-[4/3] w-full rounded-xl overflow-hidden relative bg-neutral-900 border border-neutral-800">
                          {cat.image ? (
                            <img src={cat.image} alt={cat.name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-neutral-600 font-mono text-xs">
                              NO IMAGE
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/20 flex flex-col justify-end p-4 text-left min-w-0">
                            <div className="flex items-center justify-between mb-0.5">
                              <span className="text-[10px] font-mono text-neutral-300 uppercase tracking-widest block">CATEGORY</span>
                              <span className="text-[10px] font-mono bg-black/60 backdrop-blur-sm text-neutral-300 px-2 py-0.5 rounded-full border border-neutral-700/60 font-semibold">
                                {matchingProducts.length} {matchingProducts.length === 1 ? 'PRODUCT' : 'PRODUCTS'}
                              </span>
                            </div>
                            <h3
                              style={{ whiteSpace: 'nowrap', wordBreak: 'keep-all' }}
                              className="category-single-line font-serif text-lg sm:text-xl text-white uppercase tracking-wider font-bold whitespace-nowrap truncate block w-full min-w-0"
                              title={cat.name}
                            >
                              {cat.name}
                            </h3>
                          </div>
                        </div>

                        {/* Category Description preview */}
                        <div className="px-1 py-1 space-y-2">
                          <div>
                            <div className="text-[10px] font-mono text-neutral-500 uppercase tracking-wider mb-1 flex items-center justify-between">
                              <span>DESCRIPTION</span>
                              {!hasDesc && (
                                <span className="text-amber-400/80 text-[9px]">(NO DESCRIPTION SET)</span>
                              )}
                            </div>
                            <p className={`text-xs font-mono line-clamp-2 ${hasDesc ? 'text-neutral-300' : 'text-neutral-600 italic'}`}>
                              {hasDesc ? cat.description : 'No category description configured yet. Set one above or click EDIT.'}
                            </p>
                          </div>

                          <div>
                            <div className="text-[10px] font-mono text-neutral-500 uppercase tracking-wider mb-1 flex items-center justify-between">
                              <span>DEFAULT SUBTITLE</span>
                              {!hasSub && (
                                <span className="text-amber-400/80 text-[9px]">(NO DEFAULT SET)</span>
                              )}
                            </div>
                            <p className={`text-xs font-mono line-clamp-1 ${hasSub ? 'text-amber-400 font-semibold' : 'text-neutral-600 italic'}`}>
                              {hasSub ? cat.defaultSubtitle : 'None set (will use default store branding)'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-neutral-900">
                        {/* Apply Subtitle to All Products button */}
                        <button
                          type="button"
                          onClick={() => handleInitiateBulkSubtitleApply(cat, cat.defaultSubtitle)}
                          disabled={!hasSub}
                          className="w-full py-2 bg-amber-400/10 hover:bg-amber-400/20 disabled:opacity-30 disabled:cursor-not-allowed text-amber-300 hover:text-amber-200 border border-amber-400/30 font-mono text-xs rounded-xl transition-all font-bold uppercase tracking-wider flex items-center justify-center space-x-1.5 cursor-pointer shadow-sm"
                          title={`Apply this subtitle to all ${matchingProducts.length} matching products`}
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                          <span>APPLY SUBTITLE TO ALL ({matchingProducts.length})</span>
                        </button>

                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => {
                              setSelectedContentCategoryId(cat.id);
                              setContentCategoryDescription(cat.description || '');
                              setContentCategorySubtitle(cat.defaultSubtitle || '');
                              setEditingCategory(cat);
                              setIsNewCategory(false);
                            }}
                            className="flex-1 py-2 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-xs rounded-xl transition-colors border border-neutral-700 font-bold uppercase tracking-wider cursor-pointer"
                          >
                            EDIT
                          </button>
                          <button
                            onClick={() => handleDeleteCategory(cat)}
                            className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl transition-colors border border-red-500/20 cursor-pointer"
                            title="Delete Category"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ================= PAGE 9: SHOP THE LOOK MANAGER ================= */}
        {activeTab === 'shop_the_look' && (
          <ShopTheLookManager
            looks={looks}
            products={products}
            currency={currency}
            onRefreshLooks={async () => {
              const freshLooks = await fetchLooksFromFirestore();
              if (freshLooks && freshLooks.length > 0) {
                setLooks(freshLooks);
              }
            }}
            showNotification={showNotification}
            websiteCustomization={websiteCustomization}
            onUpdateWebsiteCustomization={setWebsiteCustomization}
          />
        )}

        {/* ================= PAGE 10: RAZORPAY SETUP ================= */}
        {activeTab === 'razorpay' && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800">
              <div className="flex items-center space-x-3 text-amber-400">
                <CreditCard className="w-6 h-6" />
                <h2 className="text-xl font-serif text-white uppercase tracking-wider">Razorpay Payment Gateway Setup</h2>
              </div>
              <p className="text-xs font-mono text-neutral-400 mt-2">
                Configure your Razorpay API credentials. When activated, customer orders will be confirmed and placed ONLY after payment is successfully confirmed. Cash on Delivery is disabled.
              </p>
            </div>

            <div className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800 space-y-6">
              {/* Live Status Banner */}
              {razorpaySettings.isEnabled && razorpaySettings.keyId.trim() ? (
                <div className="p-4 bg-emerald-950/40 border border-emerald-500/40 rounded-xl flex items-start space-x-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-white uppercase font-mono flex items-center gap-2">
                      <span>RAZORPAY ONLINE PAYMENTS ACTIVE</span>
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    </p>
                    <p className="text-neutral-300 text-[11px] leading-relaxed">
                      Prepaid orders only: Customers pay via UPI (Google Pay, PhonePe, Paytm, BHIM), Cards (Visa, Mastercard, RuPay), or NetBanking. Orders are confirmed <strong>ONLY</strong> when payment succeeds.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-amber-950/40 border border-amber-500/40 rounded-xl flex items-start space-x-3">
                  <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-white uppercase font-mono">RAZORPAY IS CURRENTLY DEACTIVATED</p>
                    <p className="text-neutral-300 text-[11px] leading-relaxed">
                      Enter your Razorpay Key ID and Secret Key below, check &quot;Activate Razorpay Online Payments&quot;, and save to enable checkout on your storefront.
                    </p>
                  </div>
                </div>
              )}

              {/* Status Overview Indicators */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-neutral-900 border border-neutral-800 p-4 rounded-xl">
                  <span className="text-[10px] font-mono text-neutral-400 uppercase block mb-1">PAYMENT GATEWAY</span>
                  <span className="text-xs font-bold font-mono text-white uppercase flex items-center gap-1.5 mt-1">
                    <CreditCard className="w-4 h-4 text-amber-400" />
                    RAZORPAY
                  </span>
                </div>
                <div className="bg-neutral-900 border border-neutral-800 p-4 rounded-xl">
                  <span className="text-[10px] font-mono text-neutral-400 uppercase block mb-1">ENVIRONMENT</span>
                  <span className="text-xs font-bold font-mono uppercase mt-1 flex items-center gap-1.5 text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    LIVE PRODUCTION ONLY
                  </span>
                </div>
                <div className="bg-neutral-900 border border-neutral-800 p-4 rounded-xl">
                  <span className="text-[10px] font-mono text-neutral-400 uppercase block mb-1">CASH ON DELIVERY</span>
                  <span className="text-xs font-bold font-mono text-neutral-400 uppercase flex items-center gap-1.5 mt-1">
                    <X className="w-4 h-4 text-red-400" />
                    DISABLED
                  </span>
                </div>
              </div>

              {/* Configuration Form */}
              <form onSubmit={handleSaveRazorpay} className="space-y-5">
                {/* 1. Razorpay Key ID */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-neutral-300 font-bold font-mono text-xs uppercase tracking-wider">
                      RAZORPAY API KEY ID <span className="text-amber-400">*</span>
                    </label>
                    {razorpaySettings.keyId.trim() && (
                      <span className="text-[10px] font-mono text-emerald-400 font-bold flex items-center gap-1">
                        ● LIVE KEY CONFIGURED
                      </span>
                    )}
                  </div>
                  <input
                    id="admin-razorpay-key-id"
                    type="text"
                    required
                    placeholder="e.g. rzp_live_TuXOVIqGfAFzrT"
                    value={razorpaySettings.keyId}
                    onChange={(e) => {
                      const newKey = e.target.value.trim();
                      setRazorpaySettings({
                        ...razorpaySettings,
                        keyId: newKey,
                        testMode: false,
                      });
                    }}
                    className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono"
                  />
                  <p className="text-[10px] text-neutral-500 font-mono mt-1">
                    Found in your Razorpay Dashboard &rarr; Settings &rarr; API Keys &rarr; Key ID.
                  </p>
                </div>

                {/* 2. Razorpay Secret Key */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-neutral-300 font-bold font-mono text-xs uppercase tracking-wider">
                      RAZORPAY SECRET KEY <span className="text-amber-400">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowKeySecret(!showKeySecret)}
                      className="text-[10px] text-amber-400 hover:text-amber-300 font-mono flex items-center space-x-1 cursor-pointer"
                    >
                      {showKeySecret ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>HIDE SECRET</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>SHOW SECRET</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="admin-razorpay-key-secret"
                      type={showKeySecret ? 'text' : 'password'}
                      placeholder="Enter Razorpay Secret Key for HMAC payment verification"
                      value={razorpaySettings.keySecret}
                      onChange={(e) =>
                        setRazorpaySettings({
                          ...razorpaySettings,
                          keySecret: e.target.value.trim(),
                        })
                      }
                      className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono pr-12"
                    />
                    <KeyRound className="w-4 h-4 text-neutral-500 absolute right-4 top-3.5" />
                  </div>
                  <p className="text-[10px] text-neutral-500 font-mono mt-1">
                    Used for cryptographic server-side HMAC-SHA256 signature verification so orders are confirmed only when payment is 100% verified.
                  </p>
                </div>

                {/* 3. Toggles */}
                <div className="pt-2 border-t border-neutral-800">
                  {/* Activate Razorpay Toggle */}
                  <label className="flex items-start space-x-3 p-3.5 bg-neutral-900 border border-neutral-800 rounded-xl cursor-pointer hover:border-neutral-700 transition-colors">
                    <input
                      id="admin-toggle-razorpay-enabled"
                      type="checkbox"
                      checked={razorpaySettings.isEnabled}
                      onChange={(e) =>
                        setRazorpaySettings({
                          ...razorpaySettings,
                          isEnabled: e.target.checked,
                          testMode: false,
                        })
                      }
                      className="w-4 h-4 mt-0.5 rounded border-neutral-700 bg-black text-amber-400 focus:ring-amber-400"
                    />
                    <div className="text-xs">
                      <span className="font-bold text-white uppercase font-mono block">
                        ACTIVATE RAZORPAY AS SOLE PAYMENT METHOD
                      </span>
                      <span className="text-[11px] text-neutral-400 font-normal">
                        When checked, website customers pay with Razorpay. Orders are placed and confirmed <strong>ONLY</strong> when payment succeeds. Cash on Delivery is disabled.
                      </span>
                    </div>
                  </label>
                </div>

                {/* Submit Button */}
                <button
                  id="btn-save-razorpay-setup"
                  type="submit"
                  disabled={isSavingRazorpay || !razorpaySettings.keyId.trim()}
                  className="w-full py-4 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-mono font-bold text-xs uppercase tracking-widest rounded-xl transition-all shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
                >
                  {isSavingRazorpay ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>SAVING RAZORPAY CREDENTIALS...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>ACTIVATE & SAVE RAZORPAY SETUP</span>
                    </>
                  )}
                </button>
              </form>

              {/* Informational Workflow Card */}
              <div className="p-4 bg-neutral-900 rounded-xl border border-neutral-800 space-y-2.5 text-xs text-neutral-400 font-mono">
                <p className="font-bold text-white uppercase text-[11px] flex items-center space-x-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>ORDER CONFIRMATION SECURITY GUARANTEE:</span>
                </p>
                <ul className="list-disc list-inside space-y-1.5 text-[11px] text-neutral-400">
                  <li>Customers must complete payment via UPI, Cards, or NetBanking.</li>
                  <li>Orders are recorded in the database <strong>ONLY AFTER</strong> Razorpay returns verified transaction confirmation (<code className="text-neutral-300">pay_...</code>).</li>
                  <li>If the customer cancels, closes the popup, or payment declines, <strong>NO</strong> order is created and <strong>NO</strong> stock is deducted.</li>
                  <li>Cash on Delivery (COD) is removed from the customer checkout.</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* ================= PAGE 6: DELIVERY FEE & TIMELINE SETUP ================= */}
        {activeTab === 'delivery' && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800">
              <div className="flex items-center space-x-3 text-amber-400">
                <Truck className="w-6 h-6" />
                <h2 className="text-xl font-serif text-white uppercase tracking-wider">Delivery Fee & Timeline Setup</h2>
              </div>
              <p className="text-xs font-mono text-neutral-400 mt-2">
                Configure your store delivery fee, estimated transit days, and free delivery waiver rules.
              </p>
            </div>

            <form onSubmit={handleSaveDelivery} className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800 space-y-5">
              {/* Delivery Fee & Days */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono text-neutral-300 uppercase tracking-wider mb-2">
                    DELIVERY FEE (₹ INR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-neutral-500 font-mono text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      value={deliverySettings.flatFeeINR}
                      onChange={(e) => setDeliverySettings({ ...deliverySettings, flatFeeINR: Math.max(0, Number(e.target.value)) })}
                      placeholder="e.g. 150"
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-xl pl-8 pr-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <span className="text-[11px] font-mono text-neutral-500 mt-1 block">
                    Standard shipping fee charged at checkout
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 uppercase tracking-wider mb-2">
                    ESTIMATED DELIVERY DAYS
                  </label>
                  <input
                    type="text"
                    value={deliverySettings.estimatedDaysStandard}
                    onChange={(e) => setDeliverySettings({ ...deliverySettings, estimatedDaysStandard: e.target.value })}
                    placeholder="e.g. 3 - 5 Days"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-[11px] font-mono text-neutral-500 mt-1 block">
                    Customer transit estimate (e.g. 3 - 5 Days)
                  </span>
                </div>
              </div>

              {/* Free Delivery Waive Rule */}
              <div className="p-4 bg-neutral-900/90 rounded-xl border border-neutral-800 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-mono text-xs font-bold text-white block uppercase tracking-wide">
                      WAIVE DELIVERY FEE (FREE DELIVERY)
                    </span>
                    <span className="text-[11px] font-mono text-neutral-400">
                      Automatically waive delivery fee when order reaches threshold
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deliverySettings.enableFreeShipping}
                      onChange={(e) => setDeliverySettings({ ...deliverySettings, enableFreeShipping: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-400"></div>
                  </label>
                </div>

                {deliverySettings.enableFreeShipping && (
                  <div className="pt-3 border-t border-neutral-800">
                    <label className="block text-xs font-mono text-neutral-300 uppercase tracking-wider mb-2">
                      FREE DELIVERY WAIVE MINIMUM AMOUNT (₹ INR)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-3 text-neutral-500 font-mono text-xs">₹</span>
                      <input
                        type="number"
                        min="0"
                        value={deliverySettings.freeDeliveryThresholdINR}
                        onChange={(e) => setDeliverySettings({ ...deliverySettings, freeDeliveryThresholdINR: Math.max(0, Number(e.target.value)) })}
                        placeholder="e.g. 2000"
                        className="w-full bg-neutral-950 border border-neutral-700 rounded-xl pl-8 pr-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <span className="text-[11px] font-mono text-emerald-400 mt-1 block">
                      Orders equal to or above ₹{deliverySettings.freeDeliveryThresholdINR.toLocaleString('en-IN')} receive 100% Free Delivery.
                    </span>
                  </div>
                )}
              </div>

              {/* Live Preview Summary */}
              <div className="p-4 bg-neutral-900/50 rounded-xl border border-neutral-800/80 font-mono text-xs text-neutral-300 space-y-1.5">
                <span className="text-[10px] text-neutral-500 uppercase tracking-widest block font-bold">
                  CHECKOUT PREVIEW
                </span>
                <div className="flex justify-between items-center text-white pt-1">
                  <span>Shipping Cost:</span>
                  <span className="font-bold text-amber-400">
                    {deliverySettings.flatFeeINR === 0 ? 'FREE' : `₹${deliverySettings.flatFeeINR}`}
                  </span>
                </div>
                <div className="flex justify-between items-center text-white">
                  <span>Estimated Delivery:</span>
                  <span className="font-bold">{deliverySettings.estimatedDaysStandard || '3 - 5 Days'}</span>
                </div>
                {deliverySettings.enableFreeShipping && (
                  <div className="flex justify-between items-center text-emerald-400">
                    <span>Free Shipping:</span>
                    <span>Orders over ₹{deliverySettings.freeDeliveryThresholdINR.toLocaleString('en-IN')}</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-4 bg-amber-400 text-black font-mono font-bold text-xs uppercase tracking-widest rounded-xl hover:bg-amber-300 transition-colors shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-black" />
                <span>SAVE DELIVERY SETTINGS</span>
              </button>
            </form>
          </div>
        )}

        {/* ================= PAGE: STORE CONTACT & WHATSAPP CONFIG ================= */}
        {activeTab === 'contact' && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800">
              <div className="flex items-center space-x-3 text-emerald-400">
                <PhoneCall className="w-6 h-6" />
                <h2 className="text-xl font-serif text-white uppercase tracking-wider">Store Contact & WhatsApp Setup</h2>
              </div>
              <p className="text-xs font-mono text-neutral-400 mt-2">
                Configure your WhatsApp Business chat link, phone number, and support email displayed in the website footer.
              </p>
            </div>

            <form onSubmit={handleSaveContact} className="bg-neutral-950 p-6 rounded-2xl border border-neutral-800 space-y-5">
              {/* Brand Name */}
              <div>
                <label className="block text-xs font-mono text-neutral-300 uppercase tracking-wider mb-2">
                  STORE / BRAND NAME
                </label>
                <input
                  type="text"
                  value={contactSettings.brandName || ''}
                  onChange={(e) => setContactSettings({ ...contactSettings, brandName: e.target.value })}
                  placeholder="Outfit Xpert"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              {/* WhatsApp Direct URL */}
              <div>
                <label className="block text-xs font-mono text-neutral-300 uppercase tracking-wider mb-2">
                  WHATSAPP CHAT URL (e.g. https://wa.me/...)
                </label>
                <input
                  type="url"
                  value={contactSettings.whatsappUrl || ''}
                  onChange={(e) => setContactSettings({ ...contactSettings, whatsappUrl: e.target.value })}
                  placeholder="https://wa.me/..."
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
                />
                <span className="text-[11px] font-mono text-neutral-500 mt-1 block">
                  Direct WhatsApp link opened when visitors tap the WhatsApp button or logo.
                </span>
              </div>

              {/* WhatsApp Phone Number */}
              <div>
                <label className="block text-xs font-mono text-neutral-300 uppercase tracking-wider mb-2">
                  WHATSAPP BUSINESS MOBILE NUMBER
                </label>
                <input
                  type="text"
                  value={contactSettings.whatsappNumber || ''}
                  onChange={(e) => setContactSettings({ ...contactSettings, whatsappNumber: e.target.value })}
                  placeholder="+91 98765 43210"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
                />
                <span className="text-[11px] font-mono text-neutral-500 mt-1 block">
                  Used as fallback for wa.me/ links and displayed in the Visit Us store info.
                </span>
              </div>

              {/* Store Email */}
              <div>
                <label className="block text-xs font-mono text-neutral-300 uppercase tracking-wider mb-2">
                  SUPPORT / CONTACT EMAIL
                </label>
                <input
                  type="email"
                  value={contactSettings.email || ''}
                  onChange={(e) => setContactSettings({ ...contactSettings, email: e.target.value })}
                  placeholder="CONTACT@OXSTUDIO.COM"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              {/* Test Action */}
              <div className="p-4 bg-neutral-900/60 rounded-xl border border-neutral-800 flex items-center justify-between">
                <div>
                  <span className="text-xs font-mono text-white font-bold block">TEST LIVE WHATSAPP LINK</span>
                  <span className="text-[11px] font-mono text-neutral-400">Open configured link in a new tab</span>
                </div>
                <a
                  href={contactSettings.whatsappUrl || (contactSettings.whatsappNumber ? `https://wa.me/${contactSettings.whatsappNumber.replace(/\D/g, '')}` : 'https://wa.me/')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-mono font-bold uppercase tracking-wider flex items-center space-x-1.5"
                >
                  <span>TEST NOW</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <button
                type="submit"
                className="w-full py-4 bg-emerald-500 text-black font-mono font-bold text-xs uppercase tracking-widest rounded-xl hover:bg-emerald-400 transition-colors shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-black" />
                <span>SAVE CONTACT & WHATSAPP SETTINGS</span>
              </button>
            </form>
          </div>
        )}

        {/* ================= PAGE 7: MANAGE ADMINS ================= */}
        {activeTab === 'admins' && (
          <div className="space-y-6">
            {/* Header / Actions Card */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-neutral-950 p-6 rounded-2xl border border-neutral-800">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="text-[10px] font-mono bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded uppercase tracking-wider">
                    ACCESS CONTROL
                  </span>
                  <span className="text-xs font-mono text-neutral-400">
                    • {adminUsers.length} Active {adminUsers.length === 1 ? 'Admin' : 'Admins'}
                  </span>
                </div>
                <h2 className="text-xl font-serif text-white uppercase tracking-wider mt-1">
                  Manage Administrators
                </h2>
                <p className="text-xs font-mono text-neutral-400 mt-1">
                  Create, edit, or remove administrator emails, roles, and credential access.
                </p>
              </div>

              <button
                onClick={() => {
                  setEditingAdmin({
                    email: '',
                    name: '',
                    password: '',
                    role: 'BILLING_STAFF',
                    authProvider: 'google',
                    note: '',
                  });
                  setIsNewAdmin(true);
                }}
                className="flex items-center justify-center space-x-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-black font-mono text-xs font-bold px-5 py-3 rounded-xl transition-all shadow-lg uppercase tracking-wider cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>ADD NEW ADMIN</span>
              </button>
            </div>

            {/* Current Logged In Admin Notice */}
            {auth.currentUser && (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono text-amber-300">
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-amber-400/80 font-bold block">
                      CURRENT SESSION
                    </span>
                    <span className="text-white font-bold">{auth.currentUser.email}</span>
                  </div>
                </div>
                <div className="flex items-center space-x-2 text-[11px]">
                  <Shield className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400 font-bold">AUTHENTICATED SUPER ADMIN</span>
                </div>
              </div>
            )}

            {/* Admin Users Table / List */}
            <div className="bg-neutral-950 rounded-2xl border border-neutral-800 overflow-hidden">
              <div className="p-4 sm:p-6 border-b border-neutral-800 flex items-center justify-between">
                <h3 className="font-serif text-sm text-white uppercase tracking-wider flex items-center space-x-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span>Configured Administrators List</span>
                </h3>
                <span className="text-[11px] font-mono text-neutral-500">
                  Real-time Firebase Firestore Sync
                </span>
              </div>

              {adminUsers.length === 0 ? (
                <div className="p-12 text-center">
                  <UserCog className="w-12 h-12 text-neutral-700 mx-auto mb-3" />
                  <p className="text-sm font-mono text-neutral-400 uppercase">No extra administrators configured.</p>
                  <p className="text-xs font-mono text-neutral-600 mt-1">
                    Click "ADD NEW ADMIN" above to authorize Google or password admin accounts.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-neutral-900">
                  {adminUsers.map((admin) => {
                    const isSelf = auth.currentUser?.email?.toLowerCase() === admin.email?.toLowerCase();
                    const isGoogle = (admin.authProvider || 'google') === 'google';
                    return (
                      <div
                        key={admin.id}
                        className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-neutral-900/50 transition-colors"
                      >
                        <div className="flex items-start sm:items-center space-x-4">
                          <div className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 ${
                            isGoogle
                              ? 'bg-blue-500/10 border-blue-500/30 text-blue-400'
                              : 'bg-neutral-900 border-neutral-800 text-amber-400'
                          }`}>
                            {isGoogle ? (
                              <svg className="w-5 h-5" viewBox="0 0 24 24">
                                <path
                                  fill="currentColor"
                                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                                />
                                <path
                                  fill="currentColor"
                                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                                />
                                <path
                                  fill="currentColor"
                                  d="M6.02 14.76c-.23-.68-.36-1.41-.36-2.16s.13-1.48.36-2.16V7.6H2.18C1.43 9.09 1 10.74 1 12.5s.43 3.41 1.18 4.9l3.84-2.64z"
                                />
                                <path
                                  fill="currentColor"
                                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.6l3.84 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                                />
                              </svg>
                            ) : (
                              <Mail className="w-5 h-5" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                              <span className="font-mono text-sm font-bold text-white tracking-wide">
                                {admin.email}
                              </span>
                              {isSelf && (
                                <span className="text-[9px] font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full uppercase font-bold">
                                  YOU
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-mono px-2 py-0.5 rounded uppercase font-bold ${
                                  admin.role === 'SUPER_ADMIN'
                                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                    : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                }`}
                              >
                                {admin.role === 'SUPER_ADMIN' ? 'SUPER ADMIN' : 'BILLING STAFF'}
                              </span>
                              <span className={`text-[9px] font-mono px-2 py-0.5 rounded-full uppercase font-bold border ${
                                isGoogle
                                  ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                                  : 'bg-neutral-800 text-neutral-400 border-neutral-700'
                              }`}>
                                {isGoogle ? 'Google Auth' : 'Password Auth'}
                              </span>
                            </div>
                            <div className="flex items-center space-x-3 text-xs font-mono text-neutral-400 mt-1">
                              {admin.name && <span>Name: <strong className="text-neutral-200">{admin.name}</strong></span>}
                              {admin.note && <span>• Note: <span className="text-neutral-400">{admin.note}</span></span>}
                            </div>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center space-x-2 self-end sm:self-center">
                          <button
                            onClick={() => {
                              setEditingAdmin({
                                ...admin,
                                authProvider: admin.authProvider || 'google',
                                password: '',
                              });
                              setIsNewAdmin(false);
                            }}
                            className="flex items-center space-x-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white rounded-lg border border-neutral-700 text-xs font-mono transition-colors cursor-pointer"
                            title="Edit Administrator"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                            <span>EDIT</span>
                          </button>

                          <button
                            onClick={() => handleDeleteAdmin(admin)}
                            disabled={isSelf && adminUsers.length === 1}
                            className="flex items-center space-x-1.5 px-3 py-2 bg-red-950/40 hover:bg-red-900/60 text-red-300 hover:text-red-200 rounded-lg border border-red-800/40 text-xs font-mono transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            title={isSelf ? 'Cannot delete your own active session' : 'Delete Administrator'}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-400" />
                            <span>DELETE</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= PAGE 13: WEBSITE CONTENT & VISIBILITY MANAGER ================= */}
        {activeTab === 'website_customization' && (
          <div className="space-y-8">
            {/* Header & Global Actions */}
            <div className="bg-neutral-950 p-6 sm:p-8 rounded-2xl border border-neutral-800 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] font-mono bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded uppercase tracking-wider font-bold">
                      STOREFRONT ARCHITECTURE & CONTENT
                    </span>
                    <span className="text-xs font-mono text-neutral-400">
                      • Customer Pages, OX Story, Category Reordering & Sections
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-serif text-white uppercase tracking-wider mt-1.5 flex items-center space-x-2.5">
                    <SlidersHorizontal className="w-5 h-5 text-amber-400" />
                    <span>Website Content & Layout Controls</span>
                  </h2>
                </div>

                <div className="flex items-center space-x-3 shrink-0">
                  {websiteCustomizerSection !== 'pages_layout' && (
                    <>
                      <button
                        type="button"
                        onClick={handleResetWebsiteCustomization}
                        disabled={isSavingWebsiteCustomization}
                        className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-700 font-mono text-xs rounded-xl transition-all font-bold uppercase tracking-wider flex items-center space-x-2 cursor-pointer"
                        title="Reset all visibility and text settings to original defaults"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-neutral-400" />
                        <span>RESET DEFAULTS</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleSaveWebsiteCustomization}
                        disabled={isSavingWebsiteCustomization}
                        className="px-6 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:opacity-50 text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center space-x-2 cursor-pointer shadow-amber-400/20"
                      >
                        {isSavingWebsiteCustomization ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>SAVING...</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-4 h-4" />
                            <span>SAVE SETTINGS</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Sub-Section Switcher Tabs */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setWebsiteCustomizerSection('pages_layout')}
                  className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all cursor-pointer ${
                    websiteCustomizerSection === 'pages_layout'
                      ? 'bg-amber-400 text-black font-bold shadow-md'
                      : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>1. CUSTOMER & OX PAGES + REORDER CATEGORIES</span>
                </button>

                <button
                  type="button"
                  onClick={() => setWebsiteCustomizerSection('sections_visibility')}
                  className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all cursor-pointer ${
                    websiteCustomizerSection === 'sections_visibility'
                      ? 'bg-amber-400 text-black font-bold shadow-md'
                      : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>2. HOMEPAGE SECTION VISIBILITY</span>
                </button>

                <button
                  type="button"
                  onClick={() => setWebsiteCustomizerSection('text_labels')}
                  className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all cursor-pointer ${
                    websiteCustomizerSection === 'text_labels'
                      ? 'bg-amber-400 text-black font-bold shadow-md'
                      : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>3. STOREFRONT TEXT & LABELS</span>
                </button>
              </div>
            </div>

            {/* Sub-Section 1: WebsitePagesAndLayoutManager */}
            {websiteCustomizerSection === 'pages_layout' && (
              <WebsitePagesAndLayoutManager
                categories={categories}
                onShowNotification={showNotification}
              />
            )}

            {/* TASK 2: HOMEPAGE SECTION VISIBILITY MANAGER */}
            {websiteCustomizerSection === 'sections_visibility' && (
            <div className="bg-neutral-950 p-6 sm:p-8 rounded-2xl border border-neutral-800 space-y-6">
              <div className="border-b border-neutral-800 pb-4">
                <div className="flex items-center space-x-2">
                  <span className="text-[10px] font-mono bg-blue-500/20 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded uppercase tracking-wider font-bold">
                    TASK 2
                  </span>
                  <h3 className="text-lg font-serif text-white uppercase tracking-wider">
                    Homepage Section Visibility Manager
                  </h3>
                </div>
                <p className="text-xs font-mono text-neutral-400 mt-1">
                  Toggle on/off any of the 4 main homepage sections. When disabled, the section disappears cleanly without leaving gaps.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. Hero Banner */}
                <div className={`p-5 rounded-2xl border transition-all ${
                  websiteCustomization.visibility.heroBanner
                    ? 'bg-neutral-900/80 border-amber-400/40 ring-1 ring-amber-400/20'
                    : 'bg-neutral-900/30 border-neutral-800/80 opacity-70'
                }`}>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-2.5">
                      <ImageIcon className={`w-4 h-4 ${websiteCustomization.visibility.heroBanner ? 'text-amber-400' : 'text-neutral-500'}`} />
                      <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                        1. Hero Campaign Banner
                      </span>
                    </div>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                      websiteCustomization.visibility.heroBanner
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                    }`}>
                      {websiteCustomization.visibility.heroBanner ? 'VISIBLE' : 'HIDDEN'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-neutral-400 mb-4 leading-relaxed">
                    Full-screen campaign image with scroll prompt, animated category list overlay, and look inspection trigger.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleToggleSectionVisibility('heroBanner', 'Hero Campaign Banner')}
                    className={`w-full py-2.5 rounded-xl font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-2 transition-all cursor-pointer ${
                      websiteCustomization.visibility.heroBanner
                        ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700'
                        : 'bg-amber-400 hover:bg-amber-300 text-black shadow-md'
                    }`}
                  >
                    {websiteCustomization.visibility.heroBanner ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>HIDE HERO BANNER</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>SHOW HERO BANNER</span>
                      </>
                    )}
                  </button>
                </div>

                {/* 2. Category Looks Grid */}
                <div className={`p-5 rounded-2xl border transition-all ${
                  websiteCustomization.visibility.categoryGrid
                    ? 'bg-neutral-900/80 border-amber-400/40 ring-1 ring-amber-400/20'
                    : 'bg-neutral-900/30 border-neutral-800/80 opacity-70'
                }`}>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-2.5">
                      <FolderTree className={`w-4 h-4 ${websiteCustomization.visibility.categoryGrid ? 'text-amber-400' : 'text-neutral-500'}`} />
                      <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                        2. Category Looks Grid
                      </span>
                    </div>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                      websiteCustomization.visibility.categoryGrid
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                    }`}>
                      {websiteCustomization.visibility.categoryGrid ? 'VISIBLE' : 'HIDDEN'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-neutral-400 mb-4 leading-relaxed">
                    Editorial visual cards grid ("DRESS WITH CONFIDENCE") showcasing each apparel category with photo banners.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleToggleSectionVisibility('categoryGrid', 'Category Looks Grid')}
                    className={`w-full py-2.5 rounded-xl font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-2 transition-all cursor-pointer ${
                      websiteCustomization.visibility.categoryGrid
                        ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700'
                        : 'bg-amber-400 hover:bg-amber-300 text-black shadow-md'
                    }`}
                  >
                    {websiteCustomization.visibility.categoryGrid ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>HIDE CATEGORY GRID</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>SHOW CATEGORY GRID</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Shop the Look Carousel */}
                <div className={`p-5 rounded-2xl border transition-all ${
                  websiteCustomization.visibility.shopTheLook !== false
                    ? 'bg-neutral-900/80 border-amber-400/40 ring-1 ring-amber-400/20'
                    : 'bg-neutral-900/30 border-neutral-800/80 opacity-70'
                }`}>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-2.5">
                      <Sparkles className={`w-4 h-4 ${websiteCustomization.visibility.shopTheLook !== false ? 'text-amber-400' : 'text-neutral-500'}`} />
                      <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                        Shop The Look Carousel
                      </span>
                    </div>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                      websiteCustomization.visibility.shopTheLook !== false
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                    }`}>
                      {websiteCustomization.visibility.shopTheLook !== false ? 'VISIBLE' : 'HIDDEN'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-neutral-400 mb-4 leading-relaxed">
                    OX head-to-toe shirt and trouser combinations positioned immediately above Best Sellers with dynamic combo discounts.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleToggleSectionVisibility('shopTheLook', 'Shop The Look Carousel')}
                    className={`w-full py-2.5 rounded-xl font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-2 transition-all cursor-pointer ${
                      websiteCustomization.visibility.shopTheLook !== false
                        ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700'
                        : 'bg-amber-400 hover:bg-amber-300 text-black shadow-md'
                    }`}
                  >
                    {websiteCustomization.visibility.shopTheLook !== false ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>HIDE SHOP THE LOOK</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>SHOW SHOP THE LOOK</span>
                      </>
                    )}
                  </button>
                </div>

                {/* 3. Best Sellers Carousel */}
                <div className={`p-5 rounded-2xl border transition-all ${
                  websiteCustomization.visibility.bestSellers
                    ? 'bg-neutral-900/80 border-amber-400/40 ring-1 ring-amber-400/20'
                    : 'bg-neutral-900/30 border-neutral-800/80 opacity-70'
                }`}>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-2.5">
                      <Sparkles className={`w-4 h-4 ${websiteCustomization.visibility.bestSellers ? 'text-amber-400' : 'text-neutral-500'}`} />
                      <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                        3. Best Sellers Showcase
                      </span>
                    </div>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                      websiteCustomization.visibility.bestSellers
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                    }`}>
                      {websiteCustomization.visibility.bestSellers ? 'VISIBLE' : 'HIDDEN'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-neutral-400 mb-4 leading-relaxed">
                    Horizontal scrolling carousel highlighting featured best-seller garments with quick cart and wishlist actions.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleToggleSectionVisibility('bestSellers', 'Best Sellers Showcase')}
                    className={`w-full py-2.5 rounded-xl font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-2 transition-all cursor-pointer ${
                      websiteCustomization.visibility.bestSellers
                        ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700'
                        : 'bg-amber-400 hover:bg-amber-300 text-black shadow-md'
                    }`}
                  >
                    {websiteCustomization.visibility.bestSellers ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>HIDE BEST SELLERS</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>SHOW BEST SELLERS</span>
                      </>
                    )}
                  </button>
                </div>

                {/* 4. Our Products Catalog */}
                <div className={`p-5 rounded-2xl border transition-all ${
                  websiteCustomization.visibility.ourProducts
                    ? 'bg-neutral-900/80 border-amber-400/40 ring-1 ring-amber-400/20'
                    : 'bg-neutral-900/30 border-neutral-800/80 opacity-70'
                }`}>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-2.5">
                      <Package className={`w-4 h-4 ${websiteCustomization.visibility.ourProducts ? 'text-amber-400' : 'text-neutral-500'}`} />
                      <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                        4. Our Products Catalog Section
                      </span>
                    </div>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                      websiteCustomization.visibility.ourProducts
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                    }`}>
                      {websiteCustomization.visibility.ourProducts ? 'VISIBLE' : 'HIDDEN'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-neutral-400 mb-4 leading-relaxed">
                    Main product gallery with category filter tabs, price-sorting dropdown, and responsive 2-column mobile grid.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleToggleSectionVisibility('ourProducts', 'Our Products Catalog Section')}
                    className={`w-full py-2.5 rounded-xl font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-2 transition-all cursor-pointer ${
                      websiteCustomization.visibility.ourProducts
                        ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700'
                        : 'bg-amber-400 hover:bg-amber-300 text-black shadow-md'
                    }`}
                  >
                    {websiteCustomization.visibility.ourProducts ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>HIDE OUR PRODUCTS</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>SHOW OUR PRODUCTS</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
            )}

            {/* TASK 3: WEBSITE TEXT EDITOR */}
            {websiteCustomizerSection === 'text_labels' && (
            <div className="bg-neutral-950 p-6 sm:p-8 rounded-2xl border border-neutral-800 space-y-6">
              <div className="border-b border-neutral-800 pb-4">
                <div className="flex items-center space-x-2">
                  <span className="text-[10px] font-mono bg-purple-500/20 text-purple-400 border border-purple-500/30 px-2 py-0.5 rounded uppercase tracking-wider font-bold">
                    TASK 3
                  </span>
                  <h3 className="text-lg font-serif text-white uppercase tracking-wider">
                    Website Text & Labels Customizer
                  </h3>
                </div>
                <p className="text-xs font-mono text-neutral-400 mt-1">
                  Customize public customer-facing headings, button labels, and descriptions without editing code files.
                </p>
              </div>

              <div className="space-y-6">
                {/* GROUP 1: HERO SECTION BUTTONS & CONTROLS */}
                <div className="bg-neutral-900/60 border border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center space-x-2 text-amber-400 font-mono text-xs font-bold uppercase tracking-wider border-b border-neutral-800 pb-2">
                    <ImageIcon className="w-4 h-4" />
                    <span>Hero Section Buttons & Action Prompts</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        SCROLL PROMPT BUTTON
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.heroScrollButtonText || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, heroScrollButtonText: e.target.value },
                          })
                        }
                        placeholder="SCROLL TO EXPLORE"
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: SCROLL TO EXPLORE
                      </span>
                    </div>

                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        VIEW CATEGORIES BUTTON
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.heroViewCategoriesText || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, heroViewCategoriesText: e.target.value },
                          })
                        }
                        placeholder="VIEW CATEGORY LOOKS"
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: VIEW CATEGORY LOOKS
                      </span>
                    </div>

                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        INSPECT LOOK BUTTON
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.heroInspectButtonText || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, heroInspectButtonText: e.target.value },
                          })
                        }
                        placeholder="Inspect Look"
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: Inspect Look
                      </span>
                    </div>
                  </div>
                </div>

                {/* GROUP 2: CATEGORY GRID SECTION ("DRESS WITH CONFIDENCE") */}
                <div className="bg-neutral-900/60 border border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center space-x-2 text-amber-400 font-mono text-xs font-bold uppercase tracking-wider border-b border-neutral-800 pb-2">
                    <FolderTree className="w-4 h-4" />
                    <span>Category Grid Section ("DRESS WITH CONFIDENCE")</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        TOP SECTION TAG
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.categorySectionTag || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, categorySectionTag: e.target.value },
                          })
                        }
                        placeholder="O U T F I T   X P E R T"
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: O U T F I T   X P E R T
                      </span>
                    </div>

                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        SECTION HEADING
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.categorySectionHeading || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, categorySectionHeading: e.target.value },
                          })
                        }
                        placeholder="DRESS WITH CONFIDENCE"
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: DRESS WITH CONFIDENCE
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                      SECTION DESCRIPTION / SUBTITLE
                    </label>
                    <textarea
                      rows={2}
                      value={websiteCustomization.text.categorySectionDescription || ''}
                      onChange={(e) =>
                        setWebsiteCustomization({
                          ...websiteCustomization,
                          text: { ...websiteCustomization.text, categorySectionDescription: e.target.value },
                        })
                      }
                      placeholder="Refined menswear designed to make you feel sharp, comfortable and ready for whatever comes next."
                      className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400 resize-y"
                    />
                  </div>
                </div>

                {/* GROUP 2.5: SHOP THE LOOK SECTION */}
                <div className="bg-neutral-900/60 border border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                    <div className="flex items-center space-x-2 text-amber-400 font-mono text-xs font-bold uppercase tracking-wider">
                      <Sparkles className="w-4 h-4" />
                      <span>Shop The Look Carousel Settings</span>
                    </div>
                    <span className="text-[10px] font-mono text-neutral-400">
                      Live Storefront Head-to-Toe Outfits
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        SECTION TITLE (ONE LINE)
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.shopTheLookHeading || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, shopTheLookHeading: e.target.value },
                          })
                        }
                        placeholder="SHOP THE LOOK"
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: SHOP THE LOOK
                      </span>
                    </div>

                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        COMBO SAVINGS AMOUNT (₹) *
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-amber-400 font-bold text-xs">₹</span>
                        <input
                          type="number"
                          min={0}
                          step={10}
                          value={websiteCustomization.text.shopTheLookDiscountINR ?? 100}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            setWebsiteCustomization({
                              ...websiteCustomization,
                              text: {
                                ...websiteCustomization.text,
                                shopTheLookDiscountINR: val,
                                shopTheLookBadgeText: `SAVE ₹${val}`,
                              },
                            });
                          }}
                          placeholder="100"
                          className="w-full bg-black border border-neutral-700 rounded-xl pl-7 pr-3 py-3 text-white font-mono text-xs font-bold focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Amount saved when buying both items together
                      </span>
                    </div>

                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        STOREFRONT BADGE LABEL
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.shopTheLookBadgeText || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, shopTheLookBadgeText: e.target.value },
                          })
                        }
                        placeholder={`SAVE ₹${websiteCustomization.text.shopTheLookDiscountINR ?? 100}`}
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Pill badge shown next to title
                      </span>
                    </div>
                  </div>
                </div>

                {/* GROUP 3: BEST SELLERS SECTION */}
                <div className="bg-neutral-900/60 border border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center space-x-2 text-amber-400 font-mono text-xs font-bold uppercase tracking-wider border-b border-neutral-800 pb-2">
                    <Sparkles className="w-4 h-4" />
                    <span>Best Sellers Section</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        BEST SELLERS HEADING
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.bestSellersHeading || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, bestSellersHeading: e.target.value },
                          })
                        }
                        placeholder="BEST SELLERS"
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: BEST SELLERS
                      </span>
                    </div>

                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        BEST SELLERS SUBTITLE / DESCRIPTION
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.bestSellersDescription || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, bestSellersDescription: e.target.value },
                          })
                        }
                        placeholder="The pieces our customers reach for, wear often, and trust every time."
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: The pieces our customers reach for, wear often, and trust every time.
                      </span>
                    </div>
                  </div>
                </div>

                {/* GROUP 4: STOREFRONT CATALOG & BROWSING */}
                <div className="bg-neutral-900/60 border border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center space-x-2 text-amber-400 font-mono text-xs font-bold uppercase tracking-wider border-b border-neutral-800 pb-2">
                    <Package className="w-4 h-4" />
                    <span>Storefront Catalog & Browsing Labels</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        OUR PRODUCTS HEADING
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.ourProductsHeading || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, ourProductsHeading: e.target.value },
                          })
                        }
                        placeholder="OUR PRODUCTS"
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: OUR PRODUCTS
                      </span>
                    </div>

                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        SORT BY PRICE LABEL
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.sortLabel || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, sortLabel: e.target.value },
                          })
                        }
                        placeholder="SORT BY PRICE:"
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Default: SORT BY PRICE:
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        EMPTY CATALOG MESSAGE
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.catalogEmptyMessage || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, catalogEmptyMessage: e.target.value },
                          })
                        }
                        placeholder="No products found in the selected collection."
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Shown when no items match selected catalog filter
                      </span>
                    </div>

                    <div>
                      <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                        CATEGORY PAGE EMPTY MESSAGE
                      </label>
                      <input
                        type="text"
                        value={websiteCustomization.text.categoryEmptyMessage || ''}
                        onChange={(e) =>
                          setWebsiteCustomization({
                            ...websiteCustomization,
                            text: { ...websiteCustomization.text, categoryEmptyMessage: e.target.value },
                          })
                        }
                        placeholder="No products found in the selected category."
                        className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
                        Use &#123;category&#125; to insert active category name
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Action Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={handleResetWebsiteCustomization}
                  disabled={isSavingWebsiteCustomization}
                  className="px-5 py-3 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-700 font-mono text-xs rounded-xl transition-all font-bold uppercase tracking-wider flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-neutral-400" />
                  <span>RESET TO DEFAULTS</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveWebsiteCustomization}
                  disabled={isSavingWebsiteCustomization}
                  className="px-8 py-3 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:opacity-50 text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl transition-all shadow-xl flex items-center justify-center space-x-2 cursor-pointer shadow-amber-400/20"
                >
                  {isSavingWebsiteCustomization ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>SAVING CUSTOMIZATIONS...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>SAVE WEBSITE CUSTOMIZATIONS</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            )}
          </div>
        )}
      </main>

      {/* Product Modal Editor */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-neutral-900 border border-neutral-800 w-full max-w-3xl rounded-2xl p-6 sm:p-8 space-y-6 my-8 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
              <div>
                <span className="text-[10px] font-mono text-amber-400 tracking-widest uppercase">
                  {isNewProduct ? 'CREATION STUDIO' : 'INVENTORY MASTER'}
                </span>
                <h3 className="font-serif text-xl text-white uppercase tracking-wider">
                  {isNewProduct ? 'ADD NEW ATELIER PIECE' : 'EDIT PRODUCT SPECIFICATIONS'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isSavingProduct}
                onClick={() => {
                  setEditingProduct(null);
                  setProductSaveError(null);
                  setActiveAutocompleteField(null);
                }}
                className="text-neutral-400 hover:text-white disabled:opacity-40 p-2 rounded-lg hover:bg-neutral-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-6 font-mono text-xs text-neutral-300">
              {/* SECTION 1: ESSENTIAL DETAILS & NAME AUTOCOMPLETE */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-neutral-300 font-bold uppercase tracking-wider">
                      PRODUCT NAME <span className="text-amber-400">*</span>
                    </label>
                    {productNameSuggestions.length > 0 && activeAutocompleteField !== 'name' && (
                      <button
                        type="button"
                        onClick={() => setActiveAutocompleteField('name')}
                        className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                      >
                        Suggestions ({productNameSuggestions.length})
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Classic Oversized Heavyweight Tee"
                    value={editingProduct.name || ''}
                    onFocus={() => setActiveAutocompleteField('name')}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    className="w-full bg-black border border-neutral-700 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-400"
                  />

                  {/* Product Name Autocomplete Dropdown */}
                  {activeAutocompleteField === 'name' && productNameSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl z-40 max-h-56 overflow-y-auto divide-y divide-neutral-800">
                      <div className="p-2 bg-neutral-950 flex items-center justify-between text-[10px] text-neutral-400 border-b border-neutral-800">
                        <span>SELECT TO COPY NAME (DOES NOT OVERWRITE PIECE):</span>
                        <button
                          type="button"
                          onClick={() => setActiveAutocompleteField(null)}
                          className="hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {productNameSuggestions.map((prod) => (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => {
                            setEditingProduct((prev) => (prev ? { ...prev, name: prod.name } : prev));
                            setActiveAutocompleteField(null);
                          }}
                          className="w-full text-left p-2.5 hover:bg-neutral-800/80 transition-colors flex items-center justify-between group cursor-pointer"
                        >
                          <div>
                            <span className="text-white font-bold group-hover:text-amber-400 block">
                              {prod.name}
                            </span>
                            <span className="text-[10px] text-neutral-400">
                              {prod.category} {prod.sku ? `• SKU: ${prod.sku}` : ''}
                            </span>
                          </div>
                          <span className="text-amber-400 font-bold text-[11px]">
                            ₹{prod.retailPriceINR || prod.priceUSD || 0}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-neutral-300 font-bold mb-1 uppercase tracking-wider">CATEGORY</label>
                  <select
                    value={editingProduct.category || (categories[0]?.slug || 'ALL')}
                    onChange={(e) => {
                      const newCat = e.target.value as Category;
                      const catDefSub = getCategoryDefaultSubtitle(newCat);
                      setEditingProduct({
                        ...editingProduct,
                        category: newCat,
                        subtitle:
                          !editingProduct.subtitle || !editingProduct.subtitleOverride
                            ? catDefSub
                            : editingProduct.subtitle,
                      });
                    }}
                    className="w-full bg-black border border-neutral-700 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-400"
                  >
                    {categories.length > 0 ? (
                      categories.map((cat) => (
                        <option key={cat.id} value={cat.slug || cat.name}>
                          {cat.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="ALL">ALL PIECES</option>
                        <option value="TOPS">TOPS & SHIRTS</option>
                        <option value="OUTERWEAR">OUTERWEAR</option>
                        <option value="TROUSERS">TROUSERS</option>
                        <option value="ACCESSORIES">ACCESSORIES</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* SECTION 2: PRICING & STOCK WITH AUTOCOMPLETE */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Selling Price with Autocomplete */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-neutral-300 font-bold uppercase tracking-wider">
                      SELLING PRICE (₹ INR) <span className="text-amber-400">*</span>
                    </label>
                    {sellingPriceSuggestions.length > 0 && activeAutocompleteField !== 'sellingPrice' && (
                      <button
                        type="button"
                        onClick={() => setActiveAutocompleteField('sellingPrice')}
                        className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                      >
                        Prices
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-neutral-400 font-mono text-sm">₹</span>
                    <input
                      type="number"
                      required
                      min="0"
                      placeholder="e.g. 2499"
                      value={
                        editingProduct.retailPriceINR !== undefined && editingProduct.retailPriceINR !== null
                          ? editingProduct.retailPriceINR
                          : editingProduct.priceUSD !== undefined && editingProduct.priceUSD !== null
                          ? editingProduct.priceUSD
                          : ''
                      }
                      onFocus={() => setActiveAutocompleteField('sellingPrice')}
                      onChange={(e) => {
                        const val = e.target.value === '' ? ('' as any) : Number(e.target.value);
                        setEditingProduct({
                          ...editingProduct,
                          priceUSD: val,
                          retailPriceINR: val,
                        });
                      }}
                      className="w-full bg-black border border-neutral-700 rounded-lg pl-7 pr-3 py-2.5 text-white font-mono text-sm focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <span className="text-[10px] text-neutral-400 mt-1 block font-mono">
                    Customer selling price in Indian Rupees (₹)
                  </span>

                  {/* Selling Price Dropdown */}
                  {activeAutocompleteField === 'sellingPrice' && sellingPriceSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl z-40 p-2 space-y-1">
                      <div className="flex items-center justify-between pb-1 border-b border-neutral-800 text-[10px] text-neutral-400">
                        <span>FREQUENT PRICES:</span>
                        <button
                          type="button"
                          onClick={() => setActiveAutocompleteField(null)}
                          className="hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1 pt-1">
                        {sellingPriceSuggestions.map((price) => (
                          <button
                            key={price}
                            type="button"
                            onClick={() => {
                              setEditingProduct((prev) =>
                                prev ? { ...prev, priceUSD: price, retailPriceINR: price } : prev
                              );
                              setActiveAutocompleteField(null);
                            }}
                            className="px-2 py-1.5 bg-black hover:bg-amber-400 hover:text-black border border-neutral-800 rounded text-center font-bold text-neutral-200 transition-colors cursor-pointer"
                          >
                            ₹{price.toLocaleString()}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Wholesale Cost Price with Autocomplete */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-neutral-300 font-bold uppercase tracking-wider">
                      WHOLESALE COST PRICE (₹ INR)
                    </label>
                    {costPriceSuggestions.length > 0 && activeAutocompleteField !== 'costPrice' && (
                      <button
                        type="button"
                        onClick={() => setActiveAutocompleteField('costPrice')}
                        className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                      >
                        Costs
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-neutral-400 font-mono text-sm">₹</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="e.g. 1100"
                      value={editingProduct.costPriceINR !== undefined ? editingProduct.costPriceINR : ''}
                      onFocus={() => setActiveAutocompleteField('costPrice')}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          costPriceINR: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="w-full bg-black border border-neutral-700 rounded-lg pl-7 pr-3 py-2.5 text-white font-mono text-sm focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <span className="text-[10px] text-neutral-400 mt-1 block font-mono">
                    Wholesale cost for calculating profit
                  </span>

                  {/* Wholesale Cost Dropdown */}
                  {activeAutocompleteField === 'costPrice' && costPriceSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl z-40 p-2 space-y-1">
                      <div className="flex items-center justify-between pb-1 border-b border-neutral-800 text-[10px] text-neutral-400">
                        <span>SAVED COST BENCHMARKS:</span>
                        <button
                          type="button"
                          onClick={() => setActiveAutocompleteField(null)}
                          className="hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1 pt-1">
                        {costPriceSuggestions.map((cost) => (
                          <button
                            key={cost}
                            type="button"
                            onClick={() => {
                              setEditingProduct((prev) => (prev ? { ...prev, costPriceINR: cost } : prev));
                              setActiveAutocompleteField(null);
                            }}
                            className="px-2 py-1.5 bg-black hover:bg-emerald-400 hover:text-black border border-neutral-800 rounded text-center font-bold text-neutral-200 transition-colors cursor-pointer"
                          >
                            ₹{cost.toLocaleString()}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Stock Count Display / Direct Stock Input (syncs with sizes automatically) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-neutral-300 font-bold uppercase tracking-wider">
                      TOTAL AVAILABLE STOCK
                    </label>
                    {editingProduct.sizes && editingProduct.sizes.length > 0 && (
                      <span className="text-[10px] text-amber-400 font-mono">
                        {editingProduct.sizes.length} sizes active
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="20"
                    value={editingProduct.stockCount !== undefined ? editingProduct.stockCount : 0}
                    onChange={(e) => {
                      const nextTotal = Math.max(0, Math.floor(Number(e.target.value) || 0));
                      const activeSizes = editingProduct.sizes || [];
                      if (activeSizes.length > 0) {
                        const perSize = Math.floor(nextTotal / activeSizes.length);
                        const rem = nextTotal % activeSizes.length;
                        const nextSizeStock: Record<string, number> = {};
                        activeSizes.forEach((sz, idx) => {
                          nextSizeStock[sz] = perSize + (idx < rem ? 1 : 0);
                        });
                        setEditingProduct({
                          ...editingProduct,
                          stockCount: nextTotal,
                          sizeStock: nextSizeStock,
                        });
                      } else {
                        setEditingProduct({ ...editingProduct, stockCount: nextTotal });
                      }
                    }}
                    className="w-full bg-black border border-neutral-700 rounded-lg p-2.5 text-amber-400 font-bold font-mono text-sm focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-[10px] text-neutral-400 mt-1 block font-mono">
                    {editingProduct.sizes && editingProduct.sizes.length > 0
                      ? 'Type total to auto-distribute, or customize each size below'
                      : 'Physical units in inventory'}
                  </span>
                </div>
              </div>

              {/* SECTION 3: SKU & BARCODE IDENTIFIERS WITH AUTOCOMPLETE & DUPLICATE WARNING */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* SKU with Autocomplete and Duplicate Detection */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-neutral-300 font-bold uppercase tracking-wider">
                      PRODUCT SKU
                    </label>
                    {skuSuggestions.length > 0 && activeAutocompleteField !== 'sku' && (
                      <button
                        type="button"
                        onClick={() => setActiveAutocompleteField('sku')}
                        className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                      >
                        Recent SKUs
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="e.g. OX-TOP-4921"
                    value={editingProduct.sku || ''}
                    onFocus={() => setActiveAutocompleteField('sku')}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, sku: e.target.value.toUpperCase() })
                    }
                    className={`w-full bg-black border rounded-lg p-2.5 text-white font-mono text-sm focus:outline-none ${
                      duplicateSkuProduct
                        ? 'border-red-500 ring-1 ring-red-500/50'
                        : 'border-neutral-700 focus:border-amber-400'
                    }`}
                  />

                  {/* Duplicate SKU Warning */}
                  {duplicateSkuProduct && (
                    <div className="mt-1 p-2 bg-red-950/60 border border-red-800/80 rounded-lg text-red-300 text-[11px] font-mono flex items-start space-x-1.5">
                      <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                      <div>
                        <strong className="block text-red-200">DUPLICATE SKU DETECTED</strong>
                        <span>
                          SKU is already used by &ldquo;{duplicateSkuProduct.name}&rdquo;. Each piece must have a unique SKU.
                        </span>
                      </div>
                    </div>
                  )}

                  {!duplicateSkuProduct && (
                    <span className="text-[10px] text-neutral-400 mt-1 block font-mono">
                      Stock Keeping Unit for inventory identification
                    </span>
                  )}

                  {/* SKU Autocomplete Dropdown */}
                  {activeAutocompleteField === 'sku' && skuSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl z-40 max-h-52 overflow-y-auto divide-y divide-neutral-800">
                      <div className="p-2 bg-neutral-950 flex items-center justify-between text-[10px] text-neutral-400 border-b border-neutral-800">
                        <span>SELECT TO REFERENCE & EDIT:</span>
                        <button
                          type="button"
                          onClick={() => setActiveAutocompleteField(null)}
                          className="hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {skuSuggestions.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setEditingProduct((prev) => (prev ? { ...prev, sku: p.sku } : prev));
                            setActiveAutocompleteField(null);
                          }}
                          className="w-full text-left p-2.5 hover:bg-neutral-800/80 transition-colors flex items-center justify-between group cursor-pointer"
                        >
                          <span className="text-white font-mono font-bold group-hover:text-amber-400">
                            {p.sku}
                          </span>
                          <span className="text-[10px] text-neutral-400 truncate max-w-[160px]">
                            {p.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Code-128 Barcode */}
                <div>
                  <label className="block text-neutral-300 font-bold mb-1 uppercase tracking-wider">
                    CODE-128 BARCODE
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. OX-8927163"
                    value={editingProduct.barcode || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, barcode: e.target.value })}
                    className="w-full bg-black border border-neutral-700 rounded-lg p-2.5 text-white font-mono text-sm focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-[10px] text-neutral-400 mt-1 block font-mono">
                    Scanned at POS billing counter & printed on hangtags
                  </span>
                </div>
              </div>

              {/* SECTION 4: AVAILABLE SIZES & SIZE-WISE INVENTORY QUANTITY BREAKDOWN */}
              <div className="bg-neutral-950/80 border border-neutral-800 rounded-xl p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-800/80 pb-3">
                  <div>
                    <div className="flex items-center space-x-2">
                      <Tag className="w-4 h-4 text-amber-400" />
                      <label className="block text-neutral-200 font-bold uppercase tracking-wider">
                        AVAILABLE SIZES & INVENTORY ALLOCATION
                      </label>
                    </div>
                    <p className="text-[11px] text-neutral-400 font-mono mt-0.5">
                      Enable sizes and specify exact physical units in stock for each size.
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={handleToggleAllLetterSizes}
                      className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[10px] rounded font-mono transition-colors"
                    >
                      Toggle S-XXXL
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleAllNumericSizes}
                      className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[10px] rounded font-mono transition-colors"
                    >
                      Toggle 30-38
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAllSizes}
                      className="px-2.5 py-1 bg-red-950/40 hover:bg-red-900/60 text-red-400 text-[10px] rounded font-mono transition-colors"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Standard Letter Sizes */}
                <div className="space-y-2">
                  <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest block">
                    Letter Sizes (Shirts, Tops & Outerwear)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {APPAREL_LETTER_SIZES.map((size) => {
                      const isSelected = editingProduct.sizes?.includes(size);
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => handleToggleProductSize(size)}
                          className={`min-w-[48px] px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-all border flex items-center justify-center space-x-1.5 cursor-pointer ${
                            isSelected
                              ? 'bg-amber-400 text-black border-amber-400 shadow-md shadow-amber-400/20 ring-2 ring-amber-400/30'
                              : 'bg-black text-neutral-400 border-neutral-800 hover:border-neutral-600 hover:text-white'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 text-black stroke-[3]" />}
                          <span>{size}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Numeric Sizes */}
                <div className="space-y-2 pt-2 border-t border-neutral-900">
                  <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest block">
                    Numeric Sizes (Trousers, Pants & Denim Waist)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {APPAREL_NUMERIC_SIZES.map((size) => {
                      const isSelected = editingProduct.sizes?.includes(size);
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => handleToggleProductSize(size)}
                          className={`min-w-[48px] px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-all border flex items-center justify-center space-x-1.5 cursor-pointer ${
                            isSelected
                              ? 'bg-amber-400 text-black border-amber-400 shadow-md shadow-amber-400/20 ring-2 ring-amber-400/30'
                              : 'bg-black text-neutral-400 border-neutral-800 hover:border-neutral-600 hover:text-white'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 text-black stroke-[3]" />}
                          <span>{size}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Sizes */}
                <div className="space-y-2 pt-2 border-t border-neutral-900">
                  <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest block">
                    Custom / Additional Sizes
                  </span>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      placeholder="e.g. FREE SIZE, 28, 40, XS"
                      value={customSizeInput}
                      onChange={(e) => setCustomSizeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomSize();
                        }
                      }}
                      className="bg-black border border-neutral-700 rounded-lg px-3 py-1.5 text-white font-mono text-xs focus:outline-none focus:border-amber-400 max-w-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddCustomSize()}
                      className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg font-mono text-xs transition-colors flex items-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5 text-amber-400" />
                      <span>ADD SIZE</span>
                    </button>
                  </div>

                  {editingProduct.sizes &&
                    editingProduct.sizes.filter(
                      (s) => !APPAREL_LETTER_SIZES.includes(s) && !APPAREL_NUMERIC_SIZES.includes(s)
                    ).length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {editingProduct.sizes
                          .filter(
                            (s) =>
                              !APPAREL_LETTER_SIZES.includes(s) && !APPAREL_NUMERIC_SIZES.includes(s)
                          )
                          .map((customSize) => (
                            <span
                              key={customSize}
                              className="inline-flex items-center space-x-1.5 bg-amber-400/20 text-amber-300 border border-amber-400/40 px-2.5 py-1 rounded-md text-xs font-mono"
                            >
                              <span>{customSize}</span>
                              <button
                                type="button"
                                onClick={() => handleToggleProductSize(customSize)}
                                className="hover:text-white"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                      </div>
                    )}
                </div>

                {/* SIZE-WISE INVENTORY QUANTITY MANAGEMENT (TASK 2) */}
                {editingProduct.sizes && editingProduct.sizes.length > 0 && (
                  <div className="pt-3 border-t border-neutral-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-neutral-900/90 p-3 rounded-xl border border-neutral-800">
                      <div>
                        <span className="font-bold text-white text-xs block">
                          SIZE-WISE INVENTORY QUANTITIES
                        </span>
                        <span className="text-[10px] text-neutral-400 block">
                          Set available stock for each enabled size. Sum updates total stock automatically.
                        </span>
                      </div>

                      {/* Quick Fill Toolbar */}
                      <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                        <span className="text-[10px] text-neutral-400">Quick set:</span>
                        {[5, 10, 20].map((qty) => (
                          <button
                            key={qty}
                            type="button"
                            onClick={() => handleQuickAllocateAllSizes(qty)}
                            className="px-2 py-0.5 bg-neutral-800 hover:bg-neutral-700 text-amber-300 text-[10px] rounded border border-neutral-700 transition-colors"
                          >
                            All {qty}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => handleQuickAllocateAllSizes(0)}
                          className="px-2 py-0.5 bg-red-950/40 hover:bg-red-900/60 text-red-300 text-[10px] rounded border border-red-800/40 transition-colors"
                        >
                          Zero All
                        </button>
                        <div className="flex items-center space-x-1 pl-1 border-l border-neutral-700">
                          <input
                            type="number"
                            min="0"
                            value={quickSizeAllocationQty}
                            onChange={(e) => setQuickSizeAllocationQty(Math.max(0, Number(e.target.value)))}
                            className="w-12 bg-black border border-neutral-700 rounded px-1.5 py-0.5 text-center text-white text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleQuickAllocateAllSizes(quickSizeAllocationQty)}
                            className="px-2 py-0.5 bg-amber-400 hover:bg-amber-300 text-black font-bold text-[10px] rounded transition-colors"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Size Stock Cards Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                      {editingProduct.sizes.map((sz) => {
                        const qty = editingProduct.sizeStock?.[sz] ?? 0;
                        const isOutOfStock = qty <= 0;
                        return (
                          <div
                            key={sz}
                            className={`p-2.5 rounded-xl border flex flex-col items-center justify-between transition-all ${
                              isOutOfStock
                                ? 'bg-red-950/20 border-red-900/40 text-neutral-400'
                                : 'bg-black border-neutral-800 text-white'
                            }`}
                          >
                            <div className="w-full flex items-center justify-between mb-1.5">
                              <span className="font-bold text-xs bg-neutral-800 px-2 py-0.5 rounded text-amber-400">
                                {sz}
                              </span>
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  isOutOfStock ? 'bg-red-500' : 'bg-emerald-400'
                                }`}
                                title={isOutOfStock ? 'Out of stock' : `${qty} in stock`}
                              />
                            </div>

                            {/* Stepper Input */}
                            <div className="flex items-center space-x-1 w-full justify-center">
                              <button
                                type="button"
                                onClick={() => handleUpdateSizeStock(sz, Math.max(0, qty - 1))}
                                className="w-6 h-6 flex items-center justify-center bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded font-bold transition-colors cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min="0"
                                value={qty}
                                onChange={(e) =>
                                  handleUpdateSizeStock(sz, Math.max(0, Number(e.target.value)))
                                }
                                className="w-14 text-center bg-neutral-900 border border-neutral-700 rounded py-1 text-white font-mono font-bold text-xs focus:outline-none focus:border-amber-400"
                              />
                              <button
                                type="button"
                                onClick={() => handleUpdateSizeStock(sz, qty + 1)}
                                className="w-6 h-6 flex items-center justify-center bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded font-bold transition-colors cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                            <span className="text-[9px] text-neutral-500 font-mono mt-1">
                              {isOutOfStock ? 'Out of stock' : `${qty} pcs available`}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Summary row */}
                    <div className="flex items-center justify-between text-xs pt-1 font-mono">
                      <span className="text-neutral-400">
                        Allocated across {editingProduct.sizes.length} sizes:
                      </span>
                      <span className="text-amber-400 font-bold">
                        Total {editingProduct.stockCount ?? 0} units
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 4: MULTIPLE PRODUCT PHOTOS & GALLERY */}
              <div className="bg-neutral-950/80 border border-neutral-800 rounded-xl p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-800/80 pb-3">
                  <div>
                    <div className="flex items-center space-x-2">
                      <ImageIcon className="w-4 h-4 text-amber-400" />
                      <label className="block text-neutral-200 font-bold uppercase tracking-wider">
                        PRODUCT PHOTOS & GALLERY ({editingProduct.images?.length || 0} PHOTOS)
                      </label>
                    </div>
                    <p className="text-[11px] text-neutral-400 font-mono mt-0.5">
                      Upload multiple angles, lookbook shots, and fabric close-ups. The 1st photo serves as the Cover.
                    </p>
                  </div>
                </div>

                {/* Multi-Photo Drag & Drop / File Uploader */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      handleMultipleImageFileUpload(e.dataTransfer.files);
                    }
                  }}
                  className="border-2 border-dashed border-neutral-700 hover:border-amber-400/80 rounded-xl p-5 text-center bg-black/60 transition-colors"
                >
                  <label className="cursor-pointer flex flex-col items-center justify-center space-y-2">
                    <div className="p-2.5 bg-neutral-900 rounded-full border border-neutral-800">
                      <UploadCloud className="w-6 h-6 text-amber-400" />
                    </div>
                    <div>
                      <span className="text-white text-xs font-mono font-bold block">
                        Drag & Drop multiple photos or <span className="text-amber-400 underline">Browse Files</span>
                      </span>
                      <span className="text-[10px] text-neutral-400 font-mono block mt-0.5">
                        Select multiple PNG, JPG, or WEBP photos simultaneously. Automatically optimized.
                      </span>
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const files: File[] = e.target.files ? Array.from<File>(e.target.files) : [];
                        e.target.value = '';
                        if (files.length > 0) {
                          handleMultipleImageFileUpload(files);
                        }
                      }}
                    />
                  </label>
                </div>

                {/* Direct Image URL Add Bar */}
                <div className="flex items-center space-x-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      placeholder="Or paste external image URL (e.g. Unsplash, CDN)"
                      value={newProductImageUrl}
                      onChange={(e) => setNewProductImageUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddImageUrlToProduct();
                        }
                      }}
                      className="w-full bg-black border border-neutral-700 rounded-lg px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddImageUrlToProduct()}
                    disabled={!newProductImageUrl.trim()}
                    className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 text-neutral-200 hover:text-white font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-400" />
                    <span>ADD URL</span>
                  </button>
                </div>

                {/* Uploading indicator */}
                {isUploadingImages && (
                  <div className="flex items-center justify-center space-x-2 p-3 bg-amber-950/30 border border-amber-500/30 rounded-lg text-amber-300 text-xs font-mono animate-pulse">
                    <Clock className="w-4 h-4 animate-spin" />
                    <span>Processing & compressing high-res photos...</span>
                  </div>
                )}

                {/* Photo Gallery Thumbnails List */}
                {editingProduct.images && editingProduct.images.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                    {editingProduct.images.map((imgUrl, idx) => (
                      <div
                        key={idx}
                        className={`relative group bg-black rounded-xl border overflow-hidden transition-all ${
                          idx === 0
                            ? 'border-amber-400 ring-2 ring-amber-400/20'
                            : 'border-neutral-800 hover:border-neutral-600'
                        }`}
                      >
                        {/* Aspect Ratio Frame */}
                        <div className="aspect-[3/4] w-full overflow-hidden bg-neutral-950 relative">
                          <img
                            src={imgUrl}
                            alt={`Product view ${idx + 1}`}
                            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                          />
                          {/* Badge for Cover Image */}
                          {idx === 0 && (
                            <span className="absolute top-2 left-2 bg-amber-400 text-black text-[9px] font-mono font-bold px-2 py-0.5 rounded shadow-md tracking-wider">
                              ★ COVER
                            </span>
                          )}

                          {/* Index Counter */}
                          <span className="absolute bottom-2 left-2 bg-black/70 backdrop-blur-xs text-neutral-300 text-[10px] font-mono px-1.5 py-0.5 rounded border border-neutral-700">
                            #{idx + 1}
                          </span>
                        </div>

                        {/* Card Controls */}
                        <div className="p-2 bg-neutral-900 border-t border-neutral-800 flex items-center justify-between gap-1">
                          <div className="flex items-center space-x-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveProductImage(idx, idx - 1)}
                              title="Move photo left"
                              className="p-1 rounded bg-black border border-neutral-800 text-neutral-400 hover:text-white disabled:opacity-20 transition-colors"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === (editingProduct.images?.length || 1) - 1}
                              onClick={() => handleMoveProductImage(idx, idx + 1)}
                              title="Move photo right"
                              className="p-1 rounded bg-black border border-neutral-800 text-neutral-400 hover:text-white disabled:opacity-20 transition-colors"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center space-x-1">
                            {idx !== 0 && (
                              <button
                                type="button"
                                onClick={() => handleSetCoverProductImage(idx)}
                                title="Set as primary cover photo"
                                className="px-1.5 py-0.5 text-[9px] font-mono bg-amber-950/40 hover:bg-amber-900/60 text-amber-300 border border-amber-700/40 rounded transition-colors"
                              >
                                Set Cover
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveProductImage(idx)}
                              title="Delete photo"
                              className="p-1 rounded bg-red-950/40 hover:bg-red-900/60 text-red-400 border border-red-800/40 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 bg-black/40 border border-neutral-800/80 rounded-xl text-center">
                    <p className="text-neutral-500 font-mono text-xs">
                      No photos added yet. Upload files or paste an image URL above.
                    </p>
                  </div>
                )}
              </div>

              {/* SECTION 5: FABRIC, FIT, & SUBTITLE */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-neutral-300 font-bold uppercase tracking-wider">SUBTITLE</label>
                    {getCategoryDefaultSubtitle(editingProduct.category) && (
                      <button
                        type="button"
                        onClick={() => {
                          const def = getCategoryDefaultSubtitle(editingProduct.category);
                          setEditingProduct({
                            ...editingProduct,
                            subtitle: def,
                            subtitleOverride: false,
                          });
                          showNotification(`Applied category default: "${def}"`);
                        }}
                        className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                        title="Use category default subtitle"
                      >
                        Reset to Default
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder={`e.g. ${getCategoryDefaultSubtitle(editingProduct.category) || 'OX Luxury Apparel'}`}
                    value={editingProduct.subtitle || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, subtitle: e.target.value, subtitleOverride: true })}
                    className="w-full bg-black border border-neutral-700 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-[10px] text-neutral-500 mt-1 block">
                    {editingProduct.subtitleOverride
                      ? 'Custom manual override active.'
                      : getCategoryDefaultSubtitle(editingProduct.category)
                      ? `Using category default: "${getCategoryDefaultSubtitle(editingProduct.category)}"`
                      : 'Shown on product cards and quick view.'}
                  </span>
                </div>
                <div>
                  <label className="block text-neutral-300 font-bold mb-1 uppercase tracking-wider flex items-center justify-between">
                    <span>FABRIC COMPOSITION</span>
                    <span className="text-neutral-500 font-mono text-[10px] lowercase tracking-normal font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 100% Heavyweight Cotton (Optional)"
                    value={editingProduct.fabric || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, fabric: e.target.value })}
                    className="w-full bg-black border border-neutral-700 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-neutral-300 font-bold mb-1 uppercase tracking-wider flex items-center justify-between">
                    <span>FIT PROFILE</span>
                    <span className="text-neutral-500 font-mono text-[10px] lowercase tracking-normal font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Relaxed Oversized Fit (Optional)"
                    value={editingProduct.fit || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, fit: e.target.value })}
                    className="w-full bg-black border border-neutral-700 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {/* SECTION 6: DESCRIPTION */}
              <div>
                <label className="block text-neutral-300 font-bold mb-1 uppercase tracking-wider">PRODUCT STORY & DESCRIPTION</label>
                <textarea
                  rows={3}
                  placeholder="Describe the silhouette, garment feel, craftsmanship details, and styling notes..."
                  value={editingProduct.description || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                  className="w-full bg-black border border-neutral-700 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* SECTION 7: OPTIONAL ATTRIBUTES & CRAFTSMANSHIP (TASK 3) */}
              <div className="bg-neutral-950/80 border border-neutral-800 rounded-xl p-4 space-y-4">
                <div className="border-b border-neutral-800/80 pb-3">
                  <div className="flex items-center space-x-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <label className="block text-neutral-200 font-bold uppercase tracking-wider">
                      OPTIONAL PRODUCT ATTRIBUTES & SPECIFICATIONS
                    </label>
                  </div>
                  <p className="text-[11px] text-neutral-400 font-mono mt-0.5">
                    Configure garment colors, GST tax parameters, and promotional badges.
                  </p>
                </div>

                {/* A. Garment Colors & Swatches */}
                <div className="space-y-2">
                  <label className="block text-neutral-300 font-bold uppercase tracking-wider text-[11px]">
                    Garment Colors & Swatches ({editingProduct.colors?.length || 0})
                  </label>
                  {editingProduct.colors && editingProduct.colors.length > 0 && (
                    <div className="flex flex-wrap gap-2 pb-2">
                      {editingProduct.colors.map((c) => (
                        <span
                          key={c.name}
                          className="inline-flex items-center space-x-2 bg-neutral-900 border border-neutral-700 px-2.5 py-1 rounded-lg text-xs font-mono text-white"
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-neutral-600 inline-block flex-shrink-0"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span>{c.name}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveColorFromProduct(c.name)}
                            className="text-neutral-400 hover:text-red-400 transition-colors ml-1"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Add Color Controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Color name (e.g. Bone White, Forest Olive)"
                      value={newColorName}
                      onChange={(e) => setNewColorName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddColorToProduct();
                        }
                      }}
                      className="bg-black border border-neutral-700 rounded-lg px-3 py-1.5 text-white font-mono text-xs focus:outline-none focus:border-amber-400 flex-1 min-w-[160px]"
                    />
                    <div className="flex items-center space-x-1.5 bg-black border border-neutral-700 rounded-lg px-2 py-1">
                      <span className="text-[10px] text-neutral-400">Hex:</span>
                      <input
                        type="color"
                        value={newColorHex}
                        onChange={(e) => setNewColorHex(e.target.value)}
                        className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>
                    {/* Preset color swatches */}
                    <div className="flex items-center space-x-1 bg-black border border-neutral-800 rounded-lg p-1">
                      {[
                        { hex: '#000000', name: 'Nero Black' },
                        { hex: '#FFFFFF', name: 'Bone White' },
                        { hex: '#808080', name: 'Heather Grey' },
                        { hex: '#1E293B', name: 'Midnight Navy' },
                        { hex: '#3D4D32', name: 'Forest Olive' },
                        { hex: '#C2B280', name: 'Warm Camel' },
                        { hex: '#6B1724', name: 'Wine Burgundy' },
                      ].map((preset) => (
                        <button
                          key={preset.hex}
                          type="button"
                          onClick={() => {
                            setNewColorHex(preset.hex);
                            if (!newColorName.trim()) setNewColorName(preset.name);
                          }}
                          title={preset.name}
                          className="w-5 h-5 rounded-full border border-neutral-700 hover:scale-110 transition-transform"
                          style={{ backgroundColor: preset.hex }}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddColorToProduct}
                      className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg font-mono text-xs font-bold transition-colors flex items-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5 text-amber-400" />
                      <span>ADD COLOR</span>
                    </button>
                  </div>
                </div>

                {/* B. GST Tax Rate & Low Stock Threshold */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-900">
                  <div>
                    <label className="block text-neutral-300 font-bold mb-1 uppercase tracking-wider text-[11px]">
                      GST TAX RATE (%)
                    </label>
                    <select
                      value={editingProduct.taxRate ?? 5}
                      onChange={(e) => setEditingProduct({ ...editingProduct, taxRate: Number(e.target.value) })}
                      className="w-full bg-black border border-neutral-700 rounded-lg p-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                    >
                      <option value={5}>5% (Apparel standard below ₹1000)</option>
                      <option value={12}>12% (Apparel above ₹1000)</option>
                      <option value={18}>18% (Luxury accessories)</option>
                      <option value={0}>0% (Tax exempt)</option>
                    </select>
                    <span className="text-[10px] text-neutral-400 block mt-0.5">
                      Applicable GST rate for bill receipts
                    </span>
                  </div>

                  <div>
                    <label className="block text-neutral-300 font-bold mb-1 uppercase tracking-wider text-[11px]">
                      LOW STOCK ALERT (PCS)
                    </label>
                    <input
                      type="number"
                      min="1"
                      placeholder="5"
                      value={editingProduct.lowStockThreshold ?? 5}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          lowStockThreshold: Math.max(1, Number(e.target.value)),
                        })
                      }
                      className="w-full bg-black border border-neutral-700 rounded-lg p-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                    />
                    <span className="text-[10px] text-neutral-400 block mt-0.5">
                      Triggers low stock badge in POS/Admin
                    </span>
                  </div>
                </div>

                {/* C. Promotional Badges & Flags */}
                <div className="pt-2 border-t border-neutral-900">
                  <label className="block text-neutral-300 font-bold uppercase tracking-wider text-[11px] mb-2">
                    Storefront Promotional Badges
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <label className="flex items-center space-x-2 cursor-pointer bg-black/60 p-2.5 rounded-lg border border-neutral-800 hover:border-neutral-700 transition-colors">
                      <input
                        type="checkbox"
                        checked={Boolean(editingProduct.isNewArrival)}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, isNewArrival: e.target.checked })
                        }
                        className="w-4 h-4 rounded border-neutral-700 text-amber-400 focus:ring-amber-400 bg-black"
                      />
                      <span className="text-neutral-300 font-mono text-[11px]">New Arrival</span>
                    </label>

                    <label className="flex items-center space-x-2 cursor-pointer bg-black/60 p-2.5 rounded-lg border border-neutral-800 hover:border-neutral-700 transition-colors">
                      <input
                        type="checkbox"
                        checked={Boolean(editingProduct.isBestSeller)}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, isBestSeller: e.target.checked })
                        }
                        className="w-4 h-4 rounded border-neutral-700 text-amber-400 focus:ring-amber-400 bg-black"
                      />
                      <span className="text-neutral-300 font-mono text-[11px]">Best Seller</span>
                    </label>

                    <label className="flex items-center space-x-2 cursor-pointer bg-black/60 p-2.5 rounded-lg border border-neutral-800 hover:border-neutral-700 transition-colors">
                      <input
                        type="checkbox"
                        checked={Boolean(editingProduct.isLimitedDrop)}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, isLimitedDrop: e.target.checked })
                        }
                        className="w-4 h-4 rounded border-neutral-700 text-amber-400 focus:ring-amber-400 bg-black"
                      />
                      <span className="text-neutral-300 font-mono text-[11px]">Limited Drop</span>
                    </label>

                    <label className="flex items-center space-x-2 cursor-pointer bg-black/60 p-2.5 rounded-lg border border-neutral-800 hover:border-neutral-700 transition-colors">
                      <input
                        type="checkbox"
                        checked={Boolean(editingProduct.featured)}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, featured: e.target.checked })
                        }
                        className="w-4 h-4 rounded border-neutral-700 text-amber-400 focus:ring-amber-400 bg-black"
                      />
                      <span className="text-neutral-300 font-mono text-[11px]">Featured Piece</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* INLINE SAVE ERROR BANNER */}
              {productSaveError && (
                <div className="p-3 bg-red-950/70 border border-red-500/50 rounded-xl text-red-200 font-mono text-xs flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{productSaveError}</span>
                </div>
              )}

              {/* ACTION BUTTONS */}
              <div className="flex items-center justify-between pt-6 border-t border-neutral-800">
                <button
                  type="button"
                  disabled={isSavingProduct}
                  onClick={() => {
                    setEditingProduct(null);
                    setProductSaveError(null);
                    setActiveAutocompleteField(null);
                  }}
                  className="px-5 py-3 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 text-neutral-300 hover:text-white rounded-xl font-mono text-xs font-bold transition-colors cursor-pointer"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={Boolean(duplicateSkuProduct) || isSavingProduct || isUploadingImages}
                  className="px-8 py-3 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-black font-bold font-mono text-xs rounded-xl transition-all shadow-lg shadow-amber-400/20 uppercase tracking-wider flex items-center space-x-2 cursor-pointer"
                >
                  {isSavingProduct ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{isNewProduct ? 'SAVING PRODUCT...' : 'SAVING CHANGES...'}</span>
                    </>
                  ) : isUploadingImages ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>OPTIMIZING PHOTOS...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{isNewProduct ? 'CREATE & PUBLISH PRODUCT' : 'SAVE PRODUCT CHANGES'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal Editor */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 w-full max-w-md rounded-2xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="font-serif text-lg text-white uppercase tracking-wider">
                  {isNewCategory ? 'CREATE NEW CATEGORY' : 'EDIT CATEGORY'}
                </h3>
                <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                  Set category name and upload banner image
                </p>
              </div>
              <button
                onClick={() => setEditingCategory(null)}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-5 font-mono text-xs">
              {/* Category Name */}
              <div>
                <label className="block text-neutral-300 font-bold uppercase tracking-wider mb-2">
                  CATEGORY NAME <span className="text-amber-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CASUAL WEAR, FOOTWEAR, LEATHER"
                  value={editingCategory.name || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditingCategory({
                      ...editingCategory,
                      name: val,
                      slug: val.trim().toUpperCase().replace(/\s+/g, '_'),
                    });
                  }}
                  className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono uppercase"
                />
              </div>

              {/* Category Description */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-neutral-300 font-bold uppercase tracking-wider">
                    CATEGORY DESCRIPTION
                  </label>
                  {!isNewCategory && editingCategory.id && (
                    <span className="text-[10px] text-neutral-400 font-mono">
                      {getProductsForCategory(editingCategory as CategoryItem).length} Products in Category
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  placeholder="e.g. Crafted from fine woven linens, tailored for an effortless contemporary fit."
                  value={editingCategory.description || ''}
                  onChange={(e) => setEditingCategory({ ...editingCategory, description: e.target.value })}
                  className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono resize-y"
                />
                {!isNewCategory && editingCategory.id && (
                  <div className="mt-2 flex items-center justify-between">
                    <p className="text-[10px] text-neutral-500 font-mono">
                      Click below to sync this description to all matching products.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        handleInitiateBulkApply(editingCategory as CategoryItem, editingCategory.description);
                      }}
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 text-[11px] rounded-lg border border-amber-400/30 font-bold transition-all cursor-pointer font-mono shrink-0"
                    >
                      <Sparkles className="w-3 h-3 text-amber-400" />
                      <span>Apply to All Products</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Default Product Subtitle */}
              <div>
                <label className="block text-neutral-300 font-bold uppercase tracking-wider mb-2">
                  DEFAULT PRODUCT SUBTITLE
                </label>
                <input
                  type="text"
                  placeholder="e.g. Atelier Heavyweight Drop"
                  value={editingCategory.defaultSubtitle || ''}
                  onChange={(e) => setEditingCategory({ ...editingCategory, defaultSubtitle: e.target.value })}
                  className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono"
                />
                {!isNewCategory && editingCategory.id && (
                  <div className="mt-2 flex items-center justify-between">
                    <p className="text-[10px] text-neutral-500 font-mono">
                      Click below to sync this subtitle to all matching products.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        handleInitiateBulkSubtitleApply(editingCategory as CategoryItem, editingCategory.defaultSubtitle);
                      }}
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 text-[11px] rounded-lg border border-amber-400/30 font-bold transition-all cursor-pointer font-mono shrink-0"
                    >
                      <Sparkles className="w-3 h-3 text-amber-400" />
                      <span>Apply Subtitle to All</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Category Image Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-neutral-300 font-bold uppercase tracking-wider">
                    CATEGORY IMAGE <span className="text-amber-400">*</span>
                  </label>
                  {editingCategory.image && (
                    <button
                      type="button"
                      onClick={() => setEditingCategory({ ...editingCategory, image: '' })}
                      className="text-red-400 hover:text-red-300 text-[10px] uppercase font-bold"
                    >
                      Clear Image
                    </button>
                  )}
                </div>

                {/* Direct Image URL input */}
                <div>
                  <input
                    type="url"
                    placeholder="Paste image URL (https://...) or upload below"
                    value={editingCategory.image || ''}
                    onChange={(e) => setEditingCategory({ ...editingCategory, image: e.target.value })}
                    className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-2.5 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono"
                  />
                </div>

                {/* Drag and drop upload zone / preview */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                      handleImageFileUpload(e.dataTransfer.files[0], (base64) => {
                        setEditingCategory({ ...editingCategory, image: base64 });
                      });
                    }
                  }}
                  className={`relative border-2 border-dashed rounded-2xl p-4 text-center transition-all flex flex-col items-center justify-center min-h-[160px] ${
                    editingCategory.image
                      ? 'border-amber-400/60 bg-neutral-950/80'
                      : 'border-neutral-700 hover:border-neutral-500 bg-black/50'
                  }`}
                >
                  {editingCategory.image ? (
                    <div className="relative w-full aspect-video max-h-[220px] rounded-xl overflow-hidden group">
                      <img
                        src={editingCategory.image}
                        alt="Preview"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center space-x-2">
                        <label className="cursor-pointer bg-neutral-900 hover:bg-neutral-800 text-white font-mono text-[11px] px-3 py-1.5 rounded-lg border border-neutral-700">
                          Change Image
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              if (e.target.files && e.target.files[0]) {
                                handleImageFileUpload(e.target.files[0], (base64) => {
                                  setEditingCategory({ ...editingCategory, image: base64 });
                                });
                              }
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setEditingCategory({ ...editingCategory, image: '' })}
                          className="bg-red-500/20 hover:bg-red-500/30 text-red-300 font-mono text-[11px] px-3 py-1.5 rounded-lg border border-red-500/30"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="cursor-pointer flex flex-col items-center justify-center p-4 w-full h-full">
                      <div className="w-12 h-12 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center text-amber-400 mb-3 group-hover:scale-110 transition-transform">
                        <UploadCloud className="w-6 h-6" />
                      </div>
                      <span className="text-neutral-200 font-medium block">
                        Drag & Drop or <span className="text-amber-400 underline underline-offset-2">Click to Upload File</span>
                      </span>
                      <span className="text-[10px] text-neutral-500 mt-1 block">
                        PNG, JPG, WEBP (Auto-optimized for instant cloud sync)
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            handleImageFileUpload(e.target.files[0], (base64) => {
                              setEditingCategory({ ...editingCategory, image: base64 });
                            });
                          }
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="px-4 py-2.5 bg-neutral-800 text-neutral-300 hover:text-white rounded-xl transition-colors font-mono"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={!editingCategory.name?.trim() || !editingCategory.image?.trim()}
                  className="px-6 py-2.5 bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl hover:bg-amber-300 transition-colors shadow-lg"
                >
                  {isNewCategory ? 'CREATE CATEGORY' : 'SAVE CATEGORY'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 w-full max-w-sm rounded-2xl p-6 space-y-4 shadow-2xl text-center">
            <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-serif text-lg text-white uppercase tracking-wider">
                Delete {itemToDelete.type === 'category' ? 'Category' : itemToDelete.type === 'admin' ? 'Administrator' : 'Product'}?
              </h3>
              <p className="text-xs font-mono text-neutral-400 mt-1">
                Are you sure you want to permanently delete <span className="text-white font-bold">"{itemToDelete.name}"</span>?
              </p>
            </div>
            <div className="flex items-center justify-center space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="flex-1 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-mono text-xs rounded-xl transition-colors font-bold uppercase tracking-wider cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 text-white font-mono text-xs rounded-xl transition-colors font-bold uppercase tracking-wider shadow-lg cursor-pointer"
              >
                DELETE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Bulk Description Confirmation Modal */}
      {bulkConfirmData && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-700 w-full max-w-lg rounded-2xl p-6 space-y-5 shadow-2xl">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-neutral-800 pb-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-serif text-lg text-white uppercase tracking-wider">
                    Bulk Update Description
                  </h3>
                  <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                    Category: <span className="text-amber-400 font-bold uppercase">{bulkConfirmData.category.name}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isBulkUpdating}
                onClick={() => setBulkConfirmData(null)}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Impact Metric & Safety Notice */}
            <div className="bg-amber-400/5 border border-amber-400/20 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center space-x-2 text-amber-300 font-mono text-xs font-bold uppercase">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>Impact: {bulkConfirmData.matchingProducts.length} {bulkConfirmData.matchingProducts.length === 1 ? 'Product' : 'Products'} Affected</span>
              </div>
              <p className="text-[11px] font-mono text-neutral-300 leading-relaxed">
                This will overwrite <span className="text-white font-bold underline">ONLY the description field</span> of all {bulkConfirmData.matchingProducts.length} products belonging to <span className="text-amber-300 font-bold">{bulkConfirmData.category.name}</span>.
              </p>
              <p className="text-[10px] font-mono text-neutral-400">
                Product names, prices, images, stock levels, variants, sizes, colors, and category keys will <span className="text-green-400 font-semibold">NOT be modified</span>.
              </p>
            </div>

            {/* Description Preview */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                Description to Apply
              </label>
              <div className="bg-black border border-neutral-800 rounded-xl p-3 text-xs font-mono text-neutral-200 whitespace-pre-wrap max-h-24 overflow-y-auto">
                {bulkConfirmData.description}
              </div>
            </div>

            {/* Affected Products List */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block flex items-center justify-between">
                <span>Matching Products ({bulkConfirmData.matchingProducts.length})</span>
                <span className="text-[9px] text-neutral-500 font-mono">Matched via Firestore category</span>
              </label>
              <div className="bg-black/60 border border-neutral-800 rounded-xl p-2.5 max-h-32 overflow-y-auto space-y-1.5 font-mono text-xs">
                {bulkConfirmData.matchingProducts.map((p, idx) => (
                  <div key={p.id} className="flex items-center justify-between text-neutral-300 px-2 py-1 rounded bg-neutral-900/60 border border-neutral-800/40">
                    <span className="truncate max-w-[70%] font-medium">
                      {idx + 1}. {p.name}
                    </span>
                    <span className="text-[10px] text-neutral-500 shrink-0 font-mono">
                      ID: {p.id.slice(-8)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end space-x-3 pt-3 border-t border-neutral-800">
              <button
                type="button"
                disabled={isBulkUpdating}
                onClick={() => setBulkConfirmData(null)}
                className="px-5 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white rounded-xl font-mono text-xs font-bold transition-colors cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="button"
                disabled={isBulkUpdating}
                onClick={handleConfirmBulkApply}
                className="px-6 py-2.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-bold font-mono text-xs rounded-xl transition-all shadow-lg shadow-amber-400/20 uppercase tracking-wider flex items-center space-x-2 cursor-pointer"
              >
                {isBulkUpdating ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    <span>UPDATING {bulkConfirmData.matchingProducts.length} PRODUCTS...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    <span>CONFIRM & APPLY TO {bulkConfirmData.matchingProducts.length} PRODUCTS</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Bulk Subtitle Confirmation Modal */}
      {bulkSubtitleConfirmData && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-700 w-full max-w-lg rounded-2xl p-6 space-y-5 shadow-2xl">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-neutral-800 pb-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Type className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-serif text-lg text-white uppercase tracking-wider">
                    Bulk Apply Category Subtitle
                  </h3>
                  <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                    Category: <span className="text-amber-400 font-bold uppercase">{bulkSubtitleConfirmData.category.name}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isBulkUpdatingSubtitles}
                onClick={() => setBulkSubtitleConfirmData(null)}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Impact Metric & Protection Notice */}
            <div className="bg-amber-400/5 border border-amber-400/20 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center space-x-2 text-amber-300 font-mono text-xs font-bold uppercase">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>Impact: {bulkSubtitleConfirmData.matchingProducts.length} Total {bulkSubtitleConfirmData.matchingProducts.length === 1 ? 'Product' : 'Products'} in Category</span>
              </div>
              <p className="text-[11px] font-mono text-neutral-300 leading-relaxed">
                Applying subtitle: <span className="text-white font-bold font-mono">"{bulkSubtitleConfirmData.subtitle}"</span>
              </p>
              <div className="flex items-center space-x-3 text-[10px] font-mono pt-1 text-neutral-400">
                <span>• {bulkSubtitleConfirmData.defaultCount} standard product{bulkSubtitleConfirmData.defaultCount === 1 ? '' : 's'}</span>
                <span>• {bulkSubtitleConfirmData.overrideCount} custom manual override{bulkSubtitleConfirmData.overrideCount === 1 ? '' : 's'}</span>
              </div>
            </div>

            {/* Manual Override Protection Checkbox */}
            {bulkSubtitleConfirmData.overrideCount > 0 ? (
              <label className="flex items-start space-x-3 p-3 bg-neutral-950 border border-neutral-800 rounded-xl cursor-pointer hover:border-neutral-700 transition-colors">
                <input
                  type="checkbox"
                  checked={bulkSubtitleConfirmData.overwriteOverrides}
                  onChange={(e) =>
                    setBulkSubtitleConfirmData({
                      ...bulkSubtitleConfirmData,
                      overwriteOverrides: e.target.checked,
                    })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-neutral-700 text-amber-400 focus:ring-amber-400 bg-neutral-900 cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="text-xs font-mono font-bold text-neutral-200 block">
                    Overwrite custom manual subtitles on {bulkSubtitleConfirmData.overrideCount} product{bulkSubtitleConfirmData.overrideCount === 1 ? '' : 's'}
                  </span>
                  <span className="text-[10px] font-mono text-neutral-400 block">
                    If unchecked, products with individual manual subtitles are protected and will remain unchanged.
                  </span>
                </div>
              </label>
            ) : (
              <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl text-[11px] font-mono text-neutral-400">
                All {bulkSubtitleConfirmData.matchingProducts.length} products in this category will receive this subtitle.
              </div>
            )}

            {/* Subtitle Preview */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                Subtitle to Apply
              </label>
              <div className="bg-black border border-neutral-800 rounded-xl p-3 text-xs font-mono text-amber-400 font-semibold">
                {bulkSubtitleConfirmData.subtitle}
              </div>
            </div>

            {/* Matching Products List */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block flex items-center justify-between">
                <span>Matching Products ({bulkSubtitleConfirmData.matchingProducts.length})</span>
                <span className="text-[9px] text-neutral-500 font-mono">Matched via Firestore category</span>
              </label>
              <div className="bg-black/60 border border-neutral-800 rounded-xl p-2.5 max-h-32 overflow-y-auto space-y-1.5 font-mono text-xs">
                {bulkSubtitleConfirmData.matchingProducts.map((p, idx) => (
                  <div key={p.id} className="flex items-center justify-between text-neutral-300 px-2 py-1 rounded bg-neutral-900/60 border border-neutral-800/40">
                    <span className="truncate max-w-[65%] font-medium">
                      {idx + 1}. {p.name}
                    </span>
                    <span className="text-[10px] text-neutral-500 shrink-0 font-mono">
                      {p.subtitleOverride ? (
                        <span className="text-amber-400/80">Override</span>
                      ) : (
                        <span className="text-neutral-400">Default</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end space-x-3 pt-3 border-t border-neutral-800">
              <button
                type="button"
                disabled={isBulkUpdatingSubtitles}
                onClick={() => setBulkSubtitleConfirmData(null)}
                className="px-5 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white rounded-xl font-mono text-xs font-bold transition-colors cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="button"
                disabled={isBulkUpdatingSubtitles}
                onClick={handleConfirmBulkSubtitleApply}
                className="px-6 py-2.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-bold font-mono text-xs rounded-xl transition-all shadow-lg shadow-amber-400/20 uppercase tracking-wider flex items-center space-x-2 cursor-pointer"
              >
                {isBulkUpdatingSubtitles ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    <span>APPLYING TO {bulkSubtitleConfirmData.matchingProducts.length} PRODUCTS...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    <span>CONFIRM & APPLY SUBTITLE</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin User Edit / Create Modal */}
      {editingAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 w-full max-w-md rounded-2xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="font-serif text-lg text-white uppercase tracking-wider">
                  {isNewAdmin ? 'AUTHORIZE ADMINISTRATOR' : 'EDIT ADMINISTRATOR'}
                </h3>
                <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                  Configure administrator login authentication and access roles
                </p>
              </div>
              <button
                onClick={() => setEditingAdmin(null)}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdminUser} className="space-y-4 font-mono text-xs">
              {/* Login Authentication Selector */}
              <div>
                <label className="block text-neutral-300 font-bold uppercase tracking-wider mb-2">
                  AUTHENTICATION METHOD <span className="text-amber-400">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-black border border-neutral-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setEditingAdmin({ ...editingAdmin, authProvider: 'google', password: '' })}
                    className={`py-2.5 px-3 rounded-lg text-xs font-mono flex items-center justify-center space-x-2 transition-all cursor-pointer ${
                      (editingAdmin.authProvider || 'google') === 'google'
                        ? 'bg-amber-400 text-black font-bold shadow'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path
                        fill="currentColor"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="currentColor"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                    </svg>
                    <span>Google Account</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingAdmin({ ...editingAdmin, authProvider: 'password' })}
                    className={`py-2.5 px-3 rounded-lg text-xs font-mono flex items-center justify-center space-x-2 transition-all cursor-pointer ${
                      editingAdmin.authProvider === 'password'
                        ? 'bg-amber-400 text-black font-bold shadow'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Password Auth</span>
                  </button>
                </div>
              </div>

              {/* Admin Email */}
              <div>
                <label className="block text-neutral-300 font-bold uppercase tracking-wider mb-1.5">
                  {(editingAdmin.authProvider || 'google') === 'google' ? 'GOOGLE EMAIL ADDRESS' : 'ADMINISTRATOR EMAIL'}{' '}
                  <span className="text-amber-400">*</span>
                </label>
                <div className="relative">
                  {(editingAdmin.authProvider || 'google') === 'google' ? (
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-400">
                      <svg className="w-4 h-4" viewBox="0 0 24 24">
                        <path
                          fill="currentColor"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="currentColor"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                      </svg>
                    </div>
                  ) : (
                    <Mail className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  )}
                  <input
                    type="email"
                    required
                    placeholder={(editingAdmin.authProvider || 'google') === 'google' ? 'colleague@gmail.com' : 'admin@ox.com'}
                    value={editingAdmin.email || ''}
                    onChange={(e) => setEditingAdmin({ ...editingAdmin, email: e.target.value })}
                    className="w-full bg-black border border-neutral-700 rounded-xl pl-10 pr-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Google Explanation Banner */}
              {(editingAdmin.authProvider || 'google') === 'google' && (
                <div className="p-3.5 bg-amber-500/10 rounded-xl border border-amber-500/30 text-amber-300 text-xs font-mono space-y-1">
                  <div className="flex items-center space-x-2 font-bold text-amber-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>GOOGLE 1-CLICK AUTHENTICATION</span>
                  </div>
                  <p className="text-neutral-300 text-[11px] leading-relaxed">
                    Once authorized, this admin can immediately sign in by clicking <strong>"Continue with Google"</strong> on the admin login screen. No password needed.
                  </p>
                </div>
              )}

              {/* Display Name */}
              <div>
                <label className="block text-neutral-300 font-bold uppercase tracking-wider mb-1.5">
                  NAME / TITLE
                </label>
                <input
                  type="text"
                  placeholder="e.g. Master Atelier Admin / Afzal"
                  value={editingAdmin.name || ''}
                  onChange={(e) => setEditingAdmin({ ...editingAdmin, name: e.target.value })}
                  className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono"
                />
              </div>

              {/* Password Field (Only for password auth) */}
              {editingAdmin.authProvider === 'password' && (
                <div>
                  <label className="block text-neutral-300 font-bold uppercase tracking-wider mb-1.5">
                    {isNewAdmin ? 'PASSWORD' : 'NEW PASSWORD (OPTIONAL)'} {isNewAdmin && <span className="text-amber-400">*</span>}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required={isNewAdmin}
                      minLength={6}
                      placeholder={isNewAdmin ? 'Minimum 6 characters' : 'Leave blank to keep existing password'}
                      value={editingAdmin.password || ''}
                      onChange={(e) => setEditingAdmin({ ...editingAdmin, password: e.target.value })}
                      className="w-full bg-black border border-neutral-700 rounded-xl pl-10 pr-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              {/* Role Selection */}
              <div>
                <label className="block text-neutral-300 font-bold uppercase tracking-wider mb-1.5">
                  SECURITY ROLE
                </label>
                <select
                  value={editingAdmin.role === 'BILLING_STAFF' || editingAdmin.role === 'CASHIER' ? 'BILLING_STAFF' : 'SUPER_ADMIN'}
                  onChange={(e) => setEditingAdmin({ ...editingAdmin, role: e.target.value as any })}
                  className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-400 text-xs font-mono uppercase"
                >
                  <option value="SUPER_ADMIN">SUPER ADMIN (Full Access: Admin Page & /billing)</option>
                  <option value="BILLING_STAFF">BILLING STAFF (/billing Page Access Only)</option>
                </select>
              </div>

              {/* Note / Memo */}
              <div>
                <label className="block text-neutral-300 font-bold uppercase tracking-wider mb-1.5">
                  ADMIN NOTE / DEPARTMENT
                </label>
                <input
                  type="text"
                  placeholder="e.g. Lead Designer / Inventory Manager"
                  value={editingAdmin.note || ''}
                  onChange={(e) => setEditingAdmin({ ...editingAdmin, note: e.target.value })}
                  className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-amber-400 text-xs font-mono"
                />
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setEditingAdmin(null)}
                  className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white rounded-xl transition-colors font-mono cursor-pointer"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={
                    adminFormLoading ||
                    !editingAdmin.email?.trim() ||
                    (isNewAdmin && editingAdmin.authProvider === 'password' && !editingAdmin.password)
                  }
                  className="px-6 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center space-x-2 cursor-pointer"
                >
                  {adminFormLoading ? (
                    <span>PROCESSING...</span>
                  ) : (
                    <span>
                      {isNewAdmin
                        ? (editingAdmin.authProvider || 'google') === 'google'
                          ? 'AUTHORIZE GOOGLE ADMIN'
                          : 'CREATE ADMIN'
                        : 'SAVE CHANGES'}
                    </span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= CUSTOMER DETAIL & ORDER HISTORY MODAL ================= */}
      {selectedCustomerForModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-neutral-950 border border-neutral-800 rounded-3xl max-w-3xl w-full p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto scrollbar-none shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-neutral-800 pb-5">
              <div className="flex items-center space-x-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500/30 to-amber-700/30 border border-amber-500/40 text-amber-300 flex items-center justify-center font-mono font-bold text-xl shadow-inner flex-shrink-0">
                  {selectedCustomerForModal.name
                    .split(' ')
                    .map((n) => n[0])
                    .filter(Boolean)
                    .slice(0, 2)
                    .join('')
                    .toUpperCase() || 'CU'}
                </div>
                <div>
                  <div className="flex items-center space-x-2 flex-wrap">
                    <h3 className="text-xl font-serif text-white font-medium">
                      {selectedCustomerForModal.name}
                    </h3>
                    {selectedCustomerForModal.totalOrders >= 2 ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40">
                        VIP CLIENT ({selectedCustomerForModal.totalOrders} ORDERS)
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-neutral-800 text-neutral-400 border border-neutral-700">
                        1 ORDER
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-neutral-400 mt-1">
                    Customer Account Record • Lifetime Purchases: ₹
                    {selectedCustomerForModal.totalSpentINR.toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedCustomerForModal(null)}
                className="p-2 rounded-xl bg-neutral-900 text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Direct Contact & Copy Action Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-xs">
              <button
                onClick={() => handleDownloadSingleCustomerPDF(selectedCustomerForModal)}
                className="col-span-2 sm:col-span-1 flex items-center justify-center space-x-1.5 p-3 rounded-xl border border-amber-500/40 bg-gradient-to-r from-amber-500/20 to-amber-600/20 hover:from-amber-500/30 hover:to-amber-600/30 text-amber-300 font-bold transition-all shadow-md active:scale-95 cursor-pointer"
                title="Download Customer PDF Dossier & Order History"
              >
                <FileText className="w-3.5 h-3.5 text-amber-400" />
                <span>DOWNLOAD PDF</span>
              </button>

              <a
                href={
                  selectedCustomerForModal.phone !== 'N/A'
                    ? `tel:${selectedCustomerForModal.phone}`
                    : undefined
                }
                className={`flex items-center justify-center space-x-1.5 p-3 rounded-xl border border-neutral-800 bg-neutral-900/80 hover:bg-neutral-800 transition-colors ${
                  selectedCustomerForModal.phone === 'N/A'
                    ? 'opacity-40 pointer-events-none'
                    : 'text-emerald-400'
                }`}
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>CALL PHONE</span>
              </a>

              {selectedCustomerForModal.phone && selectedCustomerForModal.phone !== 'N/A' ? (
                <a
                  href={`https://wa.me/${selectedCustomerForModal.phone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center space-x-1.5 p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-bold transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>WHATSAPP</span>
                </a>
              ) : (
                <div className="flex items-center justify-center space-x-1.5 p-3 rounded-xl border border-neutral-800 bg-neutral-900/40 text-neutral-600">
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>WHATSAPP</span>
                </div>
              )}

              <a
                href={`mailto:${selectedCustomerForModal.email}`}
                className="flex items-center justify-center space-x-1.5 p-3 rounded-xl border border-neutral-800 bg-neutral-900/80 hover:bg-neutral-800 text-amber-400 transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>SEND EMAIL</span>
              </a>

              <button
                onClick={() => handleCopyCustomerInfo(selectedCustomerForModal)}
                className="flex items-center justify-center space-x-1.5 p-3 rounded-xl border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-white font-bold transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>COPY INFO</span>
              </button>
            </div>

            {/* Address & Contact Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
              <div className="bg-neutral-900/70 p-4 rounded-2xl border border-neutral-800 space-y-2">
                <div className="flex items-center justify-between text-neutral-400 text-[11px] uppercase font-semibold">
                  <span>PRIMARY CONTACT</span>
                  <User className="w-3.5 h-3.5 text-neutral-400" />
                </div>
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500 text-[10px]">FULL NAME:</span>
                    <span className="text-white font-medium">{selectedCustomerForModal.name}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500 text-[10px]">EMAIL:</span>
                    <span className="text-amber-400">{selectedCustomerForModal.email}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500 text-[10px]">MOBILE NUMBER:</span>
                    <span className="text-emerald-400">{selectedCustomerForModal.phone}</span>
                  </div>
                </div>
              </div>

              <div className="bg-neutral-900/70 p-4 rounded-2xl border border-neutral-800 space-y-2 relative">
                <div className="flex items-center justify-between text-neutral-400 text-[11px] uppercase font-semibold">
                  <span>DELIVERY DESTINATION</span>
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                </div>
                <div className="pt-1">
                  <p className="text-white font-medium leading-relaxed">
                    {selectedCustomerForModal.shippingAddress}
                  </p>
                  <p className="text-neutral-400 text-[11px] mt-0.5">
                    {selectedCustomerForModal.city}
                    {selectedCustomerForModal.postalCode ? `, ${selectedCustomerForModal.postalCode}` : ''}
                    {selectedCustomerForModal.country ? `, ${selectedCustomerForModal.country}` : ''}
                  </p>
                </div>
                <button
                  onClick={() => {
                    const fullAddr = `${selectedCustomerForModal.shippingAddress}, ${selectedCustomerForModal.city} ${selectedCustomerForModal.postalCode}, ${selectedCustomerForModal.country}`;
                    navigator.clipboard.writeText(fullAddr);
                    showNotification(`Copied address for ${selectedCustomerForModal.name}`);
                  }}
                  className="absolute top-3 right-3 text-neutral-400 hover:text-white p-1"
                  title="Copy full delivery address"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Orders History List */}
            <div className="space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-neutral-400 text-xs uppercase tracking-wider font-semibold">
                  ALL PLACED ORDERS ({selectedCustomerForModal.orders.length})
                </span>
                <span className="text-neutral-500 text-[11px]">
                  Showing chronological order history
                </span>
              </div>

              <div className="space-y-3">
                {selectedCustomerForModal.orders.map((ord, idx) => {
                  const status = ord.status || 'RECEIVED';
                  const orderTotalINR =
                    ord.currency === 'USD'
                      ? Math.round(ord.total * currency.rate)
                      : Math.round(ord.total);

                  return (
                    <div
                      key={ord.orderId || idx}
                      className="bg-neutral-900 p-4 rounded-2xl border border-neutral-800 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-800 pb-3">
                        <div className="flex items-center space-x-2">
                          <span className="text-white font-bold">ORDER #{ord.orderId}</span>
                          <span className="text-neutral-500">• {ord.date}</span>
                          {ord.paymentMethod && (
                            <span className="bg-neutral-800 text-neutral-300 px-2 py-0.5 rounded text-[10px] font-bold uppercase">
                              {ord.paymentMethod}
                            </span>
                          )}
                        </div>

                        {/* Status update controls */}
                        <div className="flex items-center space-x-2">
                          <span className="text-neutral-500 text-[10px]">STAGE:</span>
                          <select
                            value={status}
                            onChange={async (e) => {
                              const newStatus = e.target.value as any;
                              if (newStatus === 'SHIPPED') {
                                handleOpenShipOrderModal(ord);
                              } else {
                                const ok = await updateOrderStatusInFirestore(ord.orderId, newStatus);
                                if (ok) {
                                  showNotification(`Order #${ord.orderId} status updated to ${newStatus}`);
                                } else {
                                  showNotification(getLastFirestoreError() || 'Failed to update order status', true);
                                }
                              }
                            }}
                            className="bg-black border border-neutral-700 text-white rounded-lg px-2.5 py-1 text-[11px] font-mono focus:outline-none focus:border-amber-400 uppercase font-bold"
                          >
                            <option value="RECEIVED">1. RECEIVED</option>
                            <option value="CONFIRMED">2. CONFIRMED</option>
                            <option value="SHIPPED">3. SHIPPED</option>
                            <option value="DELIVERED">4. DELIVERED</option>
                            <option value="CANCELLED">5. CANCELLED</option>
                          </select>
                        </div>
                      </div>

                      {/* Items Purchased in this order */}
                      <div className="space-y-2">
                        {ord.items.map((rawItem: any, itemIdx) => {
                          const itemName = rawItem.name || rawItem.product?.name || 'Item';
                          const itemImg = rawItem.image || rawItem.product?.images?.[0];
                          const itemSize = rawItem.size || rawItem.selectedSize;
                          const itemColor = rawItem.color || rawItem.selectedColor;
                          const itemPrice = typeof rawItem.price === 'number' ? rawItem.price : (rawItem.product?.priceUSD || 0);
                          const itemQty = rawItem.quantity || 1;

                          return (
                            <div
                              key={itemIdx}
                              className="flex items-center justify-between bg-black/40 p-2.5 rounded-xl border border-neutral-800"
                            >
                              <div className="flex items-center space-x-3">
                                {itemImg && (
                                  <img
                                    src={itemImg}
                                    alt={itemName}
                                    className="w-10 h-10 object-cover rounded-lg border border-neutral-800 flex-shrink-0"
                                  />
                                )}
                                <div>
                                  <h4 className="text-white font-medium">{itemName}</h4>
                                  <span className="text-neutral-500 text-[10px]">
                                    Qty: {itemQty} {itemSize && `• Size: ${itemSize}`}{' '}
                                    {itemColor && `• Color: ${itemColor}`}
                                  </span>
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="text-white font-bold">
                                  ₹{Math.round(itemPrice * (ord.currency === 'USD' ? currency.rate : 1) * itemQty).toLocaleString('en-IN')}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Order Total Paid */}
                      <div className="flex justify-between items-center pt-2 border-t border-neutral-800 text-xs">
                        <span className="text-neutral-400">Order Amount Total:</span>
                        <span className="text-amber-400 font-bold text-sm">
                          ₹{orderTotalINR.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Modal Footer with PDF Download & Close */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-neutral-800">
              <button
                type="button"
                onClick={() => handleDownloadSingleCustomerPDF(selectedCustomerForModal)}
                className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer active:scale-95"
              >
                <FileText className="w-4 h-4" />
                <span>DOWNLOAD CUSTOMER PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedCustomerForModal(null)}
                className="w-full sm:w-auto px-6 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-xs uppercase tracking-wider rounded-xl transition-colors cursor-pointer text-center"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DTDC TRACKING ID & WHATSAPP REDIRECT MODAL FOR ORDER SHIPPED */}
      {shippingModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-neutral-800 bg-neutral-950">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white font-serif uppercase tracking-wider">
                    Dispatch Order & Send WhatsApp
                  </h3>
                  <p className="text-xs text-neutral-400 font-mono">
                    Order #{shippingModalOrder.orderId} • {shippingModalOrder.customerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShippingModalOrder(null)}
                className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleConfirmShipOrder} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              <div className="bg-black/60 border border-neutral-800 p-3.5 rounded-xl space-y-2 text-xs">
                <div className="flex justify-between items-center text-neutral-400">
                  <span>Customer Mobile:</span>
                  <span className="font-mono font-bold text-white flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-400" />
                    {shippingModalOrder.phone || 'No mobile provided'}
                  </span>
                </div>
                <div className="flex justify-between items-center text-neutral-400">
                  <span>Delivery City & Pincode:</span>
                  <span className="text-white font-medium">
                    {shippingModalOrder.city}, {shippingModalOrder.postalCode}
                  </span>
                </div>
                <div className="flex justify-between items-center text-neutral-400">
                  <span>Ordered Items:</span>
                  <span className="text-neutral-300 font-mono">
                    {shippingModalOrder.items.length} piece{shippingModalOrder.items.length === 1 ? '' : 's'} (₹{shippingModalOrder.total?.toLocaleString('en-IN') || 0})
                  </span>
                </div>
              </div>

              <div>
                <label className="text-xs font-mono uppercase tracking-wider text-neutral-300 font-bold block mb-1.5">
                  DTDC TRACKING ID / AWB NUMBER *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={shippingTrackingId}
                  onChange={(e) => {
                    setShippingTrackingId(e.target.value);
                    if (shippingError) setShippingError(null);
                  }}
                  placeholder="e.g. D82910482 or Consignment No."
                  className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder:text-neutral-600 font-mono text-sm focus:outline-none focus:border-blue-500 transition-colors"
                />
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-neutral-400 font-mono">
                  <span>Tracking Link:</span>
                  <a
                    href="https://www.dtdc.com/track-your-shipment/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-400 hover:text-blue-300 underline flex items-center gap-1"
                  >
                    <span>https://www.dtdc.com/track-your-shipment/</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {shippingError && (
                <div className="p-3 bg-red-950/60 border border-red-800 rounded-xl text-red-300 text-xs font-mono flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{shippingError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-mono uppercase tracking-wider text-neutral-400 block mb-1.5">
                  Preview of WhatsApp Message:
                </label>
                <div className="bg-black/80 border border-neutral-800 rounded-xl p-3.5 text-xs font-mono text-neutral-300 whitespace-pre-wrap leading-relaxed max-h-44 overflow-y-auto">
                  {buildWhatsAppShippingMessage(shippingModalOrder, shippingTrackingId.trim() || '[TRACKING_ID]')}
                </div>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShippingModalOrder(null)}
                  disabled={isSubmittingShipment}
                  className="w-full sm:w-auto px-5 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-xs uppercase tracking-wider rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingShipment || !shippingTrackingId.trim()}
                  className="w-full sm:w-auto px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-mono font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center space-x-2 cursor-pointer active:scale-95"
                >
                  {isSubmittingShipment ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Updating...</span>
                    </>
                  ) : (
                    <>
                      <Truck className="w-4 h-4" />
                      <span>Confirm & Open WhatsApp</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ONLINE ORDER PRINTABLE CUSTOMER BILL MODAL */}
      {printableOnlineOrder && (
        <OnlineOrderReceiptModal
          order={printableOnlineOrder}
          products={products}
          currencyRate={currency.rate}
          onClose={() => setPrintableOnlineOrder(null)}
        />
      )}

      {/* FULL WEBSITE BACKUP & IMPORT MODAL (NO IMAGES) */}
      <BackupImportModal
        isOpen={isBackupImportOpen}
        onClose={() => setIsBackupImportOpen(false)}
        onShowNotification={showNotification}
      />
    </div>
  );
};
