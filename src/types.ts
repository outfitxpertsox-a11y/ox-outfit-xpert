export type Currency = 'INR' | 'USD' | 'EUR' | 'GBP' | 'JPY';

export interface CurrencyConfig {
  symbol: string;
  rate: number; // multiplier relative to USD
  label: string;
}

export type Category = 'ALL' | 'OUTERWEAR' | 'TOPS' | 'TROUSERS' | 'LIMITED' | 'ACCESSORIES' | (string & {});

export interface ProductVariant {
  id: string; // e.g. 'prod-123-M' or 'OX-SHIRT-M'
  productId: string;
  size: string; // 'S', 'M', 'L', 'XL', etc.
  color?: string; // Garment color name e.g. 'White', 'Black'
  sku: string; // Stock Keeping Unit e.g. 'OX-LS-WHT-M'
  barcode: string; // EAN/UPC/Code128 barcode for scanner e.g. '8901234567890'
  retailPriceINR: number; // In-store and online standard selling price
  costPriceINR?: number; // Wholesale/manufacturing landing cost for margin reports
  stock: number; // Current physical quantity for this exact variant
  lowStockThreshold?: number;
}

export interface Product {
  id: string;
  name: string;
  subtitle: string;
  priceUSD: number;
  category: Category;
  images: string[];
  description: string;
  details: string[];
  fabric?: string;
  fit?: string;
  sizes: string[];
  colors: { name: string; hex: string }[];
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  isLimitedDrop?: boolean;
  initialStock?: number; // Starting baseline allocated inventory
  stockCount?: number;   // Current available inventory
  lowStockThreshold?: number; // Threshold for low stock warning (default e.g. 5)
  sizeStock?: Record<string, number>; // Specific breakdown by size if available
  featured?: boolean;

  // POS / Retail Extensions (Backward-Compatible)
  sku?: string;
  barcode?: string;
  retailPriceINR?: number;
  costPriceINR?: number;
  taxRate?: number; // e.g. 5 for 5% apparel GST
  hsnCode?: string; // Harmonized System of Nomenclature e.g. '6205'
  variants?: ProductVariant[];
  subtitleOverride?: boolean; // True if product has an individual custom subtitle override
  active?: boolean; // Explicit active/inactive status
  visible?: boolean; // Visibility control
  isLiveInventory?: boolean; // True when inventory is authoritatively streaming from live Firestore
  dataSource?: 'firestore_live' | 'verified_offline_snapshot'; // Source provenance of product data
}

export interface CartItem {
  product: Product;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
}

export interface WishlistItem {
  product: Product;
  addedAt: string;
}

export interface OrderDetails {
  orderId: string;
  customerName: string;
  email: string;
  phone?: string;
  shippingAddress: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
  paymentMethod: string;
  items: CartItem[];
  subtotal: number;
  shipping: number;
  total: number;
  currency: Currency;
  date: string;
  status?: 'RECEIVED' | 'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
  userId?: string;
  createdAt?: any;
  discountINR?: number;
  comboDiscountINR?: number;
  promoCode?: string;
  trackingId?: string;
  trackingUrl?: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  image: string;
  description?: string;
  defaultSubtitle?: string;
  itemCount?: number;
  formerNames?: string[];
  formerSlugs?: string[];
  displayOrder?: number;
  showOnHomepage?: boolean;
  showInShopMenu?: boolean;
}

export interface ShopTheLookItem {
  id: string;
  name: string;
  imageUrl: string;
  shirtProductId: string;
  trouserProductId: string;
  displayOrder: number;
  visible: boolean;
  allowItemChange?: boolean;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WebsiteSectionVisibility {
  heroBanner: boolean;
  categoryGrid: boolean;
  shopTheLook?: boolean;
  bestSellers: boolean;
  ourProducts: boolean;
}

export interface WebsiteTextSettings {
  categorySectionTag: string;
  categorySectionHeading: string;
  categorySectionDescription: string;
  shopTheLookTag?: string;
  shopTheLookHeading?: string;
  shopTheLookDescription?: string;
  shopTheLookDiscountINR?: number;
  shopTheLookBadgeText?: string;
  bestSellersHeading: string;
  bestSellersDescription: string;
  ourProductsHeading: string;
  sortLabel: string;
  catalogEmptyMessage: string;
  heroScrollButtonText: string;
  heroViewCategoriesText: string;
  heroInspectButtonText: string;
  categoryEmptyMessage: string;
}

export interface WebsiteCustomizationSettings {
  visibility: WebsiteSectionVisibility;
  text: WebsiteTextSettings;
}

export interface RazorpaySettings {
  keyId: string;
  keySecret: string;
  isEnabled: boolean;
  testMode: boolean;
  webhookSecret?: string;
}

export interface DeliverySettings {
  flatFeeINR: number;
  freeDeliveryThresholdINR: number;
  expressDeliveryFeeINR: number;
  estimatedDaysStandard: string;
  estimatedDaysExpress: string;
  enableFreeShipping: boolean;
}

export interface StoreContactSettings {
  email: string;
  whatsappNumber: string;
  whatsappUrl: string;
  instagramUrl?: string;
  brandName?: string;
}

export interface HeroConfig {
  imageUrl: string;
  title: string;
  subtitle: string;
  buttonText: string;
  badgeText: string;
}

export interface AdminUser {
  id: string;
  email: string;
  name?: string;
  role: 'SUPER_ADMIN' | 'BILLING_STAFF' | 'STORE_MANAGER' | 'MANAGER' | 'CASHIER' | 'EDITOR';
  authProvider?: 'google' | 'password';
  active?: boolean;
  createdAt?: string;
  lastLogin?: string;
  note?: string;
}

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

export interface ProductReview {
  id: string;
  productId: string;
  productName: string;
  productImage?: string;
  customerName: string;
  email?: string;
  rating: number; // 1 to 5
  headline: string;
  comment: string;
  fitFeedback?: 'Runs Small' | 'True to Size' | 'Runs Large';
  verifiedPurchase?: boolean;
  recommended?: boolean;
  helpfulCount?: number;
  createdAt: string;
}

export type StockMovementType =
  | 'ONLINE_SALE'
  | 'SALE_ONLINE'
  | 'POS_SALE'
  | 'SALE_POS'
  | 'POS_RETURN'
  | 'RETURN'
  | 'EXCHANGE'
  | 'SIZE_EXCHANGE_IN'
  | 'SIZE_EXCHANGE_OUT'
  | 'PRODUCT_EXCHANGE_IN'
  | 'PRODUCT_EXCHANGE_OUT'
  | 'RESTOCK'
  | 'PURCHASE_RECEIVED'
  | 'DAMAGE_ADJUSTMENT'
  | 'DAMAGED'
  | 'STOCK_ADJUSTMENT'
  | 'MANUAL_ADJUSTMENT'
  | 'MANUAL_CORRECTION'
  | 'CANCELLED_ORDER';

export interface StockMovement {
  id?: string;
  productId: string;
  productName: string;
  variantId?: string;
  selectedSize?: string;
  selectedColor?: string;
  sku?: string;
  barcode?: string;
  quantityChange: number;
  previousStock: number;
  newStock: number;
  movementType: StockMovementType;
  referenceId: string; // e.g. Order ID, POS Bill ID, Return Slip ID, PO ID, Exchange ID
  performedBy: string; // Cashier Name / Staff Email / System
  staffId?: string;
  timestamp: string;
  notes?: string;
}

// ==========================================
// POS (POINT OF SALE) SPECIFIC INTERFACES
// ==========================================

export type POSPaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'SPLIT' | 'OTHER';

export interface PackagingItem {
  id: string; // e.g. 'pack_shopping_bag'
  name: string; // e.g. 'OX Shopping Bag'
  costPerPieceINR: number; // e.g. 12 (editable in Admin, applies to future bills)
  active: boolean;
  notes?: string;
  category?: 'BAG' | 'COVER' | 'BOX' | 'OTHER';
}

export interface PackagingSaleLine {
  id: string;
  name: string;
  quantity: number;
  unitCostINR: number;
  totalCostINR: number;
}

export type TimeframeOption =
  | 'TODAY'
  | 'YESTERDAY'
  | 'WEEK'
  | 'LAST_WEEK'
  | 'MONTH'
  | 'LAST_MONTH'
  | 'YEAR'
  | 'LAST_YEAR'
  | 'MANUAL_MONTH'
  | 'CUSTOM'
  | 'ALL';

export interface POSCartItem {
  product: Product;
  lineItemId?: string; // Deterministic unique line item identifier
  variantId?: string;
  selectedSize: string;
  selectedColor?: string;
  sku?: string;
  barcode?: string;
  quantity: number;
  unitPriceINR: number;
  unitCostPriceINR?: number; // Snapshot of wholesale unit cost at time of checkout (CRITICAL for historical COGS integrity)
  totalCostINR?: number; // Snapshot of wholesale total cost (unitCostPriceINR * quantity)
  discountINR?: number;
  totalINR: number;
  taxRate?: number;
  taxAmountINR?: number;
  availableStock: number;
}

export interface POSTransaction {
  id: string; // Document ID in Firestore 'pos_transactions'
  billNumber: string; // Human-readable receipt ID e.g. 'OX-POS-20261003-0001'
  timestamp: string;
  cashierUid: string;
  cashierName?: string;
  items: POSCartItem[];
  itemCount: number;
  subtotalINR: number;
  discountINR: number;
  taxINR: number;
  totalINR: number;
  totalCostINR?: number; // Immutable snapshot of total COGS at checkout
  packagingCostINR?: number; // Immutable actual packaging cost incurred for this sale (₹0 if none)
  packagingItems?: PackagingSaleLine[]; // Immutable snapshot of packaging consumables chosen at sale
  paymentMethod: POSPaymentMethod;
  amountTenderedINR?: number;
  changeReturnedINR?: number;
  customerName?: string;
  customerPhone?: string;
  customerGstin?: string;
  status: 'COMPLETED' | 'REFUNDED' | 'EXCHANGED' | 'VOIDED';
  notes?: string;
}

// ==========================================
// SIZE-TO-SIZE EXCHANGE ENGINE INTERFACES
// ==========================================

export interface SizeExchangeRecord {
  id: string; // e.g. 'OX-EX-20261006-0001' or 'OX-PEX-20261006-0001'
  exchangeType?: 'SIZE' | 'PRODUCT';
  originalTransactionId: string; // Document ID of the original pos_transactions doc
  originalBillNumber: string; // Human-readable bill ID e.g. 'OX-POS-20261005-0012'
  originalLineItemId: string; // Line item ID from original bill
  productId: string;
  productName: string;
  sku?: string;
  originalSize: string; // Original garment size sold (e.g. 'M')
  newSize: string; // Replacement garment size requested (e.g. 'L')
  replacementProductId?: string; // Populated for product-to-product exchanges
  replacementProductName?: string;
  replacementSku?: string;
  originalUnitPriceINR?: number;
  replacementUnitPriceINR?: number;
  previousBillTotalINR?: number;
  updatedBillTotalINR?: number;
  differencePaymentMethod?: POSPaymentMethod;
  quantity: number; // Units exchanged (e.g. 1)
  cashierUid: string;
  cashierName: string;
  customerName?: string;
  customerPhone?: string;
  timestamp: string; // ISO 8601 string
  reason?: string; // Reason e.g. 'Size fit adjustment' or 'Product exchange'
  notes?: string;
  status: 'COMPLETED';
  amountDifferenceINR: number; // 0 for size exchange; signed difference (replacement - original) for product exchange
}

export interface LineItemExchangeLedger {
  id: string; // Deterministic: `${originalTransactionId}_${originalLineItemId}`
  originalTransactionId: string;
  originalBillNumber: string;
  originalLineItemId: string;
  productId: string;
  originalSize: string;
  originalSoldQuantity: number;
  totalExchangedQuantity: number; // Total units exchanged to date
  updatedAt: string;
}

// ==========================================
// REGISTER CLOSING & Z-REPORT INTERFACES
// ==========================================

export interface RegisterClosureRecord {
  id: string; // e.g. 'CLOSE-20261006'
  businessDate: string; // 'YYYY-MM-DD'
  closedAt: string; // ISO 8601 string
  cashierUid: string;
  cashierName: string;
  expectedCashINR: number;
  actualCountedCashINR: number;
  varianceINR: number; // actual - expected
  varianceStatus: 'BALANCED' | 'SHORT' | 'OVER';
  billsCount: number;
  totalSalesINR: number;
  cashSalesINR: number;
  upiSalesINR: number;
  cardSalesINR: number;
  notes?: string;
}

// ==========================================
// STORE PROFILE & SETTINGS INTERFACES
// ==========================================

export interface StoreProfileSettings {
  storeName: string;
  tagline?: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  receiptHeader: string;
  receiptFooter: string;
  defaultTaxRate: number; // e.g. 5 for 5% apparel GST
  enabledPaymentMethods?: {
    cash: boolean;
    upi: boolean;
    card: boolean;
  };
  returnExchangePolicy?: string;
  defaultStorefrontSort?: StorefrontSortOption;
  receiptPaperWidth?: '58mm' | '80mm' | 'custom';
  customReceiptWidthMM?: number;
  updatedAt?: string;
}

// ==========================================
// EDITABLE WEBSITE CUSTOMER & OX PAGES
// ==========================================

export interface WebsitePageContents {
  // Customer Pages
  sizeGuide: {
    title: string;
    description?: string;
    notes?: string;
  };
  shipping: {
    title: string;
    content: string;
    standardDelivery: string;
    expressDelivery: string;
    freeShippingThreshold: string;
  };
  trackOrder: {
    title: string;
    description: string;
    helpText: string;
  };
  exchangePolicy: {
    title: string;
    windowDays: string;
    rules: string[];
    notice: string;
  };
  contact: {
    title: string;
    description: string;
    supportHours: string;
    responsePromise: string;
  };
  // OX Brand Pages
  aboutUs: {
    title: string;
    quote: string;
    paragraphs: string[];
    footerTagline: string;
  };
  ourStory: {
    title: string;
    paragraphs: string[];
    missionStatement: string;
  };
  visitUs: {
    title: string;
    subheading: string;
    storeName: string;
    locationText: string;
    hours: string;
    description: string;
  };
  storeLocator: {
    title: string;
    flagshipTag: string;
    storeName: string;
    statusBadge: string;
    addressLine1: string;
    addressLine2: string;
    hours: string;
    mapQuery: string;
  };
  updatedAt?: string;
}

// ==========================================
// STOREFRONT SORTING PREFERENCES
// ==========================================

export type StorefrontSortOption = 'featured' | 'price-asc' | 'price-desc' | 'newest';

export interface StorefrontSortSettings {
  defaultSort: StorefrontSortOption;
  updatedAt?: string;
  updatedBy?: string;
}

// ==========================================
// WHOLESALER PURCHASE & INWARD RECORDS
// ==========================================

export interface WholesalerPurchaseRecord {
  id: string; // e.g. 'PO-20261007-001'
  supplierName: string;
  invoiceNumber?: string;
  productId: string;
  productName: string;
  sku?: string;
  costPricePerUnitINR: number;
  sizeQuantities: Record<string, number>;
  totalUnits: number;
  totalPurchaseAmountINR: number;
  recordedBy: string;
  recordedByUid?: string;
  timestamp: string;
  notes?: string;
}





