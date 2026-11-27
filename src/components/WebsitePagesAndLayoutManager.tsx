import React, { useState, useEffect } from 'react';
import {
  FileText,
  Save,
  RotateCcw,
  SlidersHorizontal,
  FolderTree,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  CheckCircle2,
  Sparkles,
  Compass,
  MapPin,
  Truck,
  Search,
  RefreshCw,
  Phone,
  Info,
  BookOpen,
  Store,
  Layers,
  ChevronRight,
  Plus,
  Trash2,
} from 'lucide-react';
import { CategoryItem, WebsitePageContents } from '../types';
import {
  subscribeToWebsitePageContents,
  saveWebsitePageContentsToFirestore,
  DEFAULT_PAGE_CONTENTS,
  saveCategoryToFirestore,
} from '../services/firestoreService';

interface WebsitePagesAndLayoutManagerProps {
  categories: CategoryItem[];
  onShowNotification: (msg: string) => void;
}

type SubTab = 'customer_pages' | 'ox_pages' | 'category_order';

export const WebsitePagesAndLayoutManager: React.FC<WebsitePagesAndLayoutManagerProps> = ({
  categories,
  onShowNotification,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('customer_pages');
  const [pageContents, setPageContents] = useState<WebsitePageContents>(DEFAULT_PAGE_CONTENTS);
  const [isSaving, setIsSaving] = useState(false);
  const [activeCustomerPage, setActiveCustomerPage] = useState<'size_guide' | 'shipping' | 'track_order' | 'exchange' | 'contact'>('shipping');
  const [activeOxPage, setActiveOxPage] = useState<'about_ox' | 'our_story' | 'visit_us' | 'store_locator'>('about_ox');

  // Local state for Category Ordering & Independent Visibility
  const [categoryItems, setCategoryItems] = useState<CategoryItem[]>([]);
  const [isSavingCategories, setIsSavingCategories] = useState(false);
  const [hasCategoryChanges, setHasCategoryChanges] = useState(false);

  // Subscribe to live page contents from Firestore
  useEffect(() => {
    const unsub = subscribeToWebsitePageContents((contents) => {
      if (contents) {
        setPageContents(contents);
      }
    });
    return () => unsub();
  }, []);

  // Sync incoming categories with order and visibility defaults
  useEffect(() => {
    if (categories && categories.length > 0) {
      const sorted = [...categories].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      setCategoryItems(sorted);
    }
  }, [categories]);

  // Page contents save handler
  const handleSavePageContents = async () => {
    setIsSaving(true);
    try {
      const ok = await saveWebsitePageContentsToFirestore(pageContents);
      if (ok) {
        onShowNotification('Website page contents saved and synced successfully.');
      } else {
        onShowNotification('Failed to sync page contents to cloud.');
      }
    } catch (err: any) {
      onShowNotification('Error saving page contents: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    if (window.confirm('Reset all customer and brand page contents back to original brand defaults?')) {
      setIsSaving(true);
      try {
        const ok = await saveWebsitePageContentsToFirestore(DEFAULT_PAGE_CONTENTS);
        if (ok) {
          setPageContents(DEFAULT_PAGE_CONTENTS);
          onShowNotification('Page contents reset to brand defaults.');
        }
      } catch (err: any) {
        onShowNotification('Error resetting page contents: ' + err.message);
      } finally {
        setIsSaving(false);
      }
    }
  };

  // Category Ordering Handlers
  const handleMoveCategory = (index: number, direction: 'up' | 'down') => {
    if (
      (direction === 'up' && index === 0) ||
      (direction === 'down' && index === categoryItems.length - 1)
    ) {
      return;
    }
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const nextList = [...categoryItems];
    const temp = nextList[index];
    nextList[index] = nextList[targetIndex];
    nextList[targetIndex] = temp;

    // Re-assign displayOrder sequentially
    const updated = nextList.map((item, idx) => ({
      ...item,
      displayOrder: (idx + 1) * 10,
    }));
    setCategoryItems(updated);
    setHasCategoryChanges(true);
  };

  const handleToggleCategoryVisibility = (catId: string, field: 'showOnHomepage' | 'showInShopMenu') => {
    setCategoryItems((prev) =>
      prev.map((c) => {
        if (c.id === catId) {
          const currentVal = c[field] !== false; // defaults to true
          return {
            ...c,
            [field]: !currentVal,
          };
        }
        return c;
      })
    );
    setHasCategoryChanges(true);
  };

  const handleSaveCategoryOrderAndVisibility = async () => {
    setIsSavingCategories(true);
    try {
      let successCount = 0;
      for (const item of categoryItems) {
        const ok = await saveCategoryToFirestore(item);
        if (ok) successCount++;
      }
      setHasCategoryChanges(false);
      onShowNotification(`Saved layout preferences for ${successCount} categories.`);
    } catch (err: any) {
      onShowNotification('Error saving category layout: ' + err.message);
    } finally {
      setIsSavingCategories(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner with Sub-Navigation */}
      <div className="bg-neutral-950 p-6 sm:p-8 rounded-2xl border border-neutral-800 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-mono bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded uppercase tracking-wider font-bold">
                WEBSITE ARCHITECTURE & CONTENT
              </span>
              <span className="text-xs font-mono text-neutral-400">
                • Editable Customer Pages, OX Pages & Menu Reordering
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-serif text-white uppercase tracking-wider mt-1.5 flex items-center space-x-2.5">
              <SlidersHorizontal className="w-5 h-5 text-amber-400" />
              <span>Website Content & Layout Controls</span>
            </h2>
            <p className="text-xs font-mono text-neutral-400 mt-1 max-w-2xl">
              Edit customer informational pages, OX brand story pages, reorder shop menu categories, and toggle homepage vs shop menu visibility without modifying product or inventory records.
            </p>
          </div>

          <div className="flex items-center space-x-3 shrink-0">
            {activeSubTab !== 'category_order' ? (
              <>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  disabled={isSaving}
                  className="px-3.5 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-700 font-mono text-xs rounded-xl transition-all font-bold uppercase tracking-wider flex items-center space-x-2 cursor-pointer"
                  title="Reset contents to default"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-neutral-400" />
                  <span>RESET DEFAULTS</span>
                </button>

                <button
                  type="button"
                  onClick={handleSavePageContents}
                  disabled={isSaving}
                  className="px-5 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:opacity-50 text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center space-x-2 cursor-pointer shadow-amber-400/20"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? 'SAVING...' : 'SAVE PAGE CONTENTS'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleSaveCategoryOrderAndVisibility}
                disabled={isSavingCategories || !hasCategoryChanges}
                className="px-5 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:opacity-50 text-black font-bold font-mono text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center space-x-2 cursor-pointer shadow-amber-400/20"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingCategories ? 'SAVING...' : 'SAVE CATEGORY LAYOUT'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-Tabs Selector */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-800">
          <button
            type="button"
            onClick={() => setActiveSubTab('customer_pages')}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all cursor-pointer ${
              activeSubTab === 'customer_pages'
                ? 'bg-amber-400 text-black font-bold shadow-md'
                : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>1. CUSTOMER PAGES (5)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('ox_pages')}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all cursor-pointer ${
              activeSubTab === 'ox_pages'
                ? 'bg-amber-400 text-black font-bold shadow-md'
                : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>2. OX BRAND PAGES (4)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('category_order')}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all cursor-pointer ${
              activeSubTab === 'category_order'
                ? 'bg-amber-400 text-black font-bold shadow-md'
                : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            <FolderTree className="w-3.5 h-3.5" />
            <span>3. REORDER CATEGORIES & VISIBILITY</span>
            {hasCategoryChanges && (
              <span className="w-2 h-2 rounded-full bg-amber-300 animate-pulse" />
            )}
          </button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SUB-TAB 1: CUSTOMER PAGES EDITOR                          */}
      {/* ========================================================= */}
      {activeSubTab === 'customer_pages' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
          {/* Left: Page Selector */}
          <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800 space-y-1.5">
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest block px-2 pb-2 border-b border-neutral-800">
              Select Customer Page
            </span>
            {[
              { id: 'size_guide', label: 'Size & Fit Guide', icon: FileText },
              { id: 'shipping', label: 'Shipping & Delivery', icon: Truck },
              { id: 'track_order', label: 'Track Order', icon: Search },
              { id: 'exchange', label: 'Exchange Policy', icon: RefreshCw },
              { id: 'contact', label: 'Contact & Concierge', icon: Phone },
            ].map((p) => {
              const Icon = p.icon;
              const isSelected = activeCustomerPage === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActiveCustomerPage(p.id as any)}
                  className={`w-full flex items-center justify-between p-3 rounded-xl font-mono text-xs uppercase tracking-wider transition-all text-left cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400 text-black font-bold shadow-md'
                      : 'text-neutral-300 hover:bg-neutral-900 hover:text-white'
                  }`}
                >
                  <div className="flex items-center space-x-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{p.label}</span>
                  </div>
                  <ChevronRight className={`w-3.5 h-3.5 ${isSelected ? 'text-black' : 'text-neutral-600'}`} />
                </button>
              );
            })}
          </div>

          {/* Right: Form Editor for Active Customer Page */}
          <div className="lg:col-span-3 bg-neutral-950 p-6 sm:p-8 rounded-2xl border border-neutral-800 space-y-5">
            {/* 1. Size Guide */}
            {activeCustomerPage === 'size_guide' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-800 pb-3">
                  <h3 className="text-base font-serif font-bold text-white uppercase tracking-wider">
                    Edit Size & Fit Guide
                  </h3>
                  <p className="text-xs font-mono text-neutral-400 mt-0.5">
                    Controls customer sizing instructions and fit notes.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Modal Header Title
                  </label>
                  <input
                    type="text"
                    value={pageContents.sizeGuide?.title || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        sizeGuide: { ...pageContents.sizeGuide, title: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Description & Overview
                  </label>
                  <textarea
                    rows={3}
                    value={pageContents.sizeGuide?.description || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        sizeGuide: { ...pageContents.sizeGuide, description: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Fit Notes & Size Advice
                  </label>
                  <textarea
                    rows={3}
                    value={pageContents.sizeGuide?.notes || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        sizeGuide: { ...pageContents.sizeGuide, notes: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* 2. Shipping */}
            {activeCustomerPage === 'shipping' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-800 pb-3">
                  <h3 className="text-base font-serif font-bold text-white uppercase tracking-wider">
                    Edit Shipping & Delivery Content
                  </h3>
                  <p className="text-xs font-mono text-neutral-400 mt-0.5">
                    Controls customer dispatch information, delivery turnaround times, and logistics notice.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Modal Header Title
                  </label>
                  <input
                    type="text"
                    value={pageContents.shipping?.title || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        shipping: { ...pageContents.shipping, title: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Shipping Policy Introduction
                  </label>
                  <textarea
                    rows={2}
                    value={pageContents.shipping?.content || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        shipping: { ...pageContents.shipping, content: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Standard Dispatch Timeline
                    </label>
                    <input
                      type="text"
                      value={pageContents.shipping?.standardDelivery || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          shipping: { ...pageContents.shipping, standardDelivery: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Express Delivery Timeline
                    </label>
                    <input
                      type="text"
                      value={pageContents.shipping?.expressDelivery || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          shipping: { ...pageContents.shipping, expressDelivery: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Free Shipping Notice / Threshold
                  </label>
                  <input
                    type="text"
                    value={pageContents.shipping?.freeShippingThreshold || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        shipping: { ...pageContents.shipping, freeShippingThreshold: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* 3. Track Order */}
            {activeCustomerPage === 'track_order' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-800 pb-3">
                  <h3 className="text-base font-serif font-bold text-white uppercase tracking-wider">
                    Edit Track Order Page
                  </h3>
                  <p className="text-xs font-mono text-neutral-400 mt-0.5">
                    Controls customer tracking prompt, order lookup description, and support notes.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Modal Header Title
                  </label>
                  <input
                    type="text"
                    value={pageContents.trackOrder?.title || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        trackOrder: { ...pageContents.trackOrder, title: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Input Prompt & Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={pageContents.trackOrder?.description || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        trackOrder: { ...pageContents.trackOrder, description: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Carrier Updates Help Text
                  </label>
                  <input
                    type="text"
                    value={pageContents.trackOrder?.helpText || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        trackOrder: { ...pageContents.trackOrder, helpText: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* 4. Exchange Policy */}
            {activeCustomerPage === 'exchange' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-800 pb-3">
                  <h3 className="text-base font-serif font-bold text-white uppercase tracking-wider">
                    Edit Exchange & Return Policy
                  </h3>
                  <p className="text-xs font-mono text-neutral-400 mt-0.5">
                    Controls the size exchange window, rules checklist, and policy clauses.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Modal Header Title
                    </label>
                    <input
                      type="text"
                      value={pageContents.exchangePolicy?.title || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          exchangePolicy: { ...pageContents.exchangePolicy, title: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Exchange Window Duration
                    </label>
                    <input
                      type="text"
                      value={pageContents.exchangePolicy?.windowDays || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          exchangePolicy: { ...pageContents.exchangePolicy, windowDays: e.target.value },
                        })
                      }
                      placeholder="e.g. 7 calendar days"
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 font-semibold">
                      Policy Rules (Bullet Points)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextRules = [...(pageContents.exchangePolicy?.rules || []), ''];
                        setPageContents({
                          ...pageContents,
                          exchangePolicy: { ...pageContents.exchangePolicy, rules: nextRules },
                        });
                      }}
                      className="text-[10px] font-mono text-amber-400 hover:underline flex items-center space-x-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>ADD RULE</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {(pageContents.exchangePolicy?.rules || []).map((rule, idx) => (
                      <div key={idx} className="flex items-center space-x-2">
                        <input
                          type="text"
                          value={rule}
                          onChange={(e) => {
                            const next = [...(pageContents.exchangePolicy?.rules || [])];
                            next[idx] = e.target.value;
                            setPageContents({
                              ...pageContents,
                              exchangePolicy: { ...pageContents.exchangePolicy, rules: next },
                            });
                          }}
                          className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (pageContents.exchangePolicy?.rules || []).filter((_, i) => i !== idx);
                            setPageContents({
                              ...pageContents,
                              exchangePolicy: { ...pageContents.exchangePolicy, rules: next },
                            });
                          }}
                          className="p-2 text-neutral-500 hover:text-red-400 cursor-pointer"
                          title="Remove rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Hygiene / Alteration Notice
                  </label>
                  <textarea
                    rows={2}
                    value={pageContents.exchangePolicy?.notice || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        exchangePolicy: { ...pageContents.exchangePolicy, notice: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* 5. Contact */}
            {activeCustomerPage === 'contact' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-800 pb-3">
                  <h3 className="text-base font-serif font-bold text-white uppercase tracking-wider">
                    Edit Customer Concierge & Contact Page
                  </h3>
                  <p className="text-xs font-mono text-neutral-400 mt-0.5">
                    Controls customer assistance description, support hours, and service commitments.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Modal Header Title
                  </label>
                  <input
                    type="text"
                    value={pageContents.contact?.title || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        contact: { ...pageContents.contact, title: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Concierge Description
                  </label>
                  <textarea
                    rows={2}
                    value={pageContents.contact?.description || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        contact: { ...pageContents.contact, description: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Concierge Hours
                    </label>
                    <input
                      type="text"
                      value={pageContents.contact?.supportHours || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          contact: { ...pageContents.contact, supportHours: e.target.value },
                        })
                      }
                      placeholder="e.g. 10:00 AM – 9:00 PM IST (Mon – Sun)"
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Response Commitment
                    </label>
                    <input
                      type="text"
                      value={pageContents.contact?.responsePromise || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          contact: { ...pageContents.contact, responsePromise: e.target.value },
                        })
                      }
                      placeholder="e.g. Prompt replies within 15 mins"
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUB-TAB 2: OX BRAND PAGES EDITOR                          */}
      {/* ========================================================= */}
      {activeSubTab === 'ox_pages' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
          {/* Left: Page Selector */}
          <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800 space-y-1.5">
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest block px-2 pb-2 border-b border-neutral-800">
              Select OX Brand Page
            </span>
            {[
              { id: 'about_ox', label: 'About Us', icon: Info },
              { id: 'our_story', label: 'Our Story', icon: BookOpen },
              { id: 'visit_us', label: 'Visit Us', icon: Store },
              { id: 'store_locator', label: 'Store Locator', icon: MapPin },
            ].map((p) => {
              const Icon = p.icon;
              const isSelected = activeOxPage === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActiveOxPage(p.id as any)}
                  className={`w-full flex items-center justify-between p-3 rounded-xl font-mono text-xs uppercase tracking-wider transition-all text-left cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400 text-black font-bold shadow-md'
                      : 'text-neutral-300 hover:bg-neutral-900 hover:text-white'
                  }`}
                >
                  <div className="flex items-center space-x-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{p.label}</span>
                  </div>
                  <ChevronRight className={`w-3.5 h-3.5 ${isSelected ? 'text-black' : 'text-neutral-600'}`} />
                </button>
              );
            })}
          </div>

          {/* Right: Form Editor for Active Brand Page */}
          <div className="lg:col-span-3 bg-neutral-950 p-6 sm:p-8 rounded-2xl border border-neutral-800 space-y-5">
            {/* 1. About Us */}
            {activeOxPage === 'about_ox' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-800 pb-3">
                  <h3 className="text-base font-serif font-bold text-white uppercase tracking-wider">
                    Edit About OX Page
                  </h3>
                  <p className="text-xs font-mono text-neutral-400 mt-0.5">
                    Controls brand philosophy, mission statements, and editorial signature text.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Modal Header Title
                    </label>
                    <input
                      type="text"
                      value={pageContents.aboutUs?.title || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          aboutUs: { ...pageContents.aboutUs, title: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Headline Highlight Quote
                    </label>
                    <input
                      type="text"
                      value={pageContents.aboutUs?.quote || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          aboutUs: { ...pageContents.aboutUs, quote: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 font-semibold">
                      Brand Paragraphs
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...(pageContents.aboutUs?.paragraphs || []), ''];
                        setPageContents({
                          ...pageContents,
                          aboutUs: { ...pageContents.aboutUs, paragraphs: next },
                        });
                      }}
                      className="text-[10px] font-mono text-amber-400 hover:underline flex items-center space-x-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>ADD PARAGRAPH</span>
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {(pageContents.aboutUs?.paragraphs || []).map((para, idx) => (
                      <div key={idx} className="flex items-start space-x-2">
                        <textarea
                          rows={2}
                          value={para}
                          onChange={(e) => {
                            const next = [...(pageContents.aboutUs?.paragraphs || [])];
                            next[idx] = e.target.value;
                            setPageContents({
                              ...pageContents,
                              aboutUs: { ...pageContents.aboutUs, paragraphs: next },
                            });
                          }}
                          className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (pageContents.aboutUs?.paragraphs || []).filter((_, i) => i !== idx);
                            setPageContents({
                              ...pageContents,
                              aboutUs: { ...pageContents.aboutUs, paragraphs: next },
                            });
                          }}
                          className="p-2 text-neutral-500 hover:text-red-400 cursor-pointer mt-1"
                          title="Remove paragraph"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Footer Brand Tagline
                  </label>
                  <input
                    type="text"
                    value={pageContents.aboutUs?.footerTagline || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        aboutUs: { ...pageContents.aboutUs, footerTagline: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* 2. Our Story */}
            {activeOxPage === 'our_story' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-800 pb-3">
                  <h3 className="text-base font-serif font-bold text-white uppercase tracking-wider">
                    Edit Our Story Page
                  </h3>
                  <p className="text-xs font-mono text-neutral-400 mt-0.5">
                    Controls origin story and founding mission statement.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Modal Header Title
                  </label>
                  <input
                    type="text"
                    value={pageContents.ourStory?.title || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        ourStory: { ...pageContents.ourStory, title: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 font-semibold">
                      Story Paragraphs
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...(pageContents.ourStory?.paragraphs || []), ''];
                        setPageContents({
                          ...pageContents,
                          ourStory: { ...pageContents.ourStory, paragraphs: next },
                        });
                      }}
                      className="text-[10px] font-mono text-amber-400 hover:underline flex items-center space-x-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>ADD PARAGRAPH</span>
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {(pageContents.ourStory?.paragraphs || []).map((para, idx) => (
                      <div key={idx} className="flex items-start space-x-2">
                        <textarea
                          rows={2}
                          value={para}
                          onChange={(e) => {
                            const next = [...(pageContents.ourStory?.paragraphs || [])];
                            next[idx] = e.target.value;
                            setPageContents({
                              ...pageContents,
                              ourStory: { ...pageContents.ourStory, paragraphs: next },
                            });
                          }}
                          className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (pageContents.ourStory?.paragraphs || []).filter((_, i) => i !== idx);
                            setPageContents({
                              ...pageContents,
                              ourStory: { ...pageContents.ourStory, paragraphs: next },
                            });
                          }}
                          className="p-2 text-neutral-500 hover:text-red-400 cursor-pointer mt-1"
                          title="Remove paragraph"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Mission Statement
                  </label>
                  <input
                    type="text"
                    value={pageContents.ourStory?.missionStatement || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        ourStory: { ...pageContents.ourStory, missionStatement: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* 3. Visit Us */}
            {activeOxPage === 'visit_us' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-800 pb-3">
                  <h3 className="text-base font-serif font-bold text-white uppercase tracking-wider">
                    Edit Visit Us Page
                  </h3>
                  <p className="text-xs font-mono text-neutral-400 mt-0.5">
                    Controls in-store invitation, store name, hours, and destination highlight.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Modal Header Title
                    </label>
                    <input
                      type="text"
                      value={pageContents.visitUs?.title || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          visitUs: { ...pageContents.visitUs, title: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Invitation Subheading
                    </label>
                    <input
                      type="text"
                      value={pageContents.visitUs?.subheading || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          visitUs: { ...pageContents.visitUs, subheading: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Store Invitation Description
                  </label>
                  <textarea
                    rows={2}
                    value={pageContents.visitUs?.description || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        visitUs: { ...pageContents.visitUs, description: e.target.value },
                      })
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Store Name
                    </label>
                    <input
                      type="text"
                      value={pageContents.visitUs?.storeName || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          visitUs: { ...pageContents.visitUs, storeName: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Location Summary
                    </label>
                    <input
                      type="text"
                      value={pageContents.visitUs?.locationText || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          visitUs: { ...pageContents.visitUs, locationText: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Store Hours
                    </label>
                    <input
                      type="text"
                      value={pageContents.visitUs?.hours || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          visitUs: { ...pageContents.visitUs, hours: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 4. Store Locator */}
            {activeOxPage === 'store_locator' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-800 pb-3">
                  <h3 className="text-base font-serif font-bold text-white uppercase tracking-wider">
                    Edit Flagship Store Locator
                  </h3>
                  <p className="text-xs font-mono text-neutral-400 mt-0.5">
                    Controls flagship address lines, status badges, hours, and Google Maps embed location query.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Modal Header Title
                    </label>
                    <input
                      type="text"
                      value={pageContents.storeLocator?.title || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          storeLocator: { ...pageContents.storeLocator, title: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Tag / Badge Top
                    </label>
                    <input
                      type="text"
                      value={pageContents.storeLocator?.flagshipTag || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          storeLocator: { ...pageContents.storeLocator, flagshipTag: e.target.value },
                        })
                      }
                      placeholder="e.g. FLAGSHIP ATELIER"
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Status Badge
                    </label>
                    <input
                      type="text"
                      value={pageContents.storeLocator?.statusBadge || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          storeLocator: { ...pageContents.storeLocator, statusBadge: e.target.value },
                        })
                      }
                      placeholder="e.g. Open Today"
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Store Name
                    </label>
                    <input
                      type="text"
                      value={pageContents.storeLocator?.storeName || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          storeLocator: { ...pageContents.storeLocator, storeName: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Store Hours
                    </label>
                    <input
                      type="text"
                      value={pageContents.storeLocator?.hours || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          storeLocator: { ...pageContents.storeLocator, hours: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Address Line 1
                    </label>
                    <input
                      type="text"
                      value={pageContents.storeLocator?.addressLine1 || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          storeLocator: { ...pageContents.storeLocator, addressLine1: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                      Address Line 2 (District & Pin)
                    </label>
                    <input
                      type="text"
                      value={pageContents.storeLocator?.addressLine2 || ''}
                      onChange={(e) =>
                        setPageContents({
                          ...pageContents,
                          storeLocator: { ...pageContents.storeLocator, addressLine2: e.target.value },
                        })
                      }
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-neutral-400 mb-1.5 font-semibold">
                    Google Maps Search Query
                  </label>
                  <input
                    type="text"
                    value={pageContents.storeLocator?.mapQuery || ''}
                    onChange={(e) =>
                      setPageContents({
                        ...pageContents,
                        storeLocator: { ...pageContents.storeLocator, mapQuery: e.target.value },
                      })
                    }
                    placeholder="e.g. Vellore, Tamil Nadu, India"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                  <p className="text-[10px] font-mono text-neutral-500 mt-1">
                    This location string dynamically powers the interactive Google Map preview in the Store Locator modal.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SUB-TAB 3: REORDER CATEGORIES & INDEPENDENT VISIBILITY    */}
      {/* ========================================================= */}
      {activeSubTab === 'category_order' && (
        <div className="bg-neutral-950 p-6 sm:p-8 rounded-2xl border border-neutral-800 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-800 pb-4">
            <div>
              <h3 className="text-lg font-serif text-white uppercase tracking-wider flex items-center space-x-2">
                <FolderTree className="w-5 h-5 text-amber-400" />
                <span>Shop Menu & Category Reordering</span>
              </h3>
              <p className="text-xs font-mono text-neutral-400 mt-1">
                Reorder categories up or down. Independently toggle whether each category appears on the homepage editorial sections and/or in the navigation drawer Shop menu.
              </p>
            </div>

            {hasCategoryChanges && (
              <span className="text-xs font-mono text-amber-400 bg-amber-400/10 border border-amber-400/30 px-3 py-1.5 rounded-lg font-bold uppercase">
                Unsaved layout changes
              </span>
            )}
          </div>

          <div className="divide-y divide-neutral-900 border border-neutral-800 rounded-xl overflow-hidden bg-black/40">
            {categoryItems.map((cat, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === categoryItems.length - 1;
              const isHomepageVisible = cat.showOnHomepage !== false;
              const isShopMenuVisible = cat.showInShopMenu !== false;

              return (
                <div
                  key={cat.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-neutral-900/40 transition-colors"
                >
                  {/* Category Info */}
                  <div className="flex items-center space-x-3.5">
                    <span className="font-mono text-xs font-bold text-neutral-500 w-6 text-center shrink-0">
                      #{idx + 1}
                    </span>

                    {cat.image ? (
                      <img
                        src={cat.image}
                        alt={cat.name}
                        className="w-12 h-12 object-cover rounded-lg border border-neutral-800 shrink-0 bg-neutral-900"
                      />
                    ) : (
                      <div className="w-12 h-12 bg-neutral-900 rounded-lg border border-neutral-800 flex items-center justify-center text-neutral-600 shrink-0">
                        <FolderTree className="w-5 h-5" />
                      </div>
                    )}

                    <div>
                      <h4 className="text-white font-serif font-bold text-sm tracking-wide uppercase">
                        {cat.name}
                      </h4>
                      <p className="text-[11px] font-mono text-neutral-400">
                        Slug: <span className="text-amber-400">{cat.slug || cat.id}</span>
                        {cat.defaultSubtitle && (
                          <span className="text-neutral-500 ml-2 truncate max-w-xs inline-block align-bottom">
                            • {cat.defaultSubtitle}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Actions & Toggles */}
                  <div className="flex flex-wrap items-center gap-3">
                    {/* Toggle 1: Homepage Visibility */}
                    <button
                      type="button"
                      onClick={() => handleToggleCategoryVisibility(cat.id, 'showOnHomepage')}
                      className={`px-3 py-1.5 rounded-lg font-mono text-[11px] font-bold uppercase tracking-wider flex items-center space-x-1.5 border transition-all cursor-pointer ${
                        isHomepageVisible
                          ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-500'
                      }`}
                      title="Toggle category visibility on homepage"
                    >
                      {isHomepageVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>Homepage: {isHomepageVisible ? 'ON' : 'OFF'}</span>
                    </button>

                    {/* Toggle 2: Shop Menu Visibility */}
                    <button
                      type="button"
                      onClick={() => handleToggleCategoryVisibility(cat.id, 'showInShopMenu')}
                      className={`px-3 py-1.5 rounded-lg font-mono text-[11px] font-bold uppercase tracking-wider flex items-center space-x-1.5 border transition-all cursor-pointer ${
                        isShopMenuVisible
                          ? 'bg-blue-500/10 border-blue-500/40 text-blue-400'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-500'
                      }`}
                      title="Toggle category visibility in Shop navigation drawer"
                    >
                      {isShopMenuVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>Shop Menu: {isShopMenuVisible ? 'ON' : 'OFF'}</span>
                    </button>

                    {/* Move Up / Down Buttons */}
                    <div className="flex items-center space-x-1 bg-neutral-900 p-1 rounded-lg border border-neutral-800">
                      <button
                        type="button"
                        onClick={() => handleMoveCategory(idx, 'up')}
                        disabled={isFirst}
                        className="p-1.5 text-neutral-400 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed rounded hover:bg-neutral-800 cursor-pointer"
                        title="Move Up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleMoveCategory(idx, 'down')}
                        disabled={isLast}
                        className="p-1.5 text-neutral-400 hover:text-white disabled:opacity-20 disabled:cursor-not-allowed rounded hover:bg-neutral-800 cursor-pointer"
                        title="Move Down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
