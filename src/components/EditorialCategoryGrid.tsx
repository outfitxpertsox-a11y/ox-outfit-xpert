import React from 'react';
import { motion } from 'motion/react';
import { Category, CategoryItem } from '../types';
import { LoadedImage } from './LoadedImage';

interface EditorialCategoryGridProps {
  categories?: CategoryItem[];
  onSelectCategory: (category: Category) => void;
  onScrollToCatalog?: () => void;
  tagText?: string;
  headingText?: string;
  descriptionText?: string;
}

export const EditorialCategoryGrid: React.FC<EditorialCategoryGridProps> = ({
  categories = [],
  onSelectCategory,
  tagText = 'O U T F I T   X P E R T',
  headingText = 'DRESS WITH CONFIDENCE',
  descriptionText = 'Refined menswear designed to make you feel sharp, comfortable and ready for whatever comes next.',
}) => {
  if (!categories || categories.length === 0) {
    return null;
  }

  return (
    <section
      id="editorial-category-grid"
      className="w-full pt-10 sm:pt-14 md:pt-16 pb-8 sm:pb-12 bg-white border-b border-neutral-200 scroll-mt-14 sm:scroll-mt-16"
    >
      {/* Header Section Between Fullscreen Hero and Categories */}
      <div className="text-center max-w-2xl mx-auto px-2 sm:px-4 mb-8 sm:mb-12 space-y-2.5 sm:space-y-3">
        <motion.span
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="text-[10px] sm:text-xs font-normal tracking-[0.22em] sm:tracking-[0.3em] text-neutral-400 uppercase block whitespace-nowrap"
        >
          {tagText}
        </motion.span>
        
        <motion.h2
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.05 }}
          className="text-sm xs:text-base sm:text-2xl md:text-3xl font-bold tracking-[0.12em] xs:tracking-[0.16em] sm:tracking-[0.2em] text-neutral-900 uppercase whitespace-nowrap"
        >
          {headingText}
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="text-xs sm:text-sm text-neutral-500 font-normal leading-loose px-2 max-w-xl mx-auto"
        >
          {descriptionText}
        </motion.p>
      </div>

      {/* Grid of Live Editorial Category Cards - 3 in a row matching screenshot */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4 md:gap-6 px-3 sm:px-6 md:px-8 max-w-7xl mx-auto">
        {categories.map((cat, idx) => (
          <motion.div
            key={cat.id}
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: idx * 0.04, duration: 0.4 }}
            onClick={() => {
              onSelectCategory((cat.slug || cat.name) as Category);
            }}
            className="group relative aspect-[3/4] sm:aspect-[4/5] md:aspect-[3/4] rounded-lg sm:rounded-xl overflow-hidden cursor-pointer bg-neutral-900 border border-neutral-200/80 shadow-sm hover:shadow-xl transition-all duration-300 flex items-center justify-center p-2.5 sm:p-4 select-none"
          >
            {/* Background Image */}
            {cat.image ? (
              <LoadedImage
                src={cat.image}
                alt={cat.name}
                tone="dark"
                spinnerSize="sm"
                wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700 brightness-90 group-hover:brightness-95"
                fallbackLabel={cat.name}
              />
            ) : (
              <div className="absolute inset-0 bg-neutral-900" />
            )}

            {/* Dark Bottom Overlay Bar */}
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black via-black/85 to-transparent pt-6 sm:pt-8 pb-2 sm:pb-3 px-1.5 sm:px-3 flex items-end">
              <span
                title={cat.name}
                className="editorial-cat-label font-bold text-white uppercase group-hover:text-amber-200 transition-colors block w-full text-left"
              >
                {cat.name}
              </span>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Scoped CSS for single-line category labels: fluid on mobile, standard on desktop */}
      <style>{`
        .editorial-cat-label {
          white-space: nowrap !important;
          word-break: keep-all !important;
          overflow: visible !important;
          text-overflow: clip !important;
          font-size: clamp(7.5px, 2.2vw, 11px);
          letter-spacing: 0.02em;
          line-height: 1.25;
        }
        @media (min-width: 640px) {
          .editorial-cat-label {
            font-size: 0.75rem; /* text-xs */
            letter-spacing: 0.2em; /* tracking-[0.2em] */
            line-height: 1.5;
          }
        }
        @media (min-width: 768px) {
          .editorial-cat-label {
            font-size: 0.875rem; /* text-sm */
          }
        }
      `}</style>
    </section>
  );
};

