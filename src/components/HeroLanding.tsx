import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { Category, CategoryItem } from '../types';

interface HeroLandingProps {
  heroImageUrl: string;
  categories?: CategoryItem[];
  onScrollToBegin: () => void;
  onQuickInspectHeroItem?: () => void;
  onSelectCategory: (category: Category) => void;
  scrollButtonText?: string;
  viewCategoriesText?: string;
  inspectButtonText?: string;
}

export const HeroLanding: React.FC<HeroLandingProps> = ({
  heroImageUrl,
  categories = [],
  onScrollToBegin,
  onQuickInspectHeroItem: _onQuickInspectHeroItem,
  onSelectCategory,
  scrollButtonText = 'SCROLL TO EXPLORE',
  viewCategoriesText = 'VIEW CATEGORY LOOKS',
  inspectButtonText: _inspectButtonText,
}) => {
  // Prevent hero image flash by preloading and smooth opacity crossfading
  const [displayedImageUrl, setDisplayedImageUrl] = useState<string>(heroImageUrl);
  const [isImageLoaded, setIsImageLoaded] = useState<boolean>(() => {
    return Boolean(heroImageUrl && (heroImageUrl.startsWith('data:') || heroImageUrl.startsWith('blob:')));
  });

  useEffect(() => {
    if (!heroImageUrl) return;

    if (heroImageUrl.startsWith('data:') || heroImageUrl.startsWith('blob:')) {
      setDisplayedImageUrl(heroImageUrl);
      setIsImageLoaded(true);
      return;
    }

    let isMounted = true;
    const img = new Image();
    img.src = heroImageUrl;
    if (img.complete) {
      setDisplayedImageUrl(heroImageUrl);
      setIsImageLoaded(true);
      return;
    }

    img.onload = () => {
      if (isMounted) {
        setDisplayedImageUrl(heroImageUrl);
        setIsImageLoaded(true);
      }
    };
    img.onerror = () => {
      if (isMounted) {
        setDisplayedImageUrl(heroImageUrl);
        setIsImageLoaded(true);
      }
    };
    return () => {
      isMounted = false;
    };
  }, [heroImageUrl]);

  const displayCategories: { name: string; category: Category }[] =
    categories.length > 0
      ? [
          { name: 'NEW ARRIVALS', category: 'NEW' },
          ...categories.map((c) => ({
            name: c.name,
            category: (c.slug || c.name) as Category,
          })),
        ]
      : [];

  const scrollToCategoriesGrid = () => {
    const el = document.getElementById('editorial-category-grid');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      onScrollToBegin();
    }
  };

  const scrollToExplore = () => {
    const el = document.getElementById('category-overlay-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      onScrollToBegin();
    }
  };

  return (
    <div className="relative w-full z-0 overflow-hidden bg-neutral-950">
      {/* Background Image Container - pinned viewport background as originally intended */}
      <div className="fixed inset-0 w-full h-full z-0 overflow-hidden bg-neutral-950 pointer-events-none">
        <div className="absolute inset-0 bg-gradient-to-b from-neutral-950/60 via-transparent to-neutral-950/85 z-10 pointer-events-none" />

        {/* Subtle Background Watermark */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0 opacity-10">
          <span className="text-[18vw] font-serif font-light text-white tracking-[0.2em] uppercase select-none">
            OX
          </span>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 1.02 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full h-full group bg-neutral-950"
        >
          <img
            src={displayedImageUrl}
            alt="OX Campaign Model"
            referrerPolicy="no-referrer"
            loading="eager"
            decoding="async"
            onLoad={() => setIsImageLoaded(true)}
            className={`w-full h-full object-cover object-center sm:object-top select-none transition-opacity duration-700 ease-out ${
              isImageLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />

        </motion.div>
      </div>

      {/* Stage 1: Initial 100vh Landing Screen */}
      <section
        id="hero-landing-section"
        className="relative z-10 w-full h-screen flex flex-col items-center justify-end pb-8 sm:pb-10 select-none"
      >
        {/* Scroll down prompt */}
        <button
          id="btn-scroll-to-begin"
          onClick={scrollToExplore}
          className="group flex flex-col items-center space-y-2 text-white/80 hover:text-white transition-colors duration-300 focus:outline-none cursor-pointer"
          aria-label="Scroll to explore collections"
        >
          <span className="text-[11px] font-normal tracking-[0.35em] uppercase text-neutral-300 group-hover:text-white drop-shadow-md">
            {scrollButtonText}
          </span>
          <motion.div
            animate={{ y: [0, 6, 0] }}
            transition={{ repeat: Infinity, duration: 1.8, ease: 'easeInOut' }}
            className="p-1"
          >
            <ArrowDown className="w-4 h-4 text-white/90 stroke-[1.5] drop-shadow-md" />
          </motion.div>
        </button>
      </section>

      {/* Stage 2: Category Menu Text Overlay - Elevated upward by ~35% with reduced vertical gap */}
      {displayCategories.length > 0 && (
        <section
          id="category-overlay-section"
          className="relative z-10 w-full min-h-[60vh] sm:min-h-[65vh] flex flex-col justify-center px-6 sm:px-16 pt-8 sm:pt-12 pb-12 sm:pb-16 select-none scroll-mt-12 sm:scroll-mt-16"
        >
          <div className="max-w-xl pb-2">
            {/* Staggered text items coming up one by one, elevated with clean consistent spacing */}
            <nav className="flex flex-col space-y-3.5 sm:space-y-4 lg:space-y-5 font-serif">
              {displayCategories.map((item, idx) => (
                <motion.div
                  key={item.name}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{
                    delay: idx * 0.05,
                    duration: 0.45,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <button
                    onClick={() => {
                      onSelectCategory(item.category);
                    }}
                    style={{ whiteSpace: 'nowrap', wordBreak: 'keep-all' }}
                    className="hero-category-btn group flex items-center text-left text-sm sm:text-2xl md:text-3xl font-bold tracking-wide text-white hover:text-amber-200 transition-all duration-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] uppercase cursor-pointer leading-normal py-0.5 whitespace-nowrap max-w-full"
                  >
                    <span
                      style={{ whiteSpace: 'nowrap', wordBreak: 'keep-all' }}
                      className="hero-category-text group-hover:translate-x-2.5 transition-transform duration-300 whitespace-nowrap truncate inline-block"
                    >
                      {item.name}
                    </span>
                    <ArrowRight className="w-4 h-4 ml-2.5 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-amber-400 shrink-0" />
                  </button>
                </motion.div>
              ))}
            </nav>

            {/* Prompt to continue down to visual Category Grid */}
            <motion.div
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ delay: displayCategories.length * 0.05 + 0.15, duration: 0.5 }}
              className="pt-4"
            >
              <button
                onClick={scrollToCategoriesGrid}
                className="inline-flex items-center space-x-2 text-[10px] sm:text-[11px] font-mono tracking-widest text-neutral-300 hover:text-white uppercase transition-colors cursor-pointer drop-shadow-md"
              >
                <span>{viewCategoriesText}</span>
                <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
              </button>
            </motion.div>
          </div>
        </section>
      )}
    </div>
  );
};


