import React from 'react';
import { LOOKBOOK_IMAGES, PRODUCTS } from '../data/products';
import { Product } from '../types';
import { ArrowUpRight } from 'lucide-react';
import { LoadedImage } from './LoadedImage';

interface LookbookSectionProps {
  onSelectProductById: (productId: string) => void;
}

export const LookbookSection: React.FC<LookbookSectionProps> = ({
  onSelectProductById,
}) => {
  return (
    <section id="lookbook-section" className="py-20 px-4 sm:px-8 bg-white border-t border-neutral-200">
      <div className="max-w-7xl mx-auto space-y-12">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between border-b border-neutral-200 pb-6">
          <div>
            <span className="text-xs font-mono tracking-[0.3em] text-neutral-500 uppercase">
              EDITORIAL CAMPAIGN
            </span>
            <h2 className="text-2xl sm:text-4xl font-serif font-light text-neutral-900 uppercase tracking-wider mt-1">
              RUNWAY LOOKBOOK 2026
            </h2>
          </div>
          <p className="text-xs text-neutral-600 font-mono mt-3 md:mt-0 max-w-sm">
            Captured in Studio 04 Paris. High-contrast monochrome tailoring and grain leather outerwear.
          </p>
        </div>

        {/* Lookbook Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {LOOKBOOK_IMAGES.map((item, idx) => (
            <div
              key={idx}
              className="group relative bg-neutral-900 rounded-2xl overflow-hidden border border-neutral-800 hover:border-neutral-700 transition-all duration-500 cursor-pointer"
              onClick={() => onSelectProductById(item.itemRef)}
            >
              <div className="aspect-[4/5] w-full overflow-hidden bg-neutral-950 relative">
                <LoadedImage
                  src={item.url}
                  alt={item.title}
                  tone="dark"
                  wrapperClassName="relative w-full h-full overflow-hidden"
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700 ease-out"
                  fallbackLabel={item.title}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent pointer-events-none" />
              </div>

              {/* Overlay Content */}
              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8 flex items-end justify-between">
                <div>
                  <span className="text-xs font-mono text-neutral-400 tracking-widest uppercase">
                    {item.subtitle}
                  </span>
                  <h3 className="text-lg sm:text-xl font-serif text-white uppercase tracking-wide mt-1">
                    {item.title}
                  </h3>
                </div>

                <button className="p-3 bg-white text-black rounded-full hover:bg-neutral-200 transition-transform group-hover:scale-110 shadow-xl flex items-center justify-center">
                  <ArrowUpRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
