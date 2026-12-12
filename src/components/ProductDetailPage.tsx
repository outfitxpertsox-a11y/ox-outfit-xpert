import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Bookmark,
  ShoppingCart,
  Check,
  ChevronLeft,
  ChevronRight,
  Ruler,
  Share2,
  Minus,
  Plus,
  ShieldCheck,
  Truck,
  RotateCcw,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { Product, CurrencyConfig, CartItem, Category } from '../types';
import { SizeGuideModal } from './SizeGuideModal';
import { GlobalBackButton } from './GlobalBackButton';
import { getProductVariantStock, normalizeColorName } from '../utils/cartUtils';
import { getProductUrl } from '../utils/productUrl';
import { ProductCard } from './ProductCard';
import { LoadedImage } from './LoadedImage';

interface ProductDetailPageProps {
  product: Product | null;
  currency: CurrencyConfig;
  isWishlisted: boolean;
  onToggleWishlist: (product: Product) => void;
  onAddToCart: (product: Product, size: string, color: string, quantity?: number) => void;
  cartItems?: CartItem[];
  cartCount?: number;
  onOpenCart?: () => void;
  onOpenSearch?: () => void;
  onBack: () => void;
  onSelectCategory?: (category: Category) => void;
  onSelectProduct: (product: Product) => void;
  allProducts?: Product[];
  notFound?: boolean;
  isLoading?: boolean;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  currency,
  isWishlisted,
  onToggleWishlist,
  onAddToCart,
  cartItems = [],
  cartCount = 0,
  onOpenCart,
  onOpenSearch,
  onBack,
  onSelectCategory,
  onSelectProduct,
  allProducts = [],
  notFound = false,
  isLoading = false,
}) => {
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState<string>('M');
  const [selectedColor, setSelectedColor] = useState('Default');
  const [selectedQuantity, setSelectedQuantity] = useState<number>(1);
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);
  const [addedSuccess, setAddedSuccess] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [shareToast, setShareToast] = useState(false);

  // Safe image list
  const productImages = useMemo(() => {
    if (!product || !Array.isArray(product.images) || product.images.length === 0) {
      return ['/logo.jpg'];
    }
    return product.images;
  }, [product]);

  // Available sizes
  const availableSizes = useMemo(() => {
    if (!product || !Array.isArray(product.sizes) || product.sizes.length === 0) {
      return ['S', 'M', 'L', 'XL'];
    }
    return product.sizes;
  }, [product]);

  // Reset state when product changes
  useEffect(() => {
    if (product) {
      setSelectedImgIdx(0);
      setSelectedQuantity(1);

      // Auto-select first in-stock size
      const sizesList = product.sizes && product.sizes.length > 0 ? product.sizes : ['S', 'M', 'L', 'XL'];
      const firstInStockSize = sizesList.find((sz) => getProductVariantStock(product, sz) > 0) || sizesList[0] || 'M';
      setSelectedSize(firstInStockSize);

      const colorName = normalizeColorName(product.colors?.[0]?.name, product);
      setSelectedColor(colorName);

      // Scroll to top
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

      // Update page title & client-side SEO metadata for in-app navigation
      const pageTitle = `${product.name} | OX - Outfit Xpert`;
      document.title = pageTitle;

      const cleanDesc = (product.description || '')
        .replace(/Premium atelier product\./gi, 'Premium OX product.')
        .replace(/Premium atelier product/gi, 'Premium OX product')
        .replace(/\s+/g, ' ')
        .trim() || `${product.name} by OX - Outfit Xpert.`;

      const origin =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'outfitxpert.com' ||
          window.location.hostname === 'www.outfitxpert.com' ||
          window.location.hostname === 'localhost' ||
          window.location.hostname === '127.0.0.1')
          ? 'https://www.outfitxpert.com'
          : typeof window !== 'undefined'
          ? window.location.origin
          : 'https://www.outfitxpert.com';

      const canonicalUrl = `${origin}${getProductUrl(product)}`;
      const primaryImg = Array.isArray(product.images)
        ? product.images.find((img) => typeof img === 'string' && img.trim().length > 0)?.trim() || ''
        : '';

      let absoluteImageUrl = '';
      if (primaryImg.startsWith('data:image/')) {
        const mimeMatch = primaryImg.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,/i);
        const rawExt = mimeMatch ? mimeMatch[1].toLowerCase() : 'jpeg';
        const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
        absoluteImageUrl = `${origin}/api/product-image/${encodeURIComponent(product.id)}.${ext}`;
      } else if (/^https?:\/\//i.test(primaryImg)) {
        absoluteImageUrl = primaryImg.replace(/^http:\/\//i, 'https://');
      } else if (primaryImg.startsWith('/') && !/favicon|apple-touch-icon/i.test(primaryImg)) {
        absoluteImageUrl = `${origin}${primaryImg}`;
      }

      const setMeta = (selector: string, attrName: 'name' | 'property', attrVal: string, content: string) => {
        if (!content) return;
        let el = document.head.querySelector(selector) as HTMLMetaElement | null;
        if (!el) {
          el = document.createElement('meta');
          el.setAttribute(attrName, attrVal);
          document.head.appendChild(el);
        }
        el.setAttribute('content', content);
      };

      setMeta('meta[name="description"]', 'name', 'description', cleanDesc);
      setMeta('meta[property="og:type"]', 'property', 'og:type', 'product');
      setMeta('meta[property="og:title"]', 'property', 'og:title', pageTitle);
      setMeta('meta[property="og:description"]', 'property', 'og:description', cleanDesc);
      setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
      setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', pageTitle);
      setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', cleanDesc);

      if (absoluteImageUrl) {
        setMeta('meta[property="og:image"]', 'property', 'og:image', absoluteImageUrl);
        setMeta('meta[property="og:image:secure_url"]', 'property', 'og:image:secure_url', absoluteImageUrl);
        setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', absoluteImageUrl);
      }

      let canonicalLink = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!canonicalLink) {
        canonicalLink = document.createElement('link');
        canonicalLink.setAttribute('rel', 'canonical');
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.setAttribute('href', canonicalUrl);
    }
  }, [product?.id]);

  // Clean description
  const productDescription = (product?.description || '')
    .replace(/Premium atelier product\./gi, 'Premium OX product.')
    .replace(/Premium atelier product/gi, 'Premium OX product')
    .trim() || 'Premium OX product designed for modern silhouettes with exceptional comfort.';

  // Stock calculations
  const currentSizeStockCount = product ? getProductVariantStock(product, selectedSize) : 0;
  const isCurrentSizeOutOfStock = currentSizeStockCount <= 0;

  // Real-time tracking of units of this size already in cart
  const cartQtyForSelectedSize = useMemo(() => {
    if (!product || !cartItems) return 0;
    return cartItems
      .filter((i) => i.product.id === product.id && i.selectedSize === selectedSize)
      .reduce((sum, i) => sum + i.quantity, 0);
  }, [cartItems, product?.id, selectedSize]);

  const remainingStockForSize = Math.max(0, currentSizeStockCount - cartQtyForSelectedSize);
  const isMaxCartLimitReached =
    !isCurrentSizeOutOfStock &&
    currentSizeStockCount > 0 &&
    remainingStockForSize <= 0;

  // Ensure selectedQuantity does not exceed remaining stock
  useEffect(() => {
    if (remainingStockForSize > 0 && selectedQuantity > remainingStockForSize) {
      setSelectedQuantity(remainingStockForSize);
    }
  }, [remainingStockForSize, selectedQuantity]);

  const displayPrice = product
    ? Math.round((product.retailPriceINR || product.priceUSD) * currency.rate)
    : 0;

  // Related products from same category
  const relatedProducts = useMemo(() => {
    if (!product || !Array.isArray(allProducts)) return [];
    return allProducts
      .filter((p) => p && p.id !== product.id && p.category === product.category)
      .slice(0, 4);
  }, [product, allProducts]);

  // Add to cart handler
  const handleAdd = () => {
    if (!product || isCurrentSizeOutOfStock || isMaxCartLimitReached || isAdding) return;
    setIsAdding(true);
    const qtyToAdd = Math.min(selectedQuantity, Math.max(1, remainingStockForSize));
    onAddToCart(product, selectedSize, selectedColor, qtyToAdd);
    setAddedSuccess(true);
    setTimeout(() => {
      setAddedSuccess(false);
      setIsAdding(false);
    }, 1200);
  };

  // Image navigation
  const handlePrevImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedImgIdx((prev) => (prev > 0 ? prev - 1 : productImages.length - 1));
  };

  const handleNextImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedImgIdx((prev) => (prev < productImages.length - 1 ? prev + 1 : 0));
  };

  // Share handler
  const handleShare = async () => {
    if (!product) return;
    const shareUrl = typeof window !== 'undefined'
      ? `${window.location.origin}${getProductUrl(product)}`
      : '';

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${product.name} | OX Outfit Xpert`,
          text: `Check out ${product.name} at OX — Outfit Xpert`,
          url: shareUrl,
        });
        return;
      } catch (_) {}
    }

    // Fallback: Clipboard
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareToast(true);
      setTimeout(() => setShareToast(false), 2500);
    } catch (_) {
      // Prompt fallback
      window.prompt('Copy this product link:', shareUrl);
    }
  };

  // Loading Skeleton State (shown while fetching product from Firestore or resolving shared link)
  if (!product && (isLoading || !notFound)) {
    return (
      <div className="min-h-screen bg-[#faf8f5] text-neutral-900 flex flex-col font-sans" aria-busy="true" aria-live="polite">
        <header className="sticky top-0 z-20 bg-[#faf8f5]/90 backdrop-blur-md px-4 sm:px-8 py-3.5 border-b border-neutral-200/60 flex items-center justify-between">
          <GlobalBackButton onClick={onBack} ariaLabel="Back to catalog" />
          <button
            type="button"
            onClick={onBack}
            className="text-xl sm:text-2xl font-light tracking-[0.3em] uppercase font-serif text-neutral-900 cursor-pointer"
          >
            OX
          </button>
          <div className="w-10" />
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* Image Gallery Skeleton */}
            <div className="lg:col-span-7 space-y-3">
              <div className="aspect-[3/4] w-full bg-neutral-200/70 rounded-lg animate-pulse flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 text-neutral-500 animate-spin" />
                <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-neutral-500">
                  Loading Product...
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2.5">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="aspect-[3/4] bg-neutral-200/60 rounded animate-pulse" />
                ))}
              </div>
            </div>

            {/* Product Details Skeleton */}
            <div className="lg:col-span-5 space-y-6 pt-2">
              <div className="space-y-3">
                <div className="h-3 w-24 bg-neutral-200/80 rounded animate-pulse" />
                <div className="h-7 w-4/5 bg-neutral-200/80 rounded animate-pulse" />
                <div className="h-6 w-28 bg-neutral-200/80 rounded animate-pulse" />
              </div>

              <div className="space-y-2.5 pt-2 border-t border-neutral-200/70">
                <div className="h-3 w-20 bg-neutral-200/80 rounded animate-pulse" />
                <div className="grid grid-cols-4 gap-2">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="h-11 bg-neutral-200/70 rounded animate-pulse" />
                  ))}
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <div className="h-12 w-full bg-neutral-300/70 rounded-md animate-pulse" />
                <div className="h-3 w-full bg-neutral-200/70 rounded animate-pulse" />
                <div className="h-3 w-5/6 bg-neutral-200/70 rounded animate-pulse" />
                <div className="h-3 w-2/3 bg-neutral-200/70 rounded animate-pulse" />
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Confirmed Not Found State (only shown after live lookup confirms product does not exist)
  if (notFound || !product) {
    return (
      <div className="min-h-screen bg-[#faf8f5] text-neutral-900 flex flex-col font-sans">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-[#faf8f5]/90 backdrop-blur-md px-4 sm:px-8 py-4 border-b border-neutral-200/60 flex items-center justify-between">
          <GlobalBackButton onClick={onBack} ariaLabel="Back to catalog" />
          <button
            type="button"
            onClick={onBack}
            className="text-xl sm:text-2xl font-light tracking-[0.3em] uppercase font-serif text-neutral-900 cursor-pointer"
          >
            OX
          </button>
          <div className="w-10" />
        </header>

        <main className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto">
          <div className="w-16 h-16 rounded-full bg-neutral-200/80 flex items-center justify-center mb-5 text-neutral-400">
            <Search className="w-8 h-8 stroke-[1.5]" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-wider uppercase text-neutral-900 mb-2 font-serif">
            PRODUCT NOT FOUND
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 mb-8 leading-relaxed">
            The garment you are looking for is no longer available, out of catalog, or the shared link may be incorrect.
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full">
            <button
              onClick={onBack}
              className="w-full py-3.5 bg-black hover:bg-neutral-800 text-white font-mono text-xs font-bold uppercase tracking-widest rounded-md transition-colors cursor-pointer"
            >
              BROWSE ALL COLLECTIONS
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf8f5] text-neutral-900 flex flex-col font-sans">
      {/* Top Navigation Bar with GlobalBackButton */}
      <header className="sticky top-0 z-30 bg-[#faf8f5]/90 backdrop-blur-md px-4 sm:px-8 py-3.5 border-b border-neutral-200/60 flex items-center justify-between shadow-2xs">
        <div className="flex items-center space-x-3 sm:space-x-5">
          <GlobalBackButton
            id="btn-product-detail-back"
            onClick={onBack}
            ariaLabel="Back to catalog"
          />

          {onOpenSearch && (
            <button
              id="btn-product-open-search"
              onClick={onOpenSearch}
              className="p-1.5 text-neutral-800 hover:text-black transition-colors cursor-pointer"
              aria-label="Search Catalog"
              title="Search Catalog"
            >
              <Search className="w-5 h-5 stroke-[1.75]" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onBack}
          className="text-xl sm:text-2xl font-light tracking-[0.3em] uppercase font-serif text-neutral-900 hover:text-black transition-colors cursor-pointer focus:outline-none"
          aria-label="OX Homepage"
        >
          OX
        </button>

        <div className="flex items-center space-x-2 sm:space-x-3 text-neutral-800">
          <button
            onClick={handleShare}
            className="p-1.5 hover:text-black transition-colors cursor-pointer relative"
            aria-label="Share product"
            title="Share Product Link"
          >
            <Share2 className="w-5 h-5 stroke-[1.75]" />
            {shareToast && (
              <span className="absolute top-full right-0 mt-2 bg-neutral-900 text-white text-[10px] font-mono px-2 py-1 rounded shadow-lg whitespace-nowrap z-50">
                Link copied!
              </span>
            )}
          </button>

          <button
            onClick={() => onToggleWishlist(product)}
            className="p-1.5 hover:text-black transition-colors cursor-pointer"
            aria-label="Wishlist"
            title={isWishlisted ? 'Saved in Wishlist' : 'Save to Wishlist'}
          >
            <Bookmark
              className={`w-5 h-5 stroke-[1.75] ${isWishlisted ? 'fill-black text-black' : ''}`}
            />
          </button>

          {onOpenCart && (
            <button
              onClick={onOpenCart}
              className="p-1.5 hover:text-black transition-colors relative cursor-pointer"
              aria-label={`Cart (${cartCount} items)`}
              title={`View Cart (${cartCount} items)`}
            >
              <ShoppingCart className="w-5 h-5 stroke-[1.75]" />
              {cartCount > 0 && (
                <span
                  id="detail-cart-badge"
                  className="absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 text-[10px] font-mono font-bold rounded-full bg-black text-white flex items-center justify-center shadow-md"
                >
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Main Product Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-10">
        {/* Breadcrumb Navigation */}
        <nav className="mb-6 flex items-center space-x-2 text-[11px] font-mono text-neutral-400 uppercase tracking-wider">
          <button onClick={onBack} className="hover:text-neutral-900 transition-colors">
            HOME
          </button>
          <span>/</span>
          {product.category && (
            <>
              <button
                onClick={() => onSelectCategory && onSelectCategory(product.category as Category)}
                className="hover:text-neutral-900 transition-colors"
              >
                {product.category.replace(/_/g, ' ')}
              </button>
              <span>/</span>
            </>
          )}
          <span className="text-neutral-700 font-bold truncate max-w-[200px] sm:max-w-xs">
            {product.name}
          </span>
        </nav>

        {/* 2-Column Product Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-start">
          {/* Left Column: Image Showcase (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            {/* Primary Image Viewer */}
            <div className="relative w-full aspect-[3/4] max-h-[620px] bg-neutral-100 rounded-xl sm:rounded-2xl overflow-hidden shadow-sm flex items-center justify-center group border border-neutral-200/80">
              <LoadedImage
                src={productImages[selectedImgIdx] || productImages[0]}
                alt={product.name}
                tone="light"
                wrapperClassName="w-full h-full relative overflow-hidden"
                className="w-full h-full object-cover object-center"
                fallbackLabel={product.name}
              />

              {/* Badges */}
              <div className="absolute top-4 left-4 flex flex-col gap-1.5 z-10">
                {product.isBestSeller && (
                  <span className="bg-amber-400 text-black text-[10px] font-mono font-bold tracking-widest px-2.5 py-1 uppercase shadow-sm rounded-sm">
                    BEST SELLER
                  </span>
                )}
                {product.isNewArrival && !product.isBestSeller && (
                  <span className="bg-neutral-900 text-white text-[10px] font-mono tracking-widest px-2.5 py-1 uppercase shadow-sm rounded-sm">
                    NEW ARRIVAL
                  </span>
                )}
                {product.isLimitedDrop && (
                  <span className="bg-neutral-900 text-white text-[10px] font-mono tracking-widest px-2.5 py-1 uppercase shadow-sm rounded-sm">
                    LIMITED DROP
                  </span>
                )}
              </div>

              {/* Prev / Next Arrows */}
              {productImages.length > 1 && (
                <>
                  <button
                    onClick={handlePrevImage}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-white/90 hover:bg-white text-neutral-800 shadow-md backdrop-blur-sm transition-all opacity-90 hover:opacity-100 cursor-pointer"
                    aria-label="Previous Photo"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={handleNextImage}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-white/90 hover:bg-white text-neutral-800 shadow-md backdrop-blur-sm transition-all opacity-90 hover:opacity-100 cursor-pointer"
                    aria-label="Next Photo"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <div className="absolute bottom-3.5 right-3.5 bg-black/75 text-white font-mono text-[10px] px-3 py-1 rounded-full backdrop-blur-sm">
                    {selectedImgIdx + 1} / {productImages.length}
                  </div>
                </>
              )}
            </div>

            {/* Thumbnail Strip */}
            {productImages.length > 1 && (
              <div className="flex items-center space-x-3 overflow-x-auto py-1 scrollbar-none">
                {productImages.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setSelectedImgIdx(idx)}
                    className={`relative w-16 h-20 sm:w-20 sm:h-24 rounded-lg overflow-hidden flex-shrink-0 border-2 transition-all cursor-pointer ${
                      selectedImgIdx === idx
                        ? 'border-neutral-900 scale-102 shadow-md'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <LoadedImage
                      src={img}
                      alt={`Thumbnail ${idx + 1}`}
                      tone="light"
                      spinnerSize="sm"
                      wrapperClassName="w-full h-full relative overflow-hidden"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Garment Information & Commerce (5 Cols) */}
          <div className="lg:col-span-5 space-y-6 lg:pl-2">
            {/* Title & Tag */}
            <div className="space-y-1.5 text-left border-b border-neutral-200/80 pb-5">
              <span className="text-[10px] sm:text-[11px] text-neutral-400 uppercase tracking-[0.2em] font-mono block">
                {product.category?.replace(/_/g, ' ') || 'OX COLLECTION'}
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-wider uppercase text-neutral-900 font-serif">
                {product.name}
              </h1>
              <p className="text-[10px] sm:text-xs text-neutral-500 uppercase tracking-[0.14em] font-mono">
                {product.subtitle || 'PREMIUM OX MENSWEAR'}
              </p>

              {/* Price */}
              <div className="pt-3 flex items-baseline space-x-3">
                <span className="text-xl sm:text-2xl font-bold text-neutral-900">
                  {currency.symbol}{displayPrice.toLocaleString()}
                </span>
                <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded">
                  All Taxes Included
                </span>
              </div>
            </div>

            {/* Available Sizes Row with Real-Time Stock Feedback */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold tracking-widest uppercase text-neutral-800">
                  SELECT SIZE:
                </span>
                <span className="text-[11px] font-mono">
                  {isCurrentSizeOutOfStock ? (
                    <span className="text-red-600 font-bold">● Out of stock in size {selectedSize}</span>
                  ) : isMaxCartLimitReached ? (
                    <span className="text-amber-700 font-bold">
                      {currentSizeStockCount <= 3
                        ? `● Only ${currentSizeStockCount} left (All in bag)`
                        : `● Max quantity in bag (${cartQtyForSelectedSize} added)`}
                    </span>
                  ) : remainingStockForSize <= 3 ? (
                    <span className="text-amber-600 font-bold">
                      ● {remainingStockForSize === 1 ? 'Only 1 left' : `Only ${remainingStockForSize} left`}
                      {cartQtyForSelectedSize > 0 ? ` (${cartQtyForSelectedSize} in bag)` : ''}
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-bold">
                      ● In Stock
                      {cartQtyForSelectedSize > 0 ? ` (${cartQtyForSelectedSize} in bag)` : ''}
                    </span>
                  )}
                </span>
              </div>

              {/* Size Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 text-sm font-mono tracking-wider py-1">
                {availableSizes.map((size) => {
                  const isSelected = selectedSize === size;
                  const stockForSize = getProductVariantStock(product, size);
                  const isOOS = stockForSize <= 0;
                  const sizeInCartQty = cartItems
                    .filter((i) => i.product.id === product?.id && i.selectedSize === size)
                    .reduce((sum, i) => sum + i.quantity, 0);
                  const remainingForSize = Math.max(0, stockForSize - sizeInCartQty);
                  const isSizeLimitInCart = !isOOS && stockForSize > 0 && remainingForSize === 0;

                  return (
                    <button
                      key={size}
                      onClick={() => {
                        setSelectedSize(size);
                        setSelectedQuantity(1);
                      }}
                      className={`relative min-w-[54px] px-3.5 py-2.5 rounded-lg font-mono text-xs font-bold transition-all border flex flex-col items-center justify-center cursor-pointer ${
                        isSelected
                          ? isOOS
                            ? 'bg-neutral-900 text-white border-neutral-900 ring-2 ring-red-500/50 shadow-md scale-102'
                            : isSizeLimitInCart
                            ? 'bg-neutral-900 text-white border-neutral-900 ring-2 ring-amber-500/50 shadow-md scale-102'
                            : 'bg-neutral-900 text-white border-neutral-900 shadow-md scale-102'
                          : isOOS
                          ? 'bg-neutral-100/80 text-neutral-400 border-neutral-200 hover:border-neutral-400 opacity-60'
                          : isSizeLimitInCart
                          ? 'bg-amber-50/70 text-neutral-800 border-amber-300/80 hover:border-amber-400'
                          : 'bg-white text-neutral-800 border-neutral-300 hover:border-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <span className={isOOS ? 'line-through' : ''}>{size}</span>
                      {isOOS ? (
                        <span className="text-[8px] font-mono text-red-500 font-bold mt-0.5 tracking-tighter uppercase">
                          SOLD OUT
                        </span>
                      ) : isSizeLimitInCart ? (
                        <span className="text-[8px] font-mono text-amber-600 font-bold mt-0.5 tracking-tighter">
                          In Bag
                        </span>
                      ) : remainingForSize <= 3 ? (
                        <span className="text-[8px] font-mono text-amber-600 font-bold mt-0.5 tracking-tighter">
                          {remainingForSize} left
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Stock Warning Messages */}
              {isCurrentSizeOutOfStock && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 font-mono text-xs flex items-center space-x-2">
                  <span className="text-sm">⚠️</span>
                  <span>
                    <strong>Size {selectedSize} is currently out of stock.</strong> Please select another size above or reach out to our concierge.
                  </span>
                </div>
              )}

              {isMaxCartLimitReached && (
                <div className="p-3 bg-amber-50 border border-amber-300/80 rounded-xl text-amber-900 font-mono text-xs flex items-center space-x-2">
                  <span className="text-sm">⚠️</span>
                  <span>
                    <strong>Maximum available stock for size {selectedSize} has already been added to your shopping bag.</strong>
                  </span>
                </div>
              )}

              {/* Size Guide Link */}
              <button
                type="button"
                onClick={() => setIsSizeGuideOpen(true)}
                className="inline-flex items-center space-x-1.5 text-xs text-neutral-600 hover:text-black font-mono font-medium underline hover:no-underline transition-colors py-1 cursor-pointer group"
              >
                <Ruler className="w-3.5 h-3.5 text-neutral-500 group-hover:text-black transition-colors" />
                <span>Size & measurement guide</span>
              </button>
            </div>

            {/* Quantity Selector & Add to Bag Row */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-3">
                {/* Quantity Stepper */}
                <div className="flex items-center border border-neutral-300 rounded-md bg-white px-2 py-2">
                  <button
                    type="button"
                    onClick={() => setSelectedQuantity((q) => Math.max(1, q - 1))}
                    disabled={selectedQuantity <= 1 || isCurrentSizeOutOfStock || isMaxCartLimitReached}
                    className="p-1 text-neutral-600 hover:text-black disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-xs font-bold text-neutral-900 px-3.5 min-w-[28px] text-center">
                    {selectedQuantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedQuantity((q) => Math.min(remainingStockForSize, q + 1))}
                    disabled={
                      isCurrentSizeOutOfStock ||
                      isMaxCartLimitReached ||
                      selectedQuantity >= remainingStockForSize
                    }
                    className="p-1 text-neutral-600 hover:text-black disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Add to Bag Button */}
                <button
                  id="btn-detail-add-to-cart"
                  onClick={handleAdd}
                  disabled={isCurrentSizeOutOfStock || isMaxCartLimitReached || isAdding}
                  className={`flex-1 py-4 px-6 rounded-md font-mono text-xs font-bold tracking-widest uppercase transition-all shadow-md flex items-center justify-center space-x-2 ${
                    isCurrentSizeOutOfStock
                      ? 'bg-neutral-200 text-neutral-400 border border-neutral-300 cursor-not-allowed shadow-none'
                      : isMaxCartLimitReached
                      ? 'bg-amber-100 text-amber-900 border border-amber-300/80 cursor-not-allowed shadow-none font-bold'
                      : addedSuccess
                      ? 'bg-emerald-700 text-white cursor-pointer'
                      : isAdding
                      ? 'bg-neutral-800 text-neutral-300 cursor-wait'
                      : 'bg-black text-white hover:bg-neutral-800 active:scale-[0.99] cursor-pointer'
                  }`}
                >
                  {isCurrentSizeOutOfStock ? (
                    <span>OUT OF STOCK • SIZE {selectedSize}</span>
                  ) : isMaxCartLimitReached ? (
                    <span>MAX LIMIT IN BAG ({currentSizeStockCount} TOTAL)</span>
                  ) : addedSuccess ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2]" />
                      <span>ADDED TO BAG</span>
                    </>
                  ) : (
                    <>
                      <ShoppingCart className="w-4 h-4" />
                      <span>ADD {selectedQuantity > 1 ? `(${selectedQuantity}) ` : ''}TO SHOPPING BAG</span>
                    </>
                  )}
                </button>
              </div>

              {/* Share Button Pill */}
              <button
                type="button"
                onClick={handleShare}
                className="w-full py-2.5 px-4 rounded-md border border-neutral-300/90 hover:border-black text-neutral-700 hover:text-black font-mono text-xs uppercase tracking-wider transition-colors flex items-center justify-center space-x-2 bg-white cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share this product with friends</span>
              </button>
            </div>

            {/* Quality & Delivery Assurances */}
            <div className="grid grid-cols-3 gap-2 pt-4 border-t border-neutral-200/80 text-[10px] font-mono text-neutral-500 uppercase tracking-wider text-center">
              <div className="p-2.5 rounded-lg bg-neutral-100/70 border border-neutral-200/50 flex flex-col items-center">
                <Truck className="w-4 h-4 mb-1 text-neutral-700" />
                <span>Express Dispatch</span>
              </div>
              <div className="p-2.5 rounded-lg bg-neutral-100/70 border border-neutral-200/50 flex flex-col items-center">
                <RotateCcw className="w-4 h-4 mb-1 text-neutral-700" />
                <span>7-Day Exchange</span>
              </div>
              <div className="p-2.5 rounded-lg bg-neutral-100/70 border border-neutral-200/50 flex flex-col items-center">
                <ShieldCheck className="w-4 h-4 mb-1 text-neutral-700" />
                <span>100% Authentic OX</span>
              </div>
            </div>

            {/* Description & Fabric Details */}
            <div className="space-y-4 pt-4 border-t border-neutral-200/80">
              <div>
                <h3 className="text-xs font-mono font-bold tracking-widest uppercase text-neutral-800 mb-2">
                  THE DESIGN & FIT
                </h3>
                <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
                  {productDescription}
                </p>
              </div>

              {/* Fabric & Fit Badges */}
              <div className="flex flex-wrap gap-2 pt-1">
                {product.fabric && (
                  <span className="text-[11px] font-mono px-3 py-1 bg-white border border-neutral-300 rounded-md text-neutral-800">
                    Fabric: <strong className="font-semibold">{product.fabric}</strong>
                  </span>
                )}
                {product.fit && (
                  <span className="text-[11px] font-mono px-3 py-1 bg-white border border-neutral-300 rounded-md text-neutral-800">
                    Fit: <strong className="font-semibold">{product.fit}</strong>
                  </span>
                )}
              </div>

              {/* Garment Highlights / Bullet Details */}
              {Array.isArray(product.details) && product.details.length > 0 && (
                <div className="pt-2">
                  <h4 className="text-[11px] font-mono font-bold tracking-widest uppercase text-neutral-800 mb-2">
                    HIGHLIGHTS
                  </h4>
                  <ul className="space-y-1.5 text-xs text-neutral-600 font-mono">
                    {product.details.map((detail, idx) => (
                      <li key={idx} className="flex items-start space-x-2">
                        <span className="text-neutral-400">•</span>
                        <span>{detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Complete the Look / Related Garments */}
        {relatedProducts.length > 0 && (
          <div className="mt-16 sm:mt-24 pt-10 border-t border-neutral-200">
            <div className="flex items-end justify-between mb-8">
              <div>
                <span className="text-[10px] sm:text-xs font-mono tracking-widest text-neutral-400 uppercase block mb-1">
                  CURATED FOR YOU
                </span>
                <h2 className="text-lg sm:text-2xl font-bold tracking-wider uppercase text-neutral-900 font-serif">
                  MORE FROM {product.category?.replace(/_/g, ' ') || 'COLLECTION'}
                </h2>
              </div>
              {onSelectCategory && product.category && (
                <button
                  onClick={() => onSelectCategory(product.category as Category)}
                  className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-900 hover:underline cursor-pointer"
                >
                  View All →
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {relatedProducts.map((relProduct) => (
                <ProductCard
                  key={relProduct.id}
                  product={relProduct}
                  currency={currency}
                  isWishlisted={false}
                  onToggleWishlist={onToggleWishlist}
                  onQuickView={(p) => onSelectProduct(p)}
                />
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Global Size Guide Modal */}
      <SizeGuideModal
        isOpen={isSizeGuideOpen}
        onClose={() => setIsSizeGuideOpen(false)}
      />
    </div>
  );
};
