import React, { useEffect, useState } from 'react';
import { Menu, Search, Bookmark, ShoppingCart } from 'lucide-react';
import { GlobalBackButton } from './GlobalBackButton';

interface HeaderProps {
  onOpenMenu: () => void;
  onOpenSearch: () => void;
  onOpenSettings?: () => void;
  onOpenWishlist: () => void;
  onOpenCart: () => void;
  onOpenAdmin?: () => void;
  cartCount: number;
  wishlistCount: number;
  isScrolled: boolean;
  onLogoClick: () => void;
  isCategoryPage?: boolean;
  onBack?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenMenu,
  onOpenSearch,
  onOpenWishlist,
  onOpenCart,
  cartCount,
  wishlistCount,
  isScrolled,
  onLogoClick,
  isCategoryPage = false,
  onBack,
}) => {
  const [animateCart, setAnimateCart] = useState(false);

  // Trigger pulse/bump animation when cartCount increases
  useEffect(() => {
    if (cartCount > 0) {
      setAnimateCart(true);
      const timer = setTimeout(() => setAnimateCart(false), 600);
      return () => clearTimeout(timer);
    }
  }, [cartCount]);
  return (
    <header
      id="main-header"
      className={`fixed top-0 left-0 right-0 z-40 transition-colors duration-300 px-4 sm:px-8 py-3.5 sm:py-4 flex items-center justify-between border-b ${
        isScrolled
          ? 'bg-white/95 text-neutral-900 backdrop-blur-md border-neutral-200 shadow-sm'
          : 'bg-transparent text-white drop-shadow-md border-transparent'
      }`}
    >
      {/* Left Action Group */}
      <div className="flex items-center space-x-3 sm:space-x-5">
        {isCategoryPage ? (
          <>
            <GlobalBackButton
              id="btn-category-back-arrow"
              onClick={onBack}
              ariaLabel="Back to home"
            />

            <button
              id="btn-category-open-search"
              onClick={onOpenSearch}
              className={`p-1.5 transition-colors duration-200 focus:outline-none flex items-center justify-center cursor-pointer ${
                isScrolled ? 'text-neutral-800 hover:text-black' : 'text-neutral-200 hover:text-white'
              }`}
              aria-label="Search Catalog"
              title="Search Catalog"
            >
              <Search className="w-5 h-5 sm:w-6 sm:h-6 stroke-[1.75]" />
            </button>
          </>
        ) : (
          <>
            <button
              id="btn-open-menu"
              onClick={onOpenMenu}
              className={`p-1.5 transition-colors duration-200 focus:outline-none ${
                isScrolled ? 'text-neutral-800 hover:text-black' : 'text-neutral-200 hover:text-white'
              }`}
              aria-label="Open Navigation Menu"
            >
              <Menu className="w-5 h-5 sm:w-6 sm:h-6 stroke-[1.75]" />
            </button>

            <button
              id="btn-open-search"
              onClick={onOpenSearch}
              className={`p-1.5 transition-colors duration-200 focus:outline-none ${
                isScrolled ? 'text-neutral-800 hover:text-black' : 'text-neutral-200 hover:text-white'
              }`}
              aria-label="Search Catalog"
            >
              <Search className="w-5 h-5 sm:w-6 sm:h-6 stroke-[1.75]" />
            </button>
          </>
        )}
      </div>

      {/* Center Logo */}
      <button
        id="btn-brand-logo"
        onClick={onLogoClick}
        className="group relative focus:outline-none text-center"
      >
        <span
          className={`text-xl sm:text-2xl md:text-3xl font-light tracking-[0.3em] uppercase font-serif transition-colors duration-200 ${
            isScrolled ? 'text-neutral-900 group-hover:text-black' : 'text-white/95 group-hover:text-white'
          }`}
        >
          OX
        </span>
      </button>

      {/* Right Action Group */}
      <div className="flex items-center space-x-3 sm:space-x-5">
        <button
          id="btn-open-wishlist"
          onClick={onOpenWishlist}
          className={`relative p-1.5 transition-colors duration-200 focus:outline-none ${
            isScrolled ? 'text-neutral-800 hover:text-black' : 'text-neutral-200 hover:text-white'
          }`}
          aria-label="Wishlist"
        >
          <Bookmark className="w-5 h-5 sm:w-6 sm:h-6 stroke-[1.75]" />
          {wishlistCount > 0 && (
            <span
              id="wishlist-badge"
              className={`absolute -top-1 -right-1 w-4 h-4 text-[10px] font-bold rounded-full flex items-center justify-center ${
                isScrolled ? 'bg-black text-white' : 'bg-white text-black border border-black'
              }`}
            >
              {wishlistCount}
            </span>
          )}
        </button>

        <button
          id="btn-open-cart"
          onClick={onOpenCart}
          className={`relative p-1.5 transition-all duration-200 focus:outline-none flex items-center justify-center ${
            animateCart ? 'scale-115' : 'scale-100'
          } ${
            isScrolled ? 'text-neutral-800 hover:text-black' : 'text-neutral-200 hover:text-white'
          }`}
          aria-label={`Shopping Cart (${cartCount} items)`}
          title={`Cart: ${cartCount} items`}
        >
          <ShoppingCart className="w-5 h-5 sm:w-6 sm:h-6 stroke-[1.75]" />
          <span
            id="cart-badge"
            className={`absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 text-[10px] font-mono font-bold rounded-full flex items-center justify-center shadow-lg transition-all duration-200 ${
              animateCart
                ? 'scale-125 bg-amber-400 text-black ring-2 ring-amber-400/70 font-extrabold'
                : cartCount > 0
                ? isScrolled
                  ? 'bg-black text-white ring-1 ring-white/20'
                  : 'bg-white text-black ring-1 ring-black/20'
                : isScrolled
                ? 'bg-neutral-200 text-neutral-600'
                : 'bg-white/20 text-white backdrop-blur-sm'
            }`}
          >
            {cartCount > 99 ? '99+' : cartCount}
          </span>
        </button>
      </div>
    </header>
  );
};
