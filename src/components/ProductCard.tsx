import React, { useState, useEffect, useRef } from 'react';
import { Bookmark, Image as ImageIcon } from 'lucide-react';
import { Product, CurrencyConfig } from '../types';

interface ProductCardProps {
  product: Product;
  currency: CurrencyConfig;
  isWishlisted: boolean;
  onToggleWishlist: (product: Product) => void;
  onQuickView: (product: Product) => void;
  onQuickAddToCart?: (product: Product) => void;
  hideSubtitle?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  currency,
  isWishlisted,
  onToggleWishlist,
  onQuickView,
  hideSubtitle = false,
}) => {
  const [currentImgIdx, setCurrentImgIdx] = useState(0);
  const [loadedPrimarySrc, setLoadedPrimarySrc] = useState<string | null>(null);
  const [erroredPrimarySrc, setErroredPrimarySrc] = useState<string | null>(null);
  const [loadedHoverSrc, setLoadedHoverSrc] = useState<string | null>(null);
  const primaryImgRef = useRef<HTMLImageElement | null>(null);

  const images = Array.isArray(product?.images)
    ? product.images.filter((img) => typeof img === 'string' && img.trim().length > 0)
    : [];
  const primarySrc = images[0] || '';
  const hoverSrc = images.length > 1 ? images[1] : '';

  const isPrimaryError = !primarySrc || erroredPrimarySrc === primarySrc;
  const isPrimaryLoaded = Boolean(primarySrc) && loadedPrimarySrc === primarySrc;
  const isCardReady = isPrimaryLoaded || isPrimaryError;

  useEffect(() => {
    setCurrentImgIdx(0);
    if (!primarySrc) return;
    const el = primaryImgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedPrimarySrc(primarySrc);
    }
  }, [primarySrc]);

  const effectivePrice =
    typeof product?.retailPriceINR === 'number' && product.retailPriceINR > 0
      ? product.retailPriceINR
      : typeof product?.priceUSD === 'number' && product.priceUSD > 0
      ? product.priceUSD
      : 0;

  const displayPrice = Math.round(effectivePrice * currency.rate);
  const showHoverImage = currentImgIdx === 1 && Boolean(hoverSrc) && loadedHoverSrc === hoverSrc;

  return (
    <div
      className="group relative flex flex-col bg-transparent overflow-hidden cursor-pointer"
      onClick={() => onQuickView(product)}
    >
      {/* Clean Skeleton Placeholder Overlay until primary product image is completely loaded */}
      {!isCardReady && (
        <div aria-hidden="true" className="w-full flex flex-col">
          <div className="relative aspect-[3/4] w-full bg-neutral-100 rounded-xl overflow-hidden mb-3 flex items-center justify-center">
            <div className="absolute inset-0 animate-pulse bg-gradient-to-b from-neutral-100 via-neutral-200/50 to-neutral-100" />
            <div className="relative z-10 w-6 h-6 border-2 border-neutral-300 border-t-neutral-800 rounded-full animate-spin" />
          </div>
          <div className="flex flex-col space-y-2 px-0.5">
            <div className="flex items-center justify-between gap-2">
              <div className="h-3.5 w-3/5 bg-neutral-200/80 rounded animate-pulse" />
              <div className="h-3.5 w-14 bg-neutral-200/80 rounded animate-pulse" />
            </div>
            {!hideSubtitle && (
              <div className="h-2.5 w-2/5 bg-neutral-100 rounded animate-pulse" />
            )}
          </div>
        </div>
      )}

      {/* Actual Card Content: stays completely hidden (not visible until image fully loads) */}
      <div
        className={
          isCardReady
            ? 'flex flex-col opacity-100 transition-opacity duration-300 ease-out'
            : 'absolute inset-0 opacity-0 pointer-events-none'
        }
      >
        {/* Image Container with Studio Gray Background */}
        <div
          className="relative aspect-[3/4] w-full bg-neutral-100 rounded-xl overflow-hidden mb-3"
          onMouseEnter={() => hoverSrc && setCurrentImgIdx(1)}
          onMouseLeave={() => setCurrentImgIdx(0)}
        >
          {primarySrc && !isPrimaryError ? (
            <>
              <img
                ref={primaryImgRef}
                src={primarySrc}
                alt={product?.name || 'Product'}
                referrerPolicy="no-referrer"
                decoding="async"
                onLoad={() => setLoadedPrimarySrc(primarySrc)}
                onError={() => setErroredPrimarySrc(primarySrc)}
                className={`w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out ${
                  showHoverImage ? 'opacity-0' : 'opacity-100'
                }`}
              />
              {currentImgIdx === 1 && hoverSrc && (
                <img
                  src={hoverSrc}
                  alt={product?.name || 'Product'}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  onLoad={() => setLoadedHoverSrc(hoverSrc)}
                  className={`absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-all duration-300 ease-out ${
                    showHoverImage ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )}
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-neutral-100 text-neutral-400 p-4 text-center">
              <ImageIcon className="w-6 h-6 opacity-40 mb-1.5" />
              <span className="text-[10px] font-mono uppercase tracking-widest opacity-60 line-clamp-2">
                {product?.name || 'OX Apparel'}
              </span>
            </div>
          )}

          {/* Badges */}
          <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 z-10">
            {product.isBestSeller && (
              <span className="bg-amber-400 text-black text-[9px] font-mono font-bold tracking-widest px-2 py-0.5 uppercase shadow-sm rounded-sm">
                BEST SELLER
              </span>
            )}
            {product.isNewArrival && !product.isBestSeller && (
              <span className="bg-neutral-900 text-white text-[9px] font-mono tracking-widest px-2 py-0.5 uppercase shadow-sm rounded-sm">
                NEW
              </span>
            )}
            {product.isLimitedDrop && !product.isBestSeller && (
              <span className="bg-neutral-900 text-white text-[9px] font-mono tracking-widest px-2 py-0.5 uppercase shadow-sm rounded-sm">
                LIMITED
              </span>
            )}
            {typeof product.stockCount === 'number' && product.stockCount > 0 && product.stockCount <= 3 && (
              <span className="bg-amber-500 text-black text-[9px] font-mono font-bold tracking-widest px-2 py-0.5 uppercase rounded-sm shadow-xs">
                ONLY {product.stockCount} LEFT
              </span>
            )}
            {typeof product.stockCount === 'number' && product.stockCount <= 0 && (
              <span className="bg-red-600 text-white text-[9px] font-mono tracking-widest px-2 py-0.5 uppercase rounded-sm shadow-xs">
                SOLD OUT
              </span>
            )}
          </div>

          {/* Wishlist Bookmark Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleWishlist(product);
            }}
            className={`absolute top-2.5 right-2.5 p-1.5 rounded-full backdrop-blur-md transition-all z-10 ${
              isWishlisted
                ? 'bg-neutral-900 text-white shadow-md scale-110'
                : 'bg-white/80 text-neutral-700 hover:text-black hover:bg-white shadow-sm'
            }`}
            aria-label="Add to Wishlist"
          >
            <Bookmark className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-white' : ''}`} />
          </button>
        </div>

        {/* Item Details */}
        <div className="flex flex-col space-y-1 px-0.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-bold tracking-wide text-neutral-900 group-hover:text-black uppercase leading-snug line-clamp-2 max-w-[70%]">
              {product.name}
            </h3>
            <div className="text-xs sm:text-sm font-normal text-neutral-900 text-right whitespace-nowrap">
              <span className="text-[10px] text-neutral-500 font-normal mr-0.5">RS.</span>
              {displayPrice.toLocaleString()}
            </div>
          </div>

          {!hideSubtitle && (
            <div
              style={{ whiteSpace: 'nowrap', wordBreak: 'keep-all' }}
              className="category-single-line text-[8px] sm:text-[9px] font-normal tracking-[0.14em] text-neutral-400 uppercase truncate whitespace-nowrap min-w-0"
            >
              {product?.subtitle || product?.colors?.[0]?.name || product?.category || 'OX Apparel'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
