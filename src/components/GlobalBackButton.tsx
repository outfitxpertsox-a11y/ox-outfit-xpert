import React from 'react';
import { ArrowLeft } from 'lucide-react';

export interface GlobalBackButtonProps {
  onClick?: () => void;
  label?: string;
  className?: string;
  id?: string;
  ariaLabel?: string;
}

/**
 * GlobalBackButton
 * 
 * Shared, reusable Back button component displayed consistently across EVERY
 * customer-facing inner page of the website:
 * - Category Pages
 * - Customer & OX Pages (About Us, Our Story, Visit Us, Store Locator, Shipping, Exchange, Track Order, Contact)
 * - Size Guide Page / Modal
 * - Product Quick View / Product Detail Page
 * 
 * Features:
 * - Identical ArrowLeft icon, size, styling, position, spacing, and behavior.
 * - WCAG AA compliant touch target (>= 44px on mobile & desktop).
 * - Luxury editorial visual design fitting OX Atelier aesthetic.
 * - Seamless integration with browser history & Android system back navigation.
 */
export const GlobalBackButton: React.FC<GlobalBackButtonProps> = ({
  onClick,
  label = 'Back',
  className = '',
  id = 'btn-global-back',
  ariaLabel,
}) => {
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (onClick) {
      onClick();
    } else if (typeof window !== 'undefined' && window.history.state && window.history.length > 1) {
      window.history.back();
    } else if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  return (
    <button
      id={id}
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel || label || 'Go back'}
      title={ariaLabel || label || 'Go back'}
      className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 min-w-[44px] min-h-[44px] rounded-full text-neutral-900 bg-neutral-100 hover:bg-neutral-200 active:scale-95 transition-all duration-150 border border-neutral-300/80 shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-black cursor-pointer shrink-0 group ${className}`}
    >
      <ArrowLeft className="w-5 h-5 stroke-[2] text-neutral-900 transition-transform group-hover:-translate-x-0.5" />
      <span className="sr-only">{label}</span>
    </button>
  );
};
