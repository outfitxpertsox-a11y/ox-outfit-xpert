import React, { useState, useEffect } from 'react';
import {
  Store,
  FileText,
  Phone,
  Mail,
  MapPin,
  Save,
  CheckCircle,
  AlertCircle,
  Receipt,
  Percent,
  CreditCard,
  Banknote,
  QrCode,
  ShieldCheck,
  RefreshCw,
  ShoppingBag,
  Package,
  Plus,
  Trash2,
  ArrowUpDown,
} from 'lucide-react';
import { StoreProfileSettings, PackagingItem, StorefrontSortOption } from '../types';
import {
  subscribeToStoreProfile,
  saveStoreProfileToFirestore,
  DEFAULT_STORE_PROFILE,
  subscribeToPackagingItems,
  savePackagingItemsToFirestore,
  DEFAULT_PACKAGING_ITEMS,
  subscribeToStorefrontSortSettings,
  saveStorefrontSortSettingsToFirestore,
} from '../services/firestoreService';

interface StoreSettingsManagerProps {
  onShowNotification?: (msg: string) => void;
  onClose?: () => void;
}

export const StoreSettingsManager: React.FC<StoreSettingsManagerProps> = ({
  onShowNotification,
  onClose,
}) => {
  const [profile, setProfile] = useState<StoreProfileSettings>(DEFAULT_STORE_PROFILE);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Packaging / Store Consumables State
  const [packagingItems, setPackagingItems] = useState<PackagingItem[]>(DEFAULT_PACKAGING_ITEMS);
  const [isSavingPackaging, setIsSavingPackaging] = useState(false);
  const [packagingSaveSuccess, setPackagingSaveSuccess] = useState(false);

  // Storefront Product Sorting State
  const [storefrontDefaultSort, setStorefrontDefaultSort] = useState<StorefrontSortOption>('featured');

  useEffect(() => {
    const unsubProfile = subscribeToStoreProfile((loaded) => {
      if (loaded) {
        setProfile(loaded);
        if (loaded.defaultStorefrontSort) {
          setStorefrontDefaultSort(loaded.defaultStorefrontSort);
        }
      }
    });
    const unsubSort = subscribeToStorefrontSortSettings((loadedSort) => {
      if (loadedSort && loadedSort.defaultSort) {
        setStorefrontDefaultSort(loadedSort.defaultSort);
      }
    });
    return () => {
      unsubProfile();
      unsubSort();
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeToPackagingItems((loaded) => {
      if (loaded && loaded.length > 0) {
        setPackagingItems(loaded);
      }
    });
    return () => unsub();
  }, []);

  const handleInputChange = (field: keyof StoreProfileSettings, value: any) => {
    setProfile((prev) => ({
      ...prev,
      [field]: value,
    }));
    setSaveSuccess(false);
  };

  const handlePaymentMethodToggle = (method: 'cash' | 'upi' | 'card') => {
    setProfile((prev) => ({
      ...prev,
      enabledPaymentMethods: {
        cash: prev.enabledPaymentMethods?.cash ?? true,
        upi: prev.enabledPaymentMethods?.upi ?? true,
        card: prev.enabledPaymentMethods?.card ?? true,
        [method]: !prev.enabledPaymentMethods?.[method],
      },
    }));
    setSaveSuccess(false);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!profile.storeName.trim()) {
      setErrorMessage('Store name cannot be empty');
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    try {
      const updatedProfile = {
        ...profile,
        defaultStorefrontSort: storefrontDefaultSort,
      };
      const ok = await saveStoreProfileToFirestore(updatedProfile);
      await saveStorefrontSortSettingsToFirestore({
        defaultSort: storefrontDefaultSort,
      });
      if (ok) {
        setSaveSuccess(true);
        if (onShowNotification) {
          onShowNotification('Store settings and storefront sorting updated successfully!');
        }
        setTimeout(() => setSaveSuccess(false), 4000);
      } else {
        setErrorMessage('Failed to save settings to Firestore.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error saving settings');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdatePackagingItem = (idx: number, field: keyof PackagingItem, value: any) => {
    setPackagingItems((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      return next;
    });
    setPackagingSaveSuccess(false);
  };

  const handleAddPackagingItem = () => {
    const newItem: PackagingItem = {
      id: `pack_${Date.now()}`,
      name: 'New Packaging Item',
      costPerPieceINR: 10,
      active: true,
      category: 'OTHER',
      notes: '',
    };
    setPackagingItems((prev) => [...prev, newItem]);
    setPackagingSaveSuccess(false);
  };

  const handleDeletePackagingItem = (idx: number) => {
    setPackagingItems((prev) => prev.filter((_, i) => i !== idx));
    setPackagingSaveSuccess(false);
  };

  const handleSavePackaging = async () => {
    setIsSavingPackaging(true);
    try {
      const ok = await savePackagingItemsToFirestore(packagingItems);
      if (ok) {
        setPackagingSaveSuccess(true);
        if (onShowNotification) {
          onShowNotification('Packaging consumables updated! New costs apply only to future sales.');
        }
        setTimeout(() => setPackagingSaveSuccess(false), 4000);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error saving packaging consumables');
    } finally {
      setIsSavingPackaging(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-amber-400 font-mono text-xs uppercase tracking-wider mb-1">
            <Store className="w-4 h-4" />
            <span>Store Configuration & Receipt Branding</span>
          </div>
          <h2 className="text-xl font-serif text-white uppercase tracking-wider">
            Store Management / Settings
          </h2>
          <p className="text-xs font-mono text-neutral-400 mt-1 max-w-2xl">
            Edit store identity, GSTIN, receipt headers, footers, tax rates, and exchange policies directly without code modifications.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          {saveSuccess && (
            <div className="flex items-center space-x-1.5 text-emerald-400 font-mono text-xs bg-emerald-950/60 border border-emerald-800 px-3 py-1.5 rounded-lg">
              <CheckCircle className="w-4 h-4" />
              <span>SAVED LIVE</span>
            </div>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="flex items-center space-x-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-mono text-xs font-bold px-5 py-2.5 rounded-xl transition-all shadow-md cursor-pointer uppercase tracking-wider"
          >
            {isSaving ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{isSaving ? 'SAVING...' : 'SAVE SETTINGS'}</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="p-4 bg-red-950/80 border border-red-700 rounded-xl text-red-200 text-xs font-mono flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Grid: Settings Form (Left) & Live Receipt Preview (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT: Editable Settings Form */}
        <div className="lg:col-span-7 space-y-6">
          {/* Card 1: Store Information */}
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center space-x-2 pb-3 border-b border-neutral-800 text-white font-mono text-xs uppercase tracking-wider font-bold">
              <Store className="w-4 h-4 text-amber-400" />
              <span>1. Store Identity & Legal Information</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5">
                  Store / Brand Name *
                </label>
                <input
                  type="text"
                  value={profile.storeName}
                  onChange={(e) => handleInputChange('storeName', e.target.value)}
                  placeholder="e.g. OX ATELIER"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5">
                  Tagline / Sub-Brand
                </label>
                <input
                  type="text"
                  value={profile.tagline || ''}
                  onChange={(e) => handleInputChange('tagline', e.target.value)}
                  placeholder="e.g. High Fashion & Luxury Apparel"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5">
                  Physical Store Address *
                </label>
                <textarea
                  rows={2}
                  value={profile.address}
                  onChange={(e) => handleInputChange('address', e.target.value)}
                  placeholder="e.g. 14B Fashion Avenue, Indiranagar, Bengaluru - 560038"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5">
                  Store Phone Number *
                </label>
                <input
                  type="text"
                  value={profile.phone}
                  onChange={(e) => handleInputChange('phone', e.target.value)}
                  placeholder="e.g. +91 63838 80014"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5">
                  Store Official Email
                </label>
                <input
                  type="email"
                  value={profile.email}
                  onChange={(e) => handleInputChange('email', e.target.value)}
                  placeholder="e.g. CONTACT@OXSTUDIO.COM"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5">
                  GSTIN / Tax ID *
                </label>
                <input
                  type="text"
                  value={profile.gstin}
                  onChange={(e) => handleInputChange('gstin', e.target.value)}
                  placeholder="e.g. 29AABCU9603R1ZM"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5">
                  Default Apparel GST Rate (%)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="28"
                    value={profile.defaultTaxRate ?? 5}
                    onChange={(e) => handleInputChange('defaultTaxRate', Number(e.target.value))}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none pr-8"
                  />
                  <Percent className="w-3.5 h-3.5 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Receipt Customization & Thermal Printer Settings */}
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
              <div className="flex items-center space-x-2 text-white font-mono text-xs uppercase tracking-wider font-bold">
                <Receipt className="w-4 h-4 text-amber-400" />
                <span>2. Thermal Receipt & Bill Layout</span>
              </div>
              <span className="text-[10px] font-mono text-neutral-400 bg-neutral-900 px-2 py-0.5 rounded border border-neutral-800">
                POS Billing
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* Left Column: Settings Form */}
              <div className="space-y-4">
                {/* Paper Width Selection */}
                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Thermal Receipt Paper Width *
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleInputChange('receiptPaperWidth', '58mm')}
                      className={`p-2.5 rounded-lg border text-center transition-all cursor-pointer ${
                        (profile.receiptPaperWidth || '80mm') === '58mm'
                          ? 'bg-amber-400/15 border-amber-400 text-amber-300 font-bold'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      <span className="block font-mono text-xs font-bold">58 mm</span>
                      <span className="text-[9px] font-mono text-neutral-400 block mt-0.5">Mobile / Mini</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInputChange('receiptPaperWidth', '80mm')}
                      className={`p-2.5 rounded-lg border text-center transition-all cursor-pointer ${
                        (profile.receiptPaperWidth || '80mm') === '80mm'
                          ? 'bg-amber-400/15 border-amber-400 text-amber-300 font-bold'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      <span className="block font-mono text-xs font-bold">80 mm</span>
                      <span className="text-[9px] font-mono text-emerald-400 block mt-0.5">Standard POS</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInputChange('receiptPaperWidth', 'custom')}
                      className={`p-2.5 rounded-lg border text-center transition-all cursor-pointer ${
                        profile.receiptPaperWidth === 'custom'
                          ? 'bg-amber-400/15 border-amber-400 text-amber-300 font-bold'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      <span className="block font-mono text-xs font-bold">Custom</span>
                      <span className="text-[9px] font-mono text-neutral-400 block mt-0.5">Variable mm</span>
                    </button>
                  </div>

                  {profile.receiptPaperWidth === 'custom' && (
                    <div className="mt-2.5 p-3 bg-neutral-900/80 border border-neutral-700 rounded-lg">
                      <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                        Custom Printable Width (mm, range 40–120):
                      </label>
                      <input
                        type="number"
                        min="40"
                        max="120"
                        value={profile.customReceiptWidthMM ?? 80}
                        onChange={(e) => handleInputChange('customReceiptWidthMM', Number(e.target.value))}
                        className="w-full bg-neutral-950 border border-neutral-700 rounded px-3 py-1.5 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5">
                    Receipt Header Title
                  </label>
                  <input
                    type="text"
                    value={profile.receiptHeader}
                    onChange={(e) => handleInputChange('receiptHeader', e.target.value)}
                    placeholder="e.g. TAX INVOICE / CASH MEMO"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[11px] font-mono uppercase text-neutral-400">
                      Receipt Footer Note (Customizable)
                    </label>
                    <span className="text-[10px] font-mono text-emerald-400">
                      No forced &quot;Thank you, visit again&quot;
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={profile.receiptFooter}
                    onChange={(e) => handleInputChange('receiptFooter', e.target.value)}
                    placeholder="e.g. Size exchanges welcomed within 7 days with original tags intact. Follow @outfitxpert"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none resize-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5">
                    Exchange / Return Policy (Printed on Bill)
                  </label>
                  <textarea
                    rows={2}
                    value={profile.returnExchangePolicy || ''}
                    onChange={(e) => handleInputChange('returnExchangePolicy', e.target.value)}
                    placeholder="e.g. Exchanges within 7 days with original garment tags intact. Non-refundable."
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none resize-none"
                  />
                </div>
              </div>

              {/* Right Column: Live Thermal Receipt Preview */}
              <div className="bg-neutral-900/60 p-4 rounded-xl border border-neutral-800 flex flex-col items-center">
                <div className="w-full flex items-center justify-between pb-2 mb-3 border-b border-neutral-800 text-[10px] font-mono text-neutral-400 uppercase tracking-widest">
                  <span>Live Receipt Preview</span>
                  <span className="text-amber-400 font-bold">
                    {profile.receiptPaperWidth === '58mm'
                      ? '58 mm Roll (~48mm printable)'
                      : profile.receiptPaperWidth === 'custom'
                      ? `${profile.customReceiptWidthMM || 80} mm Custom`
                      : '80 mm Roll (~72mm printable)'}
                  </span>
                </div>

                {/* Simulated Thermal Paper Container */}
                <div
                  className={`bg-white text-neutral-900 p-4 rounded shadow-md border border-neutral-200 transition-all font-mono space-y-3 ${
                    profile.receiptPaperWidth === '58mm' ? 'max-w-[250px] text-[10px]' : 'max-w-[340px] text-xs'
                  }`}
                  style={{ width: '100%' }}
                >
                  {/* Header */}
                  <div className="text-center space-y-0.5 border-b border-dashed border-neutral-300 pb-2">
                    <p className="font-serif font-bold tracking-widest uppercase text-sm">
                      {profile.storeName || 'OX ATELIER'}
                    </p>
                    {profile.tagline && (
                      <p className="text-[9px] uppercase tracking-wider text-neutral-600">
                        {profile.tagline}
                      </p>
                    )}
                    <p className="text-[9px] text-neutral-600 leading-tight">
                      {profile.address || 'Fashion District, Tamil Nadu'}
                    </p>
                    <p className="text-[9px] text-neutral-600">
                      Tel: {profile.phone || '+91 63838 80014'}
                    </p>
                    {profile.gstin && (
                      <p className="text-[9px] text-neutral-600 font-bold">
                        GSTIN: {profile.gstin}
                      </p>
                    )}
                    <p className="font-bold uppercase tracking-wider pt-1 text-[10px]">
                      {profile.receiptHeader || 'TAX INVOICE / CASH MEMO'}
                    </p>
                    <p className="text-[9px] text-neutral-400">
                      BILL #OX-POS-20261029-0042 • 14:35 IST
                    </p>
                  </div>

                  {/* Sample Items */}
                  <div className="space-y-1.5 border-b border-dashed border-neutral-300 pb-2">
                    <div className="flex justify-between font-bold">
                      <span>OX Silk Linen Shirt (M)</span>
                      <span>₹2,499</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>OX Tailored Trousers (32)</span>
                      <span>₹1,999</span>
                    </div>
                  </div>

                  {/* Totals */}
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>₹4,498</span>
                    </div>
                    <div className="flex justify-between text-neutral-600 text-[10px]">
                      <span>GST ({profile.defaultTaxRate ?? 5}%)</span>
                      <span>₹{Math.round(4498 * ((profile.defaultTaxRate ?? 5) / 100))}</span>
                    </div>
                    <div className="flex justify-between font-bold text-sm border-t border-dashed border-neutral-300 pt-1">
                      <span>NET AMOUNT PAID</span>
                      <span>₹{Math.round(4498 * (1 + (profile.defaultTaxRate ?? 5) / 100))}</span>
                    </div>
                    <div className="flex justify-between text-[10px] text-neutral-500">
                      <span>Payment Method</span>
                      <span>UPI / QR</span>
                    </div>
                  </div>

                  {/* Footer & Policy */}
                  <div className="text-center text-[9px] text-neutral-600 border-t border-dashed border-neutral-300 pt-2 space-y-1">
                    {profile.receiptFooter ? (
                      <p className="leading-tight">{profile.receiptFooter}</p>
                    ) : null}
                    {profile.returnExchangePolicy ? (
                      <p className="font-bold leading-tight text-neutral-800">
                        {profile.returnExchangePolicy}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Accepted In-Store Payment Methods */}
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center space-x-2 pb-3 border-b border-neutral-800 text-white font-mono text-xs uppercase tracking-wider font-bold">
              <CreditCard className="w-4 h-4 text-amber-400" />
              <span>3. Accepted POS Payment Channels</span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { id: 'cash', label: 'CASH', icon: Banknote },
                { id: 'upi', label: 'UPI / QR', icon: QrCode },
                { id: 'card', label: 'DEBIT / CREDIT', icon: CreditCard },
              ].map((m) => {
                const Icon = m.icon;
                const isEnabled = profile.enabledPaymentMethods?.[m.id as 'cash' | 'upi' | 'card'] ?? true;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handlePaymentMethodToggle(m.id as any)}
                    className={`p-3.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                      isEnabled
                        ? 'bg-amber-400/10 border-amber-400/60 text-white'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-500 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <Icon className={`w-4 h-4 ${isEnabled ? 'text-amber-400' : 'text-neutral-500'}`} />
                      <span className={`w-2 h-2 rounded-full ${isEnabled ? 'bg-emerald-400' : 'bg-neutral-600'}`} />
                    </div>
                    <span className="font-mono text-xs font-bold">{m.label}</span>
                    <span className="text-[10px] font-mono text-neutral-400 mt-0.5">
                      {isEnabled ? 'Active in POS' : 'Disabled'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card: Storefront Product Sorting */}
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center space-x-2 pb-3 border-b border-neutral-800 text-white font-mono text-xs uppercase tracking-wider font-bold">
              <ArrowUpDown className="w-4 h-4 text-amber-400" />
              <span>Storefront Product Sorting</span>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-neutral-400 font-sans">
                Select the default order in which products are arranged for customers on the storefront catalogue.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {[
                  { id: 'featured', label: '1. Default / Manual Product Order', desc: 'OX manual catalogue order' },
                  { id: 'price-asc', label: '2. Price: Low to High', desc: 'Lowest selling price first (₹)' },
                  { id: 'price-desc', label: '3. Price: High to Low', desc: 'Highest selling price first (₹)' },
                  { id: 'newest', label: '4. Newest First', desc: 'New arrivals displayed first' },
                ].map((opt) => {
                  const isSelected = storefrontDefaultSort === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setStorefrontDefaultSort(opt.id as StorefrontSortOption);
                        setSaveSuccess(false);
                      }}
                      className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-amber-400/10 border-amber-400/60 text-white shadow-sm'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-mono text-xs font-bold text-white">{opt.label}</span>
                        <span className={`w-2 h-2 rounded-full ${isSelected ? 'bg-amber-400' : 'bg-neutral-700'}`} />
                      </div>
                      <p className="text-[11px] text-neutral-400">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Card 4: Packaging / Store Consumables (Bags, Covers, Boxes) */}
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
              <div className="flex items-center space-x-2 text-white font-mono text-xs uppercase tracking-wider font-bold">
                <ShoppingBag className="w-4 h-4 text-amber-400" />
                <span>4. Packaging & Store Consumables</span>
              </div>
              <button
                type="button"
                onClick={handleAddPackagingItem}
                className="flex items-center space-x-1 px-3 py-1 bg-neutral-800 hover:bg-neutral-700 text-amber-300 rounded-lg text-[11px] font-mono font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Consumable</span>
              </button>
            </div>

            <div className="p-3 bg-neutral-900/60 rounded-xl border border-neutral-800 text-[11px] font-mono text-neutral-400">
              <span className="text-amber-400 font-bold">Historical Cost Integrity:</span> The cost per piece configured here applies strictly to future sales. Past sales permanently retain their original cost recorded at checkout.
            </div>

            <div className="space-y-3">
              {packagingItems.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="p-3.5 bg-neutral-900 border border-neutral-800 rounded-xl space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex-1">
                      <label className="text-[10px] font-mono uppercase text-neutral-400 block mb-1">
                        Consumable Item Name
                      </label>
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => handleUpdatePackagingItem(idx, 'name', e.target.value)}
                        placeholder="e.g. Shopping Bag, Garment Cover"
                        className="w-full bg-black border border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div className="w-32">
                      <label className="text-[10px] font-mono uppercase text-neutral-400 block mb-1">
                        Cost / Piece (₹)
                      </label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1.5 text-neutral-400 font-mono text-xs">₹</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={item.costPerPieceINR}
                          onChange={(e) =>
                            handleUpdatePackagingItem(idx, 'costPerPieceINR', Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full bg-black border border-neutral-700 rounded-lg pl-6 pr-2 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-amber-400 font-bold"
                        />
                      </div>
                    </div>
                    <div className="flex items-center space-x-2 pt-4">
                      <button
                        type="button"
                        onClick={() => handleUpdatePackagingItem(idx, 'active', !item.active)}
                        className={`px-2.5 py-1.5 rounded-lg text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                          item.active
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
                        }`}
                      >
                        {item.active ? 'ACTIVE' : 'INACTIVE'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePackagingItem(idx)}
                        className="p-1.5 bg-red-950/40 hover:bg-red-900/60 text-red-400 rounded-lg border border-red-800/40 transition-colors cursor-pointer"
                        title="Delete item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={item.notes || ''}
                      onChange={(e) => handleUpdatePackagingItem(idx, 'notes', e.target.value)}
                      placeholder="Optional notes (e.g. 50 GSM non-woven bag, matte black branded)"
                      className="w-full bg-black/60 border border-neutral-800 rounded-lg px-3 py-1 text-[11px] font-mono text-neutral-400 placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 flex items-center justify-between">
              {packagingSaveSuccess ? (
                <span className="text-emerald-400 font-mono text-xs flex items-center space-x-1">
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Packaging Saved Successfully!</span>
                </span>
              ) : (
                <span className="text-neutral-500 text-[11px] font-mono">
                  {packagingItems.length} packaging consumables configured
                </span>
              )}
              <button
                type="button"
                onClick={handleSavePackaging}
                disabled={isSavingPackaging}
                className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-mono text-xs font-bold rounded-xl transition-all shadow-md flex items-center space-x-1.5 cursor-pointer uppercase tracking-wider"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingPackaging ? 'Saving...' : 'Save Packaging Costs'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: Live Thermal Receipt Preview */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 sticky top-6">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800 mb-4">
              <div className="flex items-center space-x-2">
                <Receipt className="w-4 h-4 text-emerald-400" />
                <span className="font-mono text-xs text-white uppercase font-bold tracking-wider">
                  Live Thermal Receipt Preview
                </span>
              </div>
              <span className="px-2 py-0.5 bg-neutral-800 rounded text-[10px] font-mono text-neutral-400 uppercase">
                80mm Thermal Paper
              </span>
            </div>

            {/* Paper Simulation */}
            <div className="bg-white text-neutral-900 p-5 rounded-lg font-mono text-xs shadow-2xl space-y-3 border border-neutral-200">
              {/* Receipt Header */}
              <div className="text-center space-y-1 pb-3 border-b border-dashed border-neutral-400">
                <h3 className="font-bold text-base tracking-widest uppercase text-black">
                  {profile.storeName || 'OX ATELIER'}
                </h3>
                {profile.tagline && (
                  <p className="text-[11px] font-semibold text-neutral-700 uppercase tracking-wider">
                    {profile.tagline}
                  </p>
                )}
                <p className="text-[11px] font-semibold text-neutral-700 max-w-xs mx-auto leading-snug">
                  {profile.address}
                </p>
                <p className="text-[11px] font-semibold text-neutral-700">
                  Tel: {profile.phone}
                </p>
                <p className="text-[11px] text-black font-bold">
                  GSTIN: {profile.gstin}
                </p>
                <div className="pt-2">
                  <span className="inline-block border border-neutral-900 px-2 py-0.5 text-[11px] font-bold text-black uppercase">
                    {profile.receiptHeader || 'TAX INVOICE / CASH MEMO'}
                  </span>
                </div>
              </div>

              {/* Bill Meta */}
              <div className="text-[11px] font-semibold text-neutral-700 space-y-0.5 pb-2 border-b border-dashed border-neutral-300">
                <div className="flex justify-between gap-2">
                  <span>Bill No: OX-POS-20261007-0042</span>
                  <span>Date: 07-Oct-2026</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Cashier: Store Cashier</span>
                  <span>Time: 04:30 PM</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Customer: Rahul Sharma</span>
                  <span>Ph: +91 98765 43210</span>
                </div>
              </div>

              {/* Sample Items Table */}
              <div className="text-[11px] font-semibold text-neutral-700 space-y-1 pb-2 border-b border-dashed border-neutral-300">
                <div className="flex justify-between font-bold text-black border-b border-neutral-200 pb-1">
                  <span>ITEM / SIZE</span>
                  <span>QTY</span>
                  <span>PRICE</span>
                  <span>TOTAL</span>
                </div>
                <div className="flex justify-between">
                  <span className="truncate max-w-[140px]">MONOLITH OVERCOAT [L]</span>
                  <span>1</span>
                  <span>₹2,499</span>
                  <span className="font-bold text-black">₹2,499</span>
                </div>
                <div className="flex justify-between">
                  <span className="truncate max-w-[140px]">RAW EDGE HOODIE [M]</span>
                  <span>1</span>
                  <span>₹1,899</span>
                  <span className="font-bold text-black">₹1,899</span>
                </div>
              </div>

              {/* Totals */}
              <div className="text-xs font-semibold text-neutral-700 space-y-1 pb-2 border-b border-dashed border-neutral-400">
                <div className="flex justify-between">
                  <span>Subtotal (2 items):</span>
                  <span>₹4,398</span>
                </div>
                <div className="flex justify-between">
                  <span>CGST (2.5%) + SGST (2.5%):</span>
                  <span>₹220</span>
                </div>
                <div className="flex justify-between text-base font-bold text-black pt-1 border-t border-neutral-200">
                  <span>NET TOTAL:</span>
                  <span>₹4,398</span>
                </div>
                <div className="flex justify-between text-[11px] font-semibold text-neutral-700">
                  <span>Payment Mode:</span>
                  <span className="font-bold text-black">UPI / GOOGLE PAY</span>
                </div>
              </div>

              {/* Receipt Footer */}
              <div className="text-center text-[11px] font-semibold text-neutral-700 space-y-1 pt-1">
                <p>{profile.receiptFooter}</p>
                {profile.returnExchangePolicy && (
                  <p className="font-bold uppercase text-[10px] text-black">
                    Policy: {profile.returnExchangePolicy}
                  </p>
                )}
                <p className="text-[10px] font-semibold text-neutral-600 pt-1">
                  *** THANK YOU — VISIT AGAIN ***
                </p>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-neutral-800 flex items-center justify-between text-xs font-mono text-neutral-400">
              <span className="flex items-center space-x-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Instant In-Store Sync</span>
              </span>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="text-amber-400 hover:text-amber-300 font-bold uppercase underline cursor-pointer"
              >
                Apply Changes
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
