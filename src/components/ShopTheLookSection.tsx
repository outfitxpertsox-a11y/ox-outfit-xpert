import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Sparkles, ShoppingBag, Eye, ArrowRight } from 'lucide-react';
import { Product, CurrencyConfig, ShopTheLookItem } from '../types';
import { ShopTheLookModal } from './ShopTheLookModal';
import { LoadedImage } from './LoadedImage';

interface ShopTheLookSectionProps {
  looks: ShopTheLookItem[];
  products: Product[];
  currency: CurrencyConfig;
  onAddToCart: (product: Product, size: string, color: string) => void;
  onAddComboToCart: (shirt: Product, shirtSize: string, trouser: Product, trouserSize: string) => void;
  onOpenCart?: () => void;
  onSelectLook?: (look: ShopTheLookItem) => void;
  headingText?: string;
  discountAmountINR?: number;
  badgeText?: string;
  tagText?: string;
  descriptionText?: string;
}

export const ShopTheLookSection: React.FC<ShopTheLookSectionProps> = ({
  looks,
  products,
  currency,
  onAddToCart,
  onAddComboToCart,
  onOpenCart,
  onSelectLook,
  headingText = 'SHOP THE LOOK',
  discountAmountINR = 100,
  badgeText,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [internalSelectedLook, setInternalSelectedLook] = useState<ShopTheLookItem | null>(null);
  const handleLookClick = (look: ShopTheLookItem) => {
    if (onSelectLook) {
      onSelectLook(look);
    } else {
      setInternalSelectedLook(look);
    }
  };

  // Helper to find underlying product details
  const getProduct = (productId: string): Product | null => {
    return products.find((p) => p.id === productId) || null;
  };

  const activeLooks = looks
    .filter((l) => {
      if (l.visible === false) return false;
      const shirt = getProduct(l.shirtProductId);
      const trouser = getProduct(l.trouserProductId);
      return Boolean(shirt && trouser);
    })
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

  if (!activeLooks || activeLooks.length === 0) {
    return null;
  }

  const scroll = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const scrollAmount = scrollContainerRef.current.clientWidth * 0.75;
      scrollContainerRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  const selectedShirt = internalSelectedLook ? getProduct(internalSelectedLook.shirtProductId) : null;
  const selectedTrouser = internalSelectedLook ? getProduct(internalSelectedLook.trouserProductId) : null;

  const resolvedDiscountINR = typeof discountAmountINR === 'number' && discountAmountINR > 0 ? discountAmountINR : 100;
  const displayDiscountAmount = Math.round(resolvedDiscountINR * currency.rate);
  const resolvedBadgeText = badgeText && badgeText.trim() ? badgeText.trim() : `SAVE ${currency.symbol}${displayDiscountAmount}`;

  return (
    <section id="shop-the-look-section" className="py-10 sm:py-14 px-4 sm:px-8 max-w-7xl mx-auto border-t border-neutral-200">
      {/* Section Header: strictly single line title, no tag, no description */}
      <div className="flex items-center justify-between gap-3 sm:gap-6 mb-6 sm:mb-8">
        <div className="flex items-center gap-2 sm:gap-3.5 flex-nowrap shrink-0 min-w-0">
          <h2 className="text-base xs:text-lg sm:text-2xl md:text-3xl font-bold uppercase tracking-wider sm:tracking-[0.16em] text-neutral-900 font-serif whitespace-nowrap shrink-0 leading-none">
            {headingText || 'SHOP THE LOOK'}
          </h2>
          <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-amber-400 text-black text-[9px] sm:text-xs font-mono font-bold tracking-wider uppercase shadow-xs whitespace-nowrap shrink-0">
            <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-black shrink-0" />
            {resolvedBadgeText}
          </span>
        </div>

        {/* Carousel Slide Arrows */}
        <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
          <button
            onClick={() => scroll('left')}
            className="p-2 sm:p-2.5 rounded-full border border-neutral-300 hover:border-black hover:bg-black hover:text-white transition-all cursor-pointer shadow-xs active:scale-95"
            aria-label="Scroll looks left"
            title="Previous look"
          >
            <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            onClick={() => scroll('right')}
            className="p-2 sm:p-2.5 rounded-full border border-neutral-300 hover:border-black hover:bg-black hover:text-white transition-all cursor-pointer shadow-xs active:scale-95"
            aria-label="Scroll looks right"
            title="Next look"
          >
            <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      </div>

      {/* Swipeable Carousel with Slide Arrows */}
      <div className="relative group/look-carousel">
        {/* Left Slide Arrow Overlay */}
        <button
          onClick={() => scroll('left')}
          className="absolute -left-2 sm:left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/90 hover:bg-white text-neutral-900 border border-neutral-300 shadow-md flex items-center justify-center transition-all active:scale-95 cursor-pointer backdrop-blur-xs"
          aria-label="Previous look"
          title="Previous look"
        >
          <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
        </button>

        {/* Right Slide Arrow Overlay */}
        <button
          onClick={() => scroll('right')}
          className="absolute -right-2 sm:right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/90 hover:bg-white text-neutral-900 border border-neutral-300 shadow-md flex items-center justify-center transition-all active:scale-95 cursor-pointer backdrop-blur-xs"
          aria-label="Next look"
          title="Next look"
        >
          <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
        </button>

        <div
          ref={scrollContainerRef}
          className="flex space-x-4 sm:space-x-6 overflow-x-auto scrollbar-none pb-4 pt-1 -mx-4 px-4 sm:mx-0 sm:px-0 scroll-smooth snap-x snap-mandatory"
        >
        {activeLooks.map((look) => {
          const shirt = getProduct(look.shirtProductId);
          const trouser = getProduct(look.trouserProductId);

          const shirtPrice = shirt ? (shirt.retailPriceINR || shirt.priceUSD || 0) : 0;
          const trouserPrice = trouser ? (trouser.retailPriceINR || trouser.priceUSD || 0) : 0;
          const originalTotalINR = shirtPrice + trouserPrice;
          const comboDiscountINR = resolvedDiscountINR;
          const finalComboPriceINR = Math.max(0, originalTotalINR - comboDiscountINR);

          const displayOriginalTotal = Math.round(originalTotalINR * currency.rate);
          const displayFinalCombo = Math.round(finalComboPriceINR * currency.rate);
          const displayComboDiscount = Math.round(comboDiscountINR * currency.rate);

          return (
            <motion.div
              key={look.id}
              className="w-[280px] sm:w-[320px] md:w-[350px] shrink-0 snap-start flex flex-col bg-neutral-50 rounded-2xl border border-neutral-200 overflow-hidden shadow-xs hover:shadow-xl transition-all duration-300 group"
            >
              {/* Outfit Photo Frame */}
              <div
                className="relative aspect-[3/4] w-full bg-neutral-900 overflow-hidden cursor-pointer"
                onClick={() => handleLookClick(look)}
              >
                <LoadedImage
                  src={look.imageUrl}
                  alt={look.name}
                  tone="dark"
                  wrapperClassName="w-full h-full relative overflow-hidden"
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700 ease-out"
                  fallbackLabel={look.name}
                />

                {/* Subtle dark gradient overlay at the bottom for text readability */}
                <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-black/95 via-black/60 to-transparent pointer-events-none" />

                {/* Top Badges */}
                <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between">
                  <span className="bg-amber-400 text-black text-[9px] font-mono font-bold tracking-widest px-2.5 py-1 uppercase rounded-sm shadow-md flex items-center gap-1">
                    <Sparkles className="w-2.5 h-2.5" />
                    COMBO DEAL • {currency.symbol}{displayComboDiscount} OFF
                  </span>
                  <span className={`text-[8px] font-mono tracking-widest px-2 py-0.5 rounded-sm uppercase backdrop-blur-md border ${
                    look.allowItemChange !== false
                      ? 'bg-black/70 text-emerald-300 border-emerald-500/30'
                      : 'bg-black/70 text-neutral-300 border-neutral-700'
                  }`}>
                    {look.allowItemChange !== false ? 'SWAPPABLE' : 'CURATED'}
                  </span>
                </div>

                {/* Bottom-left Look Title Heading Overlay */}
                <div className="absolute bottom-3.5 left-3.5 right-3.5 z-10 text-white pointer-events-none">
                  <h3 className="font-serif text-sm sm:text-base md:text-lg font-bold uppercase tracking-wider drop-shadow-md text-white leading-tight truncate">
                    {look.name}
                  </h3>
                </div>
              </div>

              {/* Look Breakdown & Actions */}
              <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between space-y-3">
                {/* Pricing Summary */}
                <div className="flex items-baseline justify-between pt-0.5">
                  <div>
                    <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                      COMBO PRICE
                    </span>
                    <div className="flex items-baseline gap-2">
                      <span className="text-base sm:text-lg font-bold text-neutral-900 font-serif">
                        {currency.symbol}{displayFinalCombo.toLocaleString()}
                      </span>
                      {originalTotalINR > 0 && (
                        <span className="text-xs text-neutral-400 line-through font-mono">
                          {currency.symbol}{displayOriginalTotal.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-semibold">
                    SAVE {currency.symbol}{displayComboDiscount}
                  </span>
                </div>

                {/* CTA Button */}
                <button
                  type="button"
                  onClick={() => handleLookClick(look)}
                  className="w-full py-2.5 px-4 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-mono uppercase tracking-widest font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm group-hover:bg-neutral-900"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>SHOP THIS LOOK</span>
                  <ArrowRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>
            </motion.div>
          );
        })}
        </div>
      </div>

      {/* Standalone fallback modal if rendered without URL-controlled parent */}
      {!onSelectLook && (
        <ShopTheLookModal
          look={internalSelectedLook}
          shirtProduct={selectedShirt}
          trouserProduct={selectedTrouser}
          allProducts={products}
          isOpen={Boolean(internalSelectedLook)}
          onClose={() => setInternalSelectedLook(null)}
          currency={currency}
          onAddToCart={onAddToCart}
          onAddComboToCart={onAddComboToCart}
          onOpenCart={onOpenCart}
          discountAmountINR={resolvedDiscountINR}
          badgeText={resolvedBadgeText}
        />
      )}
    </section>
  );
};
