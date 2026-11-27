import React, { useState, useEffect, useMemo } from 'react';
import {
  RotateCcw,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Printer,
  ShoppingBag,
  Clock,
  User,
  Shield,
  FileText,
  Boxes,
  X,
  AlertCircle,
  Tag,
  Check,
} from 'lucide-react';
import { Product, POSTransaction, SizeExchangeRecord } from '../../types';
import {
  lookupBillForExchange,
  executeSizeExchangeTransaction,
  subscribeToSizeExchanges,
  BillLookupResult,
  EligibleExchangeItem,
} from '../../services/posService';

interface SizeExchangeManagerProps {
  products: Product[];
  cashierName?: string;
  cashierUid?: string;
  cashierRole?: string;
  initialBillNumber?: string;
  onBackToBilling: () => void;
}

export const SizeExchangeManager: React.FC<SizeExchangeManagerProps> = ({
  products,
  cashierName = 'Store Cashier',
  cashierUid = 'pos-terminal-01',
  cashierRole = 'CASHIER',
  initialBillNumber = '',
  onBackToBilling,
}) => {
  // Search State
  const [billQuery, setBillQuery] = useState(initialBillNumber);
  const [isSearching, setIsSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<BillLookupResult | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Active Exchange Selection State
  const [selectedItem, setSelectedItem] = useState<EligibleExchangeItem | null>(null);
  const [targetNewSize, setTargetNewSize] = useState<string>('');
  const [exchangeQty, setExchangeQty] = useState<number>(1);
  const [exchangeReason, setExchangeReason] = useState<string>('Size fit adjustment');
  const [exchangeNotes, setExchangeNotes] = useState<string>('');

  // Execution & Confirmation State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [completedExchange, setCompletedExchange] = useState<{
    exchangeId: string;
    originalBillNumber: string;
    productName: string;
    originalSize: string;
    newSize: string;
    quantity: number;
    timestamp: string;
  } | null>(null);

  // Recent Exchanges Live Subscription
  const [recentExchanges, setRecentExchanges] = useState<SizeExchangeRecord[]>([]);

  useEffect(() => {
    const unsub = subscribeToSizeExchanges((list) => {
      setRecentExchanges(list);
    }, 20);
    return () => unsub();
  }, []);

  // Pre-load initial bill if supplied
  useEffect(() => {
    if (initialBillNumber && initialBillNumber.trim().length > 0) {
      setBillQuery(initialBillNumber);
      handlePerformLookup(initialBillNumber);
    }
  }, [initialBillNumber]);

  // Handle Bill Lookup
  const handlePerformLookup = async (queryText?: string) => {
    const term = (queryText !== undefined ? queryText : billQuery).trim();
    if (!term) return;

    setIsSearching(true);
    setSearchError(null);
    setSelectedItem(null);
    setCompletedExchange(null);
    setExecutionError(null);

    try {
      const res = await lookupBillForExchange(term);
      if (!res) {
        setSearchError('Bill not found. Please verify the bill number or scan receipt barcode.');
        setLookupResult(null);
      } else {
        setLookupResult(res);
      }
    } catch (err: any) {
      console.error('Bill lookup error:', err);
      setSearchError(err.message || 'Error occurred while looking up bill.');
      setLookupResult(null);
    } finally {
      setIsSearching(false);
    }
  };

  // Find live product from shared catalogue to view live size stocks
  const liveProduct = useMemo(() => {
    if (!selectedItem) return null;
    return products.find((p) => p.id === selectedItem.product.id) || selectedItem.product;
  }, [selectedItem, products]);

  // Select item to exchange
  const handleSelectItemForExchange = (item: EligibleExchangeItem) => {
    if (item.isFullyExchanged || item.remainingEligibleQuantity <= 0) return;

    setSelectedItem(item);
    setExchangeQty(1);
    setExecutionError(null);

    // Pick first available alternative size
    const availableSizes =
      item.product.sizes && item.product.sizes.length > 0
        ? item.product.sizes
        : ['S', 'M', 'L', 'XL'];
    const otherSizes = availableSizes.filter((s) => s !== item.originalSize);

    // Find first size that has stock > 0
    const firstInStockSize = otherSizes.find((s) => {
      const prod = products.find((p) => p.id === item.product.id);
      const stock = prod?.sizeStock?.[s] || 0;
      return stock > 0;
    });

    setTargetNewSize(firstInStockSize || otherSizes[0] || '');
  };

  // Live stock for target new size
  const targetSizeStock = useMemo(() => {
    if (!liveProduct || !targetNewSize) return 0;
    return liveProduct.sizeStock?.[targetNewSize] || 0;
  }, [liveProduct, targetNewSize]);

  // Live stock for original size
  const originalSizeStock = useMemo(() => {
    if (!liveProduct || !selectedItem) return 0;
    return liveProduct.sizeStock?.[selectedItem.originalSize] || 0;
  }, [liveProduct, selectedItem]);

  // Execute Size Exchange Transaction
  const handleConfirmExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupResult || !selectedItem || !targetNewSize) return;

    setIsSubmitting(true);
    setExecutionError(null);

    try {
      const res = await executeSizeExchangeTransaction({
        originalTransactionId: lookupResult.transaction.id,
        originalBillNumber: lookupResult.transaction.billNumber,
        originalLineItemId: selectedItem.lineItemId,
        productId: selectedItem.product.id,
        originalSize: selectedItem.originalSize,
        newSize: targetNewSize,
        quantity: exchangeQty,
        cashierUid,
        cashierName,
        customerName: lookupResult.transaction.customerName,
        customerPhone: lookupResult.transaction.customerPhone,
        reason: exchangeReason,
        notes: exchangeNotes,
      });

      setCompletedExchange({
        exchangeId: res.exchangeId,
        originalBillNumber: res.originalBillNumber,
        productName: selectedItem.productName,
        originalSize: res.originalSize,
        newSize: res.newSize,
        quantity: res.quantity,
        timestamp: new Date().toISOString(),
      });

      // Refresh lookup so updated remaining quantities reflect immediately
      await handlePerformLookup(lookupResult.transaction.billNumber);
      setSelectedItem(null);
    } catch (err: any) {
      console.error('Size exchange error:', err);
      setExecutionError(err.message || 'Failed to process size exchange.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-neutral-100 overflow-hidden font-sans select-none">
      {/* 1. TOP HEADER BAR */}
      <div className="bg-white border-b border-neutral-200 px-6 py-4 flex-shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 bg-neutral-900 text-white text-[10px] font-mono tracking-widest uppercase rounded">
                EXCHANGE ENGINE
              </span>
              <span className="text-neutral-400 text-xs font-mono">• Garment Size-to-Size Only</span>
            </div>
            <h2 className="text-xl font-serif font-bold text-neutral-900 mt-1">
              Size-to-Size Exchange
            </h2>
            <p className="text-xs font-mono text-neutral-500 mt-0.5">
              Strictly size-for-size on the same purchased garment. No refunds, no store credit, no cash differences.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={onBackToBilling}
              className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-black font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Back to Billing</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. BILL LOOKUP SEARCH TOOLBAR */}
      <div className="bg-neutral-50 border-b border-neutral-200 px-6 py-3 flex-shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handlePerformLookup();
          }}
          className="flex items-center space-x-2 max-w-2xl"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Enter or scan Bill # or Customer Phone (e.g. 9876543210)..."
              value={billQuery}
              onChange={(e) => setBillQuery(e.target.value)}
              className="w-full bg-white border border-neutral-300 rounded-lg pl-9 pr-8 py-2.5 text-xs font-mono text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-black uppercase"
            />
            {billQuery && (
              <button
                type="button"
                onClick={() => setBillQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isSearching || !billQuery.trim()}
            className="px-5 py-2.5 bg-black hover:bg-neutral-800 disabled:opacity-50 text-white font-mono text-xs font-bold uppercase rounded-lg transition-colors cursor-pointer flex items-center space-x-1.5 shadow-xs"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isSearching ? 'animate-spin' : ''}`} />
            <span>{isSearching ? 'Searching...' : 'Find Bill'}</span>
          </button>
        </form>

        {/* Multiple bills picker when searching by customer phone */}
        {lookupResult?.matchingBills && lookupResult.matchingBills.length > 1 && (
          <div className="mt-2.5 p-3 bg-amber-50/80 border border-amber-300 rounded-lg text-xs font-mono space-y-2">
            <span className="font-bold text-amber-950 block">
              Found {lookupResult.matchingBills.length} bills for this phone. Select a purchase:
            </span>
            <div className="flex flex-wrap gap-2">
              {lookupResult.matchingBills.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => handlePerformLookup(b.billNumber)}
                  className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition-all ${
                    lookupResult.transaction.id === b.id
                      ? 'bg-neutral-900 text-white border-black font-bold shadow-xs'
                      : 'bg-white text-neutral-800 border-neutral-300 hover:border-black'
                  }`}
                >
                  {b.billNumber} • ₹{b.totalINR?.toLocaleString('en-IN')} ({new Date(b.timestamp).toLocaleDateString('en-IN')})
                </button>
              ))}
            </div>
          </div>
        )}

        {searchError && (
          <div className="mt-2.5 p-3 bg-red-50 text-red-700 rounded-lg border border-red-200 text-xs font-mono flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{searchError}</span>
          </div>
        )}
      </div>

      {/* 3. MAIN WORKSPACE */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Bill Detail & Purchased Line Items */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Completed Exchange Success Banner */}
          {completedExchange && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-5 font-mono text-xs text-emerald-950 space-y-2 shadow-xs animate-in fade-in">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 font-bold text-sm text-emerald-900">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>SIZE EXCHANGE COMPLETED</span>
                </div>
                <span className="px-2 py-0.5 bg-emerald-200 text-emerald-900 font-bold rounded text-[10px]">
                  {completedExchange.exchangeId}
                </span>
              </div>
              <p className="text-emerald-800 text-xs">
                Exchanged <strong>{completedExchange.quantity}× {completedExchange.productName}</strong> from{' '}
                <span className="px-1.5 py-0.5 bg-white rounded border border-emerald-300 font-bold">
                  Size {completedExchange.originalSize}
                </span>{' '}
                to{' '}
                <span className="px-1.5 py-0.5 bg-white rounded border border-emerald-300 font-bold">
                  Size {completedExchange.newSize}
                </span>.
              </p>
              <div className="flex items-center justify-between pt-1 border-t border-emerald-200/60 text-[11px] text-emerald-700">
                <span>Original Bill: {completedExchange.originalBillNumber}</span>
                <span className="font-bold text-emerald-900">Amount Difference: ₹0</span>
              </div>
            </div>
          )}

          {/* Active Bill Card */}
          {lookupResult ? (
            <div className="space-y-4">
              {/* Original Bill Info Card */}
              <div className="bg-white p-4 rounded-xl border border-neutral-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 font-mono text-xs">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-sm text-neutral-900">
                      {lookupResult.transaction.billNumber}
                    </span>
                    <span className="px-1.5 py-0.2 bg-neutral-100 text-neutral-600 rounded text-[9px] uppercase font-bold">
                      {lookupResult.transaction.status}
                    </span>
                  </div>
                  <span className="text-[10px] text-neutral-400 block mt-0.5">
                    Date: {new Date(lookupResult.transaction.timestamp).toLocaleString('en-IN')} • Cashier:{' '}
                    {lookupResult.transaction.cashierName || 'Store Cashier'}
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-neutral-400 uppercase block">Customer</span>
                  <span className="font-bold text-neutral-900">
                    {lookupResult.transaction.customerName || 'Walk-in Client'}
                  </span>
                  {lookupResult.transaction.customerPhone && (
                    <span className="text-[10px] text-neutral-500 block">
                      {lookupResult.transaction.customerPhone}
                    </span>
                  )}
                </div>
              </div>

              {/* Line Items Table */}
              <div className="bg-white rounded-xl border border-neutral-200 shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-800">
                    Purchased Garments (Eligible for Size Exchange)
                  </h3>
                  <span className="text-[11px] font-mono text-neutral-500">
                    {lookupResult.items.length} {lookupResult.items.length === 1 ? 'line item' : 'line items'}
                  </span>
                </div>

                <div className="divide-y divide-neutral-100 font-mono text-xs">
                  {lookupResult.items.map((item) => {
                    const isSelected = selectedItem?.lineItemId === item.lineItemId;
                    const liveCatalogProduct = products.find((p) => p.id === item.productId);
                    const thumbSrc = item.product.images?.[0] || liveCatalogProduct?.images?.[0];
                    return (
                      <div
                        key={item.lineItemId}
                        className={`p-4 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                          isSelected ? 'bg-amber-50/30 border-l-4 border-amber-400' : 'hover:bg-neutral-50'
                        }`}
                      >
                        {/* Item Details */}
                        <div className="flex items-center space-x-3.5 min-w-[280px]">
                          <div className="w-12 h-14 bg-neutral-100 rounded border border-neutral-200 overflow-hidden flex-shrink-0">
                            {thumbSrc ? (
                              <img
                                src={thumbSrc}
                                alt={item.productName}
                                className="w-full h-full object-cover"
                              />
                            ) : null}
                          </div>

                          <div className="space-y-0.5">
                            <span className="text-[9px] font-mono font-bold uppercase text-neutral-400 block">
                              {item.product.category}
                            </span>
                            <h4 className="font-bold font-serif text-sm text-neutral-900">
                              {item.productName}
                            </h4>
                            <div className="flex items-center space-x-2 text-[10px] text-neutral-500">
                              {item.sku && <span>SKU: {item.sku}</span>}
                              {item.selectedColor && <span>• Color: {item.selectedColor}</span>}
                            </div>
                          </div>
                        </div>

                        {/* Size & Quantities */}
                        <div className="grid grid-cols-3 gap-3 text-center min-w-[220px]">
                          <div>
                            <span className="text-[10px] text-neutral-400 uppercase block">Original Size</span>
                            <span className="px-2 py-0.5 bg-neutral-900 text-white font-bold rounded text-xs inline-block mt-0.5">
                              {item.originalSize}
                            </span>
                          </div>

                          <div>
                            <span className="text-[10px] text-neutral-400 uppercase block">Sold Qty</span>
                            <span className="font-bold text-neutral-800 text-sm block mt-0.5">
                              {item.quantitySold}
                            </span>
                          </div>

                          <div>
                            <span className="text-[10px] text-neutral-400 uppercase block">Eligible Qty</span>
                            <span
                              className={`font-bold text-sm block mt-0.5 ${
                                item.remainingEligibleQuantity > 0 ? 'text-emerald-700' : 'text-neutral-400'
                              }`}
                            >
                              {item.remainingEligibleQuantity}
                            </span>
                          </div>
                        </div>

                        {/* Action Button */}
                        <div className="text-right flex-shrink-0">
                          {item.isFullyExchanged ? (
                            <span className="px-2.5 py-1 bg-neutral-100 text-neutral-400 text-[10px] uppercase font-bold rounded inline-block">
                              Already Exchanged
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSelectItemForExchange(item)}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-400 text-black shadow-xs font-bold'
                                  : 'bg-neutral-900 hover:bg-black text-white'
                              }`}
                            >
                              {isSelected ? 'Selected' : 'Exchange Size →'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-64 flex flex-col items-center justify-center text-center bg-white rounded-xl border border-neutral-200 p-8 space-y-3">
              <div className="w-12 h-12 bg-neutral-100 rounded-full flex items-center justify-center text-neutral-400">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-bold font-mono text-neutral-800 uppercase tracking-wider">
                  No Bill Loaded
                </h4>
                <p className="text-xs text-neutral-500 font-mono mt-1">
                  Enter an Original Bill Number above or select a bill from Daily Bills to begin an exchange.
                </p>
              </div>
            </div>
          )}

          {/* Recent Exchanges Feed */}
          {recentExchanges.length > 0 && (
            <div className="bg-white rounded-xl border border-neutral-200 shadow-xs overflow-hidden mt-6">
              <div className="px-4 py-3 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-800">
                  Recent Size Exchanges
                </h3>
                <span className="text-[10px] font-mono text-neutral-400">Immutable Audit Trail</span>
              </div>

              <div className="divide-y divide-neutral-100 font-mono text-xs">
                {recentExchanges.slice(0, 5).map((ex) => (
                  <div key={ex.id} className="p-3.5 flex items-center justify-between hover:bg-neutral-50">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-neutral-900">{ex.productName}</span>
                        <span className="px-1.5 py-0.2 bg-neutral-100 text-neutral-700 rounded text-[9px] font-bold">
                          {ex.originalSize} → {ex.newSize}
                        </span>
                      </div>
                      <span className="text-[10px] text-neutral-400 block mt-0.5">
                        Exchange ID: {ex.id} • Bill: {ex.originalBillNumber} • Cashier: {ex.cashierName}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="font-bold text-neutral-900 block">{ex.quantity} pc</span>
                      <span className="text-[10px] text-emerald-600 block">₹0 Diff</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Exchange Confirmation Drawer */}
        <div className="w-96 bg-white border-l border-neutral-200 flex flex-col p-6 overflow-y-auto flex-shrink-0">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <h3 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider flex items-center space-x-1.5">
              <RotateCcw className="w-4 h-4 text-amber-500" />
              <span>Exchange Step</span>
            </h3>
            <span className="text-[10px] font-mono text-neutral-400">
              Same Product • New Size
            </span>
          </div>

          {!selectedItem ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-2 text-neutral-400 font-mono text-xs">
              <RotateCcw className="w-8 h-8 stroke-[1.5] text-neutral-300" />
              <p>Select a line item from the left to configure replacement size.</p>
            </div>
          ) : (
            <form onSubmit={handleConfirmExchange} className="space-y-4 pt-4 font-mono text-xs">
              {executionError && (
                <div className="p-3 bg-red-50 text-red-700 rounded-lg border border-red-200 text-xs">
                  {executionError}
                </div>
              )}

              {/* Garment Header */}
              <div className="p-3 bg-neutral-50 rounded-lg border border-neutral-200 space-y-1">
                <span className="text-[10px] text-neutral-400 uppercase block">Selected Garment</span>
                <h4 className="font-bold text-sm font-serif text-neutral-900">{selectedItem.productName}</h4>
                <div className="flex items-center space-x-2 text-[10px] text-neutral-500">
                  <span>Current Sold Size: <strong className="text-black">{selectedItem.originalSize}</strong></span>
                  <span>•</span>
                  <span>Eligible: {selectedItem.remainingEligibleQuantity} pcs</span>
                </div>
              </div>

              {/* Choose New Size */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 block">
                  Select Replacement Size: <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(selectedItem.product.sizes || ['S', 'M', 'L', 'XL'])
                    .filter((s) => s !== selectedItem.originalSize)
                    .map((size) => {
                      const stock = liveProduct?.sizeStock?.[size] || 0;
                      const isSelected = targetNewSize === size;
                      const isOutOfStock = stock <= 0;

                      return (
                        <button
                          key={size}
                          type="button"
                          disabled={isOutOfStock}
                          onClick={() => setTargetNewSize(size)}
                          className={`p-2 rounded-lg border text-center transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-neutral-900 text-white border-neutral-900 shadow-xs'
                              : isOutOfStock
                              ? 'bg-neutral-50 text-neutral-300 border-neutral-200 cursor-not-allowed opacity-50'
                              : 'bg-white text-neutral-800 border-neutral-300 hover:border-black'
                          }`}
                        >
                          <span className="font-bold text-sm block">{size}</span>
                          <span className={`text-[9px] block mt-0.5 ${isOutOfStock ? 'text-red-400' : isSelected ? 'text-neutral-300' : 'text-neutral-500'}`}>
                            {stock} in stock
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Exchange Quantity */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-700">
                    Quantity to Exchange:
                  </label>
                  <span className="text-[10px] text-neutral-400">
                    Max: {Math.min(selectedItem.remainingEligibleQuantity, targetSizeStock)}
                  </span>
                </div>
                <input
                  type="number"
                  min="1"
                  max={Math.min(selectedItem.remainingEligibleQuantity, targetSizeStock) || 1}
                  value={exchangeQty}
                  onChange={(e) =>
                    setExchangeQty(
                      Math.max(
                        1,
                        Math.min(
                          parseInt(e.target.value) || 1,
                          Math.min(selectedItem.remainingEligibleQuantity, targetSizeStock) || 1
                        )
                      )
                    )
                  }
                  className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs font-mono font-bold text-neutral-900 focus:outline-none focus:border-black"
                />
              </div>

              {/* Stock Impact Preview Box */}
              <div className="p-3 bg-neutral-900 text-white rounded-xl space-y-2 text-xs">
                <span className="text-[10px] text-amber-400 uppercase tracking-widest font-bold block">
                  ATOMIC INVENTORY PREVIEW
                </span>
                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-neutral-400">Original Size {selectedItem.originalSize} (+{exchangeQty}):</span>
                    <span className="font-bold text-emerald-400">{originalSizeStock} → {originalSizeStock + exchangeQty}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-400">New Size {targetNewSize || '—'} (-{exchangeQty}):</span>
                    <span className="font-bold text-amber-400">{targetSizeStock} → {Math.max(0, targetSizeStock - exchangeQty)}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-neutral-800 text-neutral-300">
                    <span>Net Inventory Change:</span>
                    <span className="font-bold">0 pieces</span>
                  </div>
                </div>

                <div className="pt-1.5 border-t border-neutral-800 flex justify-between items-center text-amber-400 font-bold">
                  <span>Amount Difference:</span>
                  <span className="text-sm">₹0 (Zero Refund)</span>
                </div>
              </div>

              {/* Reason */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block">
                  Exchange Reason:
                </label>
                <input
                  type="text"
                  value={exchangeReason}
                  onChange={(e) => setExchangeReason(e.target.value)}
                  placeholder="e.g. Size fit adjustment, Customer requested larger size"
                  className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-2 space-y-2">
                <button
                  type="submit"
                  disabled={isSubmitting || !targetNewSize || targetSizeStock <= 0}
                  className="w-full py-3 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-mono text-xs font-bold uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <RotateCcw className={`w-4 h-4 ${isSubmitting ? 'animate-spin' : ''}`} />
                  <span>{isSubmitting ? 'Processing Exchange...' : 'Confirm Size Exchange'}</span>
                </button>

                <p className="text-[10px] text-center text-neutral-400">
                  OX Garment Policy: Size exchange only. No cash or store credit returned.
                </p>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
