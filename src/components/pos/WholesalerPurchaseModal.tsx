import React, { useState, useEffect, useMemo } from 'react';
import {
  Boxes,
  Truck,
  DollarSign,
  FileText,
  Plus,
  CheckCircle2,
  AlertTriangle,
  X,
  Layers,
  ArrowRight,
  TrendingUp,
  Percent,
  Sparkles,
  Building2,
} from 'lucide-react';
import { Product, WholesalerPurchaseRecord } from '../../types';
import { executeWholesalerPurchaseTransaction } from '../../services/posService';

interface WholesalerPurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  selectedProduct?: Product | null;
  cashierName?: string;
  cashierUid?: string;
  onSuccess?: (msg: string) => void;
}

export const WholesalerPurchaseModal: React.FC<WholesalerPurchaseModalProps> = ({
  isOpen,
  onClose,
  products,
  selectedProduct = null,
  cashierName = 'Store Manager',
  cashierUid = 'admin-01',
  onSuccess,
}) => {
  const [activeProductId, setActiveProductId] = useState<string>(selectedProduct?.id || '');
  const [supplierName, setSupplierName] = useState<string>('');
  const [invoiceNumber, setInvoiceNumber] = useState<string>('');
  const [costPriceInput, setCostPriceInput] = useState<string>('');
  const [sizeQuantities, setSizeQuantities] = useState<Record<string, number>>({});
  const [purchaseNotes, setPurchaseNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync when selectedProduct prop changes
  useEffect(() => {
    if (selectedProduct) {
      setActiveProductId(selectedProduct.id);
      if (selectedProduct.costPriceINR) {
        setCostPriceInput(String(selectedProduct.costPriceINR));
      }
    } else if (products.length > 0 && !activeProductId) {
      setActiveProductId(products[0].id);
      if (products[0].costPriceINR) {
        setCostPriceInput(String(products[0].costPriceINR));
      }
    }
  }, [selectedProduct, products]);

  const currentProduct = useMemo(() => {
    return products.find((p) => p.id === activeProductId) || selectedProduct || products[0];
  }, [products, activeProductId, selectedProduct]);

  // When active product changes, sync cost price and reset size quantities
  useEffect(() => {
    if (currentProduct) {
      if (currentProduct.costPriceINR) {
        setCostPriceInput(String(currentProduct.costPriceINR));
      }
      // Initialize size quantities for product sizes
      const initial: Record<string, number> = {};
      const allSizes = currentProduct.sizes || ['S', 'M', 'L', 'XL'];
      allSizes.forEach((s) => {
        initial[s] = 0;
      });
      setSizeQuantities(initial);
      setErrorMessage(null);
    }
  }, [activeProductId]);

  if (!isOpen) return null;

  const currentSizes = currentProduct?.sizes || ['S', 'M', 'L', 'XL'];
  const retailPrice = currentProduct?.retailPriceINR || Math.round(currentProduct?.priceUSD || 0);
  const unitCost = Number(costPriceInput) || 0;

  // Inward Metrics
  const totalInwardUnits: number = (Object.values(sizeQuantities) as number[]).reduce(
    (sum: number, qty: number) => sum + (Number(qty) || 0),
    0
  );
  const totalPurchaseInvoiceAmount: number = totalInwardUnits * unitCost;
  const projectedRetailValue: number = totalInwardUnits * retailPrice;
  const projectedProfitPerUnit: number = Math.max(0, retailPrice - unitCost);
  const projectedProfitMargin: number = retailPrice > 0 ? Math.round((projectedProfitPerUnit / retailPrice) * 100) : 0;

  const handleQuantityChange = (size: string, val: string) => {
    const num = parseInt(val, 10);
    setSizeQuantities((prev) => ({
      ...prev,
      [size]: isNaN(num) ? 0 : Math.max(0, num),
    }));
    setErrorMessage(null);
  };

  const handleQuickAdd = (size: string, amount: number) => {
    setSizeQuantities((prev) => ({
      ...prev,
      [size]: Math.max(0, (prev[size] || 0) + amount),
    }));
  };

  const handleBulkAdd = (amount: number) => {
    const updated: Record<string, number> = {};
    currentSizes.forEach((s) => {
      updated[s] = Math.max(0, (sizeQuantities[s] || 0) + amount);
    });
    setSizeQuantities(updated);
  };

  const handleClearQuantities = () => {
    const reset: Record<string, number> = {};
    currentSizes.forEach((s) => {
      reset[s] = 0;
    });
    setSizeQuantities(reset);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProduct) {
      setErrorMessage('Please select a garment product');
      return;
    }

    if (!supplierName.trim()) {
      setErrorMessage('Please enter the Wholesaler or Supplier name');
      return;
    }

    if (unitCost <= 0) {
      setErrorMessage('Please enter a valid positive Wholesaler purchase cost price (₹ INR)');
      return;
    }

    if (totalInwardUnits <= 0) {
      setErrorMessage('Please enter inward quantities (> 0) for at least one garment size');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await executeWholesalerPurchaseTransaction({
        productId: currentProduct.id,
        supplierName: supplierName.trim(),
        invoiceNumber: invoiceNumber.trim() || undefined,
        costPricePerUnitINR: unitCost,
        sizeAdditions: sizeQuantities,
        cashierUid,
        cashierName,
        notes: purchaseNotes.trim() || undefined,
      });

      if (res.success) {
        if (onSuccess) {
          onSuccess(
            `Successfully received ${totalInwardUnits} units from ${supplierName}! Product wholesale cost updated to ₹${unitCost}.`
          );
        }
        onClose();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error processing wholesaler purchase');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-3xl my-8 text-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="p-6 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/80">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-lg font-serif tracking-wider uppercase font-bold text-white">
                  Wholesaler Stock Purchase (Inward)
                </h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950 border border-emerald-800 text-emerald-400">
                  ATOMIC INVENTORY
                </span>
              </div>
              <p className="text-xs font-mono text-neutral-400 mt-0.5">
                Record shipments from mills & suppliers. Increases stock and updates actual wholesale cost price.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto flex-1">
          {errorMessage && (
            <div className="p-3.5 bg-red-950/80 border border-red-700 rounded-xl text-red-200 text-xs font-mono flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* 1. Select Garment Product */}
          <div className="bg-neutral-950 p-4 rounded-xl border border-neutral-800 space-y-3">
            <label className="block text-xs font-mono uppercase text-neutral-300 font-bold">
              1. Select Garment
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={activeProductId}
                onChange={(e) => setActiveProductId(e.target.value)}
                className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.sku ? `(${p.sku})` : ''} - ₹{p.retailPriceINR || Math.round(p.priceUSD || 0)}
                  </option>
                ))}
              </select>

              {currentProduct && (
                <div className="flex items-center space-x-3 bg-neutral-900 px-3 py-2 rounded-lg border border-neutral-800 text-xs font-mono">
                  {currentProduct.images?.[0] && (
                    <img
                      src={currentProduct.images[0]}
                      alt={currentProduct.name}
                      className="w-8 h-8 rounded object-cover border border-neutral-700"
                    />
                  )}
                  <div className="truncate">
                    <span className="text-white font-bold block truncate">{currentProduct.name}</span>
                    <span className="text-neutral-400 text-[10px]">
                      Current Stock: {currentProduct.stockCount ?? 0} pcs | Retail: ₹{retailPrice}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. Wholesaler & Purchase Pricing Details */}
          <div className="bg-neutral-950 p-4 rounded-xl border border-neutral-800 space-y-4">
            <label className="block text-xs font-mono uppercase text-neutral-300 font-bold">
              2. Supplier & Cost Information
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 mb-1 uppercase">
                  Wholesaler / Supplier Name *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    placeholder="e.g. Tirupur Apparel Co."
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-neutral-400 mb-1 uppercase">
                  Invoice / Purchase Bill #
                </label>
                <input
                  type="text"
                  placeholder="e.g. INV-2026-904"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-neutral-400 mb-1 uppercase">
                  Wholesale Cost Price / Pc (₹ INR) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="1"
                  placeholder="e.g. 650"
                  value={costPriceInput}
                  onChange={(e) => setCostPriceInput(e.target.value)}
                  className="w-full bg-neutral-900 border border-amber-400/50 rounded-lg px-3 py-2 text-xs text-amber-300 font-mono font-bold focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Profit Margin Preview Bar */}
            {unitCost > 0 && (
              <div className="p-3 bg-neutral-900 rounded-lg border border-neutral-800 grid grid-cols-3 gap-2 text-center text-xs font-mono">
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block">Selling Price</span>
                  <span className="text-white font-bold">₹{retailPrice}</span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block">Wholesale Cost</span>
                  <span className="text-amber-400 font-bold">₹{unitCost}</span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block">Actual Profit / Margin</span>
                  <span className="text-emerald-400 font-bold">
                    +₹{projectedProfitPerUnit} ({projectedProfitMargin}%)
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 3. Size-Wise Inward Quantities Matrix */}
          <div className="bg-neutral-950 p-4 rounded-xl border border-neutral-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-mono uppercase text-neutral-300 font-bold">
                3. Inward Garment Quantities by Size
              </label>
              <div className="flex items-center space-x-1.5 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => handleBulkAdd(5)}
                  className="px-2 py-0.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded"
                >
                  +5 All
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkAdd(10)}
                  className="px-2 py-0.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded"
                >
                  +10 All
                </button>
                <button
                  type="button"
                  onClick={handleClearQuantities}
                  className="px-2 py-0.5 bg-neutral-800 hover:bg-red-950 text-neutral-400 hover:text-red-300 rounded"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {currentSizes.map((size) => {
                const existing = currentProduct?.sizeStock?.[size] ?? 0;
                const inward = sizeQuantities[size] || 0;
                const newTotal = existing + inward;

                return (
                  <div
                    key={size}
                    className="p-3 bg-neutral-900 border border-neutral-800 rounded-xl space-y-2 hover:border-neutral-700 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-sm text-white">{size}</span>
                      <span className="text-[10px] font-mono text-neutral-400">
                        In Store: {existing}
                      </span>
                    </div>

                    <div className="flex items-center space-x-1">
                      <input
                        type="number"
                        min="0"
                        value={sizeQuantities[size] || ''}
                        onChange={(e) => handleQuantityChange(size, e.target.value)}
                        placeholder="0"
                        className="w-full bg-neutral-950 border border-neutral-700 rounded px-2.5 py-1.5 text-xs text-center font-mono font-bold text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-neutral-800">
                      <div className="flex space-x-1">
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(size, 2)}
                          className="px-1.5 py-0.5 bg-neutral-800 hover:bg-neutral-700 rounded text-neutral-300"
                        >
                          +2
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(size, 5)}
                          className="px-1.5 py-0.5 bg-neutral-800 hover:bg-neutral-700 rounded text-neutral-300"
                        >
                          +5
                        </button>
                      </div>
                      <span className={inward > 0 ? 'text-emerald-400 font-bold' : 'text-neutral-500'}>
                        → {newTotal} pcs
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Notes & Order Reference */}
          <div>
            <label className="block text-[11px] font-mono text-neutral-400 mb-1 uppercase">
              Internal Notes (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Batch #4, 100% combed cotton, inspected at delivery"
              value={purchaseNotes}
              onChange={(e) => setPurchaseNotes(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-amber-400 focus:outline-none"
            />
          </div>

          {/* Summary Calculation Card */}
          <div className="bg-amber-400/10 border border-amber-400/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono">
            <div>
              <span className="text-amber-400 font-bold block uppercase tracking-wider text-[11px]">
                Purchase Batch Summary
              </span>
              <span className="text-neutral-300 text-[11px]">
                Total Inward: <strong className="text-white">{totalInwardUnits} garments</strong>
              </span>
            </div>

            <div className="flex items-center space-x-6 text-right">
              <div>
                <span className="text-neutral-400 text-[10px] uppercase block">Total Invoice Payable</span>
                <span className="text-base font-bold text-amber-300">
                  ₹{totalPurchaseInvoiceAmount.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="border-l border-neutral-700 pl-4">
                <span className="text-neutral-400 text-[10px] uppercase block">Projected Retail Value</span>
                <span className="text-base font-bold text-emerald-400">
                  ₹{projectedRetailValue.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end space-x-3 pt-3 border-t border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl font-mono text-xs font-bold transition-colors cursor-pointer uppercase"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || totalInwardUnits <= 0}
              className="flex items-center space-x-2 px-6 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-mono text-xs font-bold rounded-xl transition-all shadow-md cursor-pointer uppercase tracking-wider"
            >
              <Truck className="w-4 h-4" />
              <span>{isSubmitting ? 'RECEIVING STOCK...' : 'CONFIRM INWARD PURCHASE'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
