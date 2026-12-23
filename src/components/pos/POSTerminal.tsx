import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  Barcode,
  ShoppingBag,
  CreditCard,
  Banknote,
  QrCode,
  X,
  Trash2,
  Plus,
  Minus,
  CheckCircle2,
  AlertCircle,
  Clock,
  User,
  ArrowLeft,
  RotateCcw,
  Printer,
  Receipt,
  Layers,
  Sparkles,
  Phone,
  Tag,
  Percent,
  Check,
  Maximize2,
  Minimize2,
  LogOut,
  LayoutDashboard,
  Boxes,
  Store,
  MessageCircle,
} from 'lucide-react';
import {
  Product,
  POSCartItem,
  POSTransaction,
  StockMovement,
  Category,
  StoreProfileSettings,
  PackagingItem,
  PackagingSaleLine,
} from '../../types';
import {
  getProductEffectivePriceINR,
  getAvailableStockForSize,
  searchPOSProducts,
  executePOSSaleTransaction,
  subscribeToPOSTransactions,
  subscribeToStockMovements,
  isBillArchived,
  MAX_POS_BILL_ITEMS,
} from '../../services/posService';
import {
  subscribeToStoreProfile,
  DEFAULT_STORE_PROFILE,
  subscribeToPackagingItems,
  DEFAULT_PACKAGING_ITEMS,
} from '../../services/firestoreService';
import { DailySalesRegister } from './DailySalesRegister';
import { POSDashboard } from './POSDashboard';
import { GarmentStockManager } from './GarmentStockManager';
import { BarcodeLabelPrinter } from './BarcodeLabelPrinter';
import { SizeExchangeManager } from './SizeExchangeManager';
import { StoreSettingsManager } from '../StoreSettingsManager';
import { shareReceiptImageToWhatsApp } from '../../utils/receiptImageGenerator';
import {
  POSCustomerRecord,
  loadSavedPOSCustomers,
  upsertSavedPOSCustomer,
  mergeCustomerDirectories,
  fetchOnlineCustomersOnce,
  searchPOSCustomers,
  findExactPhoneCustomer,
  extractDigits,
} from '../../utils/posCustomerDirectory';

interface POSTerminalProps {
  products: Product[];
  onExitPOS: () => void;
  onLogout?: () => void;
  cashierName?: string;
  cashierUid?: string;
  cashierRole?: string;
}

export const POSTerminal: React.FC<POSTerminalProps> = ({
  products,
  onExitPOS,
  onLogout,
  cashierName = 'Store Cashier',
  cashierUid = 'pos-terminal-01',
  cashierRole = 'CASHIER',
}) => {
  // Navigation View State: 'dashboard' | 'billing' | 'sales_register' | 'stock_manager' | 'barcode_labels' | 'size_exchange'
  const [activeView, setActiveView] = useState<'dashboard' | 'billing' | 'sales_register' | 'stock_manager' | 'barcode_labels' | 'size_exchange'>('billing');
  const [allTransactions, setAllTransactions] = useState<POSTransaction[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [targetExchangeBillNumber, setTargetExchangeBillNumber] = useState<string>('');
  const [isStoreSettingsOpen, setIsStoreSettingsOpen] = useState<boolean>(false);
  const [storeProfile, setStoreProfile] = useState<StoreProfileSettings>(DEFAULT_STORE_PROFILE);

  // Packaging Consumables State
  const [packagingConsumables, setPackagingConsumables] = useState<PackagingItem[]>(DEFAULT_PACKAGING_ITEMS);
  const [selectedPackaging, setSelectedPackaging] = useState<Record<string, number>>({});

  // Subscribe to live store profile for receipts
  useEffect(() => {
    const unsub = subscribeToStoreProfile((loaded) => {
      if (loaded) setStoreProfile(loaded);
    });
    return () => unsub();
  }, []);

  // Subscribe to live packaging consumables
  useEffect(() => {
    const unsub = subscribeToPackagingItems((items) => {
      if (items && items.length > 0) {
        setPackagingConsumables(items.filter((i) => i.active));
      }
    });
    return () => unsub();
  }, []);

  // Search & Filtering State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedProductForSize, setSelectedProductForSize] = useState<Product | null>(null);

  // Active Bill State
  const [billItems, setBillItems] = useState<POSCartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [savedCustomers, setSavedCustomers] = useState<POSCustomerRecord[]>(() => loadSavedPOSCustomers());
  const [onlineCustomers, setOnlineCustomers] = useState<POSCustomerRecord[]>([]);
  const [activeCustomerField, setActiveCustomerField] = useState<'phone' | 'name' | null>(null);
  const [highlightedSuggestionIdx, setHighlightedSuggestionIdx] = useState<number>(0);
  const [customerAutoFillBadge, setCustomerAutoFillBadge] = useState<string | null>(null);
  const customerSuggestContainerRef = useRef<HTMLDivElement>(null);
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [flatDiscountINR, setFlatDiscountINR] = useState<number>(0);
  const [isManualTotalOpen, setIsManualTotalOpen] = useState(false);
  const [manualTotalInput, setManualTotalInput] = useState<string>('');
  const [confirmedManualTotalINR, setConfirmedManualTotalINR] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<POSTransaction['paymentMethod']>('CASH');
  const [cashTendered, setCashTendered] = useState<string>('');

  // Processing & Confirmation State
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedTransaction, setCompletedTransaction] = useState<{
    billNumber: string;
    totalINR: number;
    subtotalINR: number;
    discountINR: number;
    items: POSCartItem[];
    paymentMethod: string;
    changeDueINR?: number;
    customerName?: string;
    customerPhone?: string;
    timestamp: string;
  } | null>(null);
  const [isSendingBillImage, setIsSendingBillImage] = useState(false);
  const [sendBillFeedback, setSendBillFeedback] = useState<string | null>(null);

  // Live real-time subscription to POS transactions
  useEffect(() => {
    const unsub = subscribeToPOSTransactions((txns) => {
      setAllTransactions(txns);
    }, 100);
    return () => unsub();
  }, []);

  // Live real-time subscription to stock movements
  useEffect(() => {
    const unsub = subscribeToStockMovements((mvs) => {
      setStockMovements(mvs);
    }, 30);
    return () => unsub();
  }, []);

  // Load existing online customers once per session for Store Billing auto-fill
  useEffect(() => {
    let active = true;
    fetchOnlineCustomersOnce().then((list) => {
      if (active && list.length > 0) {
        setOnlineCustomers(list);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Merged deduplicated customer directory (local saved + live POS bills + online orders)
  const customerDirectory = useMemo(
    () => mergeCustomerDirectories(savedCustomers, allTransactions, onlineCustomers),
    [savedCustomers, allTransactions, onlineCustomers]
  );

  // Live customer suggestions for Phone (5+ digits) or Name (2+ chars)
  const customerSuggestions = useMemo(() => {
    if (activeCustomerField === 'phone') {
      return searchPOSCustomers(customerDirectory, customerPhone, 'phone', 6);
    }
    if (activeCustomerField === 'name') {
      return searchPOSCustomers(customerDirectory, customerName, 'name', 6);
    }
    return [];
  }, [activeCustomerField, customerDirectory, customerPhone, customerName]);

  // Close customer suggestions dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        customerSuggestContainerRef.current &&
        !customerSuggestContainerRef.current.contains(e.target as Node)
      ) {
        setActiveCustomerField(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectCustomerSuggestion = (record: POSCustomerRecord) => {
    if (record.phone) setCustomerPhone(record.phone);
    if (record.name) setCustomerName(record.name);
    setActiveCustomerField(null);
    setHighlightedSuggestionIdx(0);
    setCustomerAutoFillBadge('Auto-filled');
  };

  const handleCustomerPhoneChange = (value: string) => {
    setCustomerPhone(value);
    setCustomerAutoFillBadge(null);
    setHighlightedSuggestionIdx(0);
    setActiveCustomerField('phone');

    // Auto-fill saved name automatically once a full 10-digit matching phone is entered
    const exactMatch = findExactPhoneCustomer(customerDirectory, value);
    if (exactMatch && !customerName.trim()) {
      setCustomerName(exactMatch.name);
      setCustomerAutoFillBadge('Auto-filled');
      setActiveCustomerField(null);
    }
  };

  const handleCustomerNameChange = (value: string) => {
    setCustomerName(value);
    setCustomerAutoFillBadge(null);
    setHighlightedSuggestionIdx(0);
    setActiveCustomerField('name');
  };

  const handleCustomerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (customerSuggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedSuggestionIdx((prev) => (prev + 1) % customerSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedSuggestionIdx((prev) =>
        prev <= 0 ? customerSuggestions.length - 1 : prev - 1
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = customerSuggestions[highlightedSuggestionIdx] || customerSuggestions[0];
      if (chosen) handleSelectCustomerSuggestion(chosen);
    } else if (e.key === 'Escape') {
      setActiveCustomerField(null);
    }
  };

  const isUnsavedNewCustomer = useMemo(() => {
    const cleanName = customerName.trim();
    const cleanDigits = extractDigits(customerPhone);
    if (cleanName.length < 2 || cleanDigits.length < 5) return false;
    return !customerDirectory.some(
      (c) =>
        (cleanDigits.length >= 10 && c.local10Digits === cleanDigits.slice(-10)) ||
        (c.phoneDigits === cleanDigits && c.name.toLowerCase() === cleanName.toLowerCase())
    );
  }, [customerName, customerPhone, customerDirectory]);

  // Calculate count of today's active bills
  const todayBillsCount = useMemo(() => {
    const today = new Date();
    return allTransactions.filter((t) => {
      if (isBillArchived(t)) return false;
      try {
        const d = new Date(t.timestamp);
        return (
          d.getDate() === today.getDate() &&
          d.getMonth() === today.getMonth() &&
          d.getFullYear() === today.getFullYear()
        );
      } catch (_) {
        return false;
      }
    }).length;
  }, [allTransactions]);

  // Live Clock
  const [currentTime, setCurrentTime] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleDateString('en-IN', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Autofocus search bar on mount
  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return searchPOSProducts(products, searchTerm, selectedCategory);
  }, [products, searchTerm, selectedCategory]);

  // Unique Categories from Products
  const categories = useMemo(() => {
    const cats = new Set<string>();
    products.forEach((p) => {
      if (p.category) cats.add(p.category);
    });
    return ['ALL', ...Array.from(cats)];
  }, [products]);

  // Handle Barcode Scan / Enter Key in Search
  const handleBarcodeOrSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;

    // Check for exact barcode or SKU match
    const exactMatch = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === searchTerm.trim().toLowerCase()) ||
        (p.sku && p.sku.toLowerCase() === searchTerm.trim().toLowerCase()) ||
        p.variants?.some(
          (v) =>
            v.barcode?.toLowerCase() === searchTerm.trim().toLowerCase() ||
            v.sku?.toLowerCase() === searchTerm.trim().toLowerCase()
        )
    );

    if (exactMatch) {
      // If it has multiple sizes, open size modal, else add first size
      if (exactMatch.sizes && exactMatch.sizes.length > 1) {
        setSelectedProductForSize(exactMatch);
      } else {
        const defaultSize = exactMatch.sizes?.[0] || 'Standard';
        addItemToBill(exactMatch, defaultSize);
      }
      setSearchTerm('');
    }
  };

  // Add Item to Bill
  const addItemToBill = (product: Product, size: string) => {
    setErrorMessage(null);
    const availableStock = getAvailableStockForSize(product, size);
    if (availableStock <= 0) {
      setErrorMessage(`Cannot add: "${product.name}" (Size ${size}) is out of stock.`);
      return;
    }

    setBillItems((prev) => {
      const existingIndex = prev.findIndex(
        (item) => item.product.id === product.id && item.selectedSize === size
      );

      const unitPriceINR = getProductEffectivePriceINR(product);

      if (existingIndex > -1) {
        const existing = prev[existingIndex];
        if (existing.quantity + 1 > availableStock) {
          setErrorMessage(`Cannot add more: only ${availableStock} units available.`);
          return prev;
        }
        const updated = [...prev];
        updated[existingIndex] = {
          ...existing,
          quantity: existing.quantity + 1,
          totalINR: (existing.quantity + 1) * unitPriceINR,
        };
        return updated;
      }

      if (prev.length >= MAX_POS_BILL_ITEMS) {
        setErrorMessage(
          `Maximum ${MAX_POS_BILL_ITEMS} products can be billed at a time. Complete this bill or remove an item first.`
        );
        return prev;
      }

      const unitCostPriceINR =
        typeof product.costPriceINR === 'number' && product.costPriceINR >= 0
          ? product.costPriceINR
          : 0;

      const newItem: POSCartItem = {
        product,
        selectedSize: size,
        quantity: 1,
        unitPriceINR,
        unitCostPriceINR,
        totalINR: unitPriceINR,
        availableStock,
        sku: product.sku,
        barcode: product.barcode,
      };

      return [...prev, newItem];
    });

    setSelectedProductForSize(null);
  };

  // Update Item Quantity
  const updateQuantity = (index: number, newQty: number) => {
    setErrorMessage(null);
    setBillItems((prev) => {
      const item = prev[index];
      if (!item) return prev;

      if (newQty <= 0) {
        return prev.filter((_, idx) => idx !== index);
      }

      if (newQty > item.availableStock) {
        setErrorMessage(`Cannot exceed available stock of ${item.availableStock}.`);
        return prev;
      }

      const updated = [...prev];
      updated[index] = {
        ...item,
        quantity: newQty,
        totalINR: newQty * item.unitPriceINR,
      };
      return updated;
    });
  };

  // Remove Item
  const removeItem = (index: number) => {
    setBillItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Clear Bill
  const handleClearBill = () => {
    if (billItems.length === 0) return;
    if (window.confirm('Clear current billing items?')) {
      setBillItems([]);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAutoFillBadge(null);
      setActiveCustomerField(null);
      setDiscountPercent(0);
      setFlatDiscountINR(0);
      setConfirmedManualTotalINR(null);
      setManualTotalInput('');
      setIsManualTotalOpen(false);
      setCashTendered('');
      setErrorMessage(null);
    }
  };

  // Bill Financial Calculations
  const rawSubtotalINR = useMemo(() => {
    return billItems.reduce((sum, item) => sum + item.totalINR, 0);
  }, [billItems]);

  // Reset manual confirmed total automatically if bill becomes empty
  useEffect(() => {
    if (billItems.length === 0 && (confirmedManualTotalINR !== null || isManualTotalOpen)) {
      setConfirmedManualTotalINR(null);
      setManualTotalInput('');
      setIsManualTotalOpen(false);
    }
  }, [billItems.length, confirmedManualTotalINR, isManualTotalOpen]);

  const totalDiscountINR = useMemo(() => {
    if (confirmedManualTotalINR !== null && rawSubtotalINR > 0) {
      const clampedTotal = Math.min(rawSubtotalINR, Math.max(0, Math.round(confirmedManualTotalINR)));
      return Math.max(0, rawSubtotalINR - clampedTotal);
    }
    if (discountPercent > 0) {
      return Math.round((rawSubtotalINR * discountPercent) / 100);
    }
    return Math.min(rawSubtotalINR, flatDiscountINR);
  }, [rawSubtotalINR, discountPercent, flatDiscountINR, confirmedManualTotalINR]);

  const finalPayableINR = Math.max(0, rawSubtotalINR - totalDiscountINR);

  const handleApplyManualTotal = () => {
    if (rawSubtotalINR <= 0) return;
    const trimmed = manualTotalInput.trim();
    if (!trimmed) {
      setConfirmedManualTotalINR(null);
      setFlatDiscountINR(0);
      setIsManualTotalOpen(false);
      return;
    }
    const parsed = Math.round(parseFloat(trimmed));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > rawSubtotalINR) return;
    const computedDiscount = Math.max(0, rawSubtotalINR - parsed);
    setDiscountPercent(0);
    setFlatDiscountINR(computedDiscount);
    setConfirmedManualTotalINR(parsed);
    setIsManualTotalOpen(false);
  };

  const handleClearManualTotal = () => {
    setConfirmedManualTotalINR(null);
    setFlatDiscountINR(0);
    setManualTotalInput('');
    setIsManualTotalOpen(false);
  };

  // Approximate 5% apparel GST inclusive display for receipt compliance
  const estimatedTaxINR = Math.round((finalPayableINR * 5) / 105);

  const tenderedAmountNumber = parseFloat(cashTendered) || 0;
  const changeDueINR = Math.max(0, tenderedAmountNumber - finalPayableINR);

  // Compute selected packaging consumables
  const packagingSaleLines = useMemo<PackagingSaleLine[]>(() => {
    const lines: PackagingSaleLine[] = [];
    packagingConsumables.forEach((item) => {
      const qty = selectedPackaging[item.id] || 0;
      if (qty > 0) {
        lines.push({
          id: item.id,
          name: item.name,
          quantity: qty,
          unitCostINR: item.costPerPieceINR,
          totalCostINR: qty * item.costPerPieceINR,
        });
      }
    });
    return lines;
  }, [packagingConsumables, selectedPackaging]);

  const totalPackagingCostINR = useMemo(() => {
    return packagingSaleLines.reduce((sum, line) => sum + line.totalCostINR, 0);
  }, [packagingSaleLines]);

  // Checkout Execution
  const handleCompleteSale = async () => {
    if (billItems.length === 0) {
      setErrorMessage('Add at least one garment to complete sale.');
      return;
    }

    if (paymentMethod === 'CASH' && cashTendered && tenderedAmountNumber < finalPayableINR) {
      setErrorMessage(`Insufficient cash tendered. Total is ₹${finalPayableINR.toLocaleString('en-IN')}`);
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const result = await executePOSSaleTransaction({
        cashierUid,
        cashierName,
        items: billItems,
        subtotalINR: rawSubtotalINR,
        discountINR: totalDiscountINR,
        taxINR: estimatedTaxINR,
        totalINR: finalPayableINR,
        packagingCostINR: totalPackagingCostINR,
        packagingItems: packagingSaleLines,
        paymentMethod,
        amountTenderedINR: paymentMethod === 'CASH' ? tenderedAmountNumber || finalPayableINR : finalPayableINR,
        changeReturnedINR: paymentMethod === 'CASH' ? changeDueINR : 0,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
      });

      setCompletedTransaction({
        billNumber: result.billNumber,
        totalINR: finalPayableINR,
        subtotalINR: rawSubtotalINR,
        discountINR: totalDiscountINR,
        items: [...billItems],
        paymentMethod,
        changeDueINR: paymentMethod === 'CASH' ? changeDueINR : undefined,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        timestamp: new Date().toLocaleString('en-IN'),
      });

      // Save new or updated customer details locally for instant future billing auto-fill
      if (customerName.trim() || extractDigits(customerPhone).length >= 5) {
        setSavedCustomers((prev) =>
          upsertSavedPOSCustomer(prev, customerName, customerPhone, 'POS')
        );
      }

      // Reset Active Bill
      setBillItems([]);
      setSelectedPackaging({});
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAutoFillBadge(null);
      setActiveCustomerField(null);
      setDiscountPercent(0);
      setFlatDiscountINR(0);
      setConfirmedManualTotalINR(null);
      setManualTotalInput('');
      setIsManualTotalOpen(false);
      setCashTendered('');
    } catch (err: any) {
      console.error('[POS Transaction Error]', err);
      setErrorMessage(err.message || 'Transaction could not be completed.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-neutral-100 text-neutral-900 font-sans select-none overflow-hidden">
      {/* 1. TOP HEADER / REGISTER BAR */}
      <header className="h-14 bg-black text-white px-4 flex items-center justify-between border-b border-neutral-800 flex-shrink-0 z-20">
        <div className="flex items-center space-x-3">
          <button
            onClick={onExitPOS}
            title="Exit POS & Return to Store"
            className="p-1.5 hover:bg-neutral-800 rounded transition-colors text-neutral-300 hover:text-white flex items-center space-x-1.5 text-xs font-semibold tracking-wider uppercase"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Store</span>
          </button>
          <div className="h-4 w-[1px] bg-neutral-800" />
          <div className="flex items-center space-x-2">
            <span className="font-serif font-bold text-base tracking-widest uppercase">OX ATELIER</span>
            <span className="px-2 py-0.5 bg-neutral-800 text-[10px] font-mono tracking-widest uppercase rounded text-neutral-300 border border-neutral-700">
              POS TERMINAL 01
            </span>
          </div>
        </div>

        {/* Center: Register Mode Switcher Tabs */}
        <div className="hidden sm:flex items-center space-x-1 bg-neutral-900 p-1 rounded-lg border border-neutral-800">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold flex items-center space-x-1.5 transition-all cursor-pointer ${
              activeView === 'dashboard'
                ? 'bg-amber-400 text-black shadow-xs font-bold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('billing')}
            className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold flex items-center space-x-1.5 transition-all cursor-pointer ${
              activeView === 'billing'
                ? 'bg-amber-400 text-black shadow-xs font-bold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Billing Counter</span>
            {billItems.length > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  activeView === 'billing' ? 'bg-black text-amber-400' : 'bg-amber-400 text-black'
                }`}
              >
                {billItems.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveView('sales_register')}
            className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold flex items-center space-x-1.5 transition-all cursor-pointer ${
              activeView === 'sales_register'
                ? 'bg-amber-400 text-black shadow-xs font-bold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Daily Bills</span>
            {todayBillsCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  activeView === 'sales_register'
                    ? 'bg-black text-amber-400'
                    : 'bg-neutral-800 text-neutral-300'
                }`}
              >
                {todayBillsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveView('stock_manager')}
            className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold flex items-center space-x-1.5 transition-all cursor-pointer ${
              activeView === 'stock_manager'
                ? 'bg-amber-400 text-black shadow-xs font-bold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Size & Stock</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('barcode_labels')}
            className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold flex items-center space-x-1.5 transition-all cursor-pointer ${
              activeView === 'barcode_labels'
                ? 'bg-amber-400 text-black shadow-xs font-bold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Barcode className="w-3.5 h-3.5" />
            <span>Barcode Labels</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTargetExchangeBillNumber('');
              setActiveView('size_exchange');
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold flex items-center space-x-1.5 transition-all cursor-pointer ${
              activeView === 'size_exchange'
                ? 'bg-amber-400 text-black shadow-xs font-bold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Exchange</span>
          </button>

          {(cashierRole === 'SUPER_ADMIN' || cashierRole === 'STORE_MANAGER' || cashierRole === 'MANAGER') && (
            <button
              type="button"
              onClick={() => setIsStoreSettingsOpen(true)}
              className="px-3 py-1.5 rounded-md text-xs font-mono font-semibold flex items-center space-x-1.5 transition-all text-neutral-400 hover:text-white cursor-pointer"
              title="Store Configuration & Receipt Branding"
            >
              <Store className="w-3.5 h-3.5 text-amber-400" />
              <span>Store Settings</span>
            </button>
          )}
        </div>

        <div className="flex items-center space-x-4 text-xs font-mono">
          <div className="hidden md:flex items-center space-x-1.5 text-neutral-400">
            <Clock className="w-3.5 h-3.5 text-neutral-500" />
            <span>{currentTime}</span>
          </div>
          <div className="h-4 w-[1px] bg-neutral-800 hidden md:block" />
          <div className="flex items-center space-x-2 bg-neutral-900 px-2.5 py-1 rounded border border-neutral-800">
            <User className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-white font-medium">{cashierName}</span>
            <span className="text-[10px] text-neutral-500 uppercase">({cashierRole})</span>
            {onLogout && (
              <button
                onClick={onLogout}
                className="ml-1 p-1 text-neutral-400 hover:text-red-400 rounded transition-colors cursor-pointer"
                title="Lock Terminal & Log Out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 2. BODY WORKSPACE */}
      {activeView === 'dashboard' ? (
        <POSDashboard
          products={products}
          transactions={allTransactions}
          stockMovements={stockMovements}
          cashierName={cashierName}
          cashierRole={cashierRole}
          onNavigate={(view) => setActiveView(view)}
          onSelectBillForReceipt={() => setActiveView('sales_register')}
        />
      ) : activeView === 'sales_register' ? (
        <DailySalesRegister
          transactions={allTransactions}
          products={products}
          onBackToBilling={() => setActiveView('billing')}
          currentCashierName={cashierName}
          cashierRole={cashierRole}
          cashierUid={cashierUid}
          onInitiateExchange={(billNum) => {
            setTargetExchangeBillNumber(billNum);
            setActiveView('size_exchange');
          }}
        />
      ) : activeView === 'stock_manager' ? (
        <GarmentStockManager
          products={products}
          cashierRole={cashierRole}
          cashierName={cashierName}
          cashierUid={cashierUid}
          onBackToBilling={() => setActiveView('billing')}
        />
      ) : activeView === 'barcode_labels' ? (
        <BarcodeLabelPrinter
          products={products}
          cashierRole={cashierRole}
          onBackToBilling={() => setActiveView('billing')}
        />
      ) : activeView === 'size_exchange' ? (
        <SizeExchangeManager
          products={products}
          cashierRole={cashierRole}
          cashierName={cashierName}
          cashierUid={cashierUid}
          initialBillNumber={targetExchangeBillNumber}
          onBackToBilling={() => {
            setTargetExchangeBillNumber('');
            setActiveView('billing');
          }}
        />
      ) : (
        /* MAIN SPLIT REGISTER WORKSPACE */
        <div className="flex-1 flex overflow-hidden">
          {/* LEFT / MAIN CATALOG & SCANNER AREA */}
        <section className="flex-1 flex flex-col bg-neutral-50 border-r border-neutral-300 overflow-hidden">
          {/* Search & Barcode Bar */}
          <div className="p-3 bg-white border-b border-neutral-200 flex items-center space-x-2 flex-shrink-0">
            <form onSubmit={handleBarcodeOrSearchSubmit} className="flex-1 relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Scan Barcode or Search Garment, SKU, Size..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-10 py-2 bg-neutral-100 border border-neutral-200 rounded text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-black focus:bg-white transition-all font-sans"
              />
              <button
                type="submit"
                title="Scan / Search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-neutral-500 hover:text-black"
              >
                <Barcode className="w-4 h-4" />
              </button>
            </form>

            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="px-2 py-1.5 text-xs text-neutral-500 hover:text-black"
              >
                Clear
              </button>
            )}
          </div>

          {/* Category Tabs */}
          <div className="bg-white border-b border-neutral-200 px-3 py-2 flex items-center space-x-2 overflow-x-auto scrollbar-none flex-shrink-0">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 text-xs font-semibold tracking-wider uppercase rounded transition-colors whitespace-nowrap cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-black text-white shadow-sm'
                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                }`}
              >
                {cat.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          {/* Product Grid */}
          <div className="flex-1 p-3 overflow-y-auto">
            {filteredProducts.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-neutral-400 space-y-2">
                <ShoppingBag className="w-10 h-10 stroke-[1.5]" />
                <p className="text-sm font-medium">No garments match search criteria.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
                {filteredProducts.map((product) => {
                  const effectivePrice = getProductEffectivePriceINR(product);
                  const totalStock = product.stockCount ?? 0;
                  const isOutOfStock = totalStock <= 0;

                  return (
                    <div
                      key={product.id}
                      onClick={() => {
                        if (isOutOfStock) return;
                        if (product.sizes && product.sizes.length > 1) {
                          setSelectedProductForSize(product);
                        } else {
                          addItemToBill(product, product.sizes?.[0] || 'Standard');
                        }
                      }}
                      className={`group relative bg-white border rounded border-neutral-200 p-2 flex flex-col justify-between transition-all cursor-pointer ${
                        isOutOfStock
                          ? 'opacity-50 cursor-not-allowed'
                          : 'hover:border-black hover:shadow-md'
                      }`}
                    >
                      {/* Image Thumbnail */}
                      <div className="aspect-[4/5] w-full bg-neutral-100 rounded overflow-hidden mb-2 relative">
                        {product.images?.[0] ? (
                          <img
                            src={product.images[0]}
                            alt={product.name}
                            className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-neutral-300">
                            <ShoppingBag className="w-8 h-8" />
                          </div>
                        )}
                        {/* Stock Badge */}
                        <div className="absolute top-1.5 right-1.5">
                          <span
                            className={`px-1.5 py-0.5 text-[9px] font-mono font-bold tracking-tight rounded ${
                              totalStock <= 0
                                ? 'bg-red-600 text-white'
                                : totalStock <= 5
                                ? 'bg-amber-500 text-white'
                                : 'bg-black/75 text-white backdrop-blur-sm'
                            }`}
                          >
                            {totalStock <= 0 ? 'OUT' : `${totalStock} in stock`}
                          </span>
                        </div>
                      </div>

                      {/* Info */}
                      <div>
                        <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-wider truncate">
                          {product.category || 'MENSWEAR'}
                        </p>
                        <h4 className="text-xs font-bold text-neutral-900 line-clamp-1 group-hover:text-black">
                          {product.name}
                        </h4>
                      </div>

                      <div className="mt-2 pt-1 border-t border-neutral-100 flex items-center justify-between">
                        <span className="text-xs font-bold text-neutral-900 font-mono">
                          ₹{effectivePrice.toLocaleString('en-IN')}
                        </span>
                        <div className="flex items-center space-x-1">
                          {product.sizes?.slice(0, 3).map((s) => (
                            <span
                              key={s}
                              className="text-[9px] font-mono px-1 bg-neutral-100 text-neutral-600 rounded"
                            >
                              {s}
                            </span>
                          ))}
                          {(product.sizes?.length ?? 0) > 3 && (
                            <span className="text-[8px] text-neutral-400 font-mono">+more</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT / BILL AREA */}
        <aside className="w-96 md:w-[420px] lg:w-[460px] bg-white flex flex-col flex-shrink-0 shadow-xl z-10 border-l border-neutral-300">
          {/* Bill Header */}
          <div className="p-3 bg-neutral-900 text-white flex items-center justify-between flex-shrink-0">
            <div>
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                CURRENT REGISTER BILL
              </span>
              <span className="text-xs font-mono font-bold text-emerald-400">
                {billItems.length} / {MAX_POS_BILL_ITEMS} {billItems.length === 1 ? 'ITEM' : 'ITEMS'}
              </span>
            </div>
            <button
              onClick={handleClearBill}
              disabled={billItems.length === 0}
              className="text-xs font-semibold text-neutral-400 hover:text-red-400 disabled:opacity-30 disabled:hover:text-neutral-400 transition-colors uppercase tracking-wider cursor-pointer"
            >
              Clear Bill
            </button>
          </div>

          {/* Customer Input with Instant Auto-Fill (5+ Phone Digits or Name Search) */}
          <div
            ref={customerSuggestContainerRef}
            className="relative p-2.5 bg-neutral-50 border-b border-neutral-200 flex-shrink-0 text-xs space-y-1.5"
          >
            <div className="grid grid-cols-2 gap-2">
              <div className="relative">
                <input
                  type="tel"
                  placeholder="Customer Phone (Optional)"
                  value={customerPhone}
                  onFocus={() => setActiveCustomerField('phone')}
                  onChange={(e) => handleCustomerPhoneChange(e.target.value)}
                  onKeyDown={handleCustomerKeyDown}
                  autoComplete="off"
                  className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded text-xs focus:outline-none focus:border-black font-sans"
                />
              </div>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Customer Name (Optional)"
                  value={customerName}
                  onFocus={() => setActiveCustomerField('name')}
                  onChange={(e) => handleCustomerNameChange(e.target.value)}
                  onKeyDown={handleCustomerKeyDown}
                  autoComplete="off"
                  className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded text-xs focus:outline-none focus:border-black font-sans"
                />
              </div>
            </div>

            {/* Subtle Auto-Fill / New Customer Save Indicator */}
            {customerAutoFillBadge && (
              <div className="flex items-center justify-between text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
                <span className="flex items-center space-x-1 font-semibold">
                  <Check className="w-3 h-3" />
                  <span>{customerAutoFillBadge}: existing customer loaded</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCustomerPhone('');
                    setCustomerName('');
                    setCustomerAutoFillBadge(null);
                  }}
                  className="text-neutral-500 hover:text-neutral-900 font-semibold cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}

            {!customerAutoFillBadge && isUnsavedNewCustomer && (
              <div className="flex items-center justify-between text-[10px] font-mono text-neutral-600 bg-white border border-neutral-200 rounded px-2 py-0.5">
                <span>New customer — auto-saves on billing</span>
                <button
                  type="button"
                  onClick={() => {
                    setSavedCustomers((prev) =>
                      upsertSavedPOSCustomer(prev, customerName, customerPhone, 'SAVED')
                    );
                    setCustomerAutoFillBadge('Saved');
                  }}
                  className="text-emerald-700 hover:text-emerald-900 font-bold uppercase tracking-wider cursor-pointer"
                >
                  Save Now
                </button>
              </div>
            )}

            {/* Instant Customer Suggestions Dropdown */}
            {customerSuggestions.length > 0 && (
              <div className="absolute left-2.5 right-2.5 top-full mt-0.5 z-40 bg-white border border-neutral-300 rounded-lg shadow-xl overflow-hidden">
                <div className="px-2.5 py-1 bg-neutral-900 text-neutral-300 text-[9px] font-mono font-semibold uppercase tracking-wider flex items-center justify-between">
                  <span>Matching Customers ({customerSuggestions.length})</span>
                  <span>Click or Enter to fill</span>
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-neutral-100">
                  {customerSuggestions.map((cust, idx) => (
                    <button
                      key={cust.key}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectCustomerSuggestion(cust);
                      }}
                      className={`w-full px-2.5 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        idx === highlightedSuggestionIdx
                          ? 'bg-neutral-100 text-black'
                          : 'bg-white hover:bg-neutral-50 text-neutral-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-neutral-900 truncate flex items-center space-x-1.5">
                          <User className="w-3 h-3 text-neutral-500 shrink-0" />
                          <span>{cust.name || 'Saved Customer'}</span>
                        </div>
                        <div className="text-[11px] font-mono font-semibold text-neutral-600 flex items-center space-x-1 mt-0.5">
                          <Phone className="w-2.5 h-2.5 text-neutral-400 shrink-0" />
                          <span>{cust.phone || 'No phone'}</span>
                        </div>
                      </div>
                      <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-neutral-600 shrink-0">
                        {cust.visits} {cust.visits === 1 ? 'bill' : 'bills'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="p-2.5 bg-red-50 border-b border-red-200 text-red-700 text-xs flex items-start justify-between space-x-2 font-medium">
              <div className="flex items-start space-x-1.5 min-w-0">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600 mt-0.5" />
                <span className="break-words">{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-red-400 hover:text-red-700 p-0.5 flex-shrink-0 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Itemized Table */}
          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 p-2">
            {billItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-neutral-400 space-y-2 p-6 text-center">
                <Receipt className="w-10 h-10 stroke-[1.5]" />
                <p className="text-xs font-medium">Register bill is empty.</p>
                <p className="text-[11px] text-neutral-400">
                  Select a garment or scan barcode to add to bill.
                </p>
              </div>
            ) : (
              billItems.map((item, index) => (
                <div key={`${item.product.id}-${item.selectedSize}`} className="py-2 px-1 flex items-center justify-between text-xs">
                  <div className="flex-1 pr-2 min-w-0">
                    <p className="font-bold text-neutral-900 truncate">{item.product.name}</p>
                    <div className="flex items-center space-x-2 mt-0.5 text-neutral-500 font-mono text-[11px]">
                      <span className="bg-neutral-100 px-1.5 py-0.5 rounded font-semibold text-black">
                        Size: {item.selectedSize}
                      </span>
                      <span>₹{item.unitPriceINR.toLocaleString('en-IN')}</span>
                    </div>
                  </div>

                  {/* Quantity Controller */}
                  <div className="flex items-center space-x-1.5 bg-neutral-100 rounded p-0.5">
                    <button
                      onClick={() => updateQuantity(index, item.quantity - 1)}
                      className="w-5 h-5 flex items-center justify-center rounded bg-white text-neutral-700 hover:bg-neutral-200"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-bold font-mono text-xs">{item.quantity}</span>
                    <button
                      onClick={() => updateQuantity(index, item.quantity + 1)}
                      className="w-5 h-5 flex items-center justify-center rounded bg-white text-neutral-700 hover:bg-neutral-200"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Total & Delete */}
                  <div className="text-right pl-3 flex items-center space-x-2">
                    <span className="font-bold font-mono text-neutral-900 text-xs">
                      ₹{item.totalINR.toLocaleString('en-IN')}
                    </span>
                    <button
                      onClick={() => removeItem(index)}
                      className="text-neutral-400 hover:text-red-500 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Bill Calculation & Payment Area */}
          <div className="p-3 bg-neutral-50 border-t border-neutral-200 flex-shrink-0 space-y-2.5">
            {/* Quick Discount Controls */}
            <div className="flex items-center justify-between text-xs text-neutral-600">
              <span className="font-medium flex items-center space-x-1">
                <Tag className="w-3.5 h-3.5 text-neutral-400" />
                <span>Store Discount</span>
              </span>
              <div className="flex items-center space-x-1">
                {[5, 10, 15].map((pct) => (
                  <button
                    key={pct}
                    onClick={() => {
                      setDiscountPercent(discountPercent === pct ? 0 : pct);
                      setFlatDiscountINR(0);
                      setConfirmedManualTotalINR(null);
                      setManualTotalInput('');
                      setIsManualTotalOpen(false);
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors ${
                      discountPercent === pct
                        ? 'bg-black text-white'
                        : 'bg-white border border-neutral-200 hover:bg-neutral-100 text-neutral-700'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Packaging / Bags Selection */}
            {packagingConsumables.length > 0 && (
              <div className="p-2 bg-white rounded-lg border border-neutral-200 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-800 flex items-center space-x-1.5 font-mono text-[11px]">
                    <ShoppingBag className="w-3.5 h-3.5 text-neutral-600" />
                    <span>Packaging & Bags (Optional)</span>
                  </span>
                  {totalPackagingCostINR > 0 ? (
                    <span className="text-[10px] font-mono font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                      Consumable Cost: ₹{totalPackagingCostINR}
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono text-neutral-400">None selected (₹0)</span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {packagingConsumables.map((item) => {
                    const currentQty = selectedPackaging[item.id] || 0;
                    return (
                      <div
                        key={item.id}
                        className={`p-1.5 rounded border text-[11px] font-mono flex items-center justify-between transition-colors ${
                          currentQty > 0
                            ? 'bg-amber-50/80 border-amber-300 text-neutral-900'
                            : 'bg-neutral-50 border-neutral-200 text-neutral-600'
                        }`}
                      >
                        <div className="truncate pr-1">
                          <span className="block font-bold truncate text-[10px]">{item.name}</span>
                          <span className="text-[9px] text-neutral-400 block font-normal">
                            @ ₹{item.costPerPieceINR}
                          </span>
                        </div>
                        <div className="flex items-center space-x-1 flex-shrink-0">
                          {currentQty > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPackaging((prev) => ({
                                  ...prev,
                                  [item.id]: Math.max(0, (prev[item.id] || 0) - 1),
                                }));
                              }}
                              className="w-5 h-5 rounded bg-white border border-neutral-300 hover:bg-neutral-100 flex items-center justify-center font-bold text-xs cursor-pointer"
                            >
                              -
                            </button>
                          )}
                          <span className="font-bold text-xs w-4 text-center">
                            {currentQty}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPackaging((prev) => ({
                                ...prev,
                                [item.id]: (prev[item.id] || 0) + 1,
                              }));
                            }}
                            className="w-5 h-5 rounded bg-black text-white hover:bg-neutral-800 flex items-center justify-center font-bold text-xs cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Calculations Breakdown */}
            <div className="space-y-1 text-xs text-neutral-600 border-t border-neutral-200 pt-2 font-mono">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{rawSubtotalINR.toLocaleString('en-IN')}</span>
              </div>
              {totalDiscountINR > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Discount</span>
                  <span>-₹{totalDiscountINR.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex justify-between text-neutral-400 text-[10px]">
                <span>Incl. GST (5%)</span>
                <span>₹{estimatedTaxINR.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-neutral-900 pt-1 border-t border-neutral-200">
                <span className="font-sans uppercase tracking-wider">Payable Total</span>
                <span className="text-base text-black">₹{finalPayableINR.toLocaleString('en-IN')}</span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {(['CASH', 'UPI', 'CARD'] as const).map((method) => (
                <button
                  key={method}
                  onClick={() => setPaymentMethod(method)}
                  className={`py-2 px-1 rounded flex flex-col items-center justify-center space-y-1 border text-xs font-bold transition-all cursor-pointer ${
                    paymentMethod === method
                      ? 'bg-neutral-900 border-neutral-900 text-white shadow-sm'
                      : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  {method === 'CASH' && <Banknote className="w-4 h-4" />}
                  {method === 'UPI' && <QrCode className="w-4 h-4" />}
                  {method === 'CARD' && <CreditCard className="w-4 h-4" />}
                  <span className="text-[10px] tracking-wider">{method}</span>
                </button>
              ))}
            </div>

            {/* Cash Tendered Calculator (if Cash Selected) */}
            {paymentMethod === 'CASH' && (
              <div className="bg-white p-2 border border-neutral-200 rounded flex items-center justify-between text-xs">
                <div className="flex-1 mr-2">
                  <label className="text-[10px] font-mono text-neutral-500 uppercase block">
                    Cash Tendered (₹)
                  </label>
                  <input
                    type="number"
                    placeholder={`e.g. ${finalPayableINR}`}
                    value={cashTendered}
                    onChange={(e) => setCashTendered(e.target.value)}
                    className="w-full text-sm font-mono font-bold text-neutral-900 focus:outline-none"
                  />
                </div>
                <div className="text-right border-l border-neutral-200 pl-2">
                  <span className="text-[10px] font-mono text-neutral-500 uppercase block">Change Due</span>
                  <span className="text-sm font-mono font-bold text-emerald-600">
                    ₹{changeDueINR.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            )}

            {/* Charge / Complete Bill Button */}
            <button
              onClick={handleCompleteSale}
              disabled={isProcessing || billItems.length === 0}
              className="w-full py-3 bg-black hover:bg-neutral-800 disabled:opacity-40 text-white font-bold text-xs uppercase tracking-widest rounded transition-all flex items-center justify-center space-x-2 shadow-lg cursor-pointer"
            >
              {isProcessing ? (
                <span>Processing Sale...</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>COMPLETE SALE • ₹{finalPayableINR.toLocaleString('en-IN')}</span>
                </>
              )}
            </button>

            {/* Manual Confirmed Total Button & Inline Entry (Bottom) */}
            {isManualTotalOpen ? (
              <div className="bg-white border border-neutral-300 rounded p-2.5 space-y-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono font-bold text-neutral-700 uppercase tracking-wider">
                    Confirmed Billing Total (₹)
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsManualTotalOpen(false)}
                    className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
                    aria-label="Close manual total editor"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-neutral-500">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={rawSubtotalINR}
                      autoFocus
                      placeholder={`${rawSubtotalINR}`}
                      value={manualTotalInput}
                      onChange={(e) => setManualTotalInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyManualTotal();
                        } else if (e.key === 'Escape') {
                          setIsManualTotalOpen(false);
                        }
                      }}
                      className="w-full pl-6 pr-2 py-1.5 border border-neutral-300 rounded text-sm font-mono font-bold text-neutral-900 focus:outline-none focus:border-black"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={
                      manualTotalInput.trim() !== '' &&
                      (!Number.isFinite(parseFloat(manualTotalInput)) ||
                        parseFloat(manualTotalInput) < 0 ||
                        Math.round(parseFloat(manualTotalInput)) > rawSubtotalINR)
                    }
                    onClick={handleApplyManualTotal}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-mono text-xs font-bold uppercase tracking-wider rounded transition-colors cursor-pointer"
                  >
                    Confirm
                  </button>
                  {confirmedManualTotalINR !== null && (
                    <button
                      type="button"
                      onClick={handleClearManualTotal}
                      className="px-2 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-mono text-xs font-semibold rounded border border-neutral-300 transition-colors cursor-pointer"
                      title="Reset manual total"
                    >
                      Reset
                    </button>
                  )}
                </div>
                {(() => {
                  const trimmed = manualTotalInput.trim();
                  if (!trimmed) {
                    return (
                      <p className="text-[10px] font-mono text-neutral-500">
                        Subtotal: ₹{rawSubtotalINR.toLocaleString('en-IN')} — enter final confirmed amount to auto-calculate discount.
                      </p>
                    );
                  }
                  const parsed = Math.round(parseFloat(trimmed));
                  if (!Number.isFinite(parsed) || parsed < 0) {
                    return (
                      <p className="text-[10px] font-mono text-red-600 font-semibold">
                        Enter a valid non-negative amount.
                      </p>
                    );
                  }
                  if (parsed > rawSubtotalINR) {
                    return (
                      <p className="text-[10px] font-mono text-red-600 font-semibold">
                        Cannot exceed subtotal (₹{rawSubtotalINR.toLocaleString('en-IN')}).
                      </p>
                    );
                  }
                  const previewDiscount = Math.max(0, rawSubtotalINR - parsed);
                  return (
                    <div className="flex items-center justify-between text-[11px] font-mono bg-emerald-50 border border-emerald-200 rounded px-2 py-1 text-emerald-700 font-semibold">
                      <span>Calculated Discount:</span>
                      <span>-₹{previewDiscount.toLocaleString('en-IN')}</span>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={billItems.length === 0}
                  onClick={() => {
                    setManualTotalInput(
                      confirmedManualTotalINR !== null
                        ? String(confirmedManualTotalINR)
                        : String(finalPayableINR)
                    );
                    setIsManualTotalOpen(true);
                  }}
                  className={`flex-1 py-2 px-3 rounded border font-mono text-[11px] font-bold uppercase tracking-wider transition-all flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    confirmedManualTotalINR !== null
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-800 hover:bg-emerald-100'
                      : 'bg-white border-neutral-300 text-neutral-800 hover:bg-neutral-100'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>
                    {confirmedManualTotalINR !== null
                      ? `Manual Confirmed Total: ₹${finalPayableINR.toLocaleString('en-IN')}`
                      : 'Manual Confirmed Total'}
                  </span>
                </button>
                {confirmedManualTotalINR !== null && (
                  <button
                    type="button"
                    onClick={handleClearManualTotal}
                    title="Clear manual confirmed total"
                    className="py-2 px-2.5 rounded border border-neutral-300 bg-white hover:bg-red-50 hover:border-red-300 text-neutral-600 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
      )}

      {/* 3. SIZE SELECTION MODAL (When clicking a product with multiple sizes) */}
      {selectedProductForSize && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-sm w-full p-4 space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-900">
                  Select Size
                </h3>
                <p className="text-xs text-neutral-500 truncate">{selectedProductForSize.name}</p>
              </div>
              <button
                onClick={() => setSelectedProductForSize(null)}
                className="text-neutral-400 hover:text-black p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {selectedProductForSize.sizes?.map((size) => {
                const stock = getAvailableStockForSize(selectedProductForSize, size);
                const isAvailable = stock > 0;

                return (
                  <button
                    key={size}
                    disabled={!isAvailable}
                    onClick={() => addItemToBill(selectedProductForSize, size)}
                    className={`p-3 rounded border text-left flex flex-col justify-between transition-all cursor-pointer ${
                      isAvailable
                        ? 'border-neutral-200 hover:border-black bg-neutral-50 hover:bg-white'
                        : 'border-neutral-200 opacity-40 cursor-not-allowed bg-neutral-100'
                    }`}
                  >
                    <span className="text-sm font-bold text-neutral-900 font-mono">{size}</span>
                    <span
                      className={`text-[10px] font-mono mt-1 ${
                        isAvailable ? 'text-neutral-600' : 'text-red-500'
                      }`}
                    >
                      {isAvailable ? `${stock} available` : 'Sold out'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4. COMPLETED SALE RECEIPT MODAL */}
      {completedTransaction && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            id="ox-printable-pos-receipt"
            className="ox-receipt-100x150 bg-white rounded-lg shadow-2xl max-w-[390px] w-full p-5 space-y-3.5 animate-in zoom-in-95 duration-200"
          >
            <div className="text-center space-y-1 pb-2.5 border-b border-neutral-300">
              <div className="w-9 h-9 bg-emerald-100 rounded-full flex items-center justify-center mx-auto text-emerald-600 mb-1.5 print:hidden">
                <Check className="w-5 h-5 stroke-[3]" />
              </div>
              <h3 className="font-serif text-lg font-bold uppercase tracking-widest text-black">
                {storeProfile.storeName || 'OX ATELIER'}
              </h3>
              {storeProfile.tagline && (
                <p className="text-[10.5px] font-semibold text-neutral-700 uppercase tracking-widest">
                  {storeProfile.tagline}
                </p>
              )}
              <p className="text-[10.5px] font-semibold text-neutral-700 max-w-xs mx-auto leading-snug">
                {storeProfile.address}
              </p>
              <p className="text-[10.5px] font-semibold text-neutral-700">
                Tel: {storeProfile.phone} • GSTIN: {storeProfile.gstin}
              </p>
              <p className="text-[11px] font-mono text-black font-bold uppercase tracking-widest pt-1">
                {storeProfile.receiptHeader || 'IN-STORE RETAIL RECEIPT'}
              </p>
              <p className="text-xs font-mono font-bold text-black">
                {completedTransaction.billNumber}
              </p>
              <p className="text-[10.5px] font-mono font-semibold text-neutral-600">
                {completedTransaction.timestamp}
              </p>
              {(completedTransaction.customerName || completedTransaction.customerPhone) && (
                <p className="text-[10.5px] font-mono font-semibold text-neutral-800 pt-0.5">
                  {[completedTransaction.customerName, completedTransaction.customerPhone]
                    .filter(Boolean)
                    .join(' • ')}
                </p>
              )}
            </div>

            {/* Receipt Items */}
            <div className="ox-receipt-items max-h-48 overflow-y-auto divide-y divide-neutral-200 text-xs font-mono">
              {completedTransaction.items.map((it, idx) => (
                <div key={idx} className="py-1.5 flex justify-between items-start gap-2">
                  <div className="min-w-0 pr-2">
                    <span className="font-semibold text-neutral-900 block leading-snug">
                      {it.product.name}
                    </span>
                    <span className="text-neutral-600 text-[10.5px] font-semibold block">
                      Size: {it.selectedSize} × {it.quantity}
                    </span>
                  </div>
                  <span className="font-bold text-black shrink-0">
                    ₹{it.totalINR.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>

            {/* Receipt Summary */}
            <div className="bg-neutral-50 p-3 rounded space-y-1 font-mono text-xs border border-neutral-300">
              {completedTransaction.discountINR > 0 && (
                <>
                  <div className="flex justify-between font-semibold text-neutral-700 text-[11px]">
                    <span>Subtotal</span>
                    <span>₹{completedTransaction.subtotalINR.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-emerald-700 text-[11px]">
                    <span>Discount</span>
                    <span>-₹{completedTransaction.discountINR.toLocaleString('en-IN')}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between font-bold text-sm text-black pt-0.5">
                <span>TOTAL PAID</span>
                <span>₹{completedTransaction.totalINR.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between font-semibold text-neutral-700 text-[11px]">
                <span>Payment Mode</span>
                <span>{completedTransaction.paymentMethod}</span>
              </div>
              {completedTransaction.changeDueINR !== undefined && (
                <div className="flex justify-between font-semibold text-emerald-700 text-[11px]">
                  <span>Change Returned</span>
                  <span>₹{completedTransaction.changeDueINR.toLocaleString('en-IN')}</span>
                </div>
              )}
            </div>

            {/* Receipt Footer & Policy */}
            <div className="ox-receipt-footer text-center text-[10px] font-semibold text-neutral-700 font-mono space-y-0.5 border-t border-dashed border-neutral-300 pt-2">
              <p>{storeProfile.receiptFooter}</p>
              {storeProfile.returnExchangePolicy && (
                <p className="font-bold text-black">Policy: {storeProfile.returnExchangePolicy}</p>
              )}
            </div>

            {/* Send Bill Image Feedback */}
            {sendBillFeedback && (
              <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded text-[11px] text-emerald-800 font-medium text-center print:hidden">
                {sendBillFeedback}
              </div>
            )}

            {/* Receipt Action Buttons */}
            <div className="space-y-2 pt-2 print:hidden">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="py-2.5 px-2 bg-white border border-neutral-300 hover:bg-neutral-50 rounded text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Bill</span>
                </button>
                <button
                  type="button"
                  disabled={isSendingBillImage}
                  onClick={async () => {
                    if (!completedTransaction || isSendingBillImage) return;
                    setIsSendingBillImage(true);
                    setSendBillFeedback(null);
                    try {
                      const result = await shareReceiptImageToWhatsApp(
                        completedTransaction,
                        storeProfile
                      );
                      if (result.message) {
                        setSendBillFeedback(result.message);
                      }
                    } catch (err: any) {
                      setSendBillFeedback(
                        err?.message || 'Could not generate bill image. Please try again.'
                      );
                    } finally {
                      setIsSendingBillImage(false);
                    }
                  }}
                  className="py-2.5 px-2 bg-[#25D366] border border-[#1fb857] hover:bg-[#1fb857] disabled:opacity-60 text-white rounded text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1 cursor-pointer transition-colors"
                  title="Generate bill image and open WhatsApp"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{isSendingBillImage ? 'Sending...' : 'Send Bill'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSendBillFeedback(null);
                    setCompletedTransaction(null);
                  }}
                  className="py-2.5 px-2 bg-black hover:bg-neutral-800 text-white rounded text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1 cursor-pointer"
                >
                  <span>New Sale</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const billNum = completedTransaction.billNumber;
                  setSendBillFeedback(null);
                  setCompletedTransaction(null);
                  setTargetExchangeBillNumber(billNum);
                  setActiveView('size_exchange');
                }}
                className="w-full py-2 px-3 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded text-[11px] font-mono font-bold uppercase tracking-wider flex items-center justify-center space-x-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Product / Size Exchange on This Bill</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. STORE SETTINGS MODAL */}
      {isStoreSettingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-5xl my-8 text-white shadow-2xl p-6 relative max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => setIsStoreSettingsOpen(false)}
              className="absolute top-6 right-6 p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <StoreSettingsManager
              onClose={() => setIsStoreSettingsOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
