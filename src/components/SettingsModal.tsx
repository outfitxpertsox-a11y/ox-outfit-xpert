import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Check, Globe, LayoutGrid, Sliders } from 'lucide-react';
import { Currency } from '../types';
import { CURRENCIES } from '../data/products';
import { GlobalBackButton } from './GlobalBackButton';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedCurrency: Currency;
  onSelectCurrency: (currency: Currency) => void;
  gridCols: number;
  onChangeGridCols: (cols: number) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  selectedCurrency,
  onSelectCurrency,
  gridCols,
  onChangeGridCols,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    if (typeof window !== 'undefined' && window.history.pushState) {
      window.history.pushState({ modal: 'settings' }, '');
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-md"
          />

          {/* Modal Box */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="relative w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-xl p-6 sm:p-8 text-white z-10 shadow-2xl"
          >
            <div className="flex items-center space-x-3 sm:space-x-4 pb-6 border-b border-neutral-800">
              <GlobalBackButton
                id="btn-close-settings"
                onClick={onClose}
                ariaLabel="Back from preferences"
              />
              <div className="flex items-center space-x-2">
                <Sliders className="w-4 h-4 text-neutral-400" />
                <h3 className="text-sm font-serif tracking-widest uppercase">
                  STORE PREFERENCES
                </h3>
              </div>
            </div>

            <div className="py-6 space-y-6">
              {/* Currency Switcher */}
              <div>
                <label className="flex items-center space-x-2 text-xs font-mono tracking-wider text-neutral-400 uppercase mb-3">
                  <Globe className="w-3.5 h-3.5" />
                  <span>REGIONAL CURRENCY</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(CURRENCIES) as Currency[]).map((currKey) => {
                    const info = CURRENCIES[currKey];
                    const isSelected = selectedCurrency === currKey;
                    return (
                      <button
                        key={currKey}
                        onClick={() => onSelectCurrency(currKey)}
                        className={`flex items-center justify-between px-4 py-3 rounded-lg border text-xs font-mono transition-all ${
                          isSelected
                            ? 'bg-white text-black border-white font-bold shadow'
                            : 'bg-neutral-950/60 text-neutral-300 border-neutral-800 hover:border-neutral-600'
                        }`}
                      >
                        <span>{info.label}</span>
                        {isSelected && <Check className="w-4 h-4 text-black" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Grid Density */}
              <div>
                <label className="flex items-center space-x-2 text-xs font-mono tracking-wider text-neutral-400 uppercase mb-3">
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>CATALOG LAYOUT DENSITY</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Large (2 Cols)', cols: 2 },
                    { label: 'Standard (3 Cols)', cols: 3 },
                    { label: 'Dense (4 Cols)', cols: 4 },
                  ].map((option) => (
                    <button
                      key={option.cols}
                      onClick={() => onChangeGridCols(option.cols)}
                      className={`px-3 py-2.5 rounded-lg border text-[11px] font-mono transition-all ${
                        gridCols === option.cols
                          ? 'bg-neutral-200 text-black border-neutral-200 font-bold'
                          : 'bg-neutral-950/60 text-neutral-400 border-neutral-800 hover:border-neutral-700'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Shipping info */}
              <div className="p-4 bg-neutral-950/80 rounded-lg border border-neutral-800/80 text-xs text-neutral-400 space-y-1">
                <p className="font-semibold text-neutral-200">Express Worldwide Delivery</p>
                <p className="text-[11px]">Duty-free worldwide delivery via DHL Express with signature confirmation.</p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full py-3 bg-white text-black font-semibold text-xs tracking-widest uppercase rounded-lg hover:bg-neutral-200 transition-colors"
            >
              APPLY SETTINGS
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
