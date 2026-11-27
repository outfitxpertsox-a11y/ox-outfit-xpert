import React, { useState, useEffect } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import {
  subscribeToContactSettings,
  DEFAULT_CONTACT,
  subscribeToWebsitePageContents,
  DEFAULT_PAGE_CONTENTS,
} from '../services/firestoreService';
import { StoreContactSettings, WebsitePageContents } from '../types';
import { GlobalBackButton } from './GlobalBackButton';

interface FooterProps {
  onOpenAdmin?: () => void;
  onOpenSizeGuide?: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenAdmin, onOpenSizeGuide }) => {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [contactSettings, setContactSettings] = useState<StoreContactSettings>(DEFAULT_CONTACT);
  const [pageContents, setPageContents] = useState<WebsitePageContents>(DEFAULT_PAGE_CONTENTS);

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

  // Sync activeModal with browser history and Android system back navigation
  useEffect(() => {
    if (activeModal) {
      if (typeof window !== 'undefined' && window.history.pushState) {
        window.history.pushState({ footerModal: activeModal }, '');
      }
      const handlePop = () => {
        setActiveModal(null);
      };
      window.addEventListener('popstate', handlePop);
      return () => {
        window.removeEventListener('popstate', handlePop);
      };
    }
  }, [activeModal]);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (email.trim()) {
      setSubscribed(true);
      setEmail('');
    }
  };

  return (
    <footer id="main-footer" className="bg-[#FAF8F5] text-neutral-900 pt-16 pb-16 px-4 sm:px-6">
      <div className="max-w-md mx-auto flex flex-col items-center text-center space-y-10">
        
        {/* Copyright Header */}
        <div className="text-[11px] sm:text-xs font-normal tracking-[0.25em] text-neutral-900 uppercase">
          © 2026 OX
        </div>

        {/* Mailing List Section */}
        <div className="w-full space-y-6">
          <h3 className="text-xs sm:text-sm font-bold tracking-[0.2em] text-neutral-900 uppercase">
            SIGN UP TO OUR MAILING LIST FOR EXCLUSIVE ACCESS
          </h3>

          <form onSubmit={handleSubscribe} className="relative w-full max-w-sm mx-auto">
            {subscribed ? (
              <div className="py-2.5 flex items-center justify-center space-x-2 text-xs font-normal text-neutral-800 border-b border-black">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="tracking-widest uppercase">THANK YOU FOR SUBSCRIBING</span>
              </div>
            ) : (
              <div className="relative flex items-center border-b border-neutral-900">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email"
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full bg-transparent py-2.5 pr-8 text-xs font-normal text-neutral-800 placeholder-neutral-400 focus:outline-none normal-case"
                />
                <button
                  type="submit"
                  aria-label="Submit Email"
                  className="absolute right-0 top-1/2 -translate-y-1/2 text-neutral-900 hover:text-black p-1 transition-transform hover:translate-x-0.5 cursor-pointer"
                >
                  <svg className="w-3 h-3 fill-current" viewBox="0 0 24 24">
                    <path d="M5 3l14 9-14 9V3z" />
                  </svg>
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Contact Us Section */}
        <div className="space-y-2">
          <h4 className="text-[11px] sm:text-xs font-bold tracking-[0.25em] text-neutral-900 uppercase">
            CONTACT US
          </h4>
          <a
            href={`tel:${(contactSettings.whatsappNumber || '+91 63838 80014').replace(/\s+/g, '')}`}
            className="text-[11px] sm:text-xs font-normal tracking-[0.18em] text-neutral-500 hover:text-neutral-900 transition-colors uppercase block"
          >
            {contactSettings.whatsappNumber || '+91 63838 80014'}
          </a>
        </div>

        {/* For Clients Section */}
        <div className="space-y-4">
          <h4 className="text-[11px] sm:text-xs font-bold tracking-[0.25em] text-neutral-900 uppercase">
            FOR CLIENTS
          </h4>
          <div className="flex flex-col space-y-3 text-[11px] sm:text-xs font-normal tracking-[0.2em] text-neutral-500 uppercase">
            <button
              onClick={() => setActiveModal('story')}
              className="hover:text-neutral-900 transition-colors cursor-pointer"
            >
              OUR STORY
            </button>
            <button
              onClick={() => setActiveModal('visit')}
              className="hover:text-neutral-900 transition-colors cursor-pointer"
            >
              VISIT US
            </button>
            <button
              onClick={() => setActiveModal('exchange')}
              className="hover:text-neutral-900 transition-colors cursor-pointer"
            >
              EXCHANGE POLICY
            </button>
            <button
              onClick={() => setActiveModal('shipping')}
              className="hover:text-neutral-900 transition-colors cursor-pointer"
            >
              SHIPPING & DELIVERY
            </button>
            <button
              onClick={() => setActiveModal('about')}
              className="hover:text-neutral-900 transition-colors cursor-pointer"
            >
              ABOUT US
            </button>
          </div>
        </div>

        {/* Payment Methods Section */}
        <div className="space-y-3 pt-2">
          <h4 className="text-[11px] sm:text-xs font-serif font-bold tracking-[0.2em] text-neutral-900 uppercase">
            PAYMENT METHOD
          </h4>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {/* UPI */}
            <div className="h-8 px-3 bg-white border border-neutral-300 rounded flex items-center justify-center shadow-xs">
              <div className="flex items-center space-x-1.5">
                <span className="text-[11px] font-sans font-black italic tracking-tight text-[#097939]">
                  UPI
                </span>
                <div className="flex items-center -space-x-0.5">
                  <span className="w-1 h-3 bg-[#097939] -skew-x-12 rounded-[0.5px]" />
                  <span className="w-1 h-3 bg-[#EE741F] -skew-x-12 rounded-[0.5px]" />
                </div>
              </div>
            </div>

            {/* G Pay */}
            <div className="h-8 px-3 bg-white border border-neutral-300 rounded flex items-center justify-center shadow-xs">
              <span className="text-[11px] font-sans font-semibold text-neutral-800 flex items-center space-x-1">
                <span className="font-bold text-blue-600">G</span>
                <span>Pay</span>
              </span>
            </div>

            {/* Mastercard */}
            <div className="h-8 px-3 bg-white border border-neutral-300 rounded flex items-center justify-center shadow-xs">
              <div className="flex items-center -space-x-1.5">
                <div className="w-3.5 h-3.5 rounded-full bg-[#EB001B]" />
                <div className="w-3.5 h-3.5 rounded-full bg-[#F79E1B] opacity-90" />
              </div>
            </div>

            {/* VISA */}
            <div className="h-8 px-3 bg-white border border-neutral-300 rounded flex items-center justify-center shadow-xs">
              <span className="text-[11px] font-sans font-black italic tracking-tighter text-[#1A1F71]">
                VISA
              </span>
            </div>

            {/* RuPay */}
            <div className="h-8 px-3 bg-white border border-neutral-300 rounded flex items-center justify-center shadow-xs">
              <div className="flex items-center space-x-1">
                <span className="text-[11px] font-sans font-black italic tracking-tight text-[#002D62]">
                  Ru<span className="text-[#EE741F]">Pay</span>
                </span>
                <div className="flex items-center -space-x-0.5">
                  <span className="w-1 h-2.5 bg-[#EE741F] -skew-x-12" />
                  <span className="w-1 h-2.5 bg-[#00A4E4] -skew-x-12" />
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* Info Modals for Client Links */}
      {activeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white max-w-md w-full p-6 rounded-none border border-neutral-900 space-y-4 text-left">
            <div className="flex items-center space-x-3 border-b border-neutral-200 pb-3">
              <GlobalBackButton
                id="btn-footer-modal-back"
                onClick={() => setActiveModal(null)}
                ariaLabel="Back"
              />
              <h3 className="font-serif text-sm font-bold uppercase tracking-wider text-neutral-900 truncate flex-1">
                {activeModal === 'about' && (pageContents.aboutUs?.title || 'About OX')}
                {activeModal === 'exchange' && (pageContents.exchangePolicy?.title || 'Exchange Policy')}
                {activeModal === 'shipping' && (pageContents.shipping?.title || 'Shipping & Delivery')}
                {activeModal === 'story' && (pageContents.ourStory?.title || 'Our Story')}
                {activeModal === 'visit' && (pageContents.visitUs?.title || 'Visit Us')}
              </h3>
            </div>
            <div className="text-xs font-sans text-neutral-600 space-y-3 leading-relaxed max-h-60 overflow-y-auto">
              {activeModal === 'about' && (
                <div className="space-y-3 text-neutral-700">
                  <p>
                    <strong className="text-neutral-900 font-serif">OX — Outfit Xpert</strong> is a men’s clothing brand built around one simple idea: looking well dressed shouldn’t be complicated.
                  </p>
                  <p>
                    We create versatile, easy to style pieces for the modern man, from everyday essentials to elevated looks that work for college, work, weekends and everything in between.
                  </p>
                  <p>
                    Our focus is on fit, comfort, quality and effortless style, so you can build better outfits without overthinking them.
                  </p>
                  <p className="font-medium text-neutral-900">
                    OX is not about following every trend. It’s about finding your style and wearing it with confidence.
                  </p>
                </div>
              )}
              {activeModal === 'exchange' && (
                <div className="space-y-3 text-neutral-700">
                  <p className="font-medium text-neutral-900">
                    At OX, we currently offer size exchanges only. We do not provide returns or refunds for size-related issues.
                  </p>
                  <ul className="space-y-2 list-disc pl-4 text-neutral-700">
                    <li>If your size doesn’t fit, you can request an exchange for another available size.</li>
                    <li>Exchange requests must be made within 7 days of delivery.</li>
                    <li>The product must be unused, unworn and unwashed, with all original tags and packaging intact.</li>
                    <li>Exchange is subject to the availability of the requested size.</li>
                    <li>OX will take care of the shipping charges for the size exchange.</li>
                    <li>Only one size exchange per product/order is allowed.</li>
                    <li>Products that are worn, washed, altered, damaged or returned without original tags may not be eligible for exchange.</li>
                    <li>Size exchanges are subject to product availability. If the requested size is unavailable, an exchange may not be possible.</li>
                    <li>No cash refunds will be provided for size-related issues.</li>
                  </ul>
                  <p className="pt-2 text-[11.5px] text-neutral-800 border-t border-neutral-100">
                    To request an exchange, contact us through our Contact Us page with your order number and the size you would like to exchange for.
                  </p>
                </div>
              )}
              {activeModal === 'shipping' && (
                <ul className="space-y-2 list-disc pl-4 text-neutral-700">
                  <li>We currently ship across India.</li>
                  <li>Orders are processed within 1–2 business days.</li>
                  <li>Delivery usually takes 3–7 business days, depending on the location.</li>
                  <li>Once your order is shipped, you’ll receive a tracking link/details.</li>
                  <li>Delivery timelines may vary during sales, holidays, or unforeseen courier delays.</li>
                  <li>Please ensure your delivery address and contact number are correct while placing the order.</li>
                  <li>If your package arrives damaged, please contact us immediately with unboxing photos/video.</li>
                </ul>
              )}
              {activeModal === 'story' && (
                <div className="space-y-3 text-neutral-700">
                  <p>
                    OX started with a simple observation: men often have good clothes, but don’t always know how to put them together.
                  </p>
                  <p>
                    With years of experience in men’s fashion and content creation, we wanted to build something beyond just another clothing brand.
                  </p>
                  <p>
                    That’s how <strong className="text-neutral-900 font-serif">OX — Outfit Xpert</strong> was born.
                  </p>
                  <p>
                    We’re building OX to make men’s fashion simpler, more practical and more accessible, helping you understand what to wear, how to wear it and, most importantly, feel confident in it.
                  </p>
                  <p>
                    From the clothes we create to the content we share, everything comes back to one goal:
                  </p>
                  <p className="font-bold text-neutral-900 italic">
                    Help every man become his own Outfit Xpert.
                  </p>
                  <p className="pt-2 text-[11.5px] text-neutral-600 border-t border-neutral-100">
                    Explore OX and discover our latest collections at <span className="font-mono text-neutral-900 font-semibold">outfitxpert.com</span>.
                  </p>
                </div>
              )}
              {activeModal === 'visit' && (
                <div className="space-y-3 text-neutral-700">
                  <p className="font-medium text-neutral-900">
                    Come experience OX in person.
                  </p>
                  <p>
                    Visit our store, explore our latest collections, check the fits and find pieces that work for your personal style.
                  </p>
                  <div className="p-3.5 bg-neutral-50 border border-neutral-200 rounded-md space-y-1.5 font-mono text-[11.5px] text-neutral-800">
                    <p className="font-bold font-serif text-xs text-neutral-900">OX — Outfit Xpert</p>
                    <p>📍 Store Address: Available Soon / In-Store Atelier</p>
                    <p>🕐 Store Timings: 10:00 AM – 9:00 PM (Mon – Sun)</p>
                    <p>📞 Contact: {contactSettings.whatsappNumber || '+91 63838 80014'}</p>
                  </div>
                  <p className="text-[11.5px] text-neutral-600 pt-1">
                    You can also follow us on Instagram for new drops, styling ideas and everyday men’s fashion.
                  </p>
                </div>
              )}
            </div>
            <button
              onClick={() => setActiveModal(null)}
              className="w-full py-2 bg-black text-white font-mono text-xs uppercase tracking-widest hover:bg-neutral-800 cursor-pointer"
            >
              Acknowledge
            </button>
          </div>
        </div>
      )}
    </footer>
  );
};

