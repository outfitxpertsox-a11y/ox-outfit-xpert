import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, ShoppingBag, ArrowRight, Sparkles, Tag, RefreshCw, SlidersHorizontal, Search, X, AlertCircle, Share2 } from 'lucide-react';
import { Product, CurrencyConfig, ShopTheLookItem } from '../types';
import { GlobalBackButton } from './GlobalBackButton';
import { LoadedImage } from './LoadedImage';
import { isShirtProduct, isTrouserProduct } from '../utils/comboDiscount';
import { getProductVariantStock, normalizeColorName } from '../utils/cartUtils';
import { getLookUrl } from '../utils/lookUrl';
import { DEFAULT_PRODUCTS } from '../constants/catalogDefaults';

interface ShopTheLookModalProps {
  look: ShopTheLookItem | null;
  shirtProduct: Product | null;
  trouserProduct: Product | null;
  allProducts?: Product[];
  isOpen: boolean;
  onClose: () => void;
  currency: CurrencyConfig;
  onAddToCart: (product: Product, size: string, color: string) => void;
  onAddComboToCart: (shirt: Product, shirtSize: string, trouser: Product, trouserSize: string) => void;
  onOpenCart?: () => void;
  discountAmountINR?: number;
  badgeText?: string;
}

export const ShopTheLookModal: React.FC<ShopTheLookModalProps> = ({
  look,
  shirtProduct,
  trouserProduct,
  allProducts = [],
  isOpen,
  onClose,
  currency,
  onAddToCart,
  onAddComboToCart,
  onOpenCart,
  discountAmountINR = 100,
  badgeText,
}) => {
  // Authoritative catalog source (reusing loaded catalog without new Firestore queries)
  const catalogPool = useMemo(() => {
    if (Array.isArray(allProducts) && allProducts.length > 0) {
      return allProducts;
    }
    return [];
  }, [allProducts]);

  // Eligible products for Mix & Match from the verified catalog
  const eligibleShirts = useMemo(() => {
    return catalogPool.filter(isShirtProduct);
  }, [catalogPool]);

  const eligibleTrousers = useMemo(() => {
    return catalogPool.filter(isTrouserProduct);
  }, [catalogPool]);

  // Current customized shirt and trouser state
  const [customShirt, setCustomShirt] = useState<Product | null>(shirtProduct);
  const [customTrouser, setCustomTrouser] = useState<Product | null>(trouserProduct);

  const [selectedShirtSize, setSelectedShirtSize] = useState<string>('M');
  const [selectedTrouserSize, setSelectedTrouserSize] = useState<string>('32');

  const [shirtAddedFeedback, setShirtAddedFeedback] = useState(false);
  const [trouserAddedFeedback, setTrouserAddedFeedback] = useState(false);
  const [comboAddedFeedback, setComboAddedFeedback] = useState(false);
  const [linkCopiedFeedback, setLinkCopiedFeedback] = useState(false);

  // Preview display toggle: 'preview' (combined outfit) or 'curated' (original model photo)
  const [previewTab, setPreviewTab] = useState<'preview' | 'curated'>('curated');

  // Product Selection Drawer: 'shirt' | 'trouser' | null
  const [selectingType, setSelectingType] = useState<'shirt' | 'trouser' | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState<string>('ALL');

  // Filter products for the selection drawer - defined at top level to obey React Hook rules
  const itemsForPicker = selectingType === 'shirt' ? eligibleShirts : eligibleTrousers;

  const pickerCategories = useMemo(() => {
    const set = new Set<string>();
    itemsForPicker.forEach((p) => {
      if (p.category) set.add(p.category.replace(/_/g, ' '));
    });
    return ['ALL', ...Array.from(set)];
  }, [itemsForPicker]);

  const filteredPickerProducts = useMemo(() => {
    let result = itemsForPicker;
    if (pickerCategory !== 'ALL') {
      result = result.filter(
        (p) => p.category?.replace(/_/g, ' ').toUpperCase() === pickerCategory.toUpperCase()
      );
    }
    if (pickerSearch.trim()) {
      const q = pickerSearch.trim().toLowerCase();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category?.toLowerCase().includes(q) ||
          p.fabric?.toLowerCase().includes(q) ||
          p.colors?.some((c) => c.name.toLowerCase().includes(q))
      );
    }
    return result;
  }, [itemsForPicker, pickerCategory, pickerSearch]);

  // Initialize and synchronize state when look or base products change
  useEffect(() => {
    if (shirtProduct) {
      setCustomShirt(shirtProduct);
      const avail = shirtProduct.sizes || ['S', 'M', 'L', 'XL'];
      const firstInStock = avail.find((s) => getProductVariantStock(shirtProduct, s) > 0) || avail[0] || 'M';
      setSelectedShirtSize(firstInStock);
    }
    if (trouserProduct) {
      setCustomTrouser(trouserProduct);
      const avail = trouserProduct.sizes || ['30', '32', '34', '36', 'M', 'L', 'XL'];
      const firstInStock = avail.find((s) => getProductVariantStock(trouserProduct, s) > 0) || avail[0] || '32';
      setSelectedTrouserSize(firstInStock);
    }
    // Default to curated view when a fresh look opens
    setPreviewTab('curated');
    setSelectingType(null);
  }, [look?.id, shirtProduct?.id, trouserProduct?.id]);

  // Escape key handler (browser & Android back is synchronized cleanly via URL /look/:slug in App.tsx)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectingType) {
          setSelectingType(null);
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, selectingType, onClose]);

  if (!isOpen || !look) return null;

  const activeShirt = customShirt || shirtProduct;
  const activeTrouser = customTrouser || trouserProduct;

  const isCustomized = Boolean(
    (customShirt && shirtProduct && customShirt.id !== shirtProduct.id) ||
    (customTrouser && trouserProduct && customTrouser.id !== trouserProduct.id)
  );

  // Dynamic pricing based on currently selected pieces
  const shirtPrice = activeShirt ? (activeShirt.retailPriceINR || activeShirt.priceUSD || 0) : 0;
  const trouserPrice = activeTrouser ? (activeTrouser.retailPriceINR || activeTrouser.priceUSD || 0) : 0;
  const originalTotalINR = shirtPrice + trouserPrice;
  const comboDiscountINR = typeof discountAmountINR === 'number' && discountAmountINR > 0 ? discountAmountINR : 100;
  const finalComboPriceINR = Math.max(0, originalTotalINR - comboDiscountINR);

  const displayShirtPrice = Math.round(shirtPrice * currency.rate);
  const displayTrouserPrice = Math.round(trouserPrice * currency.rate);
  const displayOriginalTotal = Math.round(originalTotalINR * currency.rate);
  const displayComboDiscount = Math.round(comboDiscountINR * currency.rate);
  const displayFinalComboPrice = Math.round(finalComboPriceINR * currency.rate);

  // Stock validation for selected variants
  const shirtStockForSelectedSize = activeShirt ? getProductVariantStock(activeShirt, selectedShirtSize) : 0;
  const trouserStockForSelectedSize = activeTrouser ? getProductVariantStock(activeTrouser, selectedTrouserSize) : 0;

  const isShirtInStock = shirtStockForSelectedSize > 0;
  const isTrouserInStock = trouserStockForSelectedSize > 0;
  const isComboInStock = isShirtInStock && isTrouserInStock;

  // Handlers for cart actions
  const handleAddShirt = () => {
    if (!activeShirt || !isShirtInStock) return;
    const color = normalizeColorName(activeShirt.colors?.[0]?.name, activeShirt);
    onAddToCart(activeShirt, selectedShirtSize, color);
    setShirtAddedFeedback(true);
    setTimeout(() => setShirtAddedFeedback(false), 1800);
  };

  const handleAddTrouser = () => {
    if (!activeTrouser || !isTrouserInStock) return;
    const color = normalizeColorName(activeTrouser.colors?.[0]?.name, activeTrouser);
    onAddToCart(activeTrouser, selectedTrouserSize, color);
    setTrouserAddedFeedback(true);
    setTimeout(() => setTrouserAddedFeedback(false), 1800);
  };

  const handleAddCombo = () => {
    if (!activeShirt || !activeTrouser || !isComboInStock) return;
    onAddComboToCart(activeShirt, selectedShirtSize, activeTrouser, selectedTrouserSize);
    setComboAddedFeedback(true);
    setTimeout(() => {
      setComboAddedFeedback(false);
      if (onOpenCart) onOpenCart();
    }, 1200);
  };

  const handleResetToCurated = () => {
    if (shirtProduct) {
      setCustomShirt(shirtProduct);
      const avail = shirtProduct.sizes || ['S', 'M', 'L', 'XL'];
      const firstInStock = avail.find((s) => getProductVariantStock(shirtProduct, s) > 0) || avail[0] || 'M';
      setSelectedShirtSize(firstInStock);
    }
    if (trouserProduct) {
      setCustomTrouser(trouserProduct);
      const avail = trouserProduct.sizes || ['30', '32', '34', '36', 'M', 'L', 'XL'];
      const firstInStock = avail.find((s) => getProductVariantStock(trouserProduct, s) > 0) || avail[0] || '32';
      setSelectedTrouserSize(firstInStock);
    }
    setPreviewTab('curated');
  };

  const handleSelectProductFromPicker = (product: Product) => {
    if (selectingType === 'shirt') {
      setCustomShirt(product);
      const avail = product.sizes || ['S', 'M', 'L', 'XL'];
      const firstInStock = avail.find((s) => getProductVariantStock(product, s) > 0) || avail[0] || 'M';
      setSelectedShirtSize(firstInStock);
    } else if (selectingType === 'trouser') {
      setCustomTrouser(product);
      const avail = product.sizes || ['30', '32', '34', '36', 'M', 'L', 'XL'];
      const firstInStock = avail.find((s) => getProductVariantStock(product, s) > 0) || avail[0] || '32';
      setSelectedTrouserSize(firstInStock);
    }
    // Switch to the Combined Outfit Preview so the customer immediately sees their updated combo
    setPreviewTab('preview');
    setSelectingType(null);
    setPickerSearch('');
    setPickerCategory('ALL');
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 overflow-y-auto p-3 sm:p-6 flex items-start sm:items-center justify-center">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/80 backdrop-blur-sm -z-10"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 16 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-2xl sm:max-w-3xl bg-white text-neutral-900 rounded-2xl shadow-2xl z-10 my-4 sm:my-8 border border-neutral-200 flex flex-col overflow-hidden"
        >
          {/* Back Button & Share Link: top-left position */}
          <div className="absolute top-3.5 left-3.5 sm:top-4 sm:left-4 z-30 flex items-center gap-2">
            <GlobalBackButton
              id="btn-close-shop-look"
              onClick={onClose}
              ariaLabel="Back from look"
            />
            <button
              type="button"
              id="btn-share-shop-look"
              onClick={async () => {
                try {
                  const fullUrl = `${window.location.origin}${getLookUrl(look)}`;
                  if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(fullUrl);
                  }
                  setLinkCopiedFeedback(true);
                  setTimeout(() => setLinkCopiedFeedback(false), 1800);
                } catch (_) {}
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/70 hover:bg-black text-white border border-white/20 backdrop-blur-md text-[10px] sm:text-xs font-mono uppercase tracking-wider font-bold shadow-lg transition-all cursor-pointer"
              title="Copy shareable look link"
            >
              {linkCopiedFeedback ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3 h-3" />
                  <span>Share</span>
                </>
              )}
            </button>
          </div>

          {/* Top Preview Controls / View Toggle */}
          <div className="relative w-full bg-neutral-950 shrink-0 overflow-hidden flex flex-col items-center justify-center">
            {/* View Selector Tabs (Combined Outfit Preview vs Curated Editorial Photo) */}
            <div className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-30 flex items-center bg-black/70 backdrop-blur-md p-1 rounded-full border border-white/20 shadow-lg">
              <button
                type="button"
                onClick={() => setPreviewTab('preview')}
                className={`px-3 py-1 rounded-full text-[10px] sm:text-xs font-mono uppercase tracking-wider font-bold transition-all cursor-pointer ${
                  previewTab === 'preview'
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                Outfit Preview
              </button>
              {look.imageUrl && (
                <button
                  type="button"
                  onClick={() => setPreviewTab('curated')}
                  className={`px-3 py-1 rounded-full text-[10px] sm:text-xs font-mono uppercase tracking-wider font-bold transition-all cursor-pointer ${
                    previewTab === 'curated'
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  Curated Style
                </button>
              )}
            </div>

            {/* TAB 1: COMBINED OUTFIT PREVIEW (Stacked Real Shirt + Trouser Images) */}
            {previewTab === 'preview' ? (
              <div className="w-full bg-[#141414] py-8 px-4 flex flex-col items-center justify-center">
                <div className="w-full max-w-md flex flex-col items-center space-y-3">
                  {/* Top Garment (Shirt) Container */}
                  <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] bg-neutral-900 rounded-xl overflow-hidden border border-neutral-800 shadow-lg group">
                    <LoadedImage
                      src={activeShirt?.images?.[0]}
                      alt={activeShirt?.name || 'Selected Shirt'}
                      tone="dark"
                      wrapperClassName="relative w-full h-full overflow-hidden"
                      className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-102"
                      fallbackLabel={activeShirt?.name || 'Shirt'}
                    />
                    <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />

                    {/* Top Label */}
                    <div className="absolute top-2.5 left-2.5 z-10">
                      <span className="bg-neutral-900/90 backdrop-blur-xs text-white text-[10px] font-mono tracking-wider px-2.5 py-1 rounded-md border border-neutral-700/60 uppercase font-semibold">
                        TOP PIECE
                      </span>
                    </div>

                    {/* Change Button on Image */}
                    {look.allowItemChange !== false && (
                      <button
                        type="button"
                        onClick={() => setSelectingType('shirt')}
                        className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/90 hover:bg-white text-neutral-900 text-[10px] font-mono font-bold uppercase tracking-wider shadow-md transition-all cursor-pointer hover:scale-105 active:scale-95"
                      >
                        <RefreshCw className="w-3 h-3 text-neutral-900" />
                        <span>Change Shirt</span>
                      </button>
                    )}

                    {/* Product Name Overlay */}
                    <div className="absolute bottom-2 left-3 right-3 text-white pointer-events-none truncate">
                      <span className="text-xs sm:text-sm font-bold font-serif uppercase tracking-wide drop-shadow-sm">
                        {activeShirt?.name}
                      </span>
                    </div>
                  </div>

                  {/* Visual Combination Junction Indicator */}
                  <div className="flex items-center gap-2 py-0.5">
                    <span className="h-px w-10 sm:w-16 bg-neutral-700" />
                    <span className="px-2.5 py-0.5 rounded-full bg-neutral-800 text-neutral-300 text-[9px] font-mono uppercase tracking-widest border border-neutral-700">
                      {look.allowItemChange !== false ? 'MIX & MATCH COMBINATION' : 'CURATED ENSEMBLE'}
                    </span>
                    <span className="h-px w-10 sm:w-16 bg-neutral-700" />
                  </div>

                  {/* Bottom Garment (Trouser) Container */}
                  <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] bg-neutral-900 rounded-xl overflow-hidden border border-neutral-800 shadow-lg group">
                    <LoadedImage
                      src={activeTrouser?.images?.[0]}
                      alt={activeTrouser?.name || 'Selected Trouser'}
                      tone="dark"
                      wrapperClassName="relative w-full h-full overflow-hidden"
                      className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-102"
                      fallbackLabel={activeTrouser?.name || 'Trouser'}
                    />
                    <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />

                    {/* Bottom Label */}
                    <div className="absolute top-2.5 left-2.5 z-10">
                      <span className="bg-neutral-900/90 backdrop-blur-xs text-white text-[10px] font-mono tracking-wider px-2.5 py-1 rounded-md border border-neutral-700/60 uppercase font-semibold">
                        BOTTOM PIECE
                      </span>
                    </div>

                    {/* Change Button on Image */}
                    {look.allowItemChange !== false && (
                      <button
                        type="button"
                        onClick={() => setSelectingType('trouser')}
                        className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/90 hover:bg-white text-neutral-900 text-[10px] font-mono font-bold uppercase tracking-wider shadow-md transition-all cursor-pointer hover:scale-105 active:scale-95"
                      >
                        <RefreshCw className="w-3 h-3 text-neutral-900" />
                        <span>Change Trouser</span>
                      </button>
                    )}

                    {/* Product Name Overlay */}
                    <div className="absolute bottom-2 left-3 right-3 text-white pointer-events-none truncate">
                      <span className="text-xs sm:text-sm font-bold font-serif uppercase tracking-wide drop-shadow-sm">
                        {activeTrouser?.name}
                      </span>
                    </div>
                  </div>

                  {/* Transparent Disclosure Notice (Per Requirement 2) */}
                  <p className="text-[10px] font-mono text-neutral-400 text-center tracking-wider pt-1">
                    Authentic catalog garments paired together for your custom look
                  </p>
                </div>
              </div>
            ) : (
              /* TAB 2: CURATED LOOK EDITORIAL PHOTO */
              <div className="relative w-full min-h-[320px] sm:min-h-[420px] bg-neutral-950 shrink-0 overflow-hidden flex items-center justify-center">
                <LoadedImage
                  src={look.imageUrl}
                  alt={look.name}
                  tone="dark"
                  wrapperClassName="relative w-full min-h-[320px] sm:min-h-[420px] overflow-hidden flex items-center justify-center"
                  className="w-full h-auto max-h-[460px] sm:max-h-[580px] object-contain sm:object-cover mx-auto block"
                  fallbackLabel={look.name}
                />
                <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/95 via-black/50 to-transparent pointer-events-none" />

                {/* Floating Look Title on Hero Image */}
                <div className="absolute bottom-4 left-4 right-16 text-white pointer-events-none">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-black text-[10px] sm:text-xs font-mono font-bold tracking-wider uppercase mb-1.5 shadow-md">
                    <Sparkles className="w-3 h-3 text-black shrink-0" />
                    COMBO SAVINGS — {currency.symbol}{displayComboDiscount} OFF
                  </span>
                  <h3 className="font-serif text-lg sm:text-2xl font-bold uppercase tracking-wide drop-shadow-md text-white leading-tight">
                    {look.name}
                  </h3>
                </div>
              </div>
            )}
          </div>

          {/* Items Breakdown & Purchasing */}
          <div className="p-4 sm:p-6 md:p-7 space-y-5 sm:space-y-6 flex-1">
            {/* Header & Status Indicator */}
            <div className="border-b border-neutral-200 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-mono text-neutral-500 uppercase tracking-widest">
                  <Tag className="w-3.5 h-3.5 text-amber-600" />
                  <span>OX TWO-PIECE COMBO</span>
                  {look.allowItemChange === false ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-300 font-bold text-[10px]">
                      CURATED PAIR (FIXED COMBO)
                    </span>
                  ) : isCustomized ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px]">
                      CUSTOMIZED PAIR
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300 font-bold text-[10px]">
                      SWAPPABLE PIECES
                    </span>
                  )}
                </div>

                {/* Reset to Curated Pairing Button */}
                {look.allowItemChange !== false && isCustomized && (
                  <button
                    type="button"
                    onClick={handleResetToCurated}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono text-neutral-600 hover:text-black hover:bg-neutral-100 transition-colors cursor-pointer border border-neutral-200"
                    title="Restore the curated original pairing"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Reset to Original Look</span>
                  </button>
                )}
              </div>

              <h2 className="text-xl sm:text-2xl font-bold uppercase font-serif tracking-wide text-neutral-900 mt-1">
                {look.name}
              </h2>
              {look.description && (
                <p className="text-xs sm:text-sm text-neutral-600 font-sans mt-1 leading-relaxed">
                  {look.description}
                </p>
              )}
            </div>

            {/* Individual Pieces Breakdown with Mix & Match Triggers */}
            <div className="py-1 space-y-4">
              {/* Product 1: Shirt */}
              {activeShirt ? (
                <div className="p-3.5 sm:p-4 rounded-2xl border border-neutral-200 bg-neutral-50/90 space-y-3.5 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                      <LoadedImage
                        src={activeShirt.images?.[0]}
                        alt={activeShirt.name}
                        tone="light"
                        spinnerSize="sm"
                        wrapperClassName="relative w-16 h-20 sm:w-20 sm:h-24 rounded-xl border border-neutral-200 shrink-0 shadow-xs overflow-hidden"
                        className="w-full h-full object-cover"
                        fallbackLabel={activeShirt.name}
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-neutral-200 text-neutral-700 font-semibold tracking-wider">
                            SHIRT PIECE
                          </span>
                        </div>
                        <h4 className="text-sm sm:text-base font-bold uppercase tracking-wide text-neutral-900 leading-snug break-words">
                          {activeShirt.name}
                        </h4>
                        <p className="text-sm sm:text-base font-mono font-bold text-neutral-900">
                          {currency.symbol}{displayShirtPrice.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {/* Change Shirt Button */}
                    {look.allowItemChange !== false && (
                      <button
                        type="button"
                        id="btn-change-shirt"
                        onClick={() => setSelectingType('shirt')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 bg-white hover:bg-neutral-900 hover:text-white text-neutral-800 border border-neutral-300 hover:border-neutral-900 rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition-all cursor-pointer shrink-0 shadow-2xs active:scale-95 w-full sm:w-auto"
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                        <span>Change Shirt</span>
                      </button>
                    )}
                  </div>

                  {/* Stock Availability Message */}
                  <div className="text-xs font-mono pt-1">
                    {shirtStockForSelectedSize <= 0 ? (
                      <span className="text-red-600 font-bold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        Out of stock in size {selectedShirtSize}
                      </span>
                    ) : shirtStockForSelectedSize <= 3 ? (
                      <span className="text-amber-600 font-bold">
                        ● Only {shirtStockForSelectedSize === 1 ? '1 left' : `${shirtStockForSelectedSize} left`} in size {selectedShirtSize}!
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-semibold">
                        ● In Stock ({shirtStockForSelectedSize} available in size {selectedShirtSize})
                      </span>
                    )}
                  </div>

                  {/* Size Selector + Individual Add to Cart */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-neutral-200/80">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-mono text-neutral-500 uppercase font-bold shrink-0">
                        SIZE:
                      </span>
                      <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto scrollbar-none py-0.5">
                        {(activeShirt.sizes || ['S', 'M', 'L', 'XL']).map((sz) => {
                          const isSel = selectedShirtSize === sz;
                          const szStock = getProductVariantStock(activeShirt, sz);
                          const isOutOfStock = szStock <= 0;

                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => {
                                if (!isOutOfStock) setSelectedShirtSize(sz);
                              }}
                              disabled={isOutOfStock}
                              className={`min-w-[36px] h-[34px] px-2.5 flex items-center justify-center text-xs font-mono rounded-lg border transition-all shrink-0 ${
                                isSel
                                  ? 'bg-neutral-900 text-white border-neutral-900 font-bold shadow-xs'
                                  : isOutOfStock
                                  ? 'bg-neutral-100 text-neutral-400 border-neutral-200 cursor-not-allowed opacity-50 line-through'
                                  : 'bg-white text-neutral-800 border-neutral-300 hover:border-neutral-900 cursor-pointer'
                              }`}
                              title={isOutOfStock ? `Size ${sz} is out of stock` : `Select size ${sz}`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddShirt}
                      disabled={!isShirtInStock}
                      className={`w-full sm:w-auto px-4 py-2 rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition-colors shrink-0 text-center ${
                        !isShirtInStock
                          ? 'bg-neutral-100 text-neutral-400 border border-neutral-200 cursor-not-allowed'
                          : 'bg-white hover:bg-neutral-900 hover:text-white text-neutral-900 border border-neutral-300 hover:border-neutral-900 cursor-pointer'
                      }`}
                    >
                      {shirtAddedFeedback ? '✓ ADDED' : 'ADD SHIRT ONLY'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 text-xs text-neutral-400 font-mono">Shirt product not found</div>
              )}

              {/* Product 2: Trouser */}
              {activeTrouser ? (
                <div className="p-3.5 sm:p-4 rounded-2xl border border-neutral-200 bg-neutral-50/90 space-y-3.5 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                      <LoadedImage
                        src={activeTrouser.images?.[0]}
                        alt={activeTrouser.name}
                        tone="light"
                        spinnerSize="sm"
                        wrapperClassName="relative w-16 h-20 sm:w-20 sm:h-24 rounded-xl border border-neutral-200 shrink-0 shadow-xs overflow-hidden"
                        className="w-full h-full object-cover"
                        fallbackLabel={activeTrouser.name}
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-neutral-200 text-neutral-700 font-semibold tracking-wider">
                            TROUSER PIECE
                          </span>
                        </div>
                        <h4 className="text-sm sm:text-base font-bold uppercase tracking-wide text-neutral-900 leading-snug break-words">
                          {activeTrouser.name}
                        </h4>
                        <p className="text-sm sm:text-base font-mono font-bold text-neutral-900">
                          {currency.symbol}{displayTrouserPrice.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {/* Change Trouser Button */}
                    {look.allowItemChange !== false && (
                      <button
                        type="button"
                        id="btn-change-trouser"
                        onClick={() => setSelectingType('trouser')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 bg-white hover:bg-neutral-900 hover:text-white text-neutral-800 border border-neutral-300 hover:border-neutral-900 rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition-all cursor-pointer shrink-0 shadow-2xs active:scale-95 w-full sm:w-auto"
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                        <span>Change Trouser</span>
                      </button>
                    )}
                  </div>

                  {/* Stock Availability Message */}
                  <div className="text-xs font-mono pt-1">
                    {trouserStockForSelectedSize <= 0 ? (
                      <span className="text-red-600 font-bold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        Out of stock in size {selectedTrouserSize}
                      </span>
                    ) : trouserStockForSelectedSize <= 3 ? (
                      <span className="text-amber-600 font-bold">
                        ● Only {trouserStockForSelectedSize === 1 ? '1 left' : `${trouserStockForSelectedSize} left`} in size {selectedTrouserSize}!
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-semibold">
                        ● In Stock ({trouserStockForSelectedSize} available in size {selectedTrouserSize})
                      </span>
                    )}
                  </div>

                  {/* Size Selector + Individual Add to Cart */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-neutral-200/80">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-mono text-neutral-500 uppercase font-bold shrink-0">
                        SIZE:
                      </span>
                      <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto scrollbar-none py-0.5">
                        {(activeTrouser.sizes || ['30', '32', '34', '36', 'M', 'L', 'XL']).map((sz) => {
                          const isSel = selectedTrouserSize === sz;
                          const szStock = getProductVariantStock(activeTrouser, sz);
                          const isOutOfStock = szStock <= 0;

                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => {
                                if (!isOutOfStock) setSelectedTrouserSize(sz);
                              }}
                              disabled={isOutOfStock}
                              className={`min-w-[36px] h-[34px] px-2.5 flex items-center justify-center text-xs font-mono rounded-lg border transition-all shrink-0 ${
                                isSel
                                  ? 'bg-neutral-900 text-white border-neutral-900 font-bold shadow-xs'
                                  : isOutOfStock
                                  ? 'bg-neutral-100 text-neutral-400 border-neutral-200 cursor-not-allowed opacity-50 line-through'
                                  : 'bg-white text-neutral-800 border-neutral-300 hover:border-neutral-900 cursor-pointer'
                              }`}
                              title={isOutOfStock ? `Size ${sz} is out of stock` : `Select size ${sz}`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddTrouser}
                      disabled={!isTrouserInStock}
                      className={`w-full sm:w-auto px-4 py-2 rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition-colors shrink-0 text-center ${
                        !isTrouserInStock
                          ? 'bg-neutral-100 text-neutral-400 border border-neutral-200 cursor-not-allowed'
                          : 'bg-white hover:bg-neutral-900 hover:text-white text-neutral-900 border border-neutral-300 hover:border-neutral-900 cursor-pointer'
                      }`}
                    >
                      {trouserAddedFeedback ? '✓ ADDED' : 'ADD TROUSER ONLY'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 text-xs text-neutral-400 font-mono">Trouser product not found</div>
              )}
            </div>

            {/* Bottom Combo Action Bar with Dynamic Pricing */}
            <div className="pt-4 border-t border-neutral-200 space-y-3">
              {/* Dynamic Price Breakdown */}
              <div className="bg-neutral-950 text-white p-4 rounded-xl space-y-2">
                <div className="flex items-center justify-between text-xs text-neutral-400">
                  <span>
                    Selected Pieces ({(activeShirt?.name || 'Shirt').slice(0, 15)}... + {(activeTrouser?.name || 'Trouser').slice(0, 15)}...):
                  </span>
                  <span className="line-through">{currency.symbol}{displayOriginalTotal.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-emerald-400 font-medium">
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Exclusive Look Combo Discount:
                  </span>
                  <span>- {currency.symbol}{displayComboDiscount.toLocaleString()} (₹{comboDiscountINR} OFF)</span>
                </div>
                <div className="pt-2 border-t border-neutral-800 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-mono uppercase text-neutral-400 block">FINAL COMBO PRICE</span>
                    <span className="text-xl sm:text-2xl font-bold font-serif text-white">
                      {currency.symbol}{displayFinalComboPrice.toLocaleString()}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-800 px-2.5 py-1 rounded font-bold">
                    YOU SAVE {currency.symbol}{displayComboDiscount}
                  </span>
                </div>
              </div>

              {/* Add Combo Button */}
              <button
                type="button"
                id="btn-add-combo-to-cart"
                onClick={handleAddCombo}
                disabled={!activeShirt || !activeTrouser || !isComboInStock || comboAddedFeedback}
                className={`w-full py-3.5 px-5 rounded-xl font-mono text-xs uppercase tracking-widest font-bold flex items-center justify-center gap-2 transition-all shadow-xl ${
                  !isComboInStock
                    ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed'
                    : comboAddedFeedback
                    ? 'bg-emerald-600 text-white cursor-pointer'
                    : 'bg-black hover:bg-neutral-800 text-white cursor-pointer'
                }`}
              >
                {!isComboInStock ? (
                  <span>SELECTED SIZE OUT OF STOCK — PLEASE CHOOSE ANOTHER SIZE</span>
                ) : comboAddedFeedback ? (
                  <>
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>COMBO ADDED TO CART ({currency.symbol}{displayComboDiscount} SAVED)!</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" />
                    <span>ADD COMBO TO CART (SAVE {currency.symbol}{displayComboDiscount})</span>
                    <ArrowRight className="w-4 h-4 ml-1" />
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>

        {/* PRODUCT SELECTION DRAWER / MODAL */}
        <AnimatePresence>
          {selectingType && look.allowItemChange !== false && (
            <div className="fixed inset-0 z-60 overflow-y-auto p-3 sm:p-6 flex items-center justify-center">
              {/* Darker backdrop for selector */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectingType(null)}
                className="fixed inset-0 bg-black/85 backdrop-blur-md -z-10"
              />

              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="relative w-full max-w-2xl sm:max-w-3xl max-h-[90vh] bg-white text-neutral-900 rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-neutral-200"
              >
                {/* Drawer Header */}
                <div className="p-4 sm:p-5 border-b border-neutral-200 flex items-center justify-between gap-3 bg-neutral-50/80">
                  <div className="flex items-center gap-3">
                    <GlobalBackButton
                      id="btn-close-picker"
                      onClick={() => setSelectingType(null)}
                      ariaLabel="Back to combo"
                    />
                    <div>
                      <h3 className="text-base sm:text-lg font-serif font-bold uppercase tracking-wider text-neutral-900">
                        {selectingType === 'shirt' ? 'SELECT A SHIRT' : 'SELECT A TROUSER'}
                      </h3>
                      <p className="text-xs text-neutral-500 font-mono">
                        {filteredPickerProducts.length} eligible {selectingType === 'shirt' ? 'shirts' : 'trousers'} available from catalog
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectingType(null)}
                    className="p-2 text-neutral-400 hover:text-neutral-900 transition-colors rounded-full hover:bg-neutral-100 cursor-pointer"
                    aria-label="Close picker"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Filter and Search Bar */}
                <div className="p-3 sm:p-4 border-b border-neutral-200 space-y-3 bg-white">
                  {/* Search Input */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder={`Search ${selectingType === 'shirt' ? 'shirts' : 'trousers'} by name, fabric, or color...`}
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      className="w-full pl-9 pr-8 py-2 text-xs font-mono bg-neutral-50 border border-neutral-300 rounded-lg focus:outline-none focus:border-black"
                    />
                    {pickerSearch && (
                      <button
                        type="button"
                        onClick={() => setPickerSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Category Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
                    {pickerCategories.map((cat) => {
                      const isSel = pickerCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPickerCategory(cat)}
                          className={`px-3 py-1 rounded-full text-[10px] font-mono uppercase tracking-wider font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                            isSel
                              ? 'bg-neutral-900 text-white'
                              : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Product Selection List Grid */}
                <div className="p-3 sm:p-5 overflow-y-auto flex-1 grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4 max-h-[60vh]">
                  {filteredPickerProducts.length > 0 ? (
                    filteredPickerProducts.map((p) => {
                      const isCurrentlySelected =
                        selectingType === 'shirt'
                          ? activeShirt?.id === p.id
                          : activeTrouser?.id === p.id;

                      const pPrice = p.retailPriceINR || p.priceUSD || 0;
                      const dispPrice = Math.round(pPrice * currency.rate);

                      return (
                        <div
                          key={p.id}
                          onClick={() => handleSelectProductFromPicker(p)}
                          className={`group relative rounded-xl border p-2.5 sm:p-3 flex flex-col justify-between transition-all cursor-pointer min-w-0 ${
                            isCurrentlySelected
                              ? 'border-neutral-900 bg-neutral-50/90 ring-2 ring-black/10 shadow-md'
                              : 'border-neutral-200 hover:border-neutral-400 hover:shadow-md bg-white'
                          }`}
                        >
                          {/* Image */}
                          <div className="relative aspect-[3/4] w-full rounded-lg overflow-hidden bg-neutral-100 mb-2 shrink-0">
                            <LoadedImage
                              src={p.images?.[0]}
                              alt={p.name}
                              tone="light"
                              spinnerSize="sm"
                              wrapperClassName="relative w-full h-full overflow-hidden"
                              className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
                              fallbackLabel={p.name}
                            />
                            {isCurrentlySelected && (
                              <div className="absolute top-2 left-2 z-10 bg-black text-white text-[9px] font-mono uppercase px-2 py-0.5 rounded shadow-sm font-bold flex items-center gap-1">
                                <Check className="w-2.5 h-2.5" />
                                SELECTED
                              </div>
                            )}
                          </div>

                          {/* Info */}
                          <div className="space-y-1 min-w-0 w-full">
                            <span className="text-[9px] font-mono uppercase text-neutral-400 tracking-wider block truncate">
                              {p.category?.replace(/_/g, ' ')}
                            </span>
                            <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wide text-neutral-900 font-serif leading-snug line-clamp-2 break-words">
                              {p.name}
                            </h4>
                            <p className="text-xs sm:text-sm font-mono font-bold text-neutral-900">
                              {currency.symbol}{dispPrice.toLocaleString()}
                            </p>

                            {/* Available Sizes List */}
                            <div className="pt-1 flex items-center gap-1 flex-wrap">
                              {(p.sizes || []).slice(0, 4).map((sz) => {
                                const stock = getProductVariantStock(p, sz);
                                return (
                                  <span
                                    key={sz}
                                    className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                                      stock > 0
                                        ? 'bg-neutral-50 text-neutral-700 border-neutral-200'
                                        : 'bg-neutral-100 text-neutral-300 border-neutral-100 line-through'
                                    }`}
                                  >
                                    {sz}
                                  </span>
                                );
                              })}
                            </div>
                          </div>

                          {/* Action Button */}
                          <button
                            type="button"
                            className={`mt-2.5 w-full py-1.5 rounded-lg text-[10px] font-mono uppercase tracking-wider font-bold transition-colors ${
                              isCurrentlySelected
                                ? 'bg-neutral-900 text-white'
                                : 'bg-neutral-100 group-hover:bg-neutral-900 group-hover:text-white text-neutral-800'
                            }`}
                          >
                            {isCurrentlySelected ? 'Selected' : 'Select Piece'}
                          </button>
                        </div>
                      );
                    })
                  ) : (
                    <div className="col-span-full py-12 text-center space-y-2">
                      <p className="text-xs font-mono text-neutral-500 uppercase">
                        No {selectingType === 'shirt' ? 'shirts' : 'trousers'} match &ldquo;{pickerSearch}&rdquo;
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setPickerSearch('');
                          setPickerCategory('ALL');
                        }}
                        className="text-xs font-mono font-bold text-black underline uppercase"
                      >
                        Clear Filters
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </AnimatePresence>
  );
};
