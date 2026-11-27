import React, { useState } from 'react';
import {
  Sparkles,
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  Upload,
  Image as ImageIcon,
  CheckCircle,
  AlertCircle,
  X,
  Search,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { Product, CurrencyConfig, ShopTheLookItem, WebsiteCustomizationSettings } from '../types';
import {
  saveLookToFirestore,
  deleteLookFromFirestore,
  subscribeToWebsiteCustomization,
  saveWebsiteCustomizationToFirestore,
  DEFAULT_WEBSITE_CUSTOMIZATION,
  getLastFirestoreError,
} from '../services/firestoreService';
import { compressImageFile } from '../utils/imageCompressor';

interface ShopTheLookManagerProps {
  looks: ShopTheLookItem[];
  products: Product[];
  currency: CurrencyConfig;
  onRefreshLooks?: () => void;
  showNotification: (msg: string, isError?: boolean) => void;
  websiteCustomization?: WebsiteCustomizationSettings;
  onUpdateWebsiteCustomization?: (settings: WebsiteCustomizationSettings) => void;
}

export const ShopTheLookManager: React.FC<ShopTheLookManagerProps> = ({
  looks,
  products,
  currency,
  onRefreshLooks,
  showNotification,
  websiteCustomization,
  onUpdateWebsiteCustomization,
}) => {
  const [localLooks, setLocalLooks] = useState<ShopTheLookItem[]>(looks || []);
  const [updatingLookId, setUpdatingLookId] = useState<string | null>(null);

  React.useEffect(() => {
    if (looks) {
      setLocalLooks(looks);
    }
  }, [looks]);

  const [localCustomization, setLocalCustomization] = useState<WebsiteCustomizationSettings>(() => {
    return websiteCustomization || DEFAULT_WEBSITE_CUSTOMIZATION;
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLook, setEditingLook] = useState<Partial<ShopTheLookItem> | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [shirtSearchQuery, setShirtSearchQuery] = useState('');
  const [trouserSearchQuery, setTrouserSearchQuery] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Dynamic Combo Discount Amount State
  const currentDiscountINR = localCustomization.text?.shopTheLookDiscountINR ?? 100;
  const currentBadgeText = localCustomization.text?.shopTheLookBadgeText || `SAVE ₹${currentDiscountINR}`;
  const [discountInput, setDiscountInput] = useState<number>(currentDiscountINR);
  const [badgeInput, setBadgeInput] = useState<string>(currentBadgeText);
  const [isSavingDiscount, setIsSavingDiscount] = useState(false);

  React.useEffect(() => {
    if (websiteCustomization) {
      setLocalCustomization(websiteCustomization);
      setDiscountInput(websiteCustomization.text?.shopTheLookDiscountINR ?? 100);
      setBadgeInput(websiteCustomization.text?.shopTheLookBadgeText || `SAVE ₹${websiteCustomization.text?.shopTheLookDiscountINR ?? 100}`);
      return;
    }
    const unsub = subscribeToWebsiteCustomization((settings) => {
      setLocalCustomization(settings);
      setDiscountInput(settings.text?.shopTheLookDiscountINR ?? 100);
      setBadgeInput(settings.text?.shopTheLookBadgeText || `SAVE ₹${settings.text?.shopTheLookDiscountINR ?? 100}`);
    });
    return () => unsub();
  }, [websiteCustomization]);

  const activeCount = localLooks.filter((l) => l.visible !== false).length;

  const handleSaveComboDiscountSettings = async () => {
    const validAmount = Number(discountInput) >= 0 ? Number(discountInput) : 100;
    const resolvedBadge = badgeInput.trim() ? badgeInput.trim() : `SAVE ₹${validAmount}`;
    setIsSavingDiscount(true);

    const updatedSettings: WebsiteCustomizationSettings = {
      ...localCustomization,
      text: {
        ...localCustomization.text,
        shopTheLookDiscountINR: validAmount,
        shopTheLookBadgeText: resolvedBadge,
      },
    };

    setLocalCustomization(updatedSettings);
    if (onUpdateWebsiteCustomization) {
      onUpdateWebsiteCustomization(updatedSettings);
    }

    const success = await saveWebsiteCustomizationToFirestore(updatedSettings);
    setIsSavingDiscount(false);
    if (success) {
      showNotification(`Saved Successfully! Combo savings set to ₹${validAmount} (${resolvedBadge}).`);
    } else {
      showNotification(getLastFirestoreError() || 'Failed to save combo discount settings.', true);
    }
  };

  const handleOpenCreateModal = () => {
    // Pick first shirt and trouser as reasonable initial default if available
    const shirts = products.filter((p) => {
      const c = (p.category || '').toUpperCase();
      return c.includes('SHIRT') || c.includes('TOP') || c.includes('POLO');
    });
    const trousers = products.filter((p) => {
      const c = (p.category || '').toUpperCase();
      return c.includes('TROUSER') || c.includes('GURKHA') || c.includes('BOTTOM') || c.includes('PANTS');
    });

    setEditingLook({
      name: '',
      imageUrl: '',
      shirtProductId: shirts[0]?.id || products[0]?.id || '',
      trouserProductId: trousers[0]?.id || products[1]?.id || '',
      displayOrder: localLooks.length + 1,
      visible: true,
      allowItemChange: true,
      description: '',
    });
    setModalError(null);
    setShirtSearchQuery('');
    setTrouserSearchQuery('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (look: ShopTheLookItem) => {
    setEditingLook({ ...look });
    setModalError(null);
    setShirtSearchQuery('');
    setTrouserSearchQuery('');
    setIsModalOpen(true);
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);
      setModalError(null);
      const compressedDataUrl = await compressImageFile(file, {
        maxWidth: 850,
        maxHeight: 1000,
        quality: 0.72,
        mimeType: 'image/jpeg',
        maxBytes: 110_000,
      });
      setEditingLook((prev) => ({
        ...prev,
        imageUrl: compressedDataUrl,
      }));
      showNotification('Outfit photo uploaded and optimized successfully!');
    } catch (err: any) {
      const errMsg = err?.message || 'Unable to process image file.';
      setModalError(`Image upload failed: ${errMsg}`);
      showNotification(`Failed to upload image: ${errMsg}`, true);
    } finally {
      setIsUploading(false);
      inputEl.value = '';
    }
  };

  const handleToggleVisibility = async (look: ShopTheLookItem) => {
    const nextVisible = !look.visible;
    const updated: ShopTheLookItem = {
      ...look,
      visible: nextVisible,
      updatedAt: new Date().toISOString(),
    };

    setLocalLooks((prev) =>
      prev.map((item) => (item.id === look.id ? updated : item))
    );

    try {
      setUpdatingLookId(look.id);
      await saveLookToFirestore(updated);
      showNotification(
        `Saved Successfully! Look "${look.name}" ${nextVisible ? 'is now VISIBLE on storefront' : 'is now HIDDEN'}.`
      );
    } catch (err: any) {
      setLocalLooks((prev) =>
        prev.map((item) => (item.id === look.id ? look : item))
      );
      showNotification(`Failed to update visibility: ${err?.message || 'Database error'}`, true);
    } finally {
      setUpdatingLookId(null);
    }
  };

  const handleToggleAllowItemChange = async (look: ShopTheLookItem) => {
    const isCurrentlyAllowed = look.allowItemChange !== false;
    const nextAllowed = !isCurrentlyAllowed;
    const updated: ShopTheLookItem = {
      ...look,
      allowItemChange: nextAllowed,
      updatedAt: new Date().toISOString(),
    };

    // 1. Optimistic update so UI reflects immediately
    setLocalLooks((prev) =>
      prev.map((item) => (item.id === look.id ? updated : item))
    );

    try {
      setUpdatingLookId(look.id);
      // 2. Commit to database
      await saveLookToFirestore(updated);
      showNotification(
        `Saved Successfully! Look "${look.name}" customer change is now ${
          nextAllowed ? 'ENABLED' : 'DISABLED'
        }.`
      );
    } catch (err: any) {
      console.error('[ShopTheLookManager] Error saving to database:', err);
      // Revert optimistic update
      setLocalLooks((prev) =>
        prev.map((item) => (item.id === look.id ? look : item))
      );
      showNotification(`Failed to save to database: ${err?.message || 'Write rejected'}`, true);
    } finally {
      setUpdatingLookId(null);
    }
  };

  const handleDelete = async (lookId: string) => {
    const previousLooks = localLooks;
    setLocalLooks((prev) => prev.filter((l) => l.id !== lookId));
    try {
      await deleteLookFromFirestore(lookId);
      setDeleteConfirmId(null);
      showNotification('Look ensemble deleted successfully!');
    } catch (err: any) {
      setLocalLooks(previousLooks);
      showNotification(`Failed to delete look from database: ${err?.message || 'Database error'}`, true);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLook || isSaving) return;

    if (isUploading) {
      const msg = 'Please wait for the outfit photo to finish optimizing before saving.';
      setModalError(msg);
      showNotification(msg, true);
      return;
    }

    if (!editingLook.name?.trim()) {
      const msg = 'Please enter a look name.';
      setModalError(msg);
      showNotification(msg, true);
      return;
    }
    if (!editingLook.imageUrl?.trim()) {
      const msg = 'Please upload an outfit photo or paste an image URL.';
      setModalError(msg);
      showNotification(msg, true);
      return;
    }
    if (!editingLook.shirtProductId) {
      const msg = 'Please select a shirt product.';
      setModalError(msg);
      showNotification(msg, true);
      return;
    }
    if (!editingLook.trouserProductId) {
      const msg = 'Please select a trouser product.';
      setModalError(msg);
      showNotification(msg, true);
      return;
    }
    if (editingLook.shirtProductId === editingLook.trouserProductId) {
      const msg = 'Please select two different products for the shirt and trouser combo.';
      setModalError(msg);
      showNotification(msg, true);
      return;
    }

    setModalError(null);
    setIsSaving(true);
    try {
      const cleanLook: ShopTheLookItem = {
        id: editingLook.id || `look_${Date.now()}`,
        name: editingLook.name.trim(),
        imageUrl: editingLook.imageUrl.trim(),
        shirtProductId: editingLook.shirtProductId,
        trouserProductId: editingLook.trouserProductId,
        displayOrder: Number(editingLook.displayOrder) || 1,
        visible: editingLook.visible !== false,
        allowItemChange: editingLook.allowItemChange !== false,
        description: editingLook.description?.trim() || '',
        createdAt: editingLook.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveLookToFirestore(cleanLook);
      setIsModalOpen(false);
      setEditingLook(null);
      setModalError(null);
      showNotification(`Saved Successfully! Look "${cleanLook.name}" is now live.`);
    } catch (err: any) {
      const errMsg = err?.message || getLastFirestoreError() || 'Database write failed.';
      setModalError(errMsg);
      showNotification(`Failed to save look: ${errMsg}`, true);
    } finally {
      setIsSaving(false);
    }
  };

  // Find product helpers
  const findProduct = (id?: string) => products.find((p) => p.id === id);

  const selectedShirt = findProduct(editingLook?.shirtProductId);
  const selectedTrouser = findProduct(editingLook?.trouserProductId);
  const shirtPrice = selectedShirt ? (selectedShirt.retailPriceINR || selectedShirt.priceUSD || 0) : 0;
  const trouserPrice = selectedTrouser ? (selectedTrouser.retailPriceINR || selectedTrouser.priceUSD || 0) : 0;
  const comboTotal = Math.max(0, shirtPrice + trouserPrice - currentDiscountINR);

  // Filter products for dropdown search
  const filteredShirts = products.filter((p) => {
    if (!shirtSearchQuery.trim()) return true;
    const q = shirtSearchQuery.toLowerCase();
    return p.name.toLowerCase().includes(q) || (p.category && p.category.toLowerCase().includes(q));
  });

  const filteredTrousers = products.filter((p) => {
    if (!trouserSearchQuery.trim()) return true;
    const q = trouserSearchQuery.toLowerCase();
    return p.name.toLowerCase().includes(q) || (p.category && p.category.toLowerCase().includes(q));
  });

  return (
    <div className="space-y-8 text-neutral-100 font-sans">
      {/* Top Banner & Stats */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-neutral-900 border border-neutral-800 rounded-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h2 className="text-xl font-bold uppercase tracking-wider text-white font-mono">
              OX SHOP THE LOOK MANAGER
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-mono font-bold">
              ₹{currentDiscountINR} COMBO DISCOUNT
            </span>
          </div>
          <p className="text-xs text-neutral-400 max-w-2xl leading-relaxed">
            Assemble OX head-to-toe outfit combinations pairing existing shirts and trousers. Customers save ₹{currentDiscountINR} when buying both items together, while preserving individual inventory and normal product prices.
          </p>
        </div>

        <button
          onClick={handleOpenCreateModal}
          className="flex items-center justify-center space-x-2 bg-white hover:bg-neutral-200 text-black px-5 py-3 rounded-xl font-mono text-xs font-bold uppercase tracking-wider transition-all shadow-lg shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>CREATE NEW LOOK</span>
        </button>
      </div>

      {/* Combo Savings Configuration Card */}
      <div className="p-5 sm:p-6 bg-neutral-900/80 border border-amber-400/30 rounded-2xl ring-1 ring-amber-400/20 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-800 pb-3">
          <div className="flex items-center space-x-2.5">
            <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-white">
                OUTFIT COMBO DISCOUNT CONFIGURATION
              </h3>
              <p className="text-xs text-neutral-400 font-mono">
                Set how much customers save when purchasing eligible shirt + trouser combinations together.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest">LIVE BADGE PREVIEW:</span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-black text-xs font-mono font-bold tracking-wider uppercase shadow-xs">
              <Sparkles className="w-3.5 h-3.5 text-black shrink-0" />
              {badgeInput.trim() || `SAVE ₹${discountInput || 100}`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-4">
            <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
              COMBO SAVINGS AMOUNT (₹) *
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-amber-400 font-bold text-sm">₹</span>
              <input
                type="number"
                min={0}
                step={10}
                value={discountInput}
                onChange={(e) => {
                  const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                  setDiscountInput(val);
                  setBadgeInput(`SAVE ₹${val}`);
                }}
                placeholder="100"
                className="w-full bg-black border border-neutral-700 rounded-xl pl-8 pr-4 py-3 text-white font-mono text-sm font-bold focus:outline-none focus:border-amber-400"
              />
            </div>
            <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
              Default: ₹100 off per matched pair
            </span>
          </div>

          <div className="sm:col-span-5">
            <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
              STOREFRONT BADGE LABEL
            </label>
            <input
              type="text"
              value={badgeInput}
              onChange={(e) => setBadgeInput(e.target.value)}
              placeholder={`SAVE ₹${discountInput || 100}`}
              className="w-full bg-black border border-neutral-700 rounded-xl px-4 py-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
            />
            <span className="text-[10px] font-mono text-neutral-500 mt-1 block">
              Appears next to the SHOP THE LOOK heading
            </span>
          </div>

          <div className="sm:col-span-3">
            <button
              type="button"
              disabled={isSavingDiscount}
              onClick={handleSaveComboDiscountSettings}
              className="w-full py-3 bg-amber-400 hover:bg-amber-300 disabled:bg-neutral-800 disabled:text-neutral-500 text-black rounded-xl font-mono text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center space-x-1.5 shadow-md cursor-pointer"
            >
              {isSavingDiscount ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  <span>SAVING...</span>
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" />
                  <span>SAVE DISCOUNT</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 bg-neutral-900/60 border border-neutral-800 rounded-xl">
          <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest block">TOTAL LOOKS</span>
          <span className="text-2xl font-bold font-mono text-white mt-1 block">{localLooks.length}</span>
        </div>
        <div className="p-4 bg-neutral-900/60 border border-neutral-800 rounded-xl">
          <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest block">ACTIVE ON STOREFRONT</span>
          <span className="text-2xl font-bold font-mono text-emerald-400 mt-1 block">{activeCount}</span>
        </div>
        <div className="p-4 bg-neutral-900/60 border border-neutral-800 rounded-xl">
          <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest block">COMBO DISCOUNT</span>
          <span className="text-2xl font-bold font-mono text-amber-400 mt-1 block">₹{currentDiscountINR} / PAIR</span>
        </div>
        <div className="p-4 bg-neutral-900/60 border border-neutral-800 rounded-xl">
          <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest block">CATALOG INTEGRITY</span>
          <span className="text-xs font-mono text-neutral-300 mt-2 block font-semibold">SAFE (ZERO DUPLICATION)</span>
        </div>
      </div>

      {/* Looks Grid / Table */}
      {localLooks.length === 0 ? (
        <div className="p-12 text-center bg-neutral-900/30 border border-neutral-800 rounded-2xl space-y-3">
          <Sparkles className="w-8 h-8 text-neutral-600 mx-auto" />
          <h3 className="text-sm font-mono uppercase tracking-wider text-neutral-400">NO OX LOOKS ADDED YET</h3>
          <p className="text-xs text-neutral-500 max-w-sm mx-auto">
            Create your first outfit ensemble to showcase matching shirts and trousers with automatic ₹{currentDiscountINR} combo discounts.
          </p>
          <button
            onClick={handleOpenCreateModal}
            className="mt-2 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg text-xs font-mono uppercase tracking-wider cursor-pointer"
          >
            Create Look
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {localLooks.map((look) => {
            const shirt = findProduct(look.shirtProductId);
            const trouser = findProduct(look.trouserProductId);
            const sPrice = shirt ? (shirt.retailPriceINR || shirt.priceUSD || 0) : 0;
            const tPrice = trouser ? (trouser.retailPriceINR || trouser.priceUSD || 0) : 0;
            const originalSum = sPrice + tPrice;
            const comboPrice = Math.max(0, originalSum - currentDiscountINR);

            return (
              <div
                key={look.id}
                className={`flex flex-col bg-neutral-900/80 border rounded-2xl overflow-hidden transition-all ${
                  look.visible !== false ? 'border-neutral-800 shadow-md' : 'border-neutral-800/40 opacity-60'
                }`}
              >
                {/* Outfit Image Card */}
                <div className="relative aspect-[4/3] w-full bg-black overflow-hidden">
                  <img
                    src={look.imageUrl}
                    alt={look.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/30 pointer-events-none" />

                  {/* Top badges */}
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-black/70 backdrop-blur-md text-[10px] font-mono text-neutral-300 border border-neutral-700">
                        ORDER: #{look.displayOrder}
                      </span>
                      <span className={`px-2 py-0.5 rounded backdrop-blur-md text-[10px] font-mono font-bold border ${
                        look.allowItemChange !== false
                          ? 'bg-emerald-950/70 text-emerald-400 border-emerald-500/40'
                          : 'bg-red-950/70 text-red-300 border-red-500/40'
                      }`}>
                        {look.allowItemChange !== false ? 'SWAP ON' : 'SWAP OFF'}
                      </span>
                    </div>
                    <button
                      onClick={() => handleToggleVisibility(look)}
                      className={`p-1.5 rounded-full backdrop-blur-md transition-colors cursor-pointer ${
                        look.visible !== false ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-neutral-800 text-neutral-500'
                      }`}
                      title={look.visible !== false ? 'Visible on Storefront' : 'Hidden from Storefront'}
                    >
                      {look.visible !== false ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {/* Bottom title */}
                  <div className="absolute bottom-3 left-3 right-3 text-white">
                    <h3 className="font-serif font-bold text-base uppercase tracking-wider truncate">
                      {look.name}
                    </h3>
                  </div>
                </div>

                {/* Body Content */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                  {/* Two Pieces Info */}
                  <div className="space-y-2 text-xs">
                    {/* Shirt Item */}
                    <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-950/60 border border-neutral-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={shirt?.images?.[0] || 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?q=80&w=100'}
                          alt={shirt?.name}
                          className="w-8 h-8 rounded object-cover shrink-0 border border-neutral-700"
                        />
                        <div className="min-w-0">
                          <span className="text-[9px] font-mono text-neutral-500 uppercase block">01. SHIRT</span>
                          <p className="font-semibold text-neutral-200 truncate">{shirt?.name || 'Unknown'}</p>
                        </div>
                      </div>
                      <span className="font-mono text-neutral-400 shrink-0">₹{sPrice.toLocaleString()}</span>
                    </div>

                    {/* Trouser Item */}
                    <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-950/60 border border-neutral-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={trouser?.images?.[0] || 'https://images.unsplash.com/photo-1594938298603-c8148c4dae35?q=80&w=100'}
                          alt={trouser?.name}
                          className="w-8 h-8 rounded object-cover shrink-0 border border-neutral-700"
                        />
                        <div className="min-w-0">
                          <span className="text-[9px] font-mono text-neutral-500 uppercase block">02. TROUSER</span>
                          <p className="font-semibold text-neutral-200 truncate">{trouser?.name || 'Unknown'}</p>
                        </div>
                      </div>
                      <span className="font-mono text-neutral-400 shrink-0">₹{tPrice.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Pricing Breakdown */}
                  <div className="p-2.5 rounded-lg bg-neutral-950 border border-neutral-800/80 space-y-1 text-xs font-mono">
                    <div className="flex justify-between text-neutral-500 text-[11px]">
                      <span>Original Sum:</span>
                      <span className="line-through">₹{originalSum.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-emerald-400 text-[11px]">
                      <span>Combo Savings:</span>
                      <span>- ₹{currentDiscountINR}</span>
                    </div>
                    <div className="flex justify-between text-white font-bold pt-1 border-t border-neutral-800">
                      <span>Customer Combo Price:</span>
                      <span className="text-amber-400">₹{comboPrice.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Customer Garment Swap / Change Enable-Disable Toggle Button */}
                  <button
                    type="button"
                    disabled={updatingLookId === look.id}
                    onClick={() => handleToggleAllowItemChange(look)}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-between transition-all border cursor-pointer ${
                      look.allowItemChange !== false
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                        : 'bg-red-500/10 text-red-400 border-red-500/30 hover:bg-red-500/20'
                    }`}
                    title={
                      look.allowItemChange !== false
                        ? 'Customer change is currently ENABLED. Click to disable (lock this combo).'
                        : 'Customer change is currently DISABLED. Click to enable customer changes.'
                    }
                  >
                    <span className="flex items-center gap-2">
                      <RefreshCw className={`w-3.5 h-3.5 ${updatingLookId === look.id ? 'animate-spin' : ''} ${look.allowItemChange !== false ? 'text-emerald-400' : 'text-red-400'}`} />
                      <span>CUSTOMER CHANGE:</span>
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        look.allowItemChange !== false
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-red-500/20 text-red-300 border border-red-500/40'
                      }`}
                    >
                      {updatingLookId === look.id ? 'SAVING...' : look.allowItemChange !== false ? 'ENABLED' : 'DISABLED'}
                    </span>
                  </button>

                  {/* Actions */}
                  <div className="flex items-center space-x-2 pt-1 border-t border-neutral-800">
                    <button
                      onClick={() => handleOpenEditModal(look)}
                      className="flex-1 flex items-center justify-center space-x-1 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg text-xs font-mono uppercase tracking-wider transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>EDIT LOOK</span>
                    </button>
                    {deleteConfirmId === look.id ? (
                      <div className="flex items-center space-x-1">
                        <button
                          onClick={() => handleDelete(look.id)}
                          className="px-2.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[10px] font-mono font-bold uppercase transition-colors cursor-pointer"
                        >
                          CONFIRM
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId(null)}
                          className="px-2 py-2 bg-neutral-800 text-neutral-400 rounded-lg text-[10px] font-mono uppercase cursor-pointer"
                        >
                          NO
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setDeleteConfirmId(look.id)}
                        className="p-2 text-neutral-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                        title="Delete look (underlying products will not be touched)"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Look Modal */}
      {isModalOpen && editingLook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl my-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-white">
                  {editingLook.id ? 'EDIT OUTFIT LOOK' : 'CREATE NEW OUTFIT LOOK'}
                </h3>
              </div>
              <button
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingLook(null);
                }}
                className="p-1 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* Look Name */}
              <div>
                <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                  LOOK NAME *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. THE NOIR GURKHA ENSEMBLE"
                  value={editingLook.name || ''}
                  onChange={(e) => setEditingLook({ ...editingLook, name: e.target.value })}
                  className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400 uppercase"
                />
              </div>

              {/* Outfit Photo (URL + Upload) */}
              <div>
                <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                  OUTFIT PHOTO (SHOWING SHIRT & TROUSER TOGETHER) *
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    placeholder={
                      editingLook.imageUrl?.startsWith('data:image')
                        ? 'Uploaded photo attached (or paste https:// URL to replace)'
                        : 'https://images.unsplash.com/...'
                    }
                    value={editingLook.imageUrl?.startsWith('data:image') ? '' : (editingLook.imageUrl || '')}
                    onChange={(e) => {
                      setModalError(null);
                      setEditingLook({ ...editingLook, imageUrl: e.target.value });
                    }}
                    className="flex-1 bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                  />
                  <label className={`flex items-center justify-center space-x-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 px-4 py-3 rounded-xl border border-neutral-700 font-mono text-xs cursor-pointer transition-colors shrink-0 ${isUploading ? 'opacity-60 pointer-events-none' : ''}`}>
                    <Upload className="w-4 h-4" />
                    <span>{isUploading ? 'OPTIMIZING PHOTO...' : 'UPLOAD PHOTO'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={isUploading}
                      onChange={handleImageFileUpload}
                    />
                  </label>
                </div>

                {editingLook.imageUrl && (
                  <div className="mt-3 flex items-end gap-3">
                    <div className="relative w-32 aspect-[3/4] rounded-lg overflow-hidden border border-neutral-700 bg-black">
                      <img
                        src={editingLook.imageUrl}
                        alt="Outfit Preview"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingLook({ ...editingLook, imageUrl: '' })}
                        title="Remove photo"
                        className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/80 text-neutral-300 hover:text-white hover:bg-red-600 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {editingLook.imageUrl.startsWith('data:image') && (
                      <span className="text-[11px] font-mono text-emerald-400">
                        ✓ Photo optimized (~{Math.max(1, Math.round(editingLook.imageUrl.length / 1024))} KB)
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Shirt Selection */}
              <div className="p-4 bg-black/40 border border-neutral-800 rounded-xl space-y-2">
                <label className="block text-neutral-300 font-mono text-xs font-bold uppercase tracking-wider">
                  PIECE 01: SELECT SHIRT *
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-neutral-500" />
                  <input
                    type="text"
                    placeholder="Filter shirts by name..."
                    value={shirtSearchQuery}
                    onChange={(e) => setShirtSearchQuery(e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
                <select
                  required
                  value={editingLook.shirtProductId || ''}
                  onChange={(e) => setEditingLook({ ...editingLook, shirtProductId: e.target.value })}
                  className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400 cursor-pointer"
                >
                  <option value="" disabled>-- Choose a shirt from catalog --</option>
                  {filteredShirts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ₹{(p.retailPriceINR || p.priceUSD || 0).toLocaleString()} ({p.category})
                    </option>
                  ))}
                </select>
                {selectedShirt && (
                  <div className="flex items-center gap-2 pt-1 text-xs text-neutral-400 font-mono">
                    <img
                      src={selectedShirt.images?.[0]}
                      alt={selectedShirt.name}
                      className="w-6 h-6 rounded object-cover border border-neutral-700"
                    />
                    <span>Selected: {selectedShirt.name} (₹{shirtPrice})</span>
                  </div>
                )}
              </div>

              {/* Trouser Selection */}
              <div className="p-4 bg-black/40 border border-neutral-800 rounded-xl space-y-2">
                <label className="block text-neutral-300 font-mono text-xs font-bold uppercase tracking-wider">
                  PIECE 02: SELECT TROUSER *
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-neutral-500" />
                  <input
                    type="text"
                    placeholder="Filter trousers by name..."
                    value={trouserSearchQuery}
                    onChange={(e) => setTrouserSearchQuery(e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
                <select
                  required
                  value={editingLook.trouserProductId || ''}
                  onChange={(e) => setEditingLook({ ...editingLook, trouserProductId: e.target.value })}
                  className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400 cursor-pointer"
                >
                  <option value="" disabled>-- Choose trousers from catalog --</option>
                  {filteredTrousers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ₹{(p.retailPriceINR || p.priceUSD || 0).toLocaleString()} ({p.category})
                    </option>
                  ))}
                </select>
                {selectedTrouser && (
                  <div className="flex items-center gap-2 pt-1 text-xs text-neutral-400 font-mono">
                    <img
                      src={selectedTrouser.images?.[0]}
                      alt={selectedTrouser.name}
                      className="w-6 h-6 rounded object-cover border border-neutral-700"
                    />
                    <span>Selected: {selectedTrouser.name} (₹{trouserPrice})</span>
                  </div>
                )}
              </div>

              {/* Automatic Combo Pricing Box */}
              <div className="p-4 bg-neutral-950 border border-neutral-800 rounded-xl space-y-2 font-mono text-xs">
                <span className="text-[10px] text-neutral-500 uppercase tracking-widest block font-bold">
                  AUTOMATIC COMBO PRICING CALCULATION
                </span>
                <div className="flex justify-between text-neutral-400">
                  <span>Shirt Retail:</span>
                  <span>₹{shirtPrice.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-neutral-400">
                  <span>Trouser Retail:</span>
                  <span>₹{trouserPrice.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-neutral-400">
                  <span>Combined Normal Price:</span>
                  <span>₹{(shirtPrice + trouserPrice).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-emerald-400 font-bold">
                  <span>Combo Discount:</span>
                  <span>- ₹{currentDiscountINR}</span>
                </div>
                <div className="flex justify-between text-white font-bold text-sm pt-2 border-t border-neutral-800">
                  <span>Final Customer Combo Price:</span>
                  <span className="text-amber-400">₹{comboTotal.toLocaleString()}</span>
                </div>
              </div>

              {/* Display Order & Visibility */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                    CAROUSEL DISPLAY ORDER
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editingLook.displayOrder ?? 1}
                    onChange={(e) => setEditingLook({ ...editingLook, displayOrder: Number(e.target.value) })}
                    className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="flex items-center pt-6">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editingLook.visible !== false}
                      onChange={(e) => setEditingLook({ ...editingLook, visible: e.target.checked })}
                      className="w-4 h-4 rounded accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono text-xs text-neutral-300 uppercase tracking-wider">
                      VISIBLE ON STOREFRONT CAROUSEL
                    </span>
                  </label>
                </div>
              </div>

              {/* Customer Item Swap Permission Toggle */}
              <div className="p-4 bg-black/40 border border-neutral-800 rounded-xl">
                <label className="flex items-center justify-between cursor-pointer select-none">
                  <div className="space-y-0.5 pr-4">
                    <div className="flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                      <span className="font-mono text-xs text-neutral-200 font-bold uppercase tracking-wider">
                        ALLOW CUSTOMERS TO CHANGE SHIRT / PANT
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 font-sans">
                      When enabled, customers can click &quot;Change Shirt&quot; or &quot;Change Trouser&quot; to swap items. When disabled, change options are hidden on this combo.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={editingLook.allowItemChange !== false}
                    onChange={(e) => setEditingLook({ ...editingLook, allowItemChange: e.target.checked })}
                    className="w-5 h-5 rounded accent-amber-400 cursor-pointer shrink-0"
                  />
                </label>
              </div>

              {/* Description */}
              <div>
                <label className="block text-neutral-300 font-mono text-xs font-bold mb-1.5 uppercase tracking-wider">
                  STYLING DESCRIPTION (OPTIONAL)
                </label>
                <textarea
                  rows={2}
                  placeholder="Styling notes, fabric synergy, recommended footwear or occasions..."
                  value={editingLook.description || ''}
                  onChange={(e) => setEditingLook({ ...editingLook, description: e.target.value })}
                  className="w-full bg-black border border-neutral-700 rounded-xl p-3 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* Inline Error Banner */}
              {modalError && (
                <div className="p-3 bg-red-950/70 border border-red-500/50 rounded-xl text-red-200 font-mono text-xs flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Submit Buttons */}
              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-neutral-800">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingLook(null);
                    setModalError(null);
                  }}
                  className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 text-neutral-300 rounded-xl font-mono text-xs uppercase tracking-wider transition-colors cursor-pointer"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isUploading}
                  className="px-6 py-2.5 bg-white hover:bg-neutral-200 disabled:opacity-50 disabled:cursor-not-allowed text-black font-bold rounded-xl font-mono text-xs uppercase tracking-wider transition-colors shadow-lg cursor-pointer inline-flex items-center space-x-2"
                >
                  {isSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isSaving ? 'SAVING LOOK...' : isUploading ? 'OPTIMIZING PHOTO...' : 'SAVE LOOK'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
