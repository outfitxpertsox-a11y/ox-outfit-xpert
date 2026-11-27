import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Search, X, ArrowUpRight } from 'lucide-react';
import { Product, CurrencyConfig } from '../types';
import { GlobalBackButton } from './GlobalBackButton';
import { LoadedImage } from './LoadedImage';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  currency: CurrencyConfig;
  onSelectProduct: (product: Product) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  isOpen,
  onClose,
  products,
  currency,
  onSelectProduct,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (typeof window !== 'undefined' && window.history.pushState) {
      window.history.pushState({ modal: 'search' }, '');
    }
    const handlePopState = () => {
      onClose();
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isOpen, onClose]);

  const filteredProducts = query.trim()
    ? products.filter((p) =>
        `${p.name} ${p.subtitle} ${p.category} ${p.description} ${p.fabric}`
          .toLowerCase()
          .includes(query.toLowerCase())
      )
    : [];

  const popularTags = ['Leather Jacket', 'Trench Coat', 'Wide Trouser', 'Sunglasses', 'Heavy Hoodie', 'Limited'];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/85 backdrop-blur-lg"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.98 }}
            transition={{ duration: 0.25 }}
            className="relative w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl p-6 sm:p-8 text-white z-10 overflow-hidden"
          >
            {/* Header & Input */}
            <div className="flex items-center space-x-3 pb-4 border-b border-neutral-800">
              <GlobalBackButton
                id="btn-close-search"
                onClick={onClose}
                ariaLabel="Back from search"
              />
              <Search className="w-5 h-5 text-neutral-400 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search collection, fabric, or item name..."
                autoFocus
                className="w-full bg-transparent text-white text-base sm:text-lg font-light placeholder-neutral-500 focus:outline-none tracking-wide"
              />
              {query && (
                <button
                  onClick={() => setQuery('')}
                  className="p-1 text-neutral-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Popular Tags */}
            {!query && (
              <div className="pt-6">
                <p className="text-xs font-mono tracking-widest text-neutral-500 uppercase mb-3">
                  POPULAR SEARCHES
                </p>
                <div className="flex flex-wrap gap-2">
                  {popularTags.map((tag) => (
                    <button
                      key={tag}
                      onClick={() => setQuery(tag)}
                      className="px-3 py-1.5 bg-neutral-800/60 hover:bg-neutral-800 border border-neutral-700/50 rounded-full text-xs text-neutral-300 hover:text-white transition-colors"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Search Results */}
            {query && (
              <div className="mt-6 max-h-[60vh] overflow-y-auto space-y-4 pr-1">
                <div className="flex items-center justify-between text-xs text-neutral-500 font-mono">
                  <span>RESULTS ({filteredProducts.length})</span>
                  <span>OX CATALOG</span>
                </div>

                {filteredProducts.length === 0 ? (
                  <div className="py-12 text-center text-neutral-500">
                    <p className="text-sm">No items found matching "{query}"</p>
                    <p className="text-xs mt-1">Try searching for 'Leather', 'Coat', or 'Trousers'</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {filteredProducts.map((product) => {
                      const displayPrice = Math.round(product.priceUSD * currency.rate);
                      return (
                        <div
                          key={product.id}
                          onClick={() => {
                            onSelectProduct(product);
                            onClose();
                          }}
                          className="group flex items-center space-x-3 p-2 rounded-lg bg-neutral-950/60 hover:bg-neutral-800 border border-neutral-800/80 transition-all cursor-pointer"
                        >
                          <LoadedImage
                            src={product.images?.[0]}
                            alt={product.name}
                            tone="dark"
                            spinnerSize="sm"
                            wrapperClassName="w-16 h-20 rounded bg-neutral-900 flex-shrink-0 overflow-hidden relative"
                            className="w-full h-full object-cover"
                            fallbackLabel={product.name}
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-neutral-400 font-mono uppercase truncate">
                              {product.category}
                            </p>
                            <h4 className="text-sm font-medium text-white group-hover:text-neutral-200 truncate">
                              {product.name}
                            </h4>
                            <p className="text-xs text-neutral-300 mt-1 font-mono">
                              {currency.symbol}{displayPrice.toLocaleString()}
                            </p>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-neutral-500 group-hover:text-white transition-colors mr-1" />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
