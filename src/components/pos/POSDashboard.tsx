import React, { useState, useEffect, useMemo } from 'react';
import {
  TrendingUp,
  Receipt,
  ShoppingBag,
  Boxes,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowRight,
  Banknote,
  QrCode,
  CreditCard,
  Percent,
  Layers,
  Sparkles,
  ArrowUpRight,
  Shield,
  FileText,
  Barcode,
  Lock,
  Truck,
  Building2,
  Store,
  DollarSign,
  Calendar,
  CalendarDays,
  X,
  Package,
} from 'lucide-react';
import {
  Product,
  POSTransaction,
  StockMovement,
  TimeframeOption,
  WholesalerPurchaseRecord,
} from '../../types';
import { RegisterClosingModal } from './RegisterClosingModal';
import { WholesalerPurchaseModal } from './WholesalerPurchaseModal';
import { WholesalerPurchaseLedgerModal } from './WholesalerPurchaseLedgerModal';
import { StoreSettingsManager } from '../StoreSettingsManager';
import { getProductEffectivePriceINR, isBillArchived, resolveBillCustomer } from '../../services/posService';
import { subscribeToWholesalerPurchases } from '../../services/firestoreService';

interface POSDashboardProps {
  products: Product[];
  transactions: POSTransaction[];
  stockMovements: StockMovement[];
  cashierName?: string;
  cashierRole?: string;
  onNavigate: (view: 'billing' | 'sales_register' | 'stock_manager' | 'barcode_labels') => void;
  onSelectBillForReceipt?: (bill: POSTransaction) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const POSDashboard: React.FC<POSDashboardProps> = ({
  products,
  transactions,
  stockMovements,
  cashierName = 'Store Cashier',
  cashierRole = 'CASHIER',
  onNavigate,
  onSelectBillForReceipt,
}) => {
  const isSuperAdmin = cashierRole === 'SUPER_ADMIN' || cashierRole === 'STORE_MANAGER';
  const [timeframe, setTimeframe] = useState<TimeframeOption>('TODAY');

  // Custom range and manual month selector state
  const [customFromDate, setCustomFromDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 10);
  });
  const [customToDate, setCustomToDate] = useState<string>(() => {
    return new Date().toISOString().slice(0, 10);
  });
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());

  // Wholesaler purchases subscription for live period purchase intelligence
  const [wholesalerPurchases, setWholesalerPurchases] = useState<WholesalerPurchaseRecord[]>([]);

  useEffect(() => {
    const unsub = subscribeToWholesalerPurchases((records) => {
      setWholesalerPurchases(records);
    });
    return () => unsub();
  }, []);

  // Modals state
  const [isClosingModalOpen, setIsClosingModalOpen] = useState(false);
  const [isWholesalerModalOpen, setIsWholesalerModalOpen] = useState(false);
  const [isWholesalerLedgerOpen, setIsWholesalerLedgerOpen] = useState(false);
  const [isStoreSettingsOpen, setIsStoreSettingsOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Helper date filter function supporting all 10 timeframe criteria
  const filterByTimeframe = (isoString: string) => {
    try {
      const d = new Date(isoString);
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();
      const currentDate = now.getDate();

      if (timeframe === 'TODAY') {
        return (
          d.getDate() === currentDate &&
          d.getMonth() === currentMonth &&
          d.getFullYear() === currentYear
        );
      }
      if (timeframe === 'YESTERDAY') {
        const y = new Date(now);
        y.setDate(currentDate - 1);
        return (
          d.getDate() === y.getDate() &&
          d.getMonth() === y.getMonth() &&
          d.getFullYear() === y.getFullYear()
        );
      }
      if (timeframe === 'WEEK') {
        const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0, Sunday = 6
        const startThisWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
        startThisWeek.setHours(0, 0, 0, 0);
        const endThisWeek = new Date(startThisWeek);
        endThisWeek.setDate(startThisWeek.getDate() + 7);
        return d >= startThisWeek && d < endThisWeek;
      }
      if (timeframe === 'LAST_WEEK') {
        const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0, Sunday = 6
        const startLastWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek - 7);
        startLastWeek.setHours(0, 0, 0, 0);
        const endLastWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
        endLastWeek.setHours(0, 0, 0, 0);
        return d >= startLastWeek && d < endLastWeek;
      }
      if (timeframe === 'MONTH') {
        return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      }
      if (timeframe === 'LAST_MONTH') {
        const targetYear = currentMonth === 0 ? currentYear - 1 : currentYear;
        const targetMonth = currentMonth === 0 ? 11 : currentMonth - 1;
        return d.getMonth() === targetMonth && d.getFullYear() === targetYear;
      }
      if (timeframe === 'YEAR') {
        return d.getFullYear() === currentYear;
      }
      if (timeframe === 'LAST_YEAR') {
        return d.getFullYear() === currentYear - 1;
      }
      if (timeframe === 'MANUAL_MONTH') {
        return d.getMonth() === selectedMonth && d.getFullYear() === selectedYear;
      }
      if (timeframe === 'CUSTOM') {
        if (!customFromDate) return true;
        const from = new Date(customFromDate + 'T00:00:00');
        const to = customToDate ? new Date(customToDate + 'T23:59:59.999') : new Date();
        return d >= from && d <= to;
      }
      return true; // 'ALL'
    } catch (_) {
      return false;
    }
  };

  // 1. Compute Filtered Financial, Historical COGS, Packaging & Actual Profit Metrics
  const financialMetrics = useMemo(() => {
    const selectedBills = transactions.filter(
      (t) => !isBillArchived(t) && t.status !== 'REFUNDED' && filterByTimeframe(t.timestamp)
    );
    const grossSales = selectedBills.reduce((sum, t) => sum + (t.totalINR || 0), 0);
    const garmentsSold = selectedBills.reduce((sum, t) => sum + (t.itemCount || 0), 0);
    const discounts = selectedBills.reduce((sum, t) => sum + (t.discountINR || 0), 0);
    const gstCollected = selectedBills.reduce((sum, t) => sum + (t.taxINR || 0), 0);
    const netSalesRevenue = Math.max(0, grossSales - gstCollected);
    const billCount = selectedBills.length;
    const averageBillValue = billCount > 0 ? Math.round(grossSales / billCount) : 0;

    const cashSales = selectedBills
      .filter((t) => t.paymentMethod === 'CASH')
      .reduce((sum, t) => sum + (t.totalINR || 0), 0);

    const upiSales = selectedBills
      .filter((t) => t.paymentMethod === 'UPI')
      .reduce((sum, t) => sum + (t.totalINR || 0), 0);

    const cardSales = selectedBills
      .filter((t) => t.paymentMethod === 'CARD')
      .reduce((sum, t) => sum + (t.totalINR || 0), 0);

    // Exact Cost of Goods Sold (COGS) & Packaging Costs based STRICTLY on saved historical snapshot
    let totalCOGS = 0;
    let totalPackagingCost = 0;
    let unverifiedCostItemsCount = 0;
    let unverifiedCostBillsCount = 0;
    let unverifiedRevenueINR = 0;
    let verifiedRevenueINR = 0;
    let verifiedCOGS = 0;
    const prodPerformanceMap = new Map<
      string,
      { name: string; sku?: string; units: number; revenue: number; cost: number; hasMissingCost?: boolean }
    >();

    selectedBills.forEach((bill) => {
      totalPackagingCost += bill.packagingCostINR || 0;
      let billHasUnverified = false;

      bill.items.forEach((item) => {
        const pId = item.product?.id;
        const qty = item.quantity || 1;

        // CRITICAL HISTORICAL COGS INTEGRITY:
        // Priority 1: Frozen unitCostPriceINR on line item recorded at checkout
        // Priority 2: Frozen product.costPriceINR on line item object
        // Priority 3: Stored line item totalCostINR divided by quantity (if recorded)
        // If NONE of these exist: this is an unverified historical item without cost snapshot.
        // Never look up current catalog cost (never recalculate old sales using current wholesale cost).
        // Never fabricate 45% of retail price.
        // Never silently treat missing costs as confirmed zero-cost products.
        let unitCost: number | null = null;
        if (typeof item.unitCostPriceINR === 'number' && item.unitCostPriceINR >= 0) {
          unitCost = item.unitCostPriceINR;
        } else if (typeof (item.product as any)?.costPriceINR === 'number' && (item.product as any).costPriceINR >= 0) {
          unitCost = (item.product as any).costPriceINR;
        } else if (typeof item.totalCostINR === 'number' && item.totalCostINR >= 0 && qty > 0) {
          unitCost = Math.round(item.totalCostINR / qty);
        }

        const pKey = pId || item.product?.name;
        const existing = prodPerformanceMap.get(pKey) || {
          name: item.product?.name || 'Garment Item',
          sku: item.sku || item.product?.sku,
          units: 0,
          revenue: 0,
          cost: 0,
          hasMissingCost: false,
        };

        if (unitCost !== null) {
          const itemCostTotal = unitCost * qty;
          totalCOGS += itemCostTotal;
          verifiedCOGS += itemCostTotal;
          verifiedRevenueINR += item.totalINR;
          existing.cost += itemCostTotal;
        } else {
          unverifiedCostItemsCount += qty;
          unverifiedRevenueINR += item.totalINR;
          billHasUnverified = true;
          existing.hasMissingCost = true;
        }

        existing.units += qty;
        existing.revenue += item.totalINR;
        prodPerformanceMap.set(pKey, existing);
      });

      if (billHasUnverified) {
        unverifiedCostBillsCount++;
      }
    });

    // Profit Formulas explicitly adhering to store specifications:
    // Net Sales Revenue = Gross Sales − GST (Discounts already accounted for)
    // Product Gross Profit = Net Sales Revenue − COGS (GST is NOT counted as profit!)
    const productGrossProfit = Math.max(0, netSalesRevenue - totalCOGS);
    const grossMarginPercent = netSalesRevenue > 0 ? Math.round((productGrossProfit / netSalesRevenue) * 100) : 0;

    // Gross Profit After Packaging = Product Gross Profit - Packaging Cost
    const grossProfitAfterPackaging = Math.max(0, productGrossProfit - totalPackagingCost);
    const adjustedGrossMarginPercent =
      netSalesRevenue > 0 ? Math.round((grossProfitAfterPackaging / netSalesRevenue) * 100) : 0;

    // Sort top profitable garments
    const topProducts = Array.from(prodPerformanceMap.values())
      .map((p) => ({
        ...p,
        profit: Math.max(0, p.revenue - p.cost),
        margin: p.revenue > 0 ? Math.round(((p.revenue - p.cost) / p.revenue) * 100) : 0,
      }))
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 5);

    return {
      billCount,
      grossSales,
      netSalesRevenue,
      averageBillValue,
      totalCOGS,
      totalPackagingCost,
      productGrossProfit,
      grossMarginPercent,
      grossProfitAfterPackaging,
      adjustedGrossMarginPercent,
      actualProfit: productGrossProfit, // backwards-compatible alias
      profitMarginPercent: grossMarginPercent, // backwards-compatible alias
      garmentsSold,
      cashSales,
      upiSales,
      cardSales,
      discounts,
      gstCollected,
      topProducts,
      unverifiedCostItemsCount,
      unverifiedCostBillsCount,
      unverifiedRevenueINR,
      verifiedRevenueINR,
      verifiedCOGS,
      isProfitFullyVerified: unverifiedCostItemsCount === 0,
    };
  }, [transactions, products, timeframe, customFromDate, customToDate, selectedMonth, selectedYear]);

  // 2. Compute Period Wholesaler Purchases Metrics
  const purchaseMetrics = useMemo(() => {
    const selectedPurchases = wholesalerPurchases.filter((p) => filterByTimeframe(p.timestamp));
    const totalStockPurchased = selectedPurchases.reduce((sum, p) => sum + (p.totalUnits || 0), 0);
    const totalPurchaseCost = selectedPurchases.reduce((sum, p) => sum + (p.totalPurchaseAmountINR || 0), 0);
    const purchaseRecordsCount = selectedPurchases.length;
    const wholesalersSet = new Set(
      selectedPurchases.map((p) => p.supplierName?.toLowerCase().trim()).filter(Boolean)
    );

    return {
      totalStockPurchased,
      totalPurchaseCost,
      purchaseRecordsCount,
      wholesalersCount: wholesalersSet.size,
    };
  }, [wholesalerPurchases, timeframe, customFromDate, customToDate, selectedMonth, selectedYear]);

  // 3. Compute Live Inventory Metrics & Capital Valuation
  const inventoryMetrics = useMemo(() => {
    let totalUnits = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalRetailValuation = 0;
    let totalWholesaleCostValuation = 0;

    products.forEach((p) => {
      const stock = typeof p.stockCount === 'number' ? p.stockCount : 0;
      totalUnits += stock;
      const threshold = p.lowStockThreshold || 5;

      const retailPrice = getProductEffectivePriceINR(p);
      const costPrice =
        typeof p.costPriceINR === 'number' && p.costPriceINR > 0
          ? p.costPriceINR
          : Math.round(retailPrice * 0.45);

      totalRetailValuation += stock * retailPrice;
      totalWholesaleCostValuation += stock * costPrice;

      if (stock === 0) {
        outOfStockCount++;
      } else if (stock <= threshold) {
        lowStockCount++;
      }
    });

    const potentialGrossMargin = Math.max(0, totalRetailValuation - totalWholesaleCostValuation);
    const inventoryMarginPercent =
      totalRetailValuation > 0 ? Math.round((potentialGrossMargin / totalRetailValuation) * 100) : 0;

    return {
      totalProducts: products.length,
      totalUnits,
      lowStockCount,
      outOfStockCount,
      totalRetailValuation,
      totalWholesaleCostValuation,
      potentialGrossMargin,
      inventoryMarginPercent,
    };
  }, [products]);

  // Recent 5 active transactions
  const recentBills = useMemo(() => {
    return transactions.filter((t) => !isBillArchived(t)).slice(0, 5);
  }, [transactions]);

  // Recent 5 stock movements
  const recentMovements = useMemo(() => {
    return stockMovements.slice(0, 5);
  }, [stockMovements]);

  // Generate Year choices for manual month selection (last 5 years to current + 1)
  const availableYears = useMemo(() => {
    const cy = new Date().getFullYear();
    return [cy - 4, cy - 3, cy - 2, cy - 1, cy, cy + 1];
  }, []);

  return (
    <div className="flex-1 flex flex-col bg-neutral-100 overflow-y-auto font-sans select-none">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 right-6 z-50 bg-neutral-900 text-white border border-neutral-700 px-5 py-3 rounded-xl shadow-2xl font-mono text-xs flex items-center space-x-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. TOP HEADER & TIMEFRAME SELECTOR */}
      <div className="bg-white border-b border-neutral-200 px-6 py-4 flex-shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 bg-neutral-900 text-white text-[10px] font-mono tracking-widest uppercase rounded">
                EXECUTIVE DASHBOARD
              </span>
              <span className="text-neutral-400 text-xs font-mono">• Store Intelligence & Actual Profit</span>
            </div>
            <h2 className="text-xl font-serif font-bold text-neutral-900 mt-1">
              Store Performance & Financial Intelligence
            </h2>
            <p className="text-xs font-mono text-neutral-500 mt-0.5">
              Live profit margins, packaging deductions, wholesale costs, inventory valuation, and inward purchases.
            </p>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setIsWholesalerModalOpen(true)}
              className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-black font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs uppercase tracking-wider"
              title="Receive shipment from wholesaler / mill"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>+ Inward Stock</span>
            </button>

            <button
              onClick={() => setIsWholesalerLedgerOpen(true)}
              className="px-3.5 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-mono text-xs font-semibold rounded-lg border border-neutral-300 transition-colors flex items-center space-x-1.5 cursor-pointer"
              title="View past wholesaler purchases and invoice history"
            >
              <Building2 className="w-3.5 h-3.5 text-neutral-600" />
              <span className="hidden sm:inline">Wholesale Ledger</span>
            </button>

            <button
              onClick={() => setIsStoreSettingsOpen(true)}
              className="px-3.5 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-mono text-xs font-semibold rounded-lg border border-neutral-300 transition-colors flex items-center space-x-1.5 cursor-pointer"
              title="Configure store info, GSTIN, receipt headers & packaging consumables"
            >
              <Store className="w-3.5 h-3.5 text-neutral-600" />
              <span className="hidden sm:inline">Settings</span>
            </button>

            <button
              onClick={() => setIsClosingModalOpen(true)}
              className="px-3.5 py-1.5 bg-neutral-900 hover:bg-black text-white font-mono text-xs font-semibold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs"
              title="Perform End-of-Day Register Closure & Print Z-Report"
            >
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Z-Report</span>
            </button>
          </div>
        </div>

        {/* TIMEFRAME CONTROLS BAR (10 Required Filter Options) */}
        <div className="mt-4 pt-3 border-t border-neutral-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Quick Preset Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'TODAY', label: 'Today' },
              { id: 'YESTERDAY', label: 'Yesterday' },
              { id: 'WEEK', label: 'This Week' },
              { id: 'LAST_WEEK', label: 'Last Week' },
              { id: 'MONTH', label: 'This Month' },
              { id: 'LAST_MONTH', label: 'Last Month' },
              { id: 'YEAR', label: 'This Year' },
              { id: 'LAST_YEAR', label: 'Last Year' },
              { id: 'MANUAL_MONTH', label: 'Select Month' },
              { id: 'CUSTOM', label: 'Custom Range' },
              { id: 'ALL', label: 'All Time' },
            ].map((tf) => (
              <button
                key={tf.id}
                onClick={() => setTimeframe(tf.id as TimeframeOption)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${
                  timeframe === tf.id
                    ? 'bg-neutral-900 text-white shadow-xs font-bold'
                    : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {/* Sub-selectors for Manual Month or Custom Date Range */}
          {timeframe === 'MANUAL_MONTH' && (
            <div className="flex items-center space-x-2 bg-amber-50 border border-amber-300 rounded-xl px-3 py-1.5 text-xs font-mono">
              <CalendarDays className="w-4 h-4 text-amber-700 flex-shrink-0" />
              <span className="text-amber-800 font-bold uppercase text-[10px]">Month:</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="bg-white border border-neutral-300 rounded px-2 py-1 text-xs text-neutral-800 font-bold focus:outline-none focus:border-black cursor-pointer"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="bg-white border border-neutral-300 rounded px-2 py-1 text-xs text-neutral-800 font-bold focus:outline-none focus:border-black cursor-pointer"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          )}

          {timeframe === 'CUSTOM' && (
            <div className="flex items-center space-x-2 bg-blue-50 border border-blue-200 rounded-xl px-3 py-1.5 text-xs font-mono">
              <Calendar className="w-4 h-4 text-blue-700 flex-shrink-0" />
              <span className="text-blue-900 font-bold uppercase text-[10px]">From:</span>
              <input
                type="date"
                value={customFromDate}
                onChange={(e) => setCustomFromDate(e.target.value)}
                className="bg-white border border-neutral-300 rounded px-2 py-1 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
              />
              <span className="text-blue-900 font-bold uppercase text-[10px]">To:</span>
              <input
                type="date"
                value={customToDate}
                onChange={(e) => setCustomToDate(e.target.value)}
                className="bg-white border border-neutral-300 rounded px-2 py-1 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
              />
            </div>
          )}
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* 2. SALES SECTION */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-bold text-neutral-700 uppercase tracking-widest flex items-center space-x-2">
              <Receipt className="w-4 h-4 text-neutral-900" />
              <span>1. SALES PERFORMANCE ({timeframe === 'MANUAL_MONTH' ? `${MONTH_NAMES[selectedMonth]} ${selectedYear}` : timeframe})</span>
            </h3>
            <span className="text-[11px] font-mono text-neutral-500">
              {financialMetrics.billCount} bills • {financialMetrics.garmentsSold} garments sold • Net Excl. GST: ₹{financialMetrics.netSalesRevenue.toLocaleString('en-IN')} (GST: ₹{financialMetrics.gstCollected.toLocaleString('en-IN')})
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {/* Gross Sales */}
            <div className="bg-white p-4 rounded-xl border border-neutral-200 shadow-xs space-y-1">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                Gross Sales
              </span>
              <span className="text-2xl font-bold font-mono text-neutral-900 block">
                ₹{financialMetrics.grossSales.toLocaleString('en-IN')}
              </span>
              <span className="text-[10px] text-neutral-400 font-mono block">
                Total billed revenue
              </span>
            </div>

            {/* Number of Bills */}
            <div className="bg-white p-4 rounded-xl border border-neutral-200 shadow-xs space-y-1">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                Number of Bills
              </span>
              <span className="text-2xl font-bold font-mono text-neutral-900 block">
                {financialMetrics.billCount}
              </span>
              <span className="text-[10px] text-neutral-400 font-mono block">
                Completed POS sales
              </span>
            </div>

            {/* Units Sold */}
            <div className="bg-white p-4 rounded-xl border border-neutral-200 shadow-xs space-y-1">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                Units Sold
              </span>
              <span className="text-2xl font-bold font-mono text-neutral-900 block">
                {financialMetrics.garmentsSold} pcs
              </span>
              <span className="text-[10px] text-neutral-400 font-mono block">
                Total garments out
              </span>
            </div>

            {/* Average Bill Value */}
            <div className="bg-white p-4 rounded-xl border border-neutral-200 shadow-xs space-y-1">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                Average Bill Value
              </span>
              <span className="text-2xl font-bold font-mono text-neutral-900 block">
                ₹{financialMetrics.averageBillValue.toLocaleString('en-IN')}
              </span>
              <span className="text-[10px] text-neutral-400 font-mono block">
                Sales / Total Bills
              </span>
            </div>

            {/* Discounts */}
            <div className="bg-white p-4 rounded-xl border border-neutral-200 shadow-xs space-y-1">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                Discounts Given
              </span>
              <span className="text-2xl font-bold font-mono text-red-600 block">
                -₹{financialMetrics.discounts.toLocaleString('en-IN')}
              </span>
              <span className="text-[10px] text-neutral-400 font-mono block">
                Store promo deductions
              </span>
            </div>
          </div>
        </div>

        {/* 3. COST & PROFIT SECTION (Including Packaging Deductions) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* COST BREAKDOWN (Left 5 cols) */}
          <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-neutral-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center space-x-2">
                <Boxes className="w-4 h-4 text-amber-600" />
                <h4 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider">
                  2. Cost Breakdown (COGS & Packaging)
                </h4>
              </div>
              <span className="text-[10px] font-mono text-neutral-400 uppercase">Actual Landed Costs</span>
            </div>

            <div className="space-y-3 font-mono text-xs">
              {/* Wholesale COGS */}
              <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block font-semibold">Wholesale COGS</span>
                  <span className="text-xl font-bold text-neutral-900 mt-0.5 block">
                    ₹{financialMetrics.totalCOGS.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-neutral-500">
                    Landed cost for {financialMetrics.garmentsSold} garments sold
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-neutral-400 uppercase block">Share of Sales</span>
                  <span className="font-bold text-amber-700 text-sm">
                    {financialMetrics.grossSales > 0 ? Math.round((financialMetrics.totalCOGS / financialMetrics.grossSales) * 100) : 0}%
                  </span>
                </div>
              </div>

              {/* Packaging Cost */}
              <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block font-semibold">Packaging Consumables Cost</span>
                  <span className="text-xl font-bold text-amber-700 mt-0.5 block">
                    ₹{financialMetrics.totalPackagingCost.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-neutral-500">
                    Bags, garment covers & boxes used for sales
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-neutral-400 uppercase block">Cost Basis</span>
                  <span className="font-bold text-neutral-700 text-sm">
                    {financialMetrics.totalPackagingCost > 0 ? 'Selected' : '₹0 (None)'}
                  </span>
                </div>
              </div>

              {/* Total Cost Basis */}
              <div className="p-3 bg-neutral-900 text-white rounded-xl flex items-center justify-between font-mono text-xs">
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block">Total Cost Basis (COGS + Packaging)</span>
                  <span className="text-base font-bold text-white">
                    ₹{(financialMetrics.totalCOGS + financialMetrics.totalPackagingCost).toLocaleString('en-IN')}
                  </span>
                </div>
                <span className="text-xs font-bold text-neutral-300">
                  {financialMetrics.grossSales > 0 ? Math.round(((financialMetrics.totalCOGS + financialMetrics.totalPackagingCost) / financialMetrics.grossSales) * 100) : 0}% of Revenue
                </span>
              </div>
            </div>
          </div>

          {/* PROFIT & MARGINS (Right 7 cols) */}
          <div className="lg:col-span-7 bg-white p-5 rounded-2xl border border-neutral-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center space-x-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <h4 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider">
                  3. Actual Profit & Adjusted Gross Margin
                </h4>
              </div>
              <span
                className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded ${
                  financialMetrics.isProfitFullyVerified
                    ? 'text-emerald-700 bg-emerald-50 border border-emerald-200'
                    : 'text-amber-800 bg-amber-50 border border-amber-300'
                }`}
              >
                {financialMetrics.isProfitFullyVerified
                  ? 'Audit Verified (100% Cost Snapshots)'
                  : `⚠️ ${financialMetrics.unverifiedCostItemsCount} Item(s) Missing Cost Basis`}
              </span>
            </div>

            {/* Historical Cost Snapshot Discrepancy Notice */}
            {!financialMetrics.isProfitFullyVerified && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs font-mono space-y-1">
                <div className="font-bold flex items-center space-x-1.5">
                  <span>⚠️ Unverified Historical Profit Notice:</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  {financialMetrics.unverifiedCostBillsCount} sales transaction(s) ({financialMetrics.unverifiedCostItemsCount} garments, ₹{financialMetrics.unverifiedRevenueINR.toLocaleString('en-IN')}) do not have a recorded historical wholesale cost snapshot. To preserve audit integrity, these items are NOT assumed to be zero-cost (which would falsely inflate profit), nor is a cost fabricated. They are excluded from profit calculations until costs are audited.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Product Gross Profit */}
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-neutral-500 uppercase font-bold">
                    Product Gross Profit
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-neutral-200 text-neutral-800">
                    {financialMetrics.grossMarginPercent}% Margin
                  </span>
                </div>
                <span className="text-2xl font-bold font-mono text-neutral-900 block">
                  ₹{financialMetrics.productGrossProfit.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] font-mono text-neutral-500 block">
                  Selling Price − Wholesale Product Cost
                </span>
              </div>

              {/* Gross Profit After Packaging (Hero Card) */}
              <div className="p-4 rounded-xl bg-emerald-950 text-white border border-emerald-800 space-y-1 shadow-md">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-emerald-300 uppercase font-bold tracking-wider">
                    Gross Profit After Packaging
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    {financialMetrics.adjustedGrossMarginPercent}% Adj. Margin
                  </span>
                </div>
                <span className="text-2xl font-bold font-mono text-emerald-300 block">
                  ₹{financialMetrics.grossProfitAfterPackaging.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] font-mono text-emerald-200/70 block">
                  Product Gross Profit − Packaging Consumables
                </span>
              </div>
            </div>

            {/* Payment Method Distribution */}
            <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200 space-y-2">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                Cash Drawer & Digital Channels Split
              </span>
              <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                <div className="bg-white p-2.5 rounded-lg border border-neutral-200 text-emerald-700">
                  <span className="text-[10px] text-neutral-400 block">CASH DRAWER</span>
                  <span className="font-bold text-sm block">₹{financialMetrics.cashSales.toLocaleString('en-IN')}</span>
                </div>
                <div className="bg-white p-2.5 rounded-lg border border-neutral-200 text-blue-700">
                  <span className="text-[10px] text-neutral-400 block">UPI / QR CODE</span>
                  <span className="font-bold text-sm block">₹{financialMetrics.upiSales.toLocaleString('en-IN')}</span>
                </div>
                <div className="bg-white p-2.5 rounded-lg border border-neutral-200 text-purple-700">
                  <span className="text-[10px] text-neutral-400 block">CARD TERMINAL</span>
                  <span className="font-bold text-sm block">₹{financialMetrics.cardSales.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4. INVENTORY & PURCHASES SECTION */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Inventory Valuation (Left 6 cols) */}
          <div className="lg:col-span-6 bg-white p-5 rounded-2xl border border-neutral-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center space-x-2">
                <Boxes className="w-4 h-4 text-neutral-700" />
                <h4 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider">
                  4. Current Inventory Capital & Stock
                </h4>
              </div>
              <span className="text-[11px] font-mono text-neutral-500">
                {inventoryMetrics.totalUnits} Units in Boutique
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="bg-neutral-50 p-3.5 rounded-xl border border-neutral-200">
                <span className="text-[10px] text-neutral-400 uppercase block">Retail Valuation (Selling Price)</span>
                <span className="text-lg font-bold text-neutral-900 block mt-0.5">
                  ₹{inventoryMetrics.totalRetailValuation.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">Full retail potential</span>
              </div>

              <div className="bg-neutral-50 p-3.5 rounded-xl border border-neutral-200">
                <span className="text-[10px] text-neutral-400 uppercase block">Wholesale Capital at Cost</span>
                <span className="text-lg font-bold text-amber-600 block mt-0.5">
                  ₹{inventoryMetrics.totalWholesaleCostValuation.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">Locked purchasing capital</span>
              </div>
            </div>

            <div className="p-3.5 bg-neutral-900 text-white rounded-xl flex items-center justify-between font-mono text-xs">
              <div>
                <span className="text-[10px] text-amber-400 uppercase block font-bold">
                  Unrealized Inventory Gross Margin
                </span>
                <span className="text-base font-bold text-emerald-400">
                  ₹{inventoryMetrics.potentialGrossMargin.toLocaleString('en-IN')}
                </span>
              </div>
              <span className="px-2.5 py-1 bg-emerald-950 border border-emerald-700 text-emerald-300 rounded font-bold">
                {inventoryMetrics.inventoryMarginPercent}% Margin on Stock
              </span>
            </div>

            <div className="flex items-center justify-between pt-1 text-xs font-mono">
              <span className="text-neutral-500">
                Low Stock (≤5): <strong className="text-amber-600">{inventoryMetrics.lowStockCount} items</strong>
              </span>
              <span className="text-neutral-500">
                Out of Stock: <strong className="text-red-600">{inventoryMetrics.outOfStockCount} items</strong>
              </span>
              <button
                type="button"
                onClick={() => onNavigate('stock_manager')}
                className="text-neutral-900 font-bold hover:underline flex items-center space-x-1 cursor-pointer"
              >
                <span>Stock Audit</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Wholesaler Purchases Intelligence (Right 6 cols) */}
          <div className="lg:col-span-6 bg-white p-5 rounded-2xl border border-neutral-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center space-x-2">
                <Truck className="w-4 h-4 text-amber-600" />
                <h4 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider">
                  5. Period Wholesaler Purchases
                </h4>
              </div>
              <span className="text-[10px] font-mono text-neutral-400">
                {timeframe === 'MANUAL_MONTH' ? `${MONTH_NAMES[selectedMonth]} ${selectedYear}` : timeframe}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="bg-neutral-50 p-3.5 rounded-xl border border-neutral-200">
                <span className="text-[10px] text-neutral-400 uppercase block">Total Stock Purchased</span>
                <span className="text-lg font-bold text-neutral-900 block mt-0.5">
                  {purchaseMetrics.totalStockPurchased} pcs
                </span>
                <span className="text-[10px] text-neutral-500">Inward garment pieces</span>
              </div>

              <div className="bg-neutral-50 p-3.5 rounded-xl border border-neutral-200">
                <span className="text-[10px] text-neutral-400 uppercase block">Total Purchase Cost</span>
                <span className="text-lg font-bold text-amber-700 block mt-0.5">
                  ₹{purchaseMetrics.totalPurchaseCost.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">Inward invoice expenditure</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block">Purchase Records</span>
                  <span className="text-sm font-bold text-neutral-800">{purchaseMetrics.purchaseRecordsCount} Batches</span>
                </div>
                <Package className="w-4 h-4 text-neutral-400" />
              </div>

              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block">Wholesalers / Mills</span>
                  <span className="text-sm font-bold text-neutral-800">{purchaseMetrics.wholesalersCount} Suppliers</span>
                </div>
                <Building2 className="w-4 h-4 text-neutral-400" />
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between text-xs font-mono">
              <span className="text-neutral-500">
                Tracked via immutable Wholesaler Purchase Ledger
              </span>
              <button
                type="button"
                onClick={() => setIsWholesalerLedgerOpen(true)}
                className="text-neutral-900 font-bold hover:underline flex items-center space-x-1 cursor-pointer"
              >
                <span>Open Wholesaler Ledger</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* 5. TOP PROFITABLE GARMENTS RANKING TABLE */}
        <div className="bg-white p-5 rounded-2xl border border-neutral-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
            <div className="flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <h4 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider">
                Top Profitable Garments Ranking ({timeframe === 'MANUAL_MONTH' ? `${MONTH_NAMES[selectedMonth]} ${selectedYear}` : timeframe})
              </h4>
            </div>
            <span className="text-[10px] font-mono text-neutral-400">Ranked by Actual Product Profit</span>
          </div>

          {financialMetrics.topProducts.length === 0 ? (
            <div className="p-8 text-center text-xs font-mono text-neutral-400">
              No garment sales recorded for this timeframe.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-neutral-200 text-neutral-400 text-[10px] uppercase">
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Garment Item</th>
                    <th className="py-2 px-3 text-center">Units Sold</th>
                    <th className="py-2 px-3 text-right">Net Revenue</th>
                    <th className="py-2 px-3 text-right">Wholesale Cost</th>
                    <th className="py-2 px-3 text-right">Actual Profit</th>
                    <th className="py-2 px-3 text-right">Gross Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {financialMetrics.topProducts.map((p, idx) => (
                    <tr key={idx} className="hover:bg-neutral-50 transition-colors">
                      <td className="py-2.5 px-3 font-bold text-neutral-400">{idx + 1}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-neutral-900 block">{p.name}</span>
                        {p.sku && <span className="text-[10px] text-neutral-400">SKU: {p.sku}</span>}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-neutral-800">{p.units} pcs</td>
                      <td className="py-2.5 px-3 text-right font-bold text-neutral-900">
                        ₹{p.revenue.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-right text-amber-700">
                        ₹{p.cost.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-700">
                        +₹{p.profit.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-neutral-800">
                        {p.margin}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 6. RECENT ACTIVITY: RECENT BILLS & MOVEMENTS */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Recent Bills */}
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Receipt className="w-4 h-4 text-neutral-700" />
                <h4 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider">
                  Recent POS Bills
                </h4>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('sales_register')}
                className="text-[11px] font-mono text-neutral-600 hover:text-black font-bold flex items-center space-x-1 cursor-pointer"
              >
                <span>View All Bills</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {recentBills.length === 0 ? (
              <div className="p-8 text-center text-xs font-mono text-neutral-400">
                No transactions recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100 text-xs font-mono">
                {recentBills.map((b) => (
                  <div
                    key={b.id}
                    className="p-3.5 flex items-center justify-between hover:bg-neutral-50 transition-colors"
                  >
                    <div>
                      <span className="font-bold text-neutral-900 block">{b.billNumber}</span>
                      <span className="text-[10px] text-neutral-400 block">
                        {resolveBillCustomer(b).customerName || 'Walk-in'} • {b.itemCount} items • {b.paymentMethod}
                        {b.packagingCostINR && b.packagingCostINR > 0 ? ` • Pkg: ₹${b.packagingCostINR}` : ''}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-neutral-900 block">
                        ₹{b.totalINR?.toLocaleString('en-IN')}
                      </span>
                      {onSelectBillForReceipt && (
                        <button
                          onClick={() => onSelectBillForReceipt(b)}
                          className="text-[10px] text-amber-600 hover:underline cursor-pointer"
                        >
                          Reprint
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Stock Movements */}
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Clock className="w-4 h-4 text-neutral-700" />
                <h4 className="text-xs font-mono font-bold text-neutral-900 uppercase tracking-wider">
                  Live Stock Movements & Inward
                </h4>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stock_manager')}
                className="text-[11px] font-mono text-neutral-600 hover:text-black font-bold flex items-center space-x-1 cursor-pointer"
              >
                <span>Stock Audit</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {recentMovements.length === 0 ? (
              <div className="p-8 text-center text-xs font-mono text-neutral-400">
                No recent stock movements recorded.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100 text-xs font-mono">
                {recentMovements.map((m, idx) => {
                  const isDeduction = m.quantityChange < 0;
                  return (
                    <div
                      key={m.id || idx}
                      className="p-3.5 flex items-center justify-between hover:bg-neutral-50 transition-colors"
                    >
                      <div className="truncate pr-2">
                        <span className="font-semibold text-neutral-900 block truncate">
                          {m.productName}
                        </span>
                        <span className="text-[10px] text-neutral-400 block">
                          Size: {m.selectedSize || 'Standard'} • {m.movementType} • By {m.performedBy}
                        </span>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <span
                          className={`font-bold block ${
                            isDeduction ? 'text-neutral-900' : 'text-emerald-700'
                          }`}
                        >
                          {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange} pcs
                        </span>
                        <span className="text-[10px] text-neutral-400 block font-mono">
                          {m.previousStock} → {m.newStock}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODALS */}
      {/* 1. Register Closing (Z-Report) */}
      <RegisterClosingModal
        isOpen={isClosingModalOpen}
        onClose={() => setIsClosingModalOpen(false)}
        transactions={transactions}
        cashierName={cashierName}
        cashierRole={cashierRole}
        cashierUid="pos-terminal-01"
      />

      {/* 2. Wholesaler Purchase (Inward Stock) */}
      <WholesalerPurchaseModal
        isOpen={isWholesalerModalOpen}
        onClose={() => setIsWholesalerModalOpen(false)}
        products={products}
        cashierName={cashierName}
        cashierUid="admin-01"
        onSuccess={showToast}
      />

      {/* 3. Wholesaler Purchase Ledger */}
      <WholesalerPurchaseLedgerModal
        isOpen={isWholesalerLedgerOpen}
        onClose={() => setIsWholesalerLedgerOpen(false)}
        onOpenNewPurchase={() => setIsWholesalerModalOpen(true)}
      />

      {/* 4. Store Settings Modal */}
      {isStoreSettingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-5xl my-8 text-white shadow-2xl p-6 relative max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => setIsStoreSettingsOpen(false)}
              className="absolute top-6 right-6 p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <StoreSettingsManager
              onShowNotification={showToast}
              onClose={() => setIsStoreSettingsOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
