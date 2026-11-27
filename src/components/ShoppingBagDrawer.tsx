import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Trash2, Plus, Minus, ShoppingCart, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import { CartItem, CurrencyConfig, DeliverySettings, ShopTheLookItem, Product } from '../types';
import { subscribeToDeliverySettings, subscribeToLooks } from '../services/firestoreService';
import { calculateComboDiscount } from '../utils/comboDiscount';
import { getProductVariantStock } from '../utils/cartUtils';
import { DEFAULT_LOOKS } from '../constants/lookDefaults';
import { GlobalBackButton } from './GlobalBackButton';
import { LoadedImage } from './LoadedImage';

interface ShoppingBagDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  allProducts?: Product[];
  currency: CurrencyConfig;
  onUpdateQuantity: (index: number, newQty: number) => void;
  onRemoveItem: (index: number) => void;
  onProceedToCheckout: (appliedPromo?: string) => void;
  looks?: ShopTheLookItem[];
  comboDiscountAmountINR?: number;
}

export const ShoppingBagDrawer: React.FC<ShoppingBagDrawerProps> = ({
  isOpen,
  onClose,
  cartItems,
  allProducts,
  currency,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
  looks: looksProp,
  comboDiscountAmountINR,
}) => {
  const [promoCode, setPromoCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(0); // e.g., 0.1 for 10% off
  const [promoMessage, setPromoMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [deliverySettings, setDeliverySettings] = useState<DeliverySettings | null>(null);
  const [internalLooks, setInternalLooks] = useState<ShopTheLookItem[]>(() => {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('ox_cache_looks');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (_) {}
      }
    }
    return [];
  });

  useEffect(() => {
    const unsubDelivery = subscribeToDeliverySettings((settings) => {
      setDeliverySettings(settings);
    });
    const unsubLooks = subscribeToLooks((items) => {
      setInternalLooks(items || []);
    });
    return () => {
      unsubDelivery();
      unsubLooks();
    };
  }, []);

  const activeLooks = looksProp && looksProp.length > 0 ? looksProp : internalLooks;

  // Dynamically resolve live products for all cart items to guarantee newly edited prices in Admin reflect immediately
  const activeCartItems = useMemo(() => {
    let cachedCatalog: Product[] = [];
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('ox_cache_products');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) cachedCatalog = parsed;
        }
      } catch (_) {}
    }

    return cartItems.map((item) => {
      const live =
        (allProducts && allProducts.find((p) => p && p.id === item.product?.id)) ||
        cachedCatalog.find((p) => p && p.id === item.product?.id);

      if (live) {
        const livePrice =
          typeof live.retailPriceINR === 'number' && live.retailPriceINR > 0
            ? live.retailPriceINR
            : typeof live.priceUSD === 'number' && live.priceUSD > 0
            ? live.priceUSD
            : item.product.retailPriceINR ?? item.product.priceUSD ?? 0;

        return {
          ...item,
          product: {
            ...item.product,
            ...live,
            retailPriceINR: livePrice,
            priceUSD: livePrice,
          },
        };
      }
      return item;
    });
  }, [cartItems, allProducts]);

  const rawSubtotalINR = activeCartItems.reduce(
    (sum, item) => sum + (item.product.retailPriceINR || item.product.priceUSD || 0) * item.quantity,
    0
  );

  const resolvedDiscountINR = typeof comboDiscountAmountINR === 'number' && comboDiscountAmountINR > 0
    ? comboDiscountAmountINR
    : 100;

  // Evaluate eligible shirt + trouser combos (configured discount per matched pair, no double counting)
  const comboDiscountResult = useMemo(() => {
    return calculateComboDiscount(activeCartItems, activeLooks, resolvedDiscountINR);
  }, [activeCartItems, activeLooks, resolvedDiscountINR]);

  const comboDiscountINR = comboDiscountResult.discountINR;
  const promoDiscountINR = Math.round(rawSubtotalINR * appliedDiscount);
  const totalDiscountINR = comboDiscountINR + promoDiscountINR;
  const finalSubtotalINR = Math.max(0, rawSubtotalINR - totalDiscountINR);

  const displayRawSubtotal = Math.round(rawSubtotalINR * currency.rate);
  const displayComboDiscount = Math.round(comboDiscountINR * currency.rate);
  const displayPromoDiscount = Math.round(promoDiscountINR * currency.rate);
  const displaySubtotal = Math.round(finalSubtotalINR * currency.rate);

  // Delivery rules - exactly based on admin configured threshold (default: 1000)
  const freeShippingThreshold = deliverySettings
    ? Math.round(deliverySettings.freeDeliveryThresholdINR * currency.rate)
    : Math.round(1000 * currency.rate);

  const isFreeDeliveryQualified = Boolean(
    deliverySettings?.enableFreeShipping &&
    (displaySubtotal >= freeShippingThreshold || (deliverySettings && deliverySettings.flatFeeINR === 0))
  );

  const standardFee = deliverySettings
    ? Math.round(deliverySettings.flatFeeINR * currency.rate)
    : Math.round(150 * currency.rate);

  const deliveryFee = isFreeDeliveryQualified ? 0 : standardFee;

  const totalAmount = displaySubtotal + deliveryFee;

  const amountToFreeShipping = Math.max(0, freeShippingThreshold - displaySubtotal);
  const freeShippingProgressPercent = isFreeDeliveryQualified
    ? 100
    : Math.min(100, Math.max(8, (displaySubtotal / Math.max(1, freeShippingThreshold)) * 100));

  // Check for any stock issues in cart
  const itemsWithStockIssues = useMemo(() => {
    return cartItems.filter((item) => {
      const availableStock = getProductVariantStock(item.product, item.selectedSize);
      return availableStock <= 0 || item.quantity > availableStock;
    });
  }, [cartItems]);

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    setPromoMessage(null);
    const code = promoCode.trim().toUpperCase();
    if (!code) return;

    if (code === 'OXLAUNCH' || code === 'OX10' || code === 'SAINT10' || code === 'WELCOME10') {
      setAppliedDiscount(0.1);
      setPromoMessage({ text: 'Promo code applied! 10% off', isError: false });
    } else if (code === 'OX20' || code === 'SAINT20' || code === 'VIP20') {
      setAppliedDiscount(0.2);
      setPromoMessage({ text: 'VIP code applied! 20% off', isError: false });
    } else if (code === 'FREESHIP') {
      setAppliedDiscount(0.05);
      setPromoMessage({ text: 'Code applied! Extra discount + Free Delivery', isError: false });
    } else {
      setPromoMessage({ text: 'Invalid promo code', isError: true });
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (typeof window !== 'undefined' && window.history.pushState) {
      window.history.pushState({ modal: 'cart' }, '');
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
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          />

          {/* Drawer Box */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 280 }}
            className="relative w-full max-w-md bg-white text-neutral-900 h-full shadow-2xl flex flex-col justify-between z-10 font-sans"
          >
            {/* Header */}
            <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-neutral-100 flex items-center justify-between">
              <div className="flex items-center space-x-3 sm:space-x-4">
                <GlobalBackButton
                  id="btn-close-cart"
                  onClick={onClose}
                  ariaLabel="Back to shopping"
                />
                <h2 className="text-sm sm:text-base font-bold tracking-wider uppercase text-neutral-900 flex items-center space-x-2">
                  <span>SHOPPING CART</span>
                </h2>
              </div>
            </div>

            {/* Free Shipping Progress Banner */}
            <div className="px-6 py-4 bg-white border-b border-neutral-100 space-y-2">
              <div className="flex items-center space-x-1.5 text-emerald-700 text-xs sm:text-sm font-medium">
                <ShieldCheck className="w-4 h-4 text-emerald-600 stroke-[2] flex-shrink-0" />
                <span>
                  {isFreeDeliveryQualified
                    ? 'You qualify for Free Shipping!'
                    : `Add ${currency.symbol}${amountToFreeShipping.toLocaleString()} more for Free Shipping!`}
                </span>
              </div>
              <div className="w-full h-1 bg-neutral-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-black transition-all duration-500 rounded-full"
                  style={{ width: `${freeShippingProgressPercent}%` }}
                />
              </div>
            </div>

            {/* Item List */}
            <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-neutral-100 space-y-4">
              {cartItems.length === 0 ? (
                <div className="py-24 text-center text-neutral-400 space-y-3">
                  <ShoppingCart className="w-12 h-12 mx-auto stroke-1 text-neutral-300" />
                  <p className="text-sm font-medium uppercase tracking-wider text-neutral-600">
                    YOUR SHOPPING CART IS EMPTY
                  </p>
                  <button
                    onClick={onClose}
                    className="mt-2 text-xs font-semibold text-black underline uppercase tracking-wider hover:text-neutral-700 cursor-pointer"
                  >
                    CONTINUE SHOPPING
                  </button>
                </div>
              ) : (
                activeCartItems.map((item, idx) => {
                  const itemUnitPrice = Math.round(
                    (item.product.retailPriceINR || item.product.priceUSD || 0) * currency.rate
                  );
                  const itemTotalPrice = itemUnitPrice * item.quantity;
                  
                  // Calculate stock available for this specific item size
                  const availableStock = getProductVariantStock(item.product, item.selectedSize);
                  const isMaxStockReached = item.quantity >= availableStock;

                  return (
                    <div
                      key={`${item.product.id}-${item.selectedSize}-${item.selectedColor}-${idx}`}
                      className="pt-4 first:pt-0 flex space-x-4 items-start"
                    >
                      {/* Product Thumbnail */}
                      <LoadedImage
                        src={item.product?.images?.[0]}
                        alt={item.product?.name || 'Product'}
                        tone="light"
                        spinnerSize="sm"
                        wrapperClassName="w-20 h-24 sm:w-22 sm:h-26 rounded-lg bg-neutral-100 flex-shrink-0 border border-neutral-100 overflow-hidden relative"
                        className="w-full h-full object-cover"
                        fallbackLabel={item.product?.name}
                      />

                      {/* Item Details */}
                      <div className="flex-1 flex flex-col justify-between min-h-[96px] min-w-0">
                        <div>
                          <div className="flex justify-between items-start">
                            <h4 className="text-sm font-medium text-neutral-900 truncate pr-2">
                              {item.product.name}
                            </h4>
                            <button
                              onClick={() => onRemoveItem(idx)}
                              className="text-neutral-400 hover:text-neutral-700 transition-colors p-1 -mr-1 cursor-pointer"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-4 h-4 stroke-[1.5]" />
                            </button>
                          </div>
                          <div className="flex items-center space-x-2 mt-0.5">
                            {item.selectedSize && (
                              <p className="text-xs text-neutral-500 font-normal">
                                Size: <span className="text-neutral-700 uppercase font-medium">{item.selectedSize}</span>
                              </p>
                            )}
                            {availableStock <= 0 ? (
                              <span className="text-[10px] font-mono text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded font-bold">
                                Sold Out
                              </span>
                            ) : item.quantity > availableStock ? (
                              <span className="text-[10px] font-mono text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded font-bold">
                                Exceeds available stock
                              </span>
                            ) : isMaxStockReached ? (
                              <span className="text-[10px] font-mono text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                {availableStock <= 3 ? `Only ${availableStock} left (Max in bag)` : 'Max Limit Reached'}
                              </span>
                            ) : availableStock - item.quantity <= 3 ? (
                              <span className="text-[10px] font-mono text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                Only {availableStock - item.quantity} left
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {/* Bottom Row: Stepper & Price */}
                        <div className="flex items-center justify-between mt-3">
                          {/* Quantity Selector */}
                          <div className="flex items-center space-x-2 border border-neutral-300 rounded-md px-2 py-1 bg-white">
                            <button
                              onClick={() => onUpdateQuantity(idx, item.quantity - 1)}
                              className="text-neutral-600 hover:text-black p-0.5 cursor-pointer"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3 h-3 stroke-[2]" />
                            </button>
                            <span className="text-xs font-medium text-neutral-900 px-2 min-w-[16px] text-center">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() => onUpdateQuantity(idx, item.quantity + 1)}
                              disabled={isMaxStockReached}
                              className={`p-0.5 transition-colors ${
                                isMaxStockReached
                                  ? 'text-neutral-300 cursor-not-allowed opacity-50'
                                  : 'text-neutral-600 hover:text-black cursor-pointer'
                              }`}
                              title={
                                isMaxStockReached
                                  ? availableStock <= 3
                                    ? `Only ${availableStock} left in stock (Max in bag)`
                                    : 'Maximum available quantity reached'
                                  : 'Increase quantity'
                              }
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3 h-3 stroke-[2]" />
                            </button>
                          </div>

                          {/* Item Price */}
                          <span className="text-sm sm:text-base font-normal text-neutral-900">
                            {currency.symbol}{itemTotalPrice.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Summary & Checkout */}
            {cartItems.length > 0 && (
              <div className="p-6 border-t border-neutral-100 bg-white space-y-4">
                {/* Promo Code Form */}
                <form onSubmit={handleApplyPromo} className="flex space-x-2">
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    placeholder="Promo Code (OXLAUNCH)"
                    className="flex-1 bg-white border border-neutral-200 rounded-md px-3.5 py-2.5 text-xs sm:text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-400 uppercase"
                  />
                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-900 rounded-md text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex-shrink-0"
                  >
                    APPLY
                  </button>
                </form>

                {promoMessage && (
                  <p
                    className={`text-[11px] font-normal ${
                      promoMessage.isError ? 'text-red-500' : 'text-emerald-700'
                    }`}
                  >
                    {promoMessage.text}
                  </p>
                )}

                {/* Subtotal & Delivery Breakdown */}
                <div className="space-y-2 pt-2 border-t border-neutral-100 text-sm">
                  <div className="flex justify-between text-neutral-600">
                    <span className="font-normal">
                      {comboDiscountINR > 0 ? 'Original Subtotal' : 'Subtotal'}
                    </span>
                    <span className={`font-normal ${comboDiscountINR > 0 ? 'line-through text-neutral-400' : 'text-neutral-900'}`}>
                      {currency.symbol}{displayRawSubtotal.toLocaleString()}
                    </span>
                  </div>

                  {/* Look Combo Savings: -₹100 */}
                  {comboDiscountINR > 0 && (
                    <div className="flex items-center justify-between text-emerald-700 bg-emerald-50/90 px-2.5 py-1.5 rounded-lg border border-emerald-200 text-xs sm:text-sm font-medium">
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          Look Combo Savings: -{currency.symbol}{displayComboDiscount.toLocaleString()}
                          {comboDiscountResult.matchedPairsCount > 1 ? ` (${comboDiscountResult.matchedPairsCount} pairs)` : ''}
                        </span>
                      </span>
                      <span className="font-bold">
                        -{currency.symbol}{displayComboDiscount.toLocaleString()}
                      </span>
                    </div>
                  )}

                  {/* Promo Code Discount */}
                  {promoDiscountINR > 0 && (
                    <div className="flex justify-between text-emerald-700 text-xs sm:text-sm">
                      <span className="font-normal">Promo Discount ({promoCode.trim().toUpperCase()})</span>
                      <span className="font-semibold">
                        -{currency.symbol}{displayPromoDiscount.toLocaleString()}
                      </span>
                    </div>
                  )}

                  {comboDiscountINR > 0 && (
                    <div className="flex justify-between text-neutral-600">
                      <span className="font-normal">Discounted Subtotal</span>
                      <span className="font-semibold text-neutral-900">
                        {currency.symbol}{displaySubtotal.toLocaleString()}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between text-neutral-600">
                    <span className="font-normal">Delivery</span>
                    <span className="font-normal text-neutral-900">
                      {deliveryFee === 0 ? 'FREE' : `${currency.symbol}${deliveryFee.toLocaleString()}`}
                    </span>
                  </div>
                  <div className="border-t border-neutral-100 pt-2 flex justify-between text-base text-neutral-900">
                    <span className="font-bold uppercase tracking-wider">Total</span>
                    <span className="font-bold text-neutral-900">
                      {currency.symbol}{totalAmount.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Stock Warning Banner if any items exceed stock */}
                {itemsWithStockIssues.length > 0 && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-md text-[11px] font-mono text-red-700 space-y-1">
                    <p className="font-bold flex items-center space-x-1">
                      <span>⚠️ INSUFFICIENT STOCK IN CART</span>
                    </p>
                    <p>
                      One or more items in your bag exceed available stock or are sold out. Please adjust quantities or remove out-of-stock pieces to proceed to checkout.
                    </p>
                  </div>
                )}

                {/* Checkout Trigger */}
                <button
                  id="btn-proceed-checkout"
                  disabled={itemsWithStockIssues.length > 0}
                  onClick={() => {
                    if (itemsWithStockIssues.length > 0) return;
                    onProceedToCheckout(appliedDiscount > 0 && promoCode.trim() ? promoCode.trim() : undefined);
                    onClose();
                  }}
                  className={`w-full py-4 text-xs font-bold uppercase tracking-widest rounded-none transition-colors flex items-center justify-center space-x-2 shadow-sm ${
                    itemsWithStockIssues.length > 0
                      ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed'
                      : 'bg-black text-white hover:bg-neutral-800 cursor-pointer'
                  }`}
                >
                  <span>{itemsWithStockIssues.length > 0 ? 'ADJUST ITEMS TO CHECKOUT' : 'CHECKOUT'}</span>
                  <ArrowRight className="w-4 h-4 stroke-[2]" />
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

