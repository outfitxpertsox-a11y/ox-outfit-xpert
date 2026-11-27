import React, { useState, useMemo } from 'react';
import {
  Barcode,
  Search,
  Printer,
  Plus,
  Minus,
  Trash2,
  CheckSquare,
  Square,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Tag,
  ArrowLeft,
  X,
  Sparkles,
  ShoppingBag,
} from 'lucide-react';
import { Product } from '../../types';
import { Code128Barcode } from '../../utils/barcodeGenerator';
import { getProductEffectivePriceINR } from '../../services/posService';

interface BarcodeLabelPrinterProps {
  products: Product[];
  cashierRole?: string;
  onBackToBilling: () => void;
}

interface SizeLabelCount {
  [size: string]: number;
}

interface ProductLabelSelection {
  [productId: string]: {
    selected: boolean;
    sizes: SizeLabelCount;
  };
}

export const BarcodeLabelPrinter: React.FC<BarcodeLabelPrinterProps> = ({
  products,
  cashierRole = 'CASHIER',
  onBackToBilling,
}) => {
  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Multi-item & Size-Specific Label Counts
  const [labelSelections, setLabelSelections] = useState<ProductLabelSelection>({});

  // Categories list
  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['ALL', ...Array.from(set)];
  }, [products]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) {
        return false;
      }
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim();
        const matchesName = p.name.toLowerCase().includes(query);
        const matchesSku = p.sku ? p.sku.toLowerCase().includes(query) : false;
        const matchesBarcode = p.barcode ? p.barcode.toLowerCase().includes(query) : false;
        const matchesCategory = p.category ? p.category.toLowerCase().includes(query) : false;
        if (!matchesName && !matchesSku && !matchesBarcode && !matchesCategory) {
          return false;
        }
      }
      return true;
    });
  }, [products, selectedCategory, searchTerm]);

  // Toggle selection for a product
  const toggleProductSelect = (product: Product) => {
    setLabelSelections((prev) => {
      const current = prev[product.id];
      const isCurrentlySelected = current?.selected ?? false;
      const defaultSizes = product.sizes && product.sizes.length > 0 ? product.sizes : ['M'];

      const newSizes: SizeLabelCount = {};
      defaultSizes.forEach((s) => {
        newSizes[s] = !isCurrentlySelected ? 1 : 0;
      });

      return {
        ...prev,
        [product.id]: {
          selected: !isCurrentlySelected,
          sizes: newSizes,
        },
      };
    });
  };

  // Adjust label count for a specific size of a product
  const updateSizeCount = (productId: string, size: string, delta: number) => {
    setLabelSelections((prev) => {
      const current = prev[productId] || { selected: true, sizes: {} };
      const currentCount = current.sizes[size] || 0;
      const newCount = Math.max(0, currentCount + delta);

      const updatedSizes: SizeLabelCount = { ...current.sizes, [size]: newCount };
      const hasAnyLabels = Object.values(updatedSizes).some((c) => Number(c) > 0);

      return {
        ...prev,
        [productId]: {
          selected: hasAnyLabels,
          sizes: updatedSizes,
        },
      };
    });
  };

  // Batch action: +1 each, +5 each, +10 each to all currently selected (or filtered) products
  const applyBatchQuantity = (amount: number) => {
    setLabelSelections((prev) => {
      const updated = { ...prev };
      filteredProducts.forEach((p) => {
        const defaultSizes = p.sizes && p.sizes.length > 0 ? p.sizes : ['M'];
        const existing = updated[p.id]?.sizes || {};
        const newSizes: SizeLabelCount = {};

        defaultSizes.forEach((s) => {
          newSizes[s] = (existing[s] || 0) + amount;
        });

        updated[p.id] = {
          selected: true,
          sizes: newSizes,
        };
      });
      return updated;
    });
  };

  // Clear all selections
  const handleClearAll = () => {
    setLabelSelections({});
  };

  // Compute Total Labels Count
  const totalLabelsCount = useMemo(() => {
    let total = 0;
    (Object.values(labelSelections) as Array<{ selected: boolean; sizes: SizeLabelCount }>).forEach((item) => {
      if (item.selected) {
        (Object.values(item.sizes) as number[]).forEach((count) => {
          total += Number(count) || 0;
        });
      }
    });
    return total;
  }, [labelSelections]);

  // Compute Selected Products Count
  const selectedProductsCount = useMemo(() => {
    return (Object.values(labelSelections) as Array<{ selected: boolean; sizes: SizeLabelCount }>).filter(
      (item) => item.selected && (Object.values(item.sizes) as number[]).some((c) => Number(c) > 0)
    ).length;
  }, [labelSelections]);

  // Flat list of individual printable labels for thermal paper
  const printableLabels = useMemo(() => {
    const list: Array<{
      product: Product;
      size: string;
      barcodeValue: string;
      skuValue: string;
      priceINR: number;
    }> = [];

    products.forEach((p) => {
      const sel = labelSelections[p.id];
      if (sel && sel.selected) {
        const barcodeVal = p.barcode || `OX-${p.id.slice(0, 6).toUpperCase()}`;
        const skuVal = p.sku || `OX-${(p.category || 'APP').slice(0, 3).toUpperCase()}-${p.id.slice(-4).toUpperCase()}`;
        const price = getProductEffectivePriceINR(p);

        Object.entries(sel.sizes).forEach(([size, rawCount]) => {
          const count = Number(rawCount) || 0;
          for (let i = 0; i < count; i++) {
            list.push({
              product: p,
              size,
              barcodeValue: barcodeVal,
              skuValue: skuVal,
              priceINR: price,
            });
          }
        });
      }
    });

    return list;
  }, [products, labelSelections]);

  // Read-only print execution (strictly browser print, zero database writes)
  const handleTriggerPrint = () => {
    if (totalLabelsCount === 0) return;
    window.print();
  };

  return (
    <div className="flex-1 flex flex-col bg-neutral-100 overflow-hidden font-sans select-none">
      {/* 1. TOP HEADER & SUMMARY BAR */}
      <div className="bg-white border-b border-neutral-200 px-6 py-4 flex-shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 bg-neutral-900 text-white text-[10px] font-mono tracking-widest uppercase rounded">
                BARCODE UTILITY
              </span>
              <span className="text-neutral-400 text-xs font-mono">• Thermal Label & Hangtag Engine</span>
            </div>
            <h2 className="text-xl font-serif font-bold text-neutral-900 mt-1">
              Barcode Hangtag & Sticker Labels
            </h2>
            <p className="text-xs font-mono text-neutral-500 mt-0.5">
              Bulk-print garments tags with Code-128 barcodes to Zebra / TSC / TVS thermal printers.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={handleTriggerPrint}
              disabled={totalLabelsCount === 0}
              className="px-5 py-2.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-black font-mono text-xs font-bold uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center space-x-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>PRINT {totalLabelsCount} {totalLabelsCount === 1 ? 'LABEL' : 'LABELS'}</span>
            </button>

            <button
              onClick={onBackToBilling}
              className="px-4 py-2.5 bg-neutral-900 hover:bg-black text-white font-mono text-xs font-bold rounded-xl transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
              <span>Back to Billing</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. SEARCH, CATEGORIES & BATCH QUANTITY TOOLBAR */}
      <div className="bg-neutral-50 border-b border-neutral-200 px-6 py-3 flex-shrink-0 flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by name, SKU, or barcode..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white border border-neutral-300 rounded-lg pl-9 pr-8 py-2 text-xs font-mono text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-black"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Categories & Batch Actions */}
        <div className="flex items-center space-x-2 flex-wrap gap-y-2">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs font-mono text-neutral-800 focus:outline-none focus:border-black uppercase cursor-pointer"
          >
            {categoriesList.map((c) => (
              <option key={c} value={c}>
                {c === 'ALL' ? 'ALL CATEGORIES' : c}
              </option>
            ))}
          </select>

          {/* Quick Adders */}
          <div className="flex items-center space-x-1 bg-white border border-neutral-300 rounded-lg p-0.5 text-xs font-mono">
            <button
              onClick={() => applyBatchQuantity(1)}
              className="px-2.5 py-1 hover:bg-neutral-100 rounded text-[11px] font-semibold text-neutral-700 cursor-pointer"
            >
              +1 each
            </button>
            <button
              onClick={() => applyBatchQuantity(5)}
              className="px-2.5 py-1 hover:bg-neutral-100 rounded text-[11px] font-semibold text-neutral-700 cursor-pointer"
            >
              +5 each
            </button>
            <button
              onClick={() => applyBatchQuantity(10)}
              className="px-2.5 py-1 hover:bg-neutral-100 rounded text-[11px] font-semibold text-neutral-700 cursor-pointer"
            >
              +10 each
            </button>
            <div className="h-4 w-[1px] bg-neutral-200 mx-1" />
            <button
              onClick={handleClearAll}
              className="px-2.5 py-1 hover:bg-red-50 text-red-600 rounded text-[11px] font-semibold cursor-pointer"
            >
              Clear all
            </button>
          </div>
        </div>
      </div>

      {/* 3. SELECTION COUNTER BADGE BAR */}
      <div className="bg-white border-b border-neutral-200 px-6 py-2 flex items-center justify-between text-xs font-mono text-neutral-500">
        <div>
          <span className="font-bold text-neutral-900">{selectedProductsCount}</span> garments selected •{' '}
          <span className="font-bold text-amber-700">{totalLabelsCount}</span> total labels queued •{' '}
          <span>{filteredProducts.length} in view</span>
        </div>
        <span className="text-[10px] text-neutral-400">
          Format: Code-128 Subset B (Standard Garment Tag)
        </span>
      </div>

      {/* 4. MAIN SPLIT: PRODUCTS SELECTOR LIST (LEFT) & LIVE LABEL PREVIEW (RIGHT) */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Garment List with Size-Specific Steppers */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Printer Tips Notice (Direct from Reference) */}
          <div className="bg-amber-50/70 border border-amber-200/90 rounded-xl p-4 text-xs font-mono text-amber-900 space-y-1.5 shadow-xs">
            <div className="flex items-center space-x-2 font-bold text-amber-950 uppercase tracking-wider text-[11px]">
              <HelpCircle className="w-4 h-4 text-amber-700" />
              <span>Thermal Printer Setup Tips (Zebra / TSC / TVS / Standard)</span>
            </div>
            <ol className="list-decimal list-inside text-[11px] space-y-0.5 text-amber-800">
              <li>Set driver paper size to match your label dimensions (e.g. 50×25mm or 2×1 inch) before printing.</li>
              <li>In browser print dialog: <strong>Scale = 100%</strong> (NOT "Fit to page"), <strong>Margins = None</strong>.</li>
              <li>If barcodes print faint: increase printer thermal darkness in driver preferences.</li>
            </ol>
          </div>

          {/* Garments Table */}
          <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden shadow-xs">
            <div className="divide-y divide-neutral-100">
              {filteredProducts.map((product) => {
                const isSelected = labelSelections[product.id]?.selected ?? false;
                const sellingPrice = getProductEffectivePriceINR(product);
                const barcodeValue = product.barcode || `OX-${product.id.slice(0, 6).toUpperCase()}`;
                const skuValue = product.sku || `OX-${(product.category || 'APP').slice(0, 3).toUpperCase()}-${product.id.slice(-4).toUpperCase()}`;
                const availableSizes = product.sizes && product.sizes.length > 0 ? product.sizes : ['M'];

                // Calculate product's total labels
                const productSizesMap = labelSelections[product.id]?.sizes || {};
                const productTotalLabels = (Object.values(productSizesMap) as number[]).reduce(
                  (a, b) => (Number(a) || 0) + (Number(b) || 0),
                  0
                );

                return (
                  <div
                    key={product.id}
                    className={`p-4 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      isSelected ? 'bg-amber-50/20' : 'hover:bg-neutral-50'
                    }`}
                  >
                    {/* Identity & Checkbox */}
                    <div className="flex items-center space-x-3.5 min-w-[260px]">
                      <button
                        type="button"
                        onClick={() => toggleProductSelect(product)}
                        className="text-neutral-400 hover:text-black p-1 cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-5 h-5 text-amber-600 fill-amber-50" />
                        ) : (
                          <Square className="w-5 h-5 text-neutral-300" />
                        )}
                      </button>

                      <div className="w-12 h-14 bg-neutral-100 rounded border border-neutral-200 overflow-hidden flex-shrink-0">
                        {product.images?.[0] ? (
                          <img
                            src={product.images[0]}
                            alt={product.name}
                            className="w-full h-full object-cover"
                          />
                        ) : null}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[9px] font-mono font-bold uppercase text-neutral-500 block">
                          {product.category}
                        </span>
                        <h4 className="text-sm font-bold font-serif text-neutral-900 truncate">
                          {product.name}
                        </h4>
                        <div className="flex items-center space-x-2 text-[10px] font-mono text-neutral-400">
                          <span>SKU: {skuValue}</span>
                          <span>•</span>
                          <span>BAR: {barcodeValue}</span>
                        </div>
                      </div>
                    </div>

                    {/* Size-Specific Label Quantity Steppers */}
                    <div className="flex-1 flex flex-col space-y-1">
                      <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                        Select Quantity Per Size:
                      </span>
                      <div className="flex items-center flex-wrap gap-2">
                        {availableSizes.map((size) => {
                          const count = productSizesMap[size] || 0;
                          return (
                            <div
                              key={size}
                              className="flex items-center border border-neutral-200 rounded-lg bg-neutral-50 p-1 text-xs font-mono"
                            >
                              <span className="font-bold px-1.5 text-neutral-700">{size}:</span>
                              <button
                                type="button"
                                onClick={() => updateSizeCount(product.id, size, -1)}
                                className="w-5 h-5 rounded hover:bg-neutral-200 text-neutral-600 flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-7 text-center font-bold text-neutral-900">
                                {count}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateSizeCount(product.id, size, 1)}
                                className="w-5 h-5 rounded hover:bg-neutral-200 text-neutral-600 flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Price & Label Total */}
                    <div className="text-right flex items-center md:flex-col md:items-end justify-between md:justify-center border-t md:border-t-0 pt-2 md:pt-0 border-neutral-100 flex-shrink-0 font-mono">
                      <div>
                        <span className="text-[10px] text-neutral-400 uppercase block">Selling Price</span>
                        <span className="text-sm font-bold text-neutral-900">
                          ₹{sellingPrice.toLocaleString('en-IN')}
                        </span>
                      </div>
                      {productTotalLabels > 0 && (
                        <span className="mt-1 px-2 py-0.5 bg-amber-400 text-black text-[10px] font-bold rounded-full">
                          {productTotalLabels} {productTotalLabels === 1 ? 'label' : 'labels'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Live Hangtag Label Preview Pane */}
        <div className="w-96 bg-white border-l border-neutral-200 flex flex-col p-6 overflow-y-auto flex-shrink-0">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <h3 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider flex items-center space-x-1.5">
              <Tag className="w-4 h-4 text-amber-500" />
              <span>Hangtag Live Preview</span>
            </h3>
            <span className="text-[10px] font-mono text-neutral-400">
              50 × 25mm Thermal Roll
            </span>
          </div>

          {printableLabels.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-2 text-neutral-400 font-mono text-xs">
              <Barcode className="w-10 h-10 stroke-[1.5] text-neutral-300" />
              <p>No labels selected yet.</p>
              <p className="text-[11px] text-neutral-400">
                Select garments on the left or click "+1 each" to queue labels.
              </p>
            </div>
          ) : (
            <div className="space-y-4 pt-4">
              <div className="text-[11px] font-mono text-neutral-500">
                Preview of 1st tag in print queue (Total {printableLabels.length} queued):
              </div>

              {/* Minimal Luxury OX Garment Hangtag Card */}
              <div className="border border-neutral-800 rounded-xl p-4 bg-white shadow-md text-center space-y-2 font-mono max-w-[260px] mx-auto select-none">
                <div className="border-b border-neutral-200 pb-1.5">
                  <h4 className="font-serif font-bold text-sm tracking-widest text-neutral-900 uppercase">
                    OX ATELIER
                  </h4>
                  <p className="text-[8px] uppercase tracking-widest text-neutral-400">
                    OUTFIT XPERT • BESPOKE
                  </p>
                </div>

                <div className="space-y-0.5 py-1">
                  <p className="font-bold text-xs text-neutral-900 truncate">
                    {printableLabels[0].product.name}
                  </p>
                  <div className="flex justify-center items-center space-x-2 text-[10px] text-neutral-600">
                    <span>SIZE: <strong className="text-black">{printableLabels[0].size}</strong></span>
                    <span>•</span>
                    <span>SKU: {printableLabels[0].skuValue}</span>
                  </div>
                </div>

                {/* Pure Code-128 Vector Barcode */}
                <div className="py-1 px-2 bg-white">
                  <Code128Barcode
                    value={printableLabels[0].barcodeValue}
                    height={40}
                    showValue={true}
                  />
                </div>

                <div className="border-t border-neutral-200 pt-1.5 space-y-0.5">
                  <p className="font-bold text-sm text-neutral-900 font-mono">
                    ₹{printableLabels[0].priceINR.toLocaleString('en-IN')}
                  </p>
                  <p className="text-[8px] text-neutral-400 uppercase tracking-wider">
                    INCL. OF ALL TAXES (5% GST)
                  </p>
                </div>
              </div>

              <div className="pt-4">
                <button
                  type="button"
                  onClick={handleTriggerPrint}
                  className="w-full py-3 bg-black hover:bg-neutral-800 text-white font-mono text-xs font-bold uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-amber-400" />
                  <span>PRINT ALL {printableLabels.length} LABELS</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 5. HIDDEN PRINT CONTAINER (Rendered strictly during window.print()) */}
      <div id="ox-printable-barcode-labels" className="hidden">
        {printableLabels.map((lbl, idx) => (
          <div
            key={idx}
            className="ox-thermal-label-tag"
            style={{
              pageBreakInside: 'avoid',
              breakInside: 'avoid',
            }}
          >
            <div className="ox-tag-brand">OX ATELIER</div>
            <div className="ox-tag-name">{lbl.product.name}</div>
            <div className="ox-tag-meta">
              <span>SIZE: {lbl.size}</span>
              <span>SKU: {lbl.skuValue}</span>
            </div>
            <div className="ox-tag-barcode">
              <Code128Barcode
                value={lbl.barcodeValue}
                height={32}
                showValue={true}
              />
            </div>
            <div className="ox-tag-price">
              MRP: ₹{lbl.priceINR.toLocaleString('en-IN')}
            </div>
            <div className="ox-tag-sub">INCL. OF 5% GST</div>
          </div>
        ))}
      </div>
    </div>
  );
};
