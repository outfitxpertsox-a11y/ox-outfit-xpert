import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Bookmark, Trash2, ShoppingBag, ArrowRight } from 'lucide-react';
import { WishlistItem, CurrencyConfig, Product } from '../types';
import { GlobalBackButton } from './GlobalBackButton';
import { LoadedImage } from './LoadedImage';

interface WishlistDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  wishlistItems: WishlistItem[];
  currency: CurrencyConfig;
  onRemoveFromWishlist: (product: Product) => void;
  onQuickView: (product: Product) => void;
}

export const WishlistDrawer: React.FC<WishlistDrawerProps> = ({
  isOpen,
  onClose,
  wishlistItems,
  currency,
  onRemoveFromWishlist,
  onQuickView,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    if (typeof window !== 'undefined' && window.history.pushState) {
      window.history.pushState({ modal: 'wishlist' }, '');
    }
    const handlePopState = () => {
      onClose();
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />

          {/* Drawer Container */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 260 }}
            className="relative w-full max-w-md bg-neutral-950 text-white h-full shadow-2xl flex flex-col justify-between z-10 border-l border-neutral-800"
          >
            {/* Header */}
            <div className="p-5 sm:p-6 border-b border-neutral-800 flex items-center justify-between">
              <div className="flex items-center space-x-3 sm:space-x-4">
                <GlobalBackButton
                  id="btn-close-wishlist"
                  onClick={onClose}
                  ariaLabel="Back from wishlist"
                />
                <div className="flex items-center space-x-2">
                  <Bookmark className="w-5 h-5 text-neutral-300 fill-white" />
                  <h3 className="text-sm font-bold tracking-[0.2em] uppercase text-white">
                    SAVED WISHLIST ({wishlistItems.length})
                  </h3>
                </div>
              </div>
            </div>

            {/* Content List */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {wishlistItems.length === 0 ? (
                <div className="py-20 text-center text-neutral-500 space-y-3">
                  <Bookmark className="w-12 h-12 mx-auto stroke-1 opacity-40 text-neutral-400" />
                  <p className="text-sm font-normal uppercase tracking-wider">YOUR WISHLIST IS EMPTY</p>
                  <p className="text-xs text-neutral-600 font-normal">Save items while browsing to revisit later</p>
                </div>
              ) : (
                wishlistItems.map(({ product }) => {
                  const displayPrice = Math.round(product.priceUSD * currency.rate);
                  return (
                    <div
                      key={product.id}
                      className="flex space-x-4 p-3 bg-neutral-900/60 rounded-xl border border-neutral-800/80 items-center justify-between"
                    >
                      <div
                        className="flex space-x-3 items-center cursor-pointer flex-1 min-w-0"
                        onClick={() => {
                          onQuickView(product);
                          onClose();
                        }}
                      >
                        <LoadedImage
                          src={product.images?.[0]}
                          alt={product.name}
                          tone="dark"
                          spinnerSize="sm"
                          wrapperClassName="w-16 h-20 rounded-lg bg-neutral-950 flex-shrink-0 overflow-hidden relative"
                          className="w-full h-full object-cover"
                          fallbackLabel={product.name}
                        />
                        <div className="min-w-0">
                          <p className="text-[10px] text-neutral-500 uppercase tracking-wider font-normal">
                            {product.category}
                          </p>
                          <h4 className="text-xs font-bold text-white truncate">
                            {product.name}
                          </h4>
                          <p className="text-xs font-normal text-neutral-300 mt-1">
                            {currency.symbol}{displayPrice.toLocaleString()}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col space-y-2">
                        <button
                          onClick={() => {
                            onQuickView(product);
                            onClose();
                          }}
                          className="p-2 bg-white text-black rounded-lg text-xs hover:bg-neutral-200 transition-colors"
                          title="View / Select Size"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onRemoveFromWishlist(product)}
                          className="p-2 text-neutral-500 hover:text-red-400 transition-colors"
                          title="Remove from wishlist"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-6 border-t border-neutral-800 bg-neutral-950">
              <button
                onClick={onClose}
                className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 text-white font-mono text-xs tracking-widest uppercase rounded-xl border border-neutral-800 transition-colors flex items-center justify-center space-x-2"
              >
                <span>CONTINUE BROWSING</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
