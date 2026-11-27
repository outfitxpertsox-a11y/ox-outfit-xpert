import React, { useRef, useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Product, CurrencyConfig } from '../types';
import { ProductCard } from './ProductCard';

interface BestSellerCarouselProps {
  products: Product[];
  currency: CurrencyConfig;
  wishlistItems: Array<{ product: Product }>;
  onToggleWishlist: (product: Product) => void;
  onQuickView: (product: Product) => void;
  onQuickAddToCart: (product: Product) => void;
  headingText?: string;
  descriptionText?: string;
}

export const BestSellerCarousel: React.FC<BestSellerCarouselProps> = ({
  products,
  currency,
  wishlistItems,
  onToggleWishlist,
  onQuickView,
  onQuickAddToCart,
  headingText = 'BEST SELLERS',
  descriptionText = 'The pieces our customers reach for, wear often, and trust every time.',
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  // Handle scroll calculation to update activeIndex
  const handleScroll = () => {
    if (!scrollRef.current) return;
    const container = scrollRef.current;
    const children = Array.from(container.children) as HTMLElement[];
    if (!children.length) return;

    const scrollLeft = container.scrollLeft;
    const itemWidth = children[0].offsetWidth + 16; // include gap spacing
    const newIdx = Math.min(
      Math.max(0, Math.round(scrollLeft / itemWidth)),
      products.length - 1
    );

    if (newIdx !== activeIndex) {
      setActiveIndex(newIdx);
    }
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [products.length, activeIndex]);

  const scrollToIndex = (index: number) => {
    if (!scrollRef.current) return;
    const container = scrollRef.current;
    const children = Array.from(container.children) as HTMLElement[];
    if (children[index]) {
      const targetChild = children[index];
      container.scrollTo({
        left: targetChild.offsetLeft - container.offsetLeft,
        behavior: 'smooth',
      });
      setActiveIndex(index);
    }
  };

  const handlePrev = () => {
    if (activeIndex > 0) {
      scrollToIndex(activeIndex - 1);
    }
  };

  const handleNext = () => {
    if (activeIndex < products.length - 1) {
      scrollToIndex(activeIndex + 1);
    }
  };

  if (!products || products.length === 0) return null;

  return (
    <section className="w-full">
      {/* Best Sellers Header */}
      <div className="text-center border-b border-neutral-200 pb-4 mb-6">
        <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-[0.2em] text-neutral-900 text-center mb-1.5">
          {headingText}
        </h2>
        <p className="text-xs sm:text-sm text-neutral-500 font-normal leading-loose text-center max-w-xl mx-auto">
          {descriptionText}
        </p>
      </div>

      {/* Swipeable Carousel Container with Slide Arrows */}
      <div className="relative group/bestseller-carousel">
        {/* Left Slide Arrow */}
        <button
          onClick={handlePrev}
          disabled={activeIndex === 0}
          className="absolute -left-2 sm:left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/90 hover:bg-white text-neutral-900 border border-neutral-300 shadow-md flex items-center justify-center transition-all active:scale-95 disabled:opacity-0 disabled:pointer-events-none cursor-pointer backdrop-blur-xs"
          aria-label="Previous product"
          title="Previous product"
        >
          <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
        </button>

        {/* Right Slide Arrow */}
        <button
          onClick={handleNext}
          disabled={activeIndex === products.length - 1}
          className="absolute -right-2 sm:right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/90 hover:bg-white text-neutral-900 border border-neutral-300 shadow-md flex items-center justify-center transition-all active:scale-95 disabled:opacity-0 disabled:pointer-events-none cursor-pointer backdrop-blur-xs"
          aria-label="Next product"
          title="Next product"
        >
          <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
        </button>

        <div
          ref={scrollRef}
          className="flex overflow-x-auto snap-x snap-mandatory scrollbar-none gap-4 sm:gap-6 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0"
          style={{ scrollBehavior: 'smooth' }}
        >
          {products.map((product) => (
            <div
              key={product.id}
              className="w-[88vw] sm:w-[45vw] md:w-[32vw] lg:w-[24vw] flex-shrink-0 snap-start"
            >
              <ProductCard
                product={product}
                currency={currency}
                isWishlisted={wishlistItems.some((i) => i.product.id === product.id)}
                onToggleWishlist={onToggleWishlist}
                onQuickView={onQuickView}
                onQuickAddToCart={onQuickAddToCart}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Navigation & Counter Bar matching screenshot */}
      <div className="flex items-center justify-between mt-6 px-1 font-mono text-xs text-neutral-800">
        {/* Counter e.g. 01 / 03 */}
        <div className="flex items-center space-x-1.5 font-medium tracking-wider">
          <span className="text-neutral-900 font-bold">
            {String(activeIndex + 1).padStart(2, '0')}
          </span>
          <span className="text-neutral-300 font-normal">/</span>
          <span className="text-neutral-400">
            {String(products.length).padStart(2, '0')}
          </span>
        </div>

        {/* Center Dash/Dot indicators */}
        <div className="flex items-center space-x-1.5">
          {products.map((_, idx) => (
            <button
              key={idx}
              onClick={() => scrollToIndex(idx)}
              aria-label={`Go to slide ${idx + 1}`}
              className={`transition-all duration-300 ${
                activeIndex === idx
                  ? 'w-6 h-1 bg-neutral-900 rounded-full'
                  : 'w-1.5 h-1.5 bg-neutral-300 hover:bg-neutral-500 rounded-full'
              }`}
            />
          ))}
        </div>

        {/* Circular Arrows on the right */}
        <div className="flex items-center space-x-2">
          <button
            onClick={handlePrev}
            disabled={activeIndex === 0}
            className="w-9 h-9 rounded-full border border-neutral-300/80 flex items-center justify-center text-neutral-800 hover:bg-neutral-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all active:scale-95"
            aria-label="Previous product"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={handleNext}
            disabled={activeIndex === products.length - 1}
            className="w-9 h-9 rounded-full border border-neutral-300/80 flex items-center justify-center text-neutral-800 hover:bg-neutral-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all active:scale-95"
            aria-label="Next product"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
