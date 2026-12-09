import React, { useState, useEffect, useMemo } from 'react';
import {
  RotateCcw,
  Search,
  CheckCircle2,
  Printer,
  ShoppingBag,
  X,
  AlertCircle,
  Check,
  MessageCircle,
  ArrowLeftRight,
  Package,
} from 'lucide-react';
import {
  Product,
  POSTransaction,
  POSPaymentMethod,
  SizeExchangeRecord,
  StoreProfileSettings,
} from '../../types';
import {
  lookupBillForExchange,
  executeSizeExchangeTransaction,
  executeProductExchangeTransaction,
  subscribeToSizeExchanges,
  resolveBillCustomer,
  BillLookupResult,
  EligibleExchangeItem,
} from '../../services/posService';
import {
  subscribeToStoreProfile,
  DEFAULT_STORE_PROFILE,
} from '../../services/firestoreService';
import { shareReceiptImageToWhatsApp } from '../../utils/receiptImageGenerator';

interface SizeExchangeManagerProps {
  products: Product[];
  cashierName?: string;
  cashierUid?: string;
  cashierRole?: string;
  initialBillNumber?: string;
  onBackToBilling: () => void;
}

type ExchangeMode = 'SIZE' | 'PRODUCT';

export const SizeExchangeManager: React.FC<SizeExchangeManagerProps> = ({
  products,
  cashierName = 'Store Cashier',
  cashierUid = 'pos-terminal-01',
  initialBillNumber = '',
  onBackToBilling,
}) => {
  // Store profile for thermal receipt printing & WhatsApp PNG bill sharing
  const [storeProfile, setStoreProfile] = useState<StoreProfileSettings>(DEFAULT_STORE_PROFILE);

  useEffect(() => {
    const unsub = subscribeToStoreProfile((profile) => {
      setStoreProfile(profile);
    });
    return () => unsub();
  }, []);

  // Search State
  const [billQuery, setBillQuery] = useState(initialBillNumber);
  const [isSearching, setIsSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<BillLookupResult | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Active Exchange Selection State
  const [exchangeMode, setExchangeMode] = useState<ExchangeMode>('PRODUCT');
  const [selectedItem, setSelectedItem] = useState<EligibleExchangeItem | null>(null);
  const [targetNewSize, setTargetNewSize] = useState<string>('');
  const [exchangeQty, setExchangeQty] = useState<number>(1);
  const [exchangeReason, setExchangeReason] = useState<string>('Product exchange');
  const [exchangeNotes, setExchangeNotes] = useState<string>('');

  // Product Exchange Specific State
  const [replacementSearch, setReplacementSearch] = useState<string>('');
  const [replacementProduct, setReplacementProduct] = useState<Product | null>(null);
  const [replacementSize, setReplacementSize] = useState<string>('');
  const [updatedCustomerName, setUpdatedCustomerName] = useState<string>('');
  const [updatedCustomerPhone, setUpdatedCustomerPhone] = useState<string>('');
  const [differencePaymentMethod, setDifferencePaymentMethod] = useState<POSPaymentMethod>('CASH');

  // Execution & Confirmation State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [completedExchange, setCompletedExchange] = useState<{
    exchangeType: ExchangeMode;
    exchangeId: string;
    originalBillNumber: string;
    productName: string;
    replacementProductName?: string;
    originalSize: string;
    newSize: string;
    quantity: number;
    previousBillTotalINR?: number;
    updatedBillTotalINR?: number;
    amountDifferenceINR: number;
    updatedTransaction?: POSTransaction;
    timestamp: string;
  } | null>(null);

  // Printable Updated Bill Modal State
  const [printableBill, setPrintableBill] = useState<POSTransaction | null>(null);
  const [isSendingBillImage, setIsSendingBillImage] = useState(false);
  const [sendBillFeedback, setSendBillFeedback] = useState<string | null>(null);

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
  const handlePerformLookup = async (queryText?: string, preserveCompletedBanner = false) => {
    const term = (queryText !== undefined ? queryText : billQuery).trim();
    if (!term) return;

    setIsSearching(true);
    setSearchError(null);
    setSelectedItem(null);
    if (!preserveCompletedBanner) {
      setCompletedExchange(null);
    }
    setExecutionError(null);

    try {
      const res = await lookupBillForExchange(term);
      if (!res) {
        setSearchError('Bill not found. Please verify the bill number or customer phone.');
        setLookupResult(null);
      } else {
        setLookupResult(res);
        const resolved = resolveBillCustomer(res.transaction);
        setUpdatedCustomerName(resolved.customerName || '');
        setUpdatedCustomerPhone(resolved.customerPhone || '');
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

  // Helper to get available stock for a product + size
  const getProductSizeStock = (prod: Product | null, size: string): number => {
    if (!prod || !size) return 0;
    if (prod.sizeStock && Object.keys(prod.sizeStock).length > 0) {
      return Number(prod.sizeStock[size]) || 0;
    }
    return Number(prod.stockCount) || 0;
  };

  // Filtered replacement catalog products for Product Exchange
  const filteredReplacementProducts = useMemo(() => {
    const q = replacementSearch.trim().toLowerCase();
    const list = products.filter((p) => p.active !== false);
    if (!q) return list.slice(0, 12);
    return list
      .filter(
        (p) =>
          (p.name || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [products, replacementSearch]);

  // Select item to exchange
  const handleSelectItemForExchange = (item: EligibleExchangeItem, preferredMode?: ExchangeMode) => {
    if (item.isFullyExchanged || item.remainingEligibleQuantity <= 0) return;

    const nextMode = preferredMode || exchangeMode;
    setExchangeMode(nextMode);
    setSelectedItem(item);
    setExchangeQty(1);
    setExecutionError(null);
    setReplacementProduct(null);
    setReplacementSize('');
    setReplacementSearch('');
    setExchangeReason(nextMode === 'PRODUCT' ? 'Product exchange' : 'Size fit adjustment');

    if (lookupResult) {
      const resolved = resolveBillCustomer(lookupResult.transaction);
      setUpdatedCustomerName(resolved.customerName || '');
      setUpdatedCustomerPhone(resolved.customerPhone || '');
    }

    // Pick first available alternative size for Size Exchange mode
    const prod = products.find((p) => p.id === item.product.id) || item.product;
    const availableSizes =
      prod.sizes && prod.sizes.length > 0 ? prod.sizes : ['S', 'M', 'L', 'XL'];
    const otherSizes = availableSizes.filter((s) => s !== item.originalSize);

    const firstInStockSize = otherSizes.find((s) => (prod?.sizeStock?.[s] || 0) > 0);
    setTargetNewSize(firstInStockSize || otherSizes[0] || '');
  };

  // Pick a replacement product in Product Exchange mode
  const handleSelectReplacementProduct = (prod: Product) => {
    setReplacementProduct(prod);
    setExecutionError(null);
    const sizes = prod.sizes && prod.sizes.length > 0 ? prod.sizes : ['Standard'];
    const validSizes = sizes.filter(
      (s) => !(selectedItem && prod.id === selectedItem.product.id && s === selectedItem.originalSize)
    );
    const firstInStock = validSizes.find((s) => getProductSizeStock(prod, s) > 0);
    setReplacementSize(firstInStock || validSizes[0] || '');
    setExchangeQty(1);
  };

  // Live stocks
  const targetSizeStock = useMemo(() => {
    if (!liveProduct || !targetNewSize) return 0;
    return liveProduct.sizeStock?.[targetNewSize] || 0;
  }, [liveProduct, targetNewSize]);

  const originalSizeStock = useMemo(() => {
    if (!liveProduct || !selectedItem) return 0;
    return liveProduct.sizeStock?.[selectedItem.originalSize] || 0;
  }, [liveProduct, selectedItem]);

  const liveReplacementProduct = useMemo(() => {
    if (!replacementProduct) return null;
    return products.find((p) => p.id === replacementProduct.id) || replacementProduct;
  }, [replacementProduct, products]);

  const replacementSizeStock = useMemo(() => {
    return getProductSizeStock(liveReplacementProduct, replacementSize);
  }, [liveReplacementProduct, replacementSize]);

  // Live price & updated bill total preview for Product Exchange
  const productExchangePricing = useMemo(() => {
    if (!lookupResult || !selectedItem || !liveReplacementProduct) {
      return null;
    }
    const origUnitPrice = Math.max(0, Number(selectedItem.unitPriceINR) || 0);
    const replUnitPrice = Math.max(
      0,
      Math.round(Number(liveReplacementProduct.retailPriceINR ?? liveReplacementProduct.priceUSD ?? 0) || 0)
    );
    const returnedValue = origUnitPrice * exchangeQty;
    const replacementValue = replUnitPrice * exchangeQty;

    const currentSubtotal = Number(lookupResult.transaction.subtotalINR) || 0;
    const newSubtotal = Math.max(0, currentSubtotal - returnedValue + replacementValue);
    const existingDiscount = Number(lookupResult.transaction.discountINR) || 0;
    const effectiveDiscount = Math.min(existingDiscount, newSubtotal);
    const previousBillTotal = Math.max(0, Number(lookupResult.transaction.totalINR) || 0);
    const updatedBillTotal = Math.max(0, Math.round(newSubtotal - effectiveDiscount));
    const amountDifference = updatedBillTotal - previousBillTotal;

    return {
      origUnitPrice,
      replUnitPrice,
      returnedValue,
      replacementValue,
      previousBillTotal,
      updatedBillTotal,
      amountDifference,
    };
  }, [lookupResult, selectedItem, liveReplacementProduct, exchangeQty]);

  const activeMaxQty = useMemo(() => {
    if (!selectedItem) return 1;
    const stockCap = exchangeMode === 'PRODUCT' ? replacementSizeStock : targetSizeStock;
    return Math.max(0, Math.min(selectedItem.remainingEligibleQuantity, stockCap));
  }, [selectedItem, exchangeMode, replacementSizeStock, targetSizeStock]);

  // Execute Size or Product Exchange Transaction
  const handleConfirmExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupResult || !selectedItem) return;

    setIsSubmitting(true);
    setExecutionError(null);

    try {
      if (exchangeMode === 'SIZE') {
        if (!targetNewSize) return;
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
          reason: exchangeReason || 'Size fit adjustment',
          notes: exchangeNotes,
        });

        setCompletedExchange({
          exchangeType: 'SIZE',
          exchangeId: res.exchangeId,
          originalBillNumber: res.originalBillNumber,
          productName: selectedItem.productName,
          originalSize: res.originalSize,
          newSize: res.newSize,
          quantity: res.quantity,
          amountDifferenceINR: 0,
          timestamp: new Date().toISOString(),
        });

        await handlePerformLookup(lookupResult.transaction.billNumber, true);
        setSelectedItem(null);
      } else {
        if (!liveReplacementProduct || !replacementSize) {
          throw new Error('Please choose a replacement product and size.');
        }

        const res = await executeProductExchangeTransaction({
          originalTransactionId: lookupResult.transaction.id,
          originalBillNumber: lookupResult.transaction.billNumber,
          originalLineItemId: selectedItem.lineItemId,
          originalProductId: selectedItem.product.id,
          originalSize: selectedItem.originalSize,
          replacementProductId: liveReplacementProduct.id,
          replacementSize,
          quantity: exchangeQty,
          cashierUid,
          cashierName,
          customerName: updatedCustomerName,
          customerPhone: updatedCustomerPhone,
          differencePaymentMethod,
          reason: exchangeReason || 'Product exchange',
          notes: exchangeNotes,
        });

        setCompletedExchange({
          exchangeType: 'PRODUCT',
          exchangeId: res.exchangeId,
          originalBillNumber: res.originalBillNumber,
          productName: res.originalProductName,
          replacementProductName: res.replacementProductName,
          originalSize: res.originalSize,
          newSize: res.newSize,
          quantity: res.quantity,
          previousBillTotalINR: res.previousBillTotalINR,
          updatedBillTotalINR: res.updatedBillTotalINR,
          amountDifferenceINR: res.amountDifferenceINR,
          updatedTransaction: res.updatedTransaction,
          timestamp: new Date().toISOString(),
        });

        // Open updated receipt immediately for printing / WhatsApp sharing
        setSendBillFeedback(null);
        setPrintableBill(res.updatedTransaction);

        // Refresh loaded bill to show updated item name(s), bill name, and bill total
        await handlePerformLookup(lookupResult.transaction.billNumber, true);
        setSelectedItem(null);
        setReplacementProduct(null);
        setReplacementSize('');
      }
    } catch (err: any) {
      console.error('Exchange error:', err);
      setExecutionError(err.message || 'Failed to process exchange.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const loadedBillCustomer = lookupResult ? resolveBillCustomer(lookupResult.transaction) : null;
  const printableBillCustomer = printableBill ? resolveBillCustomer(printableBill) : null;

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
              <span className="text-neutral-400 text-xs font-mono">
                • Size Exchange &amp; Product Exchange (Updates Bill Name &amp; Value)
              </span>
            </div>
            <h2 className="text-xl font-serif font-bold text-neutral-900 mt-1">
              Product &amp; Size Exchange
            </h2>
            <p className="text-xs font-mono text-neutral-500 mt-0.5">
              Exchange a purchased garment for another size (₹0 diff) or another product with updated bill name, bill value &amp; printable receipt.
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
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-5 font-mono text-xs text-emerald-950 space-y-2.5 shadow-xs animate-in fade-in">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center space-x-2 font-bold text-sm text-emerald-900">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>
                    {completedExchange.exchangeType === 'PRODUCT'
                      ? 'PRODUCT EXCHANGE COMPLETED & BILL UPDATED'
                      : 'SIZE EXCHANGE COMPLETED'}
                  </span>
                </div>
                <span className="px-2 py-0.5 bg-emerald-200 text-emerald-900 font-bold rounded text-[10px]">
                  {completedExchange.exchangeId}
                </span>
              </div>

              {completedExchange.exchangeType === 'PRODUCT' ? (
                <p className="text-emerald-900 text-xs leading-relaxed">
                  Exchanged <strong>{completedExchange.quantity}× {completedExchange.productName}</strong>{' '}
                  <span className="px-1.5 py-0.5 bg-white rounded border border-emerald-300 font-bold">
                    Size {completedExchange.originalSize}
                  </span>{' '}
                  →{' '}
                  <strong>{completedExchange.quantity}× {completedExchange.replacementProductName}</strong>{' '}
                  <span className="px-1.5 py-0.5 bg-white rounded border border-emerald-300 font-bold">
                    Size {completedExchange.newSize}
                  </span>.
                </p>
              ) : (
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
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 text-[11px] text-emerald-800">
                <div className="flex flex-wrap items-center gap-3">
                  <span>Bill: <strong>{completedExchange.originalBillNumber}</strong></span>
                  {completedExchange.exchangeType === 'PRODUCT' &&
                    completedExchange.previousBillTotalINR !== undefined &&
                    completedExchange.updatedBillTotalINR !== undefined && (
                      <span>
                        Bill Value:{' '}
                        <span className="line-through text-emerald-700/70">
                          ₹{completedExchange.previousBillTotalINR.toLocaleString('en-IN')}
                        </span>{' '}
                        →{' '}
                        <strong className="text-emerald-950 text-xs">
                          ₹{completedExchange.updatedBillTotalINR.toLocaleString('en-IN')}
                        </strong>
                      </span>
                    )}
                </div>

                <div className="flex items-center space-x-2">
                  <span className="font-bold text-emerald-900">
                    {completedExchange.amountDifferenceINR > 0
                      ? `Balance Collected: +₹${completedExchange.amountDifferenceINR.toLocaleString('en-IN')}`
                      : completedExchange.amountDifferenceINR < 0
                      ? `Credit / Refund: -₹${Math.abs(completedExchange.amountDifferenceINR).toLocaleString('en-IN')}`
                      : 'Amount Difference: ₹0'}
                  </span>
                  {completedExchange.updatedTransaction && (
                    <button
                      type="button"
                      onClick={() => {
                        setSendBillFeedback(null);
                        setPrintableBill(completedExchange.updatedTransaction || null);
                      }}
                      className="px-3 py-1 bg-neutral-900 hover:bg-black text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                    >
                      <Printer className="w-3 h-3 text-amber-400" />
                      <span>Print Updated Bill</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Active Bill Card */}
          {lookupResult ? (
            <div className="space-y-4">
              {/* Bill Info Card */}
              <div className="bg-white p-4 rounded-xl border border-neutral-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 font-mono text-xs">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-sm text-neutral-900">
                      {lookupResult.transaction.billNumber}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-bold ${
                        lookupResult.transaction.status === 'EXCHANGED'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {lookupResult.transaction.status}
                    </span>
                  </div>
                  <span className="text-[10px] text-neutral-400 block mt-0.5">
                    Date: {new Date(lookupResult.transaction.timestamp).toLocaleString('en-IN')} • Cashier:{' '}
                    {lookupResult.transaction.cashierName || 'Store Cashier'}
                  </span>
                </div>

                <div className="flex items-center space-x-4">
                  <div className="text-right">
                    <span className="text-[10px] text-neutral-400 uppercase block">Customer / Bill Value</span>
                    <span className="font-bold text-neutral-900">
                      {loadedBillCustomer?.customerName || 'Walk-in Client'}
                    </span>
                    <span className="text-xs font-bold text-emerald-700 block">
                      ₹{(lookupResult.transaction.totalINR || 0).toLocaleString('en-IN')}
                      {loadedBillCustomer?.customerPhone ? (
                        <span className="text-[10px] font-normal text-neutral-500 ml-1.5">
                          • {loadedBillCustomer.customerPhone}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSendBillFeedback(null);
                      setPrintableBill(lookupResult.transaction);
                    }}
                    className="px-3 py-2 bg-neutral-900 hover:bg-black text-white rounded-lg text-[11px] font-bold flex items-center space-x-1.5 cursor-pointer shrink-0"
                    title="View & Print Customer Bill"
                  >
                    <Printer className="w-3.5 h-3.5 text-amber-400" />
                    <span>Print Bill</span>
                  </button>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="bg-white rounded-xl border border-neutral-200 shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-800">
                    Purchased Garments (Select Item to Exchange)
                  </h3>
                  <span className="text-[11px] font-mono text-neutral-500">
                    {lookupResult.items.length} {lookupResult.items.length === 1 ? 'line item' : 'line items'}
                  </span>
                </div>

                <div className="divide-y divide-neutral-100 font-mono text-xs">
                  {lookupResult.items.map((item) => {
                    const isSelected = selectedItem?.lineItemId === item.lineItemId;
                    const liveCatalogProduct = products.find((p) => p.id === item.product.id);
                    const thumbSrc = item.product.images?.[0] || liveCatalogProduct?.images?.[0];
                    return (
                      <div
                        key={item.lineItemId}
                        className={`p-4 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                          isSelected ? 'bg-amber-50/40 border-l-4 border-amber-400' : 'hover:bg-neutral-50'
                        }`}
                      >
                        {/* Item Details */}
                        <div className="flex items-center space-x-3.5 min-w-[260px]">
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
                              <span className="font-bold text-neutral-800">
                                ₹{(item.unitPriceINR || 0).toLocaleString('en-IN')}/pc
                              </span>
                              {item.sku && <span>• SKU: {item.sku}</span>}
                            </div>
                          </div>
                        </div>

                        {/* Size & Quantities */}
                        <div className="grid grid-cols-3 gap-3 text-center min-w-[200px]">
                          <div>
                            <span className="text-[10px] text-neutral-400 uppercase block">Size</span>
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
                            <span className="text-[10px] text-neutral-400 uppercase block">Eligible</span>
                            <span
                              className={`font-bold text-sm block mt-0.5 ${
                                item.remainingEligibleQuantity > 0 ? 'text-emerald-700' : 'text-neutral-400'
                              }`}
                            >
                              {item.remainingEligibleQuantity}
                            </span>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center justify-end gap-2 flex-shrink-0">
                          {item.isFullyExchanged ? (
                            <span className="px-2.5 py-1 bg-neutral-100 text-neutral-400 text-[10px] uppercase font-bold rounded inline-block">
                              Already Exchanged
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSelectItemForExchange(item, 'SIZE')}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                                  isSelected && exchangeMode === 'SIZE'
                                    ? 'bg-neutral-900 text-white border-neutral-900'
                                    : 'bg-white text-neutral-800 border-neutral-300 hover:border-black'
                                }`}
                              >
                                Size
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSelectItemForExchange(item, 'PRODUCT')}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                                  isSelected && exchangeMode === 'PRODUCT'
                                    ? 'bg-amber-400 text-black shadow-xs'
                                    : 'bg-neutral-900 hover:bg-black text-white'
                                }`}
                              >
                                <ArrowLeftRight className="w-3 h-3" />
                                <span>Exchange Product</span>
                              </button>
                            </>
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
                <ArrowLeftRight className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-bold font-mono text-neutral-800 uppercase tracking-wider">
                  No Bill Loaded
                </h4>
                <p className="text-xs text-neutral-500 font-mono mt-1">
                  Enter a Completed Bill Number or Customer Phone above, or open a bill from Daily Bills to process a Size or Product Exchange.
                </p>
              </div>
            </div>
          )}

          {/* Recent Exchanges Feed */}
          {recentExchanges.length > 0 && (
            <div className="bg-white rounded-xl border border-neutral-200 shadow-xs overflow-hidden mt-6">
              <div className="px-4 py-3 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-800">
                  Recent Exchanges
                </h3>
                <span className="text-[10px] font-mono text-neutral-400">Immutable Audit Trail</span>
              </div>

              <div className="divide-y divide-neutral-100 font-mono text-xs">
                {recentExchanges.slice(0, 8).map((ex) => {
                  const isProductEx = ex.exchangeType === 'PRODUCT';
                  const diff = Number(ex.amountDifferenceINR) || 0;
                  return (
                    <div key={ex.id} className="p-3.5 flex items-center justify-between hover:bg-neutral-50 gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              isProductEx
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-neutral-100 text-neutral-700'
                            }`}
                          >
                            {isProductEx ? 'PRODUCT' : 'SIZE'}
                          </span>
                          <span className="font-bold text-neutral-900 truncate">
                            {isProductEx && ex.replacementProductName
                              ? `${ex.productName} (${ex.originalSize}) → ${ex.replacementProductName} (${ex.newSize})`
                              : `${ex.productName} (${ex.originalSize} → ${ex.newSize})`}
                          </span>
                        </div>
                        <span className="text-[10px] text-neutral-400 block mt-0.5">
                          ID: {ex.id} • Bill: {ex.originalBillNumber} • Cashier: {ex.cashierName}
                          {isProductEx && ex.updatedBillTotalINR !== undefined
                            ? ` • Updated Bill: ₹${ex.updatedBillTotalINR.toLocaleString('en-IN')}`
                            : ''}
                        </span>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-bold text-neutral-900 block">{ex.quantity} pc</span>
                        <span
                          className={`text-[10px] font-bold block ${
                            diff > 0
                              ? 'text-amber-700'
                              : diff < 0
                              ? 'text-blue-600'
                              : 'text-emerald-600'
                          }`}
                        >
                          {diff > 0
                            ? `+₹${diff.toLocaleString('en-IN')}`
                            : diff < 0
                            ? `-₹${Math.abs(diff).toLocaleString('en-IN')}`
                            : '₹0 Diff'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Exchange Configuration Drawer */}
        <div className="w-[420px] bg-white border-l border-neutral-200 flex flex-col p-5 overflow-y-auto flex-shrink-0">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <h3 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider flex items-center space-x-1.5">
              <ArrowLeftRight className="w-4 h-4 text-amber-500" />
              <span>Exchange Step</span>
            </h3>
            {selectedItem && (
              <div className="flex bg-neutral-100 p-0.5 rounded-lg border border-neutral-200 text-[10px] font-mono">
                <button
                  type="button"
                  onClick={() => {
                    setExchangeMode('SIZE');
                    setExchangeReason('Size fit adjustment');
                    setExecutionError(null);
                  }}
                  className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-all ${
                    exchangeMode === 'SIZE'
                      ? 'bg-neutral-900 text-white shadow-xs'
                      : 'text-neutral-600 hover:text-black'
                  }`}
                >
                  Size Only
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExchangeMode('PRODUCT');
                    setExchangeReason('Product exchange');
                    setExecutionError(null);
                  }}
                  className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-all ${
                    exchangeMode === 'PRODUCT'
                      ? 'bg-amber-400 text-black shadow-xs'
                      : 'text-neutral-600 hover:text-black'
                  }`}
                >
                  Product Exchange
                </button>
              </div>
            )}
          </div>

          {!selectedItem ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-2 text-neutral-400 font-mono text-xs">
              <RotateCcw className="w-8 h-8 stroke-[1.5] text-neutral-300" />
              <p>Select a purchased item on the left to exchange its size or swap it for another product.</p>
            </div>
          ) : (
            <form onSubmit={handleConfirmExchange} className="space-y-4 pt-4 font-mono text-xs">
              {executionError && (
                <div className="p-3 bg-red-50 text-red-700 rounded-lg border border-red-200 text-xs">
                  {executionError}
                </div>
              )}

              {/* Returned Garment Header */}
              <div className="p-3 bg-neutral-50 rounded-lg border border-neutral-200 space-y-1">
                <span className="text-[10px] text-neutral-400 uppercase block">Returning Item</span>
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-bold text-sm font-serif text-neutral-900">{selectedItem.productName}</h4>
                  <span className="font-bold text-neutral-900 shrink-0">
                    ₹{(selectedItem.unitPriceINR || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex items-center space-x-2 text-[10px] text-neutral-500">
                  <span>Sold Size: <strong className="text-black">{selectedItem.originalSize}</strong></span>
                  <span>•</span>
                  <span>Eligible: {selectedItem.remainingEligibleQuantity} pcs</span>
                </div>
              </div>

              {exchangeMode === 'SIZE' ? (
                <>
                  {/* SIZE EXCHANGE MODE: Choose New Size */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 block">
                      Select Replacement Size: <span className="text-red-500">*</span>
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(liveProduct?.sizes || selectedItem.product.sizes || ['S', 'M', 'L', 'XL'])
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
                              <span
                                className={`text-[9px] block mt-0.5 ${
                                  isOutOfStock ? 'text-red-400' : isSelected ? 'text-neutral-300' : 'text-neutral-500'
                                }`}
                              >
                                {stock} in stock
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* PRODUCT EXCHANGE MODE: Search & Pick Replacement Product */}
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 block">
                      Select Replacement Product: <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search garment name, SKU, barcode..."
                        value={replacementSearch}
                        onChange={(e) => setReplacementSearch(e.target.value)}
                        className="w-full bg-white border border-neutral-300 rounded-lg pl-8 pr-7 py-2 text-xs font-mono text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-black"
                      />
                      {replacementSearch && (
                        <button
                          type="button"
                          onClick={() => setReplacementSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="max-h-44 overflow-y-auto border border-neutral-200 rounded-lg divide-y divide-neutral-100 bg-white">
                      {filteredReplacementProducts.length === 0 ? (
                        <div className="p-3 text-center text-[11px] text-neutral-400">
                          No matching products found.
                        </div>
                      ) : (
                        filteredReplacementProducts.map((prod) => {
                          const isPicked = liveReplacementProduct?.id === prod.id;
                          const prodPrice = Math.round(Number(prod.retailPriceINR ?? prod.priceUSD ?? 0) || 0);
                          const totalStock = Number(prod.stockCount) || 0;
                          return (
                            <button
                              key={prod.id}
                              type="button"
                              onClick={() => handleSelectReplacementProduct(prod)}
                              className={`w-full p-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isPicked ? 'bg-amber-50' : 'hover:bg-neutral-50'
                              }`}
                            >
                              <div className="flex items-center space-x-2.5 min-w-0">
                                <div className="w-8 h-9 bg-neutral-100 rounded border border-neutral-200 overflow-hidden flex-shrink-0 flex items-center justify-center">
                                  {prod.images?.[0] ? (
                                    <img src={prod.images[0]} alt="" className="w-full h-full object-cover" />
                                  ) : (
                                    <Package className="w-3.5 h-3.5 text-neutral-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-bold text-neutral-900 truncate text-[11px]">{prod.name}</p>
                                  <p className="text-[10px] text-neutral-500">
                                    {prod.category} • {totalStock > 0 ? `${totalStock} in stock` : 'Out of stock'}
                                  </p>
                                </div>
                              </div>
                              <span className="font-bold text-neutral-900 shrink-0 text-[11px]">
                                ₹{prodPrice.toLocaleString('en-IN')}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Replacement Product Size Selector */}
                  {liveReplacementProduct && (
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 block">
                        Size for {liveReplacementProduct.name}: <span className="text-red-500">*</span>
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(liveReplacementProduct.sizes && liveReplacementProduct.sizes.length > 0
                          ? liveReplacementProduct.sizes
                          : ['Standard']
                        )
                          .filter(
                            (s) =>
                              !(
                                liveReplacementProduct.id === selectedItem.product.id &&
                                s === selectedItem.originalSize
                              )
                          )
                          .map((size) => {
                            const stock = getProductSizeStock(liveReplacementProduct, size);
                            const isSelected = replacementSize === size;
                            const isOutOfStock = stock <= 0;
                            return (
                              <button
                                key={size}
                                type="button"
                                disabled={isOutOfStock}
                                onClick={() => setReplacementSize(size)}
                                className={`p-2 rounded-lg border text-center transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-neutral-900 text-white border-neutral-900 shadow-xs'
                                    : isOutOfStock
                                    ? 'bg-neutral-50 text-neutral-300 border-neutral-200 cursor-not-allowed opacity-50'
                                    : 'bg-white text-neutral-800 border-neutral-300 hover:border-black'
                                }`}
                              >
                                <span className="font-bold text-sm block">{size}</span>
                                <span
                                  className={`text-[9px] block mt-0.5 ${
                                    isOutOfStock ? 'text-red-400' : isSelected ? 'text-neutral-300' : 'text-neutral-500'
                                  }`}
                                >
                                  {stock} in stock
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Updated Bill Customer Name & Phone */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block">
                        Bill Customer Name
                      </label>
                      <input
                        type="text"
                        value={updatedCustomerName}
                        onChange={(e) => setUpdatedCustomerName(e.target.value)}
                        placeholder="Customer / Bill Name"
                        className="w-full bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block">
                        Customer Phone
                      </label>
                      <input
                        type="text"
                        value={updatedCustomerPhone}
                        onChange={(e) => setUpdatedCustomerPhone(e.target.value)}
                        placeholder="Phone number"
                        className="w-full bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Exchange Quantity */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-700">
                    Quantity to Exchange:
                  </label>
                  <span className="text-[10px] text-neutral-400">
                    Max: {activeMaxQty}
                  </span>
                </div>
                <input
                  type="number"
                  min="1"
                  max={activeMaxQty || 1}
                  value={exchangeQty}
                  onChange={(e) =>
                    setExchangeQty(
                      Math.max(1, Math.min(parseInt(e.target.value) || 1, activeMaxQty || 1))
                    )
                  }
                  className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs font-mono font-bold text-neutral-900 focus:outline-none focus:border-black"
                />
              </div>

              {/* Payment Mode for Extra Balance (Product Exchange when diff > 0) */}
              {exchangeMode === 'PRODUCT' && productExchangePricing && productExchangePricing.amountDifference > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-700 block">
                    Balance Payment Mode (+₹{productExchangePricing.amountDifference.toLocaleString('en-IN')}):
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['CASH', 'UPI', 'CARD'] as POSPaymentMethod[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setDifferencePaymentMethod(mode)}
                        className={`py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-all ${
                          differencePaymentMethod === mode
                            ? 'bg-neutral-900 text-amber-400 border-neutral-900'
                            : 'bg-white text-neutral-700 border-neutral-300 hover:border-black'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Impact & Updated Bill Value Preview Box */}
              {exchangeMode === 'SIZE' ? (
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
                  </div>
                  <div className="pt-1.5 border-t border-neutral-800 flex justify-between items-center text-amber-400 font-bold">
                    <span>Amount Difference:</span>
                    <span className="text-sm">₹0 (Size Only)</span>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 bg-neutral-900 text-white rounded-xl space-y-2 text-xs">
                  <span className="text-[10px] text-amber-400 uppercase tracking-widest font-bold block">
                    UPDATED BILL PREVIEW
                  </span>
                  {productExchangePricing && liveReplacementProduct ? (
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-neutral-400 truncate">
                          Return: {exchangeQty}× {selectedItem.productName} ({selectedItem.originalSize})
                        </span>
                        <span className="text-emerald-400 font-bold shrink-0">
                          -₹{productExchangePricing.returnedValue.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-neutral-300 truncate">
                          New: {exchangeQty}× {liveReplacementProduct.name} ({replacementSize || '—'})
                        </span>
                        <span className="text-amber-300 font-bold shrink-0">
                          +₹{productExchangePricing.replacementValue.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between pt-1.5 border-t border-neutral-800 text-neutral-400">
                        <span>Previous Bill Value:</span>
                        <span>₹{productExchangePricing.previousBillTotal.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between text-white font-bold text-xs">
                        <span>Updated Bill Value:</span>
                        <span className="text-emerald-400">
                          ₹{productExchangePricing.updatedBillTotal.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="pt-1.5 border-t border-neutral-800 flex justify-between items-center font-bold">
                        <span className="text-amber-400">
                          {productExchangePricing.amountDifference > 0
                            ? 'Extra Balance to Collect:'
                            : productExchangePricing.amountDifference < 0
                            ? 'Credit / Adjustment:'
                            : 'Price Difference:'}
                        </span>
                        <span className="text-sm text-amber-300">
                          {productExchangePricing.amountDifference > 0
                            ? `+₹${productExchangePricing.amountDifference.toLocaleString('en-IN')}`
                            : productExchangePricing.amountDifference < 0
                            ? `-₹${Math.abs(productExchangePricing.amountDifference).toLocaleString('en-IN')}`
                            : '₹0 (Even)'}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-neutral-400">
                      Select a replacement product above to preview the updated bill value and price difference.
                    </p>
                  )}
                </div>
              )}

              {/* Reason */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block">
                  Exchange Reason:
                </label>
                <input
                  type="text"
                  value={exchangeReason}
                  onChange={(e) => setExchangeReason(e.target.value)}
                  placeholder="e.g. Customer preferred another style / size fit"
                  className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                />
              </div>

              {/* Submit Button */}
              <div className="pt-1 space-y-2">
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    (exchangeMode === 'SIZE'
                      ? !targetNewSize || targetSizeStock <= 0
                      : !liveReplacementProduct || !replacementSize || replacementSizeStock <= 0)
                  }
                  className="w-full py-3 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-mono text-xs font-bold uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <RotateCcw className={`w-4 h-4 ${isSubmitting ? 'animate-spin' : ''}`} />
                  <span>
                    {isSubmitting
                      ? 'Updating Bill & Stock...'
                      : exchangeMode === 'PRODUCT'
                      ? 'Confirm Product Exchange & Update Bill'
                      : 'Confirm Size Exchange'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* 4. UPDATED / PRINTABLE CUSTOMER RECEIPT MODAL */}
      {printableBill && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            id="ox-printable-pos-receipt"
            className={`bg-white rounded-lg shadow-2xl ${
              storeProfile.receiptPaperWidth === '58mm'
                ? 'ox-receipt-58mm max-w-[300px]'
                : storeProfile.receiptPaperWidth === 'custom'
                ? 'ox-receipt-custom max-w-md'
                : 'ox-receipt-80mm max-w-md'
            } w-full p-5 space-y-4 animate-in zoom-in-95 duration-200`}
            style={
              storeProfile.receiptPaperWidth === 'custom' && storeProfile.customReceiptWidthMM
                ? ({
                    '--ox-receipt-width': `${Math.max(40, Math.min(120, storeProfile.customReceiptWidthMM))}mm`,
                  } as React.CSSProperties)
                : undefined
            }
          >
            <div className="text-center space-y-1 pb-3 border-b border-neutral-200">
              <div className="w-10 h-10 bg-emerald-100 rounded-full flex items-center justify-center mx-auto text-emerald-600 mb-2">
                <Check className="w-6 h-6 stroke-[3]" />
              </div>
              <h3 className="font-serif text-lg font-bold uppercase tracking-widest text-neutral-900">
                {storeProfile.storeName || 'OX ATELIER'}
              </h3>
              {storeProfile.tagline && (
                <p className="text-[10px] text-neutral-600 uppercase tracking-widest">
                  {storeProfile.tagline}
                </p>
              )}
              <p className="text-[10px] text-neutral-500 max-w-xs mx-auto">
                {storeProfile.address}
              </p>
              <p className="text-[10px] text-neutral-500">
                Tel: {storeProfile.phone} • GSTIN: {storeProfile.gstin}
              </p>
              <p className="text-[11px] font-mono text-neutral-800 font-bold uppercase tracking-widest pt-1">
                {printableBill.status === 'EXCHANGED'
                  ? 'UPDATED EXCHANGE RECEIPT'
                  : storeProfile.receiptHeader || 'IN-STORE RETAIL RECEIPT'}
              </p>
              <p className="text-xs font-mono font-bold text-neutral-900">
                {printableBill.billNumber}
              </p>
              <p className="text-[10px] font-mono text-neutral-400">
                {new Date(printableBill.timestamp).toLocaleString('en-IN')}
              </p>
              {(printableBillCustomer?.customerName || printableBillCustomer?.customerPhone) && (
                <p className="text-[10px] font-mono font-bold text-neutral-700 pt-0.5">
                  {[printableBillCustomer.customerName, printableBillCustomer.customerPhone]
                    .filter(Boolean)
                    .join(' • ')}
                </p>
              )}
            </div>

            {/* Receipt Items */}
            <div className="max-h-56 overflow-y-auto divide-y divide-neutral-100 text-xs font-mono">
              {printableBill.items.map((it, idx) => (
                <div key={idx} className="py-1.5 flex justify-between">
                  <div className="truncate pr-2">
                    <span className="text-neutral-900">{it.product?.name}</span>
                    <span className="text-neutral-400 text-[10px] block">
                      Size: {it.selectedSize} × {it.quantity}
                    </span>
                  </div>
                  <span className="font-bold text-neutral-900">
                    ₹{(it.totalINR || 0).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>

            {/* Receipt Summary */}
            <div className="bg-neutral-50 p-3 rounded space-y-1 font-mono text-xs border border-neutral-200">
              {printableBill.discountINR > 0 && (
                <div className="flex justify-between text-emerald-700 text-[11px]">
                  <span>Discount Applied</span>
                  <span>-₹{printableBill.discountINR.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-neutral-900">
                <span>UPDATED BILL TOTAL</span>
                <span>₹{(printableBill.totalINR || 0).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-neutral-500 text-[11px]">
                <span>Payment Mode</span>
                <span>{printableBill.paymentMethod}</span>
              </div>
            </div>

            {/* Receipt Footer & Policy */}
            <div className="text-center text-[9px] text-neutral-500 font-mono space-y-0.5 border-t border-dashed border-neutral-200 pt-2">
              <p>{storeProfile.receiptFooter}</p>
              {storeProfile.returnExchangePolicy && (
                <p className="font-bold text-neutral-700">Policy: {storeProfile.returnExchangePolicy}</p>
              )}
            </div>

            {/* Send Bill Feedback */}
            {sendBillFeedback && (
              <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded text-[11px] text-emerald-800 font-medium text-center print:hidden">
                {sendBillFeedback}
              </div>
            )}

            {/* Receipt Action Buttons */}
            <div className="grid grid-cols-3 gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="py-2.5 px-2 bg-white border border-neutral-300 hover:bg-neutral-50 text-neutral-900 rounded text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Bill</span>
              </button>
              <button
                type="button"
                disabled={isSendingBillImage}
                onClick={async () => {
                  if (!printableBill || isSendingBillImage) return;
                  setIsSendingBillImage(true);
                  setSendBillFeedback(null);
                  try {
                    const result = await shareReceiptImageToWhatsApp(
                      {
                        billNumber: printableBill.billNumber,
                        totalINR: printableBill.totalINR || 0,
                        subtotalINR: printableBill.subtotalINR || printableBill.totalINR || 0,
                        discountINR: printableBill.discountINR || 0,
                        items: printableBill.items || [],
                        paymentMethod: printableBill.paymentMethod,
                        customerName: printableBillCustomer?.customerName,
                        customerPhone: printableBillCustomer?.customerPhone,
                        receiptHeaderOverride:
                          printableBill.status === 'EXCHANGED'
                            ? 'UPDATED EXCHANGE RECEIPT'
                            : undefined,
                        timestamp: new Date(printableBill.timestamp).toLocaleString('en-IN'),
                      },
                      storeProfile
                    );
                    if (result.message) setSendBillFeedback(result.message);
                  } catch (err: any) {
                    setSendBillFeedback(err?.message || 'Could not generate bill image.');
                  } finally {
                    setIsSendingBillImage(false);
                  }
                }}
                className="py-2.5 px-2 bg-[#25D366] border border-[#1fb857] hover:bg-[#1fb857] disabled:opacity-60 text-white rounded text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1 cursor-pointer transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{isSendingBillImage ? 'Sending...' : 'Send Bill'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSendBillFeedback(null);
                  setPrintableBill(null);
                }}
                className="py-2.5 px-2 bg-black hover:bg-neutral-800 text-white rounded text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
