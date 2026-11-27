import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Search,
  Bookmark,
  ShoppingCart,
  Check,
  ChevronLeft,
  ChevronRight,
  Ruler,
} from 'lucide-react';
import { Product, CurrencyConfig, ProductReview, CartItem } from '../types';
import { SizeGuideModal } from './SizeGuideModal';
import { GlobalBackButton } from './GlobalBackButton';
import { LoadedImage } from './LoadedImage';

interface ProductQuickViewModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onLogoClick?: () => void;
  currency: CurrencyConfig;
  isWishlisted: boolean;
  onToggleWishlist: (product: Product) => void;
  onAddToCart: (product: Product, size: string, color: string) => void;
  cartItems?: CartItem[];
  cartCount?: number;
  onOpenCart?: () => void;
  onOpenSearch?: () => void;
  reviews?: ProductReview[];
}

export const ProductQuickViewModal: React.FC<ProductQuickViewModalProps> = ({
  product,
  isOpen,
  onClose,
  onLogoClick,
  currency,
  isWishlisted,
  onToggleWishlist,
  onAddToCart,
  cartItems = [],
  cartCount = 0,
  onOpenCart,
  onOpenSearch,
}) => {
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState<string>('M');
  const [selectedColor, setSelectedColor] = useState('Default');
  const [addedSuccess, setAddedSuccess] = useState(false);
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);

  const availableSizes =
    product && product.sizes && product.sizes.length > 0
      ? product.sizes
      : ['S', 'M', 'L', 'XL'];

  const productImages =
    product && product.images && product.images.length > 0
      ? product.images
      : [];

  // Helper to determine available stock for a specific size
  const getSizeStockCount = (size: string): number => {
    if (!product) return 0;
    if (product.sizeStock && Object.keys(product.sizeStock).length > 0) {
      if (product.sizeStock[size] !== undefined) {
        return product.sizeStock[size];
      }
    }
    return typeof product.stockCount === 'number' ? product.stockCount : 25;
  };

  const isSizeOutOfStock = (size: string): boolean => {
    if (!product) return true;
    if (product.stockCount !== undefined && product.stockCount <= 0) return true;
    if (product.sizeStock && Object.keys(product.sizeStock).length > 0) {
      const stock = product.sizeStock[size];
      return stock !== undefined ? stock <= 0 : false;
    }
    return false;
  };

  const isCurrentSizeOutOfStock = isSizeOutOfStock(selectedSize);
  const currentSizeStockCount = getSizeStockCount(selectedSize);

  // Real-time tracking of how many units of the selected size are already in cart
  const cartQtyForSelectedSize = useMemo(() => {
    if (!product || !cartItems) return 0;
    return cartItems
      .filter((i) => i.product.id === product.id && i.selectedSize === selectedSize)
      .reduce((sum, i) => sum + i.quantity, 0);
  }, [cartItems, product?.id, selectedSize]);

  const remainingSizeStock = Math.max(0, currentSizeStockCount - cartQtyForSelectedSize);

  const isMaxCartLimitReached =
    !isCurrentSizeOutOfStock &&
    currentSizeStockCount > 0 &&
    cartQtyForSelectedSize >= currentSizeStockCount;

  // Reset selected size & image index whenever a new product is opened
  useEffect(() => {
    if (product) {
      setSelectedImgIdx(0);
      const sizesList = product.sizes && product.sizes.length > 0 ? product.sizes : ['S', 'M', 'L', 'XL'];
      
      // Attempt to find the first in-stock size if available
      const firstInStockSize = sizesList.find((sz) => {
        if (product.sizeStock && product.sizeStock[sz] !== undefined) {
          return product.sizeStock[sz] > 0;
        }
        return true;
      });

      setSelectedSize(firstInStockSize || sizesList[0] || 'M');
      setSelectedColor(product.colors?.[0]?.name || 'Default');
    }
  }, [product?.id]);

  const displayPrice = product ? Math.round(product.priceUSD * currency.rate) : 0;

  // Clean description replacing "Premium atelier product." with "Premium OX product." consistently
  const productDescription = (product?.description || '')
    .replace(/Premium atelier product\./gi, 'Premium OX product.')
    .replace(/Premium atelier product/gi, 'Premium OX product')
    .trim() || 'Premium OX product.';

  const [isAdding, setIsAdding] = useState(false);

  const handleAdd = () => {
    if (!product || isCurrentSizeOutOfStock || isMaxCartLimitReached || isAdding) return;
    setIsAdding(true);
    onAddToCart(product, selectedSize, selectedColor);
    setAddedSuccess(true);
    setTimeout(() => {
      setAddedSuccess(false);
      setIsAdding(false);
    }, 1000);
  };

  // Scroll locking is handled globally and cleanly by App.tsx to prevent collision locks

  const handlePrevImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedImgIdx((prev) => (prev > 0 ? prev - 1 : productImages.length - 1));
  };

  const handleNextImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedImgIdx((prev) => (prev < productImages.length - 1 ? prev + 1 : 0));
  };

  return (
    <AnimatePresence>
      {isOpen && product && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          className="fixed inset-0 z-50 bg-[#faf8f5] text-neutral-900 overflow-y-auto flex flex-col"
        >
          {/* Header */}
          <header className="sticky top-0 z-20 bg-[#faf8f5]/90 backdrop-blur-md px-4 sm:px-8 py-4 border-b border-neutral-200/60 flex items-center justify-between">
            <div className="flex items-center space-x-3 sm:space-x-5">
              <GlobalBackButton
                id="btn-quickview-back"
                onClick={onClose}
                ariaLabel="Back to catalog"
              />

              {onOpenSearch && (
                <button
                  id="btn-quickview-open-search"
                  onClick={() => {
                    onClose();
                    onOpenSearch();
                  }}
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
              onClick={onLogoClick || onClose}
              className="text-xl sm:text-2xl font-light tracking-[0.3em] uppercase font-serif text-neutral-900 hover:text-black transition-colors cursor-pointer focus:outline-none"
              aria-label="Go to Homepage"
            >
              OX
            </button>

            <div className="flex items-center space-x-3 text-neutral-800">
              <button
                onClick={() => onToggleWishlist(product)}
                className="p-1.5 hover:text-black transition-colors cursor-pointer"
                aria-label="Wishlist"
              >
                <Bookmark className={`w-5 h-5 stroke-[1.75] ${isWishlisted ? 'fill-black text-black' : ''}`} />
              </button>

              <button
                onClick={onOpenCart || handleAdd}
                className="p-1.5 hover:text-black transition-colors relative cursor-pointer"
                aria-label={`Cart (${cartCount} items)`}
                title={`View Cart (${cartCount} items)`}
              >
                <ShoppingCart className="w-5 h-5 stroke-[1.75]" />
                {cartCount > 0 && (
                  <span
                    id="modal-cart-badge"
                    className="absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 text-[10px] font-mono font-bold rounded-full bg-black text-white flex items-center justify-center shadow-md"
                  >
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                )}
              </button>
            </div>
          </header>

          {/* Main Content Body */}
          <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-8 py-6 flex flex-col space-y-6">
            {/* Product Image Carousel Display */}
            <div className="relative w-full aspect-[3/4] max-h-[520px] bg-neutral-100 rounded-lg sm:rounded-xl overflow-hidden shadow-inner flex items-center justify-center group">
              <LoadedImage
                src={productImages[selectedImgIdx] || productImages[0]}
                alt={product.name}
                tone="light"
                wrapperClassName="w-full h-full relative overflow-hidden"
                className="w-full h-full object-cover object-center"
                fallbackLabel={product.name}
              />

              {/* Prev / Next Arrows if multiple photos */}
              {productImages.length > 1 && (
                <>
                  <button
                    onClick={handlePrevImage}
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/80 hover:bg-white text-neutral-800 shadow-md backdrop-blur-sm transition-all opacity-80 hover:opacity-100 cursor-pointer"
                    aria-label="Previous Photo"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={handleNextImage}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/80 hover:bg-white text-neutral-800 shadow-md backdrop-blur-sm transition-all opacity-80 hover:opacity-100 cursor-pointer"
                    aria-label="Next Photo"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <div className="absolute bottom-3 right-3 bg-black/70 text-white font-mono text-[10px] px-2.5 py-1 rounded-full backdrop-blur-sm">
                    {selectedImgIdx + 1} / {productImages.length}
                  </div>
                </>
              )}
            </div>

            {/* Thumbnails Strip if multiple photos */}
            {productImages.length > 1 && (
              <div className="flex items-center space-x-2.5 overflow-x-auto py-1 scrollbar-none">
                {productImages.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setSelectedImgIdx(idx)}
                    className={`relative w-14 h-18 rounded-lg overflow-hidden flex-shrink-0 border-2 transition-all cursor-pointer ${
                      selectedImgIdx === idx
                        ? 'border-neutral-900 scale-105 shadow-md'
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

            {/* Title, Subtitle & Price */}
            <div className="space-y-1 text-left">
              <h1 className="text-lg sm:text-xl font-bold tracking-wider uppercase text-neutral-900">
                {product.name}
              </h1>
              <p className="text-[9px] sm:text-[10px] text-neutral-400 uppercase tracking-[0.16em] font-mono">
                {product.subtitle || product.colors?.[0]?.name || 'PREMIUM OX'}
              </p>

              <div className="pt-2">
                <span className="text-sm sm:text-base font-normal text-neutral-900">
                  {currency.symbol}{displayPrice.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Thin Divider */}
            <div className="border-t border-neutral-200/80 my-2" />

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
                        ? `● Only ${currentSizeStockCount} left (All ${cartQtyForSelectedSize} in cart)`
                        : `● Max quantity in cart (${cartQtyForSelectedSize} in cart)`}
                    </span>
                  ) : remainingSizeStock <= 3 ? (
                    <span className="text-amber-600 font-bold">
                      ● {remainingSizeStock === 1 ? 'Only 1 left' : `Only ${remainingSizeStock} left`}
                      {cartQtyForSelectedSize > 0 ? ` (${cartQtyForSelectedSize} in cart)` : ''}
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-bold">
                      ● In Stock
                      {cartQtyForSelectedSize > 0 ? ` (${cartQtyForSelectedSize} in cart)` : ''}
                    </span>
                  )}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-sm font-mono tracking-wider py-1">
                {availableSizes.map((size) => {
                  const isSelected = selectedSize === size;
                  const isOOS = isSizeOutOfStock(size);
                  const stockForSize = getSizeStockCount(size);
                  const sizeInCartQty = cartItems
                    .filter((i) => i.product.id === product?.id && i.selectedSize === size)
                    .reduce((sum, i) => sum + i.quantity, 0);
                  const remainingForSize = Math.max(0, stockForSize - sizeInCartQty);
                  const isSizeLimitInCart = !isOOS && stockForSize > 0 && remainingForSize === 0;

                  return (
                    <button
                      key={size}
                      onClick={() => setSelectedSize(size)}
                      className={`relative min-w-[50px] px-3.5 py-2.5 rounded-lg font-mono text-xs font-bold transition-all border flex flex-col items-center justify-center cursor-pointer ${
                        isSelected
                          ? isOOS
                            ? 'bg-neutral-900 text-white border-neutral-900 ring-2 ring-red-500/50 shadow-md scale-105'
                            : isSizeLimitInCart
                            ? 'bg-neutral-900 text-white border-neutral-900 ring-2 ring-amber-500/50 shadow-md scale-105'
                            : 'bg-neutral-900 text-white border-neutral-900 shadow-md scale-105'
                          : isOOS
                          ? 'bg-neutral-100/80 text-neutral-400 border-neutral-200 hover:border-neutral-400 opacity-70'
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
                          {stockForSize <= 3 ? `All ${stockForSize} in cart` : `${sizeInCartQty} in cart`}
                        </span>
                      ) : remainingForSize <= 3 ? (
                        <span className="text-[8px] font-mono text-amber-600 font-bold mt-0.5 tracking-tighter">
                          Only {remainingForSize} left
                        </span>
                      ) : sizeInCartQty > 0 ? (
                        <span className="text-[8px] font-mono text-neutral-500 mt-0.5 tracking-tighter">
                          {sizeInCartQty} in cart
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Notice when current size is out of stock */}
              {isCurrentSizeOutOfStock && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 font-mono text-xs flex items-center space-x-2 animate-in fade-in">
                  <span className="text-sm">⚠️</span>
                  <span>
                    <strong>Size {selectedSize} is currently out of stock.</strong> Please select another size above or contact our concierge for restock alerts.
                  </span>
                </div>
              )}

              {/* Notice when user reached the maximum quantity for this size */}
              {isMaxCartLimitReached && (
                <div className="p-3 bg-amber-50 border border-amber-300/80 rounded-xl text-amber-900 font-mono text-xs flex items-center space-x-2 animate-in fade-in">
                  <span className="text-sm">⚠️</span>
                  <span>
                    {currentSizeStockCount <= 3 ? (
                      <strong>
                        Only {currentSizeStockCount} {currentSizeStockCount === 1 ? 'piece was' : 'pieces were'} available for size {selectedSize}, and all are in your cart.
                      </strong>
                    ) : (
                      <strong>
                        Maximum available quantity for size {selectedSize} has been added to your cart.
                      </strong>
                    )}
                  </span>
                </div>
              )}

              <button
                id="btn-size-guide"
                type="button"
                onClick={() => setIsSizeGuideOpen(true)}
                className="inline-flex items-center space-x-1.5 text-xs text-neutral-600 hover:text-black font-mono font-medium underline hover:no-underline transition-colors py-1 cursor-pointer group"
              >
                <Ruler className="w-3.5 h-3.5 text-neutral-500 group-hover:text-black transition-colors" />
                <span>Size & measurement guide</span>
              </button>
            </div>

            {/* Add To Cart Button */}
            <div className="pt-2">
              <button
                id="btn-add-to-cart"
                onClick={handleAdd}
                disabled={isCurrentSizeOutOfStock || isMaxCartLimitReached || isAdding}
                className={`w-full py-4 rounded-md font-mono text-xs font-bold tracking-widest uppercase transition-all shadow-md flex items-center justify-center space-x-2 ${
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
                  <>
                    <span>OUT OF STOCK • SIZE {selectedSize}</span>
                  </>
                ) : isMaxCartLimitReached ? (
                  <>
                    <span>MAX LIMIT IN CART • ONLY {currentSizeStockCount} LEFT ({cartQtyForSelectedSize}/{currentSizeStockCount})</span>
                  </>
                ) : addedSuccess ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>ADDED TO CART • SIZE {selectedSize}</span>
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-4 h-4 mr-1 stroke-[2]" />
                    <span>ADD TO CART • SIZE {selectedSize}</span>
                  </>
                )}
              </button>
            </div>

            {/* Description Details */}
            <div className="pt-2 text-xs text-neutral-600 space-y-2 leading-relaxed font-sans pb-4">
              <p>{productDescription}</p>
              {(() => {
                const isLinensShirt =
                  product.category === 'LINENS_SHIRTS' ||
                  product.category === 'LINENS SHIRTS' ||
                  product.category?.toUpperCase().replace(/\s+/g, '_') === 'LINENS_SHIRTS';

                if (isLinensShirt) return null;

                const filteredDetails = (product.details || []).filter((d) => {
                  const cleaned = (d || '').trim();
                  if (!cleaned) return false;
                  if (cleaned === 'Premium Fabric' || cleaned === 'Hand-stitched seams') return false;
                  const lower = cleaned.toLowerCase();
                  if (lower === '100% combed cotton' || lower === 'precision tailoring') return false;
                  return true;
                });

                if (filteredDetails.length === 0) return null;

                return (
                  <ul className="list-disc list-inside space-y-1 text-neutral-500 pt-2 font-mono text-[11px]">
                    {filteredDetails.map((detail, idx) => (
                      <li key={idx}>{detail}</li>
                    ))}
                  </ul>
                );
              })()}
            </div>
          </main>

          {/* Dedicated Size Guide Modal */}
          <SizeGuideModal
            isOpen={isSizeGuideOpen}
            onClose={() => setIsSizeGuideOpen(false)}
            product={product}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
};
