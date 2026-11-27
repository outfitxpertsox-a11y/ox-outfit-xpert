import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ChevronDown,
  ArrowRight,
  MapPin,
  Ruler,
  Truck,
  Search,
  RefreshCw,
  Phone,
  Info,
  BookOpen,
  Store,
  ExternalLink,
  MessageCircle,
  Clock,
  Mail,
  Navigation,
  Map,
  Package,
  AlertCircle,
} from 'lucide-react';
import { Category, CategoryItem, StoreContactSettings, WebsitePageContents, OrderDetails } from '../types';
import { LoadedImage } from './LoadedImage';
import {
  subscribeToContactSettings,
  DEFAULT_CONTACT,
  subscribeToWebsitePageContents,
  DEFAULT_PAGE_CONTENTS,
  fetchCustomerOrdersByPhone,
} from '../services/firestoreService';
import { GlobalBackButton } from './GlobalBackButton';

interface NavigationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCategory: (category: Category) => void;
  onOpenLookbook?: () => void;
  onOpenAdmin?: () => void;
  onOpenSizeGuide?: () => void;
  categories?: CategoryItem[];
}

type ActiveSection = 'shop' | 'customer' | 'ox';
type ModalType =
  | 'size_guide'
  | 'my_orders'
  | 'shipping'
  | 'track_order'
  | 'exchange'
  | 'contact'
  | 'about_ox'
  | 'our_story'
  | 'visit_us'
  | 'store_locator'
  | null;

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({
  isOpen,
  onClose,
  onSelectCategory,
  onOpenSizeGuide,
  categories = [],
}) => {
  // Main sections accordion state - all closed by default when entering the menu
  const [openSections, setOpenSections] = useState<Record<ActiveSection, boolean>>({
    shop: false,
    customer: false,
    ox: false,
  });

  // Reset all sections to closed whenever menu opens
  useEffect(() => {
    if (isOpen) {
      setOpenSections({
        shop: false,
        customer: false,
        ox: false,
      });
    }
  }, [isOpen]);

  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [contactSettings, setContactSettings] = useState<StoreContactSettings>(DEFAULT_CONTACT);
  const [pageContents, setPageContents] = useState<WebsitePageContents>(DEFAULT_PAGE_CONTENTS);
  
  // Track Order Form state
  const [trackingId, setTrackingId] = useState('');
  const [trackingStatus, setTrackingStatus] = useState<string | null>(null);

  // My Orders Direct Phone / Order ID Lookup State (no OTP required)
  const [customerPhone, setCustomerPhone] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('ox_customer_mobile') || '';
    }
    return '';
  });
  const [searchedOrders, setSearchedOrders] = useState<OrderDetails[] | null>(null);
  const [isSearchingOrders, setIsSearchingOrders] = useState<boolean>(false);
  const [ordersSearchError, setOrdersSearchError] = useState<string | null>(null);

  const loadCustomerOrders = async (inputOverride?: string) => {
    const rawQuery = (inputOverride ?? customerPhone).trim();
    const digits = rawQuery.replace(/\D/g, '').slice(-10);
    const isOrderId = /^#?(?:OX|SNT)-/i.test(rawQuery);

    if (!rawQuery || (!isOrderId && digits.length < 7)) {
      setOrdersSearchError('Please enter a valid 10-digit mobile number or Order ID.');
      setSearchedOrders(null);
      return;
    }

    const queryToUse = isOrderId ? rawQuery : digits;
    if (!isOrderId && typeof window !== 'undefined' && digits.length >= 10) {
      try {
        localStorage.setItem('ox_customer_mobile', digits);
      } catch (_) {}
    }

    setIsSearchingOrders(true);
    setOrdersSearchError(null);
    try {
      const orders = await fetchCustomerOrdersByPhone(queryToUse);
      setSearchedOrders(orders);
      if (orders.length === 0) {
        setOrdersSearchError(`No orders linked to "${isOrderId ? rawQuery.toUpperCase() : digits}" were found.`);
      }
    } catch {
      setOrdersSearchError('Failed to fetch orders. Please check your network connection.');
    } finally {
      setIsSearchingOrders(false);
    }
  };

  const handleLookupOrdersSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadCustomerOrders();
  };

  useEffect(() => {
    const unsub = subscribeToContactSettings((settings) => {
      setContactSettings(settings);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeToWebsitePageContents((contents) => {
      if (contents) setPageContents(contents);
    });
    return () => unsub();
  }, []);

  // Support browser history and Android system back navigation for customer page modals
  useEffect(() => {
    if (activeModal) {
      if (typeof window !== 'undefined' && window.history.pushState) {
        window.history.pushState({ drawerModal: activeModal }, '');
      }
      const handlePop = () => {
        setActiveModal(null);
        setTrackingStatus(null);
      };
      window.addEventListener('popstate', handlePop);
      return () => {
        window.removeEventListener('popstate', handlePop);
      };
    }
  }, [activeModal]);

  // Exclusive accordion: only open what the user clicks, closing other sections
  const toggleSection = (section: ActiveSection) => {
    setOpenSections((prev) => {
      const isCurrentlyOpen = !!prev[section];
      return {
        shop: section === 'shop' ? !isCurrentlyOpen : false,
        customer: section === 'customer' ? !isCurrentlyOpen : false,
        ox: section === 'ox' ? !isCurrentlyOpen : false,
      };
    });
  };

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingId.trim()) return;
    const cleanId = trackingId.trim().toUpperCase();
    setTrackingStatus(
      `Order #${cleanId} is currently confirmed and in process with our fulfillment team. You will receive SMS & WhatsApp tracking updates as soon as it is dispatched.`
    );
  };

  const handleOpenModal = (modal: ModalType) => {
    if (modal === 'size_guide' && onOpenSizeGuide) {
      onClose();
      onOpenSizeGuide();
      return;
    }
    setActiveModal(modal);
  };

  // Compile authoritative dynamic categories for SHOP, filtered and ordered
  const categoryItems = [
    { label: 'All', cat: 'ALL' as Category },
    { label: 'New Arrivals', cat: 'NEW' as Category },
    ...categories
      .filter((c) => c.showInShopMenu !== false)
      .slice()
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((c) => ({
        label: c.name,
        cat: (c.slug || c.name) as Category,
      })),
  ];

  const whatsappPhone = contactSettings.whatsappNumber || '+91 63838 80014';
  const cleanPhone = whatsappPhone.replace(/\D/g, '');
  const whatsappUrl =
    contactSettings.whatsappUrl && contactSettings.whatsappUrl.startsWith('http')
      ? contactSettings.whatsappUrl
      : `https://wa.me/${cleanPhone || '916383880014'}?text=${encodeURIComponent('Hello Outfit Xpert, I have an inquiry regarding my order/collections.')}`;

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-50 flex">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-black/80 backdrop-blur-md"
            />

            {/* Drawer Container */}
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 220 }}
              className="relative w-full max-w-md bg-neutral-950 text-white h-full shadow-2xl flex flex-col justify-between p-6 sm:p-8 border-r border-neutral-800 z-10 overflow-y-auto"
            >
              {/* Top Bar */}
              <div className="flex items-center justify-between pb-6 border-b border-neutral-800">
                <span className="text-xs tracking-[0.3em] uppercase text-neutral-300 font-normal">
                  OUTFIT XPERT
                </span>
                <button
                  id="btn-close-menu"
                  onClick={onClose}
                  className="p-2 text-neutral-400 hover:text-white transition-colors rounded-full hover:bg-neutral-900 focus:outline-none cursor-pointer"
                  aria-label="Close Navigation"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Main Nav Sections (01 / SHOP, 02 / CUSTOMER, 03 / OX) */}
              <div className="py-6 space-y-6 flex-1">
                {/* ================= SHOP ================= */}
                <div className="border-b border-neutral-900 pb-5">
                  <button
                    id="nav-btn-shop"
                    onClick={() => toggleSection('shop')}
                    className="w-full flex items-center justify-between py-2 text-left group cursor-pointer"
                  >
                    <span className="text-sm sm:text-base tracking-[0.25em] font-bold text-white group-hover:text-neutral-300 transition-colors uppercase">
                      SHOP
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-neutral-400 transition-transform duration-300 ${
                        openSections.shop ? 'rotate-180 text-white' : ''
                      }`}
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {openSections.shop && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="pt-3 pl-3 space-y-2.5 border-l border-neutral-800 ml-1 mt-1">
                          {categoryItems.map((item) => (
                            <button
                              key={item.label}
                              onClick={() => {
                                onSelectCategory(item.cat);
                                onClose();
                              }}
                              className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                            >
                              <span
                                style={{ whiteSpace: 'nowrap', wordBreak: 'keep-all' }}
                                className="category-single-line tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white transition-colors whitespace-nowrap truncate pr-2 min-w-0"
                              >
                                • {item.label}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* ================= CUSTOMER ================= */}
                <div className="border-b border-neutral-900 pb-5">
                  <button
                    id="nav-btn-customer"
                    onClick={() => toggleSection('customer')}
                    className="w-full flex items-center justify-between py-2 text-left group cursor-pointer"
                  >
                    <span className="text-sm sm:text-base tracking-[0.25em] font-bold text-white group-hover:text-neutral-300 transition-colors uppercase">
                      CUSTOMER
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-neutral-400 transition-transform duration-300 ${
                        openSections.customer ? 'rotate-180 text-white' : ''
                      }`}
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {openSections.customer && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="pt-3 pl-3 space-y-2.5 border-l border-neutral-800 ml-1 mt-1">
                          {/* Size Guide */}
                          <button
                            onClick={() => handleOpenModal('size_guide')}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white">
                              • Size Guide
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>

                          {/* Shipping */}
                          <button
                            onClick={() => handleOpenModal('shipping')}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white">
                              • Shipping
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>

                          {/* Track Order */}
                          <button
                            onClick={() => handleOpenModal('track_order')}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white">
                              • Track Order
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>

                          {/* Exchange Policy */}
                          <button
                            onClick={() => handleOpenModal('exchange')}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white">
                              • Exchange Policy
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>

                          {/* Contact */}
                          <button
                            onClick={() => handleOpenModal('contact')}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white">
                              • Contact
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* ================= OX ================= */}
                <div className="border-b border-neutral-900 pb-5">
                  <button
                    id="nav-btn-ox"
                    onClick={() => toggleSection('ox')}
                    className="w-full flex items-center justify-between py-2 text-left group cursor-pointer"
                  >
                    <span className="text-sm sm:text-base tracking-[0.25em] font-bold text-white group-hover:text-neutral-300 transition-colors uppercase">
                      OX
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-neutral-400 transition-transform duration-300 ${
                        openSections.ox ? 'rotate-180 text-white' : ''
                      }`}
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {openSections.ox && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="pt-3 pl-3 space-y-2.5 border-l border-neutral-800 ml-1 mt-1">
                          {/* My Orders (Direct Phone Number / Order ID Lookup) */}
                          <button
                            id="nav-btn-my-orders"
                            onClick={() => {
                              handleOpenModal('my_orders');
                              setOrdersSearchError(null);
                              const savedDigits = customerPhone.replace(/\D/g, '').slice(-10);
                              if (savedDigits.length >= 10) {
                                loadCustomerOrders(savedDigits);
                              }
                            }}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white flex items-center gap-1.5">
                              • My Orders
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>

                          {/* About Us */}
                          <button
                            onClick={() => handleOpenModal('about_ox')}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white">
                              • About Us
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>

                          {/* Our Story */}
                          <button
                            onClick={() => handleOpenModal('our_story')}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white">
                              • Our Story
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>

                          {/* Visit Us */}
                          <button
                            onClick={() => handleOpenModal('visit_us')}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white">
                              • Visit Us
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>

                          {/* Store Locator */}
                          <button
                            onClick={() => handleOpenModal('store_locator')}
                            className="group flex items-center justify-between w-full text-left text-sm sm:text-base font-normal text-neutral-300 hover:text-white transition-colors py-1 cursor-pointer"
                          >
                            <span className="tracking-[0.2em] uppercase text-neutral-300 group-hover:text-white">
                              • Store Locator
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all text-neutral-400" />
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ================= Modal Dialogs ================= */}
      {activeModal && (
        <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white max-w-lg w-full p-6 sm:p-8 rounded-2xl border border-neutral-200 shadow-2xl text-left space-y-5 animate-in fade-in zoom-in-95 duration-200 text-neutral-900 max-h-[85vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center space-x-3 sm:space-x-4 border-b border-neutral-200 pb-4">
              <GlobalBackButton
                id="btn-customer-modal-back"
                onClick={() => {
                  setActiveModal(null);
                  setTrackingStatus(null);
                }}
                ariaLabel="Back from page"
              />
              <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                {activeModal === 'my_orders' && <Package className="w-5 h-5 text-neutral-800 shrink-0" />}
                {activeModal === 'shipping' && <Truck className="w-5 h-5 text-neutral-800 shrink-0" />}
                {activeModal === 'track_order' && <Search className="w-5 h-5 text-neutral-800 shrink-0" />}
                {activeModal === 'exchange' && <RefreshCw className="w-5 h-5 text-neutral-800 shrink-0" />}
                {activeModal === 'contact' && <Phone className="w-5 h-5 text-neutral-800 shrink-0" />}
                {activeModal === 'about_ox' && <Info className="w-5 h-5 text-neutral-800 shrink-0" />}
                {activeModal === 'our_story' && <BookOpen className="w-5 h-5 text-neutral-800 shrink-0" />}
                {activeModal === 'visit_us' && <Store className="w-5 h-5 text-neutral-800 shrink-0" />}
                {activeModal === 'store_locator' && <Map className="w-5 h-5 text-neutral-800 shrink-0" />}
                <h3 className="font-serif text-base sm:text-lg font-bold uppercase tracking-wider text-neutral-900 truncate">
                  {activeModal === 'my_orders' && 'My Orders'}
                  {activeModal === 'shipping' && (pageContents.shipping?.title || 'Shipping & Delivery')}
                  {activeModal === 'track_order' && (pageContents.trackOrder?.title || 'Track Your Order')}
                  {activeModal === 'exchange' && (pageContents.exchangePolicy?.title || 'Exchange Policy')}
                  {activeModal === 'contact' && (pageContents.contact?.title || 'Contact Us')}
                  {activeModal === 'about_ox' && (pageContents.aboutUs?.title || 'About Us')}
                  {activeModal === 'our_story' && (pageContents.ourStory?.title || 'Our Story')}
                  {activeModal === 'visit_us' && (pageContents.visitUs?.title || 'Visit Us — OX Store')}
                  {activeModal === 'store_locator' && (pageContents.storeLocator?.title || 'Store Locator — OX Store')}
                </h3>
              </div>
            </div>

            {/* Modal Content */}
            <div className="text-xs sm:text-sm font-sans text-neutral-700 space-y-4 leading-relaxed">
              {/* My Orders (Direct Mobile Number / Order ID Lookup) */}
              {activeModal === 'my_orders' && (
                <div className="space-y-4">
                  <p className="text-xs text-neutral-600">
                    Enter the mobile number used during checkout (or your Order ID) to view your previous OX orders.
                  </p>

                  <form onSubmit={handleLookupOrdersSubmit} className="space-y-3">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Phone className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="my-orders-phone-input"
                          type="text"
                          value={customerPhone}
                          onChange={(e) => {
                            setCustomerPhone(e.target.value);
                            if (ordersSearchError) setOrdersSearchError(null);
                          }}
                          placeholder="10-digit mobile number or Order ID"
                          required
                          maxLength={32}
                          className="w-full pl-9.5 pr-4 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-xs sm:text-sm font-mono text-neutral-900 focus:outline-none focus:border-black"
                        />
                      </div>
                      <button
                        id="my-orders-lookup-btn"
                        type="submit"
                        disabled={isSearchingOrders || customerPhone.trim().length < 5}
                        className="px-4 sm:px-5 py-2.5 bg-black hover:bg-neutral-800 disabled:opacity-50 text-white rounded-xl text-xs font-mono font-bold uppercase tracking-wider cursor-pointer flex items-center space-x-1.5 shrink-0 transition-colors"
                      >
                        {isSearchingOrders ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>SEARCHING...</span>
                          </>
                        ) : (
                          <>
                            <Search className="w-3.5 h-3.5" />
                            <span>FIND ORDERS</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>

                  {/* Error / Not Found Notice */}
                  {ordersSearchError && (
                    <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs font-sans flex items-start space-x-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p>{ordersSearchError}</p>
                        <p className="mt-1 text-[11px] text-amber-700">
                          Need help? Reach out directly to our concierge team on WhatsApp with your Order ID or payment ID.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Orders Result List */}
                  {searchedOrders && searchedOrders.length > 0 && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between text-xs font-mono text-neutral-500 pb-1 border-b border-neutral-200">
                        <span>FOUND {searchedOrders.length} ORDER{searchedOrders.length > 1 ? 'S' : ''}</span>
                        <button
                          type="button"
                          onClick={() => loadCustomerOrders()}
                          disabled={isSearchingOrders}
                          className="inline-flex items-center gap-1 text-[11px] text-neutral-600 hover:text-black font-bold uppercase cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${isSearchingOrders ? 'animate-spin' : ''}`} />
                          <span>Refresh</span>
                        </button>
                      </div>

                      <div className="space-y-3.5 max-h-[50vh] overflow-y-auto pr-1">
                        {searchedOrders.map((ord) => {
                          const status = ord.status || 'RECEIVED';
                          const isShipped = status === 'SHIPPED';
                          const isDelivered = status === 'DELIVERED';
                          const isCancelled = status === 'CANCELLED';
                          const isProcessing = status === 'PROCESSING';

                          const payMethodRaw = String(ord.paymentMethod || '');
                          const isPaidOnline = /razorpay|upi|card|online|paid/i.test(payMethodRaw) && !/cod|cash on delivery/i.test(payMethodRaw);
                          const paymentStatusLabel = isCancelled
                            ? 'REFUND / CANCELLED'
                            : isPaidOnline
                            ? 'PAID'
                            : isDelivered
                            ? 'PAID (COD)'
                            : 'COD / DUE';

                          return (
                            <div
                              key={ord.orderId}
                              className="bg-neutral-50 border border-neutral-200 rounded-xl p-3.5 sm:p-4 space-y-3 text-neutral-900 shadow-2xs"
                            >
                              {/* Order Card Header */}
                              <div className="flex items-start justify-between gap-2 border-b border-neutral-200/70 pb-2.5">
                                <div>
                                  <span className="font-mono font-bold text-xs sm:text-sm text-neutral-900 block">
                                    #{ord.orderId}
                                  </span>
                                  <p className="text-[10px] sm:text-xs font-mono text-neutral-500 mt-0.5">
                                    {new Date(ord.createdAt || ord.date || Date.now()).toLocaleDateString('en-IN', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </p>
                                </div>

                                <div className="text-right space-y-1">
                                  <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider ${
                                        isPaidOnline
                                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                          : isCancelled
                                          ? 'bg-neutral-200 text-neutral-700 border border-neutral-300'
                                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                                      }`}
                                    >
                                      {paymentStatusLabel}
                                    </span>
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider ${
                                        isShipped
                                          ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                          : isDelivered
                                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                          : isCancelled
                                          ? 'bg-red-100 text-red-800 border border-red-200'
                                          : isProcessing
                                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                          : 'bg-blue-100 text-blue-800 border border-blue-200'
                                      }`}
                                    >
                                      {status}
                                    </span>
                                  </div>
                                  <p className="text-xs sm:text-sm font-mono font-bold text-neutral-900">
                                    Total: ₹{Number(ord.total || 0).toLocaleString('en-IN')}
                                  </p>
                                </div>
                              </div>

                              {/* DTDC Tracking Banner (if shipped or tracking ID assigned) */}
                              {(isShipped || ord.trackingId) && (
                                <div className="p-2.5 bg-indigo-50/80 border border-indigo-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                  <div className="flex items-center space-x-2">
                                    <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                                    <div>
                                      <p className="text-[11px] font-mono font-bold text-indigo-950">
                                        {isShipped ? 'Shipment Dispatched via DTDC' : 'Shipment Tracking Assigned'}
                                      </p>
                                      {ord.trackingId && (
                                        <p className="text-[10px] font-mono text-indigo-700">
                                          AWB / Tracking ID: <span className="font-bold">{ord.trackingId}</span>
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                  <a
                                    href={ord.trackingUrl || 'https://www.dtdc.com/track-your-shipment/'}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center justify-center space-x-1 px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-mono font-bold uppercase tracking-wider shrink-0 transition-colors"
                                  >
                                    <span>TRACK DTDC</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              )}

                              {/* Products List in this order */}
                              <div className="space-y-2 pt-1">
                                {ord.items?.map((item, idx) => {
                                  const unitPrice = Number((item as any).price ?? item.product?.retailPriceINR ?? item.product?.priceUSD ?? 0);
                                  return (
                                    <div key={idx} className="flex items-center space-x-3 text-xs">
                                      {item.product?.images?.[0] && (
                                        <LoadedImage
                                          src={item.product.images[0]}
                                          alt={item.product.name}
                                          tone="light"
                                          spinnerSize="sm"
                                          wrapperClassName="w-10 h-12 rounded bg-neutral-200 shrink-0 border border-neutral-200 overflow-hidden relative"
                                          className="w-full h-full object-cover"
                                        />
                                      )}
                                      <div className="flex-1 min-w-0">
                                        <p className="font-semibold text-neutral-900 truncate uppercase">
                                          {item.product?.name || 'Designer Piece'}
                                        </p>
                                        <p className="text-[11px] text-neutral-500 font-mono">
                                          Size: {item.selectedSize || 'Standard'} • Qty: {item.quantity || 1}
                                        </p>
                                      </div>
                                      <div className="text-right font-mono text-neutral-700 shrink-0">
                                        ₹{Math.round(unitPrice * (item.quantity || 1)).toLocaleString('en-IN')}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Payment Method & Customer WhatsApp help */}
                              <div className="pt-2 border-t border-neutral-200/60 flex flex-col sm:flex-row sm:items-center justify-between text-[11px] font-mono text-neutral-600 gap-2">
                                <span className="truncate max-w-xs">
                                  {payMethodRaw ? `Payment: ${payMethodRaw}` : `Deliver to: ${ord.city || 'India'}`}
                                </span>
                                <a
                                  href={`https://wa.me/${cleanPhone || '916383880014'}?text=${encodeURIComponent(
                                    `Hello Outfit Xpert, I have a query regarding my order #${ord.orderId}`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center space-x-1 text-[#075E54] hover:underline font-bold shrink-0"
                                >
                                  <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
                                  <span>Order WhatsApp Help</span>
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-neutral-100 flex items-center justify-between">
                    <p className="text-[11px] text-neutral-500">
                      Need direct concierge assistance?
                    </p>
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center space-x-1.5 text-xs font-mono text-[#075E54] hover:underline font-bold"
                    >
                      <MessageCircle className="w-4 h-4 text-[#25D366]" />
                      <span>Chat on WhatsApp</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Shipping */}
              {activeModal === 'shipping' && (
                <div className="space-y-3">
                  <p className="font-medium text-neutral-900">
                    {pageContents.shipping?.content || 'We deliver across all pin codes in India with trusted courier partners.'}
                  </p>
                  <ul className="space-y-2 list-disc pl-4 text-neutral-700">
                    <li>{pageContents.shipping?.standardDelivery || 'Orders are verified and processed within 1–2 business days.'}</li>
                    <li>{pageContents.shipping?.expressDelivery || 'Standard delivery timeline is 3–7 business days depending on destination.'}</li>
                    <li>{pageContents.shipping?.freeShippingThreshold || 'Complimentary shipping is available on qualifying orders above threshold.'}</li>
                    <li>Direct live tracking SMS and WhatsApp links are sent upon carrier dispatch.</li>
                  </ul>
                </div>
              )}

              {/* Track Order */}
              {activeModal === 'track_order' && (
                <div className="space-y-4">
                  <p className="text-neutral-600">
                    {pageContents.trackOrder?.description || 'Enter your Order ID (e.g. OX-10492) to retrieve current shipment status:'}
                  </p>
                  <form onSubmit={handleTrackSubmit} className="space-y-3">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={trackingId}
                        onChange={(e) => setTrackingId(e.target.value)}
                        placeholder="Enter Order ID or Phone"
                        required
                        className="flex-1 px-4 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                      />
                      <button
                        type="submit"
                        className="px-5 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-mono font-bold uppercase tracking-wider cursor-pointer"
                      >
                        TRACK
                      </button>
                    </div>
                  </form>

                  {trackingStatus && (
                    <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs font-sans">
                      {trackingStatus}
                    </div>
                  )}

                  <div className="pt-2 border-t border-neutral-100">
                    <p className="text-[11px] text-neutral-500 mb-2">
                      {pageContents.trackOrder?.helpText || 'Need direct courier assistance?'}
                    </p>
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center space-x-2 text-xs font-mono text-[#075E54] hover:underline font-bold"
                    >
                      <MessageCircle className="w-4 h-4 text-[#25D366]" />
                      <span>Chat with Concierge on WhatsApp</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Exchange Policy */}
              {activeModal === 'exchange' && (
                <div className="space-y-3">
                  <p className="font-medium text-neutral-900">
                    At OX, we offer hassle-free size exchanges within {pageContents.exchangePolicy?.windowDays || '7 calendar days'} of delivery.
                  </p>
                  <ul className="space-y-2 list-disc pl-4 text-neutral-700">
                    {(pageContents.exchangePolicy?.rules || [
                      'Exchange requests must be submitted within 7 calendar days of receipt.',
                      'Items must be unworn, unwashed with all original designer tags attached.',
                      'OX covers shipping pickup charges for eligible size exchanges.',
                      'To initiate an exchange, reach out with your order number via WhatsApp or call.',
                    ]).map((rule, idx) => (
                      <li key={idx}>{rule}</li>
                    ))}
                  </ul>
                  {pageContents.exchangePolicy?.notice && (
                    <p className="text-[11px] text-neutral-500 italic pt-1">
                      {pageContents.exchangePolicy.notice}
                    </p>
                  )}
                </div>
              )}

              {/* Contact Us */}
              {activeModal === 'contact' && (
                <div className="space-y-4">
                  <p className="text-neutral-700">
                    {pageContents.contact?.description || 'Our concierge and customer assistance team is available Monday through Sunday.'}
                  </p>
                  <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl space-y-2.5 font-mono text-xs text-neutral-800">
                    <div className="flex items-center space-x-2">
                      <Phone className="w-4 h-4 text-neutral-600" />
                      <a href={`tel:${cleanPhone}`} className="hover:underline font-bold">
                        {whatsappPhone}
                      </a>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Mail className="w-4 h-4 text-neutral-600" />
                      <a href={`mailto:${contactSettings.email || 'CONTACT@OXSTUDIO.COM'}`} className="hover:underline">
                        {contactSettings.email || 'CONTACT@OXSTUDIO.COM'}
                      </a>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Clock className="w-4 h-4 text-neutral-600" />
                      <span>{pageContents.contact?.supportHours || '10:00 AM – 9:00 PM IST (Mon – Sun)'}</span>
                    </div>
                  </div>

                  {pageContents.contact?.responsePromise && (
                    <p className="text-[11px] text-neutral-500 font-mono">
                      {pageContents.contact.responsePromise}
                    </p>
                  )}

                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3 bg-[#25D366] hover:bg-[#20bd5a] text-white font-mono text-xs font-bold uppercase tracking-wider rounded-xl transition-colors shadow flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 fill-current" />
                    <span>CHAT ON WHATSAPP</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {/* About OX */}
              {activeModal === 'about_ox' && (
                <div className="space-y-3 text-neutral-700">
                  {pageContents.aboutUs?.paragraphs && pageContents.aboutUs.paragraphs.length > 0 ? (
                    pageContents.aboutUs.paragraphs.map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))
                  ) : (
                    <>
                      <p>
                        <strong className="text-neutral-900 font-serif">OX — Outfit Xpert</strong> is a men’s clothing brand built around one simple idea: looking well dressed shouldn’t be complicated.
                      </p>
                      <p>
                        We create versatile, easy-to-style pieces for the modern man, from everyday essentials to elevated looks that work for college, work, weekends and everything in between.
                      </p>
                      <p>
                        Our focus is on fit, comfort, quality and effortless style, so you can build better outfits without overthinking them.
                      </p>
                    </>
                  )}
                  {pageContents.aboutUs?.footerTagline && (
                    <p className="font-medium text-neutral-900 pt-1">
                      {pageContents.aboutUs.footerTagline}
                    </p>
                  )}
                </div>
              )}

              {/* Our Story */}
              {activeModal === 'our_story' && (
                <div className="space-y-3 text-neutral-700">
                  {pageContents.ourStory?.paragraphs && pageContents.ourStory.paragraphs.length > 0 ? (
                    pageContents.ourStory.paragraphs.map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))
                  ) : (
                    <>
                      <p>
                        OX started with a simple observation: men often have good clothes, but don’t always know how to put them together.
                      </p>
                      <p>
                        With years of experience in men’s fashion and content creation, we wanted to build something beyond just another clothing brand.
                      </p>
                      <p>
                        That’s how <strong className="text-neutral-900 font-serif">OX — Outfit Xpert</strong> was born.
                      </p>
                    </>
                  )}
                  {pageContents.ourStory?.missionStatement && (
                    <p className="font-bold text-neutral-900 italic pt-1">
                      {pageContents.ourStory.missionStatement}
                    </p>
                  )}
                </div>
              )}

              {/* Visit Us */}
              {activeModal === 'visit_us' && (
                <div className="space-y-3 text-neutral-700">
                  <p className="font-medium text-neutral-900">
                    {pageContents.visitUs?.subheading || 'Come experience OX in person.'}
                  </p>
                  <p>
                    {pageContents.visitUs?.description || 'Visit our physical store, explore our latest collections, check the fits and find pieces that work for your personal style.'}
                  </p>
                  <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl space-y-2 font-mono text-xs text-neutral-800">
                    <p className="font-bold font-serif text-sm text-neutral-900">
                      {pageContents.visitUs?.storeName || 'OX STORE'}
                    </p>
                    <p className="flex items-center space-x-1.5 text-neutral-700">
                      <MapPin className="w-3.5 h-3.5 text-neutral-500" />
                      <span>{pageContents.visitUs?.locationText || 'Vellore, Tamil Nadu'}</span>
                    </p>
                    <p className="flex items-center space-x-1.5 text-neutral-700">
                      <Clock className="w-3.5 h-3.5 text-neutral-500" />
                      <span>{pageContents.visitUs?.hours || '10:00 AM – 9:00 PM (Mon – Sun)'}</span>
                    </p>
                    <p className="flex items-center space-x-1.5 text-neutral-700">
                      <Phone className="w-3.5 h-3.5 text-neutral-500" />
                      <span>{whatsappPhone}</span>
                    </p>
                  </div>
                </div>
              )}

              {/* Store Locator with Google Map Location, Name, and Address */}
              {activeModal === 'store_locator' && (
                <div className="space-y-4">
                  <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl space-y-2.5">
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[10px] font-mono tracking-widest text-neutral-400 uppercase font-semibold block">
                          {pageContents.storeLocator?.flagshipTag || 'FLAGSHIP ATELIER'}
                        </span>
                        <h4 className="font-serif font-bold text-base text-neutral-900 uppercase tracking-wide">
                          {pageContents.storeLocator?.storeName || 'OX STORE — Outfit Xpert'}
                        </h4>
                      </div>
                      <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-[10px] font-mono font-bold tracking-wider rounded-md uppercase">
                        {pageContents.storeLocator?.statusBadge || 'Open Today'}
                      </span>
                    </div>

                    <div className="space-y-1.5 font-mono text-xs text-neutral-700 pt-1">
                      <div className="flex items-start space-x-2">
                        <MapPin className="w-4 h-4 text-neutral-900 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-neutral-900">
                            {pageContents.storeLocator?.addressLine1 || 'Vellore, Tamil Nadu, India'}
                          </p>
                          <p className="text-[11px] text-neutral-500">
                            {pageContents.storeLocator?.addressLine2 || 'Main Retail District, Tamil Nadu - 632001'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        <Clock className="w-4 h-4 text-neutral-600 shrink-0" />
                        <span>{pageContents.storeLocator?.hours || '10:00 AM – 9:00 PM IST (Mon – Sun)'}</span>
                      </div>

                      <div className="flex items-center space-x-2">
                        <Phone className="w-4 h-4 text-neutral-600 shrink-0" />
                        <a href={`tel:${cleanPhone}`} className="hover:underline font-bold text-neutral-900">
                          {whatsappPhone}
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Interactive Google Map Embed */}
                  <div className="relative w-full h-52 bg-neutral-100 rounded-xl overflow-hidden border border-neutral-200 shadow-inner">
                    <iframe
                      title="OX Store Location Map"
                      src={`https://maps.google.com/maps?q=${encodeURIComponent(pageContents.storeLocator?.mapQuery || 'Vellore, Tamil Nadu, India')}&t=&z=14&ie=UTF8&iwloc=&output=embed`}
                      className="w-full h-full border-0"
                      loading="lazy"
                      allowFullScreen
                      referrerPolicy="no-referrer-when-downgrade"
                    />
                  </div>

                  {/* Quick Map & Direction Action Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <a
                      href="https://www.google.com/maps/search/?api=1&query=Vellore+Tamil+Nadu"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-3 px-4 bg-black hover:bg-neutral-800 text-white font-mono text-xs font-bold uppercase tracking-wider rounded-xl transition-all shadow flex items-center justify-center space-x-2 cursor-pointer text-center"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>GET DIRECTIONS</span>
                      <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
                    </a>

                    <a
                      href={`tel:${cleanPhone}`}
                      className="py-3 px-4 bg-neutral-100 hover:bg-neutral-200 text-neutral-900 font-mono text-xs font-bold uppercase tracking-wider rounded-xl transition-colors flex items-center justify-center space-x-2 cursor-pointer text-center"
                    >
                      <Phone className="w-3.5 h-3.5 text-neutral-700" />
                      <span>CALL STORE</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Close Button */}
            <div className="pt-2">
              <button
                onClick={() => {
                  setActiveModal(null);
                  setTrackingStatus(null);
                }}
                className="w-full py-2.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-mono text-xs font-bold uppercase tracking-wider rounded-xl transition-colors cursor-pointer"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
