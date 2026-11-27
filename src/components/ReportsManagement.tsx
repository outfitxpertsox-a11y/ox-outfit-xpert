import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Download,
  CreditCard,
  Banknote,
  QrCode,
  ShieldCheck,
  Store,
  Globe,
  BarChart3,
  AlertCircle,
  Trash2,
  X,
  Loader2,
  RotateCcw,
  Receipt,
  ShoppingBag,
} from 'lucide-react';
import { OrderDetails, Product, CurrencyConfig, POSTransaction } from '../types';
import {
  subscribeToPOSTransactions,
  isBillArchived,
  resolveBillCustomer,
} from '../services/posService';
import {
  subscribeToReportsReset,
  clearReportsDataInFirestore,
  restoreReportsDataInFirestore,
  ReportsResetConfig,
} from '../services/firestoreService';

interface ReportsManagementProps {
  orders: OrderDetails[];
  products: Product[];
  currency: CurrencyConfig;
  onShowNotification: (msg: string) => void;
}

type DatePreset = 'TODAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'LAST_MONTH' | 'CUSTOM' | 'ALL_TIME';
type SectionFocus = 'BOTH' | 'ONLINE' | 'POS';

interface GroundedSaleItem {
  id: string;
  name: string;
  quantity: number;
  unitRetailINR: number;
  totalRetailINR: number;
  unitCostINR: number;
  totalCostINR: number;
  hasTrackedCost: boolean;
  category?: string;
}

interface GroundedSaleRecord {
  id: string;
  referenceId: string;
  customerLabel: string;
  date: Date;
  dateKey: string; // Local YYYY-MM-DD
  monthKey: string; // Local YYYY-MM
  channel: 'POS' | 'ONLINE';
  paymentMethod: string;
  paymentRaw: string;
  grossSalesINR: number;
  discountINR: number;
  shippingINR: number;
  netSalesINR: number;
  cogsINR: number;
  packagingCostINR: number;
  grossProfitINR: number;
  items: GroundedSaleItem[];
  totalUnits: number;
  unitsWithCost: number;
  status: string;
}

interface ChannelSummary {
  ordersCount: number;
  totalUnits: number;
  grossSalesINR: number;
  discountINR: number;
  shippingINR: number;
  netSalesINR: number;
  cogsINR: number;
  packagingCostINR: number;
  grossProfitINR: number;
  netProfitAfterPackagingINR: number;
  grossMarginPct: number;
  cogsCoveragePct: number;
  cashSalesINR: number;
  cashCount: number;
  upiSalesINR: number;
  upiCount: number;
  cardSalesINR: number;
  cardCount: number;
  onlineGatewaySalesINR: number;
  onlineGatewayCount: number;
  codSalesINR: number;
  codCount: number;
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const ReportsManagement: React.FC<ReportsManagementProps> = ({
  orders,
  products,
  currency,
  onShowNotification,
}) => {
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [datePreset, setDatePreset] = useState<DatePreset>('THIS_MONTH');
  const [customFromDate, setCustomFromDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toLocalDateKey(d);
  });
  const [customToDate, setCustomToDate] = useState<string>(todayKey);
  const [sectionFocus, setSectionFocus] = useState<SectionFocus>('BOTH');

  const [posTransactions, setPosTransactions] = useState<POSTransaction[]>([]);
  const [reportsResetConfig, setReportsResetConfig] = useState<ReportsResetConfig>({ clearedAt: null });
  const [isClearReportsModalOpen, setIsClearReportsModalOpen] = useState(false);
  const [isClearingReports, setIsClearingReports] = useState(false);
  const [isRestoringReports, setIsRestoringReports] = useState(false);

  // Subscribe to live POS Transactions
  useEffect(() => {
    const unsub = subscribeToPOSTransactions((txns) => {
      if (txns) {
        setPosTransactions(txns);
      }
    }, 500);
    return () => unsub();
  }, []);

  // Subscribe to live Reports Reset configuration
  useEffect(() => {
    const unsub = subscribeToReportsReset((config) => {
      setReportsResetConfig(config);
    });
    return () => unsub();
  }, []);

  const handleConfirmClearReports = async () => {
    setIsClearingReports(true);
    try {
      const ok = await clearReportsDataInFirestore();
      if (ok) {
        setIsClearReportsModalOpen(false);
        onShowNotification('All sales and revenue reports cleared successfully. Products, customer orders, and categories are 100% preserved.');
      } else {
        onShowNotification('Failed to clear reports in database. Please check your network connection.');
      }
    } catch (err) {
      console.error('Clear reports error:', err);
      onShowNotification('An error occurred while clearing reports.');
    } finally {
      setIsClearingReports(false);
    }
  };

  const handleRestoreReports = async () => {
    setIsRestoringReports(true);
    try {
      const ok = await restoreReportsDataInFirestore();
      if (ok) {
        onShowNotification('Historical sales and revenue data restored.');
      } else {
        onShowNotification('Failed to restore historical report visibility.');
      }
    } catch {
      onShowNotification('Could not restore historical reports.');
    } finally {
      setIsRestoringReports(false);
    }
  };

  // Fast Product Cost & Retail Lookup Map
  const productLookupMap = useMemo(() => {
    const map = new Map<string, { costINR: number; retailINR: number; name: string; category: string }>();
    products.forEach((p) => {
      const cost = typeof p.costPriceINR === 'number' && p.costPriceINR > 0 ? p.costPriceINR : 0;
      const retail =
        typeof p.retailPriceINR === 'number' && p.retailPriceINR > 0
          ? p.retailPriceINR
          : Number(p.priceUSD) || 0;
      const info = { costINR: cost, retailINR: retail, name: p.name, category: p.category || 'General' };
      if (p.id) map.set(p.id, info);
      if (p.name) map.set(p.name.trim().toLowerCase(), info);
      if (p.sku) map.set(p.sku.trim().toUpperCase(), info);
    });
    return map;
  }, [products]);

  const parseOrderDate = (order: OrderDetails): Date => {
    try {
      if (order.createdAt && typeof (order.createdAt as any).toDate === 'function') {
        const d = (order.createdAt as any).toDate();
        if (!isNaN(d.getTime())) return d;
      }
      if (order.createdAt?.seconds) {
        return new Date(order.createdAt.seconds * 1000);
      }
      if (typeof order.createdAt === 'string' && order.createdAt.trim()) {
        const d = new Date(order.createdAt);
        if (!isNaN(d.getTime())) return d;
      }
      if (order.date) {
        const d = new Date(order.date);
        if (!isNaN(d.getTime())) return d;
      }
    } catch {
      // Fallback below
    }
    return new Date();
  };

  const getOrderTotalINR = (order: OrderDetails): number => {
    if (order.currency === 'USD') {
      return (Number(order.total) || 0) * currency.rate;
    }
    return Number(order.total) || 0;
  };

  // Date filter range bounds (local calendar dates)
  const dateRangeBounds = useMemo(() => {
    const now = new Date();
    const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
    const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

    if (datePreset === 'TODAY') {
      return { from: startOfDay(now), to: endOfDay(now), label: `Today (${now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})` };
    }
    if (datePreset === 'LAST_7_DAYS') {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      return { from: startOfDay(s), to: endOfDay(now), label: 'Last 7 Days' };
    }
    if (datePreset === 'THIS_MONTH') {
      const s = new Date(now.getFullYear(), now.getMonth(), 1);
      return {
        from: startOfDay(s),
        to: endOfDay(now),
        label: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      };
    }
    if (datePreset === 'LAST_MONTH') {
      const y = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
      const m = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
      const s = new Date(y, m, 1);
      const e = new Date(y, m + 1, 0);
      return {
        from: startOfDay(s),
        to: endOfDay(e),
        label: s.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      };
    }
    if (datePreset === 'CUSTOM') {
      const from = customFromDate ? new Date(`${customFromDate}T00:00:00`) : null;
      const to = customToDate ? new Date(`${customToDate}T23:59:59.999`) : null;
      const label =
        customFromDate && customToDate
          ? `${customFromDate} to ${customToDate}`
          : customFromDate
          ? `From ${customFromDate}`
          : 'Custom Range';
      return { from, to, label };
    }
    return { from: null, to: null, label: 'All Time' };
  }, [datePreset, customFromDate, customToDate]);

  const matchesDateFilter = (d: Date): boolean => {
    if (reportsResetConfig.clearedAt && d.getTime() <= reportsResetConfig.clearedAt) {
      return false;
    }
    if (dateRangeBounds.from && d < dateRangeBounds.from) return false;
    if (dateRangeBounds.to && d > dateRangeBounds.to) return false;
    return true;
  };

  // 1. Build grounded Store POS records (excluding archived/voided/refunded bills)
  const posSalesRecords = useMemo<GroundedSaleRecord[]>(() => {
    const records: GroundedSaleRecord[] = [];
    posTransactions.forEach((txn) => {
      if (txn.status === 'VOIDED' || txn.status === 'REFUNDED' || isBillArchived(txn)) return;
      const date = txn.timestamp ? new Date(txn.timestamp) : new Date();
      if (isNaN(date.getTime()) || !matchesDateFilter(date)) return;

      const dateKey = toLocalDateKey(date);
      const monthKey = dateKey.slice(0, 7);
      const resolvedCust = resolveBillCustomer(txn);

      let calcGrossINR = 0;
      let calcCogsINR = 0;
      let totalUnits = 0;
      let unitsWithCost = 0;
      const saleItems: GroundedSaleItem[] = [];

      (txn.items || []).forEach((item) => {
        const qty = Number(item.quantity) || 1;
        totalUnits += qty;

        const unitRetail = item.unitPriceINR || (item.totalINR ? item.totalINR / qty : 0);
        const itemRetail = item.totalINR || unitRetail * qty;
        calcGrossINR += itemRetail;

        let unitCost = 0;
        let hasCost = false;
        if (typeof item.unitCostPriceINR === 'number' && item.unitCostPriceINR > 0) {
          unitCost = item.unitCostPriceINR;
          hasCost = true;
        } else {
          const match =
            productLookupMap.get(item.product?.id || '') ||
            productLookupMap.get((item.product?.name || '').trim().toLowerCase()) ||
            productLookupMap.get((item.sku || '').trim().toUpperCase());
          if (match && match.costINR > 0) {
            unitCost = match.costINR;
            hasCost = true;
          }
        }
        if (hasCost) unitsWithCost += qty;

        const itemCost = hasCost ? unitCost * qty : 0;
        calcCogsINR += itemCost;

        saleItems.push({
          id: item.product?.id || 'pos_item',
          name: item.product?.name || 'Garment Piece',
          quantity: qty,
          unitRetailINR: Math.round(unitRetail),
          totalRetailINR: Math.round(itemRetail),
          unitCostINR: unitCost,
          totalCostINR: Math.round(itemCost),
          hasTrackedCost: hasCost,
          category: item.product?.category,
        });
      });

      const discount = Math.max(0, Number(txn.discountINR) || 0);
      const netSales =
        typeof txn.totalINR === 'number' ? txn.totalINR : Math.max(0, calcGrossINR - discount);
      const grossSales = txn.subtotalINR
        ? Math.max(txn.subtotalINR, netSales + discount)
        : calcGrossINR || netSales + discount;
      const finalCogs =
        typeof txn.totalCostINR === 'number' && txn.totalCostINR > 0 ? txn.totalCostINR : calcCogsINR;
      const grossProfit = netSales - finalCogs;

      records.push({
        id: txn.id || txn.billNumber,
        referenceId: txn.billNumber || txn.id,
        customerLabel: resolvedCust.customerName || 'Walk-in Customer',
        date,
        dateKey,
        monthKey,
        channel: 'POS',
        paymentMethod: (txn.paymentMethod || 'CASH').toUpperCase(),
        paymentRaw: (txn.paymentMethod || 'CASH').toUpperCase(),
        grossSalesINR: Math.round(grossSales),
        discountINR: Math.round(discount),
        shippingINR: 0,
        netSalesINR: Math.round(netSales),
        cogsINR: Math.round(finalCogs),
        packagingCostINR: Math.round(txn.packagingCostINR || 0),
        grossProfitINR: Math.round(grossProfit),
        items: saleItems,
        totalUnits,
        unitsWithCost,
        status: txn.status || 'COMPLETED',
      });
    });

    records.sort((a, b) => b.date.getTime() - a.date.getTime());
    return records;
  }, [posTransactions, productLookupMap, reportsResetConfig.clearedAt, dateRangeBounds]);

  // 2. Build grounded Online Store records (all non-cancelled website orders)
  const onlineSalesRecords = useMemo<GroundedSaleRecord[]>(() => {
    const records: GroundedSaleRecord[] = [];
    orders.forEach((ord) => {
      const normalizedStatus = String(ord.status || 'RECEIVED').toUpperCase();
      if (normalizedStatus === 'CANCELLED') return;

      const date = parseOrderDate(ord);
      if (isNaN(date.getTime()) || !matchesDateFilter(date)) return;

      const dateKey = toLocalDateKey(date);
      const monthKey = dateKey.slice(0, 7);

      let calcGrossINR = 0;
      let calcCogsINR = 0;
      let totalUnits = 0;
      let unitsWithCost = 0;
      const saleItems: GroundedSaleItem[] = [];

      (ord.items || []).forEach((item) => {
        const qty = Number(item.quantity) || 1;
        totalUnits += qty;

        const prod = item.product;
        const rawUnitPrice =
          typeof prod?.retailPriceINR === 'number' && prod.retailPriceINR > 0
            ? prod.retailPriceINR
            : typeof prod?.priceUSD === 'number' && prod.priceUSD > 0
            ? (ord.currency === 'USD' ? prod.priceUSD * currency.rate : prod.priceUSD)
            : productLookupMap.get(prod?.id || '')?.retailINR || 0;

        const itemRetail = rawUnitPrice * qty;
        calcGrossINR += itemRetail;

        let unitCost = 0;
        let hasCost = false;
        const match =
          productLookupMap.get(prod?.id || '') ||
          productLookupMap.get((prod?.name || '').trim().toLowerCase()) ||
          productLookupMap.get((prod?.sku || '').trim().toUpperCase());
        if (match && match.costINR > 0) {
          unitCost = match.costINR;
          hasCost = true;
          unitsWithCost += qty;
        } else if (typeof (prod as any)?.costPriceINR === 'number' && (prod as any).costPriceINR > 0) {
          unitCost = (prod as any).costPriceINR;
          hasCost = true;
          unitsWithCost += qty;
        }

        const itemCost = hasCost ? unitCost * qty : 0;
        calcCogsINR += itemCost;

        saleItems.push({
          id: prod?.id || 'online_item',
          name: prod?.name || 'Garment Piece',
          quantity: qty,
          unitRetailINR: Math.round(rawUnitPrice),
          totalRetailINR: Math.round(itemRetail),
          unitCostINR: unitCost,
          totalCostINR: Math.round(itemCost),
          hasTrackedCost: hasCost,
          category: prod?.category,
        });
      });

      const netSales = getOrderTotalINR(ord);
      const discount = Math.max(0, (Number(ord.discountINR) || 0) + (Number(ord.comboDiscountINR) || 0));
      const shipping = Math.max(0, Number(ord.shipping) || 0);
      const grossSales = Math.max(netSales + discount - shipping, calcGrossINR, netSales + discount);
      const grossProfit = Math.max(0, netSales - shipping) - calcCogsINR;

      const rawMethod = String(ord.paymentMethod || 'RAZORPAY').toUpperCase();
      let paymentMode = 'ONLINE';
      if (rawMethod.includes('COD') || rawMethod.includes('CASH ON DELIVERY')) paymentMode = 'COD';
      else if (rawMethod.includes('UPI') || rawMethod.includes('QR')) paymentMode = 'UPI';
      else if (rawMethod.includes('CARD')) paymentMode = 'CARD';
      else paymentMode = 'ONLINE';

      records.push({
        id: ord.orderId,
        referenceId: ord.orderId,
        customerLabel: ord.customerName || 'Online Client',
        date,
        dateKey,
        monthKey,
        channel: 'ONLINE',
        paymentMethod: paymentMode,
        paymentRaw: ord.paymentMethod || 'Razorpay',
        grossSalesINR: Math.round(grossSales),
        discountINR: Math.round(discount),
        shippingINR: Math.round(shipping),
        netSalesINR: Math.round(netSales),
        cogsINR: Math.round(calcCogsINR),
        packagingCostINR: 0,
        grossProfitINR: Math.round(grossProfit),
        items: saleItems,
        totalUnits,
        unitsWithCost,
        status: normalizedStatus,
      });
    });

    records.sort((a, b) => b.date.getTime() - a.date.getTime());
    return records;
  }, [orders, currency.rate, productLookupMap, reportsResetConfig.clearedAt, dateRangeBounds]);

  // Summarize any channel slice cleanly
  const summarizeChannel = (records: GroundedSaleRecord[]): ChannelSummary => {
    let gross = 0;
    let discount = 0;
    let shipping = 0;
    let net = 0;
    let cogs = 0;
    let packaging = 0;
    let units = 0;
    let trackedUnits = 0;

    let cashSales = 0;
    let cashCnt = 0;
    let upiSales = 0;
    let upiCnt = 0;
    let cardSales = 0;
    let cardCnt = 0;
    let onlineSales = 0;
    let onlineCnt = 0;
    let codSales = 0;
    let codCnt = 0;

    records.forEach((r) => {
      gross += r.grossSalesINR;
      discount += r.discountINR;
      shipping += r.shippingINR;
      net += r.netSalesINR;
      cogs += r.cogsINR;
      packaging += r.packagingCostINR;
      units += r.totalUnits;
      trackedUnits += r.unitsWithCost;

      if (r.paymentMethod === 'CASH') {
        cashSales += r.netSalesINR;
        cashCnt++;
      } else if (r.paymentMethod === 'COD') {
        codSales += r.netSalesINR;
        codCnt++;
      } else if (r.paymentMethod === 'UPI') {
        upiSales += r.netSalesINR;
        upiCnt++;
      } else if (r.paymentMethod === 'CARD') {
        cardSales += r.netSalesINR;
        cardCnt++;
      } else {
        onlineSales += r.netSalesINR;
        onlineCnt++;
      }
    });

    const profit = net - shipping - cogs;
    const afterPack = profit - packaging;
    const netExShipping = Math.max(0, net - shipping);
    const marginPct = netExShipping > 0 ? Math.round(((afterPack / netExShipping) * 100) * 10) / 10 : 0;
    const coveragePct = units > 0 ? Math.round((trackedUnits / units) * 100) : 100;

    return {
      ordersCount: records.length,
      totalUnits: units,
      grossSalesINR: gross,
      discountINR: discount,
      shippingINR: shipping,
      netSalesINR: net,
      cogsINR: cogs,
      packagingCostINR: packaging,
      grossProfitINR: profit,
      netProfitAfterPackagingINR: afterPack,
      grossMarginPct: marginPct,
      cogsCoveragePct: coveragePct,
      cashSalesINR: cashSales,
      cashCount: cashCnt,
      upiSalesINR: upiSales,
      upiCount: upiCnt,
      cardSalesINR: cardSales,
      cardCount: cardCnt,
      onlineGatewaySalesINR: onlineSales,
      onlineGatewayCount: onlineCnt,
      codSalesINR: codSales,
      codCount: codCnt,
    };
  };

  const onlineSummary = useMemo(() => summarizeChannel(onlineSalesRecords), [onlineSalesRecords]);
  const posSummary = useMemo(() => summarizeChannel(posSalesRecords), [posSalesRecords]);
  const combinedSummary = useMemo(
    () => summarizeChannel([...onlineSalesRecords, ...posSalesRecords]),
    [onlineSalesRecords, posSalesRecords]
  );

  // Daily breakdown rows per active filter
  const dailyBreakdown = useMemo(() => {
    const activeRecords =
      sectionFocus === 'ONLINE'
        ? onlineSalesRecords
        : sectionFocus === 'POS'
        ? posSalesRecords
        : [...onlineSalesRecords, ...posSalesRecords];

    const map = new Map<
      string,
      { dateKey: string; onlineOrders: number; onlineNet: number; posBills: number; posNet: number; discounts: number; netTotal: number }
    >();

    activeRecords.forEach((r) => {
      const existing = map.get(r.dateKey) || {
        dateKey: r.dateKey,
        onlineOrders: 0,
        onlineNet: 0,
        posBills: 0,
        posNet: 0,
        discounts: 0,
        netTotal: 0,
      };
      if (r.channel === 'ONLINE') {
        existing.onlineOrders += 1;
        existing.onlineNet += r.netSalesINR;
      } else {
        existing.posBills += 1;
        existing.posNet += r.netSalesINR;
      }
      existing.discounts += r.discountINR;
      existing.netTotal += r.netSalesINR;
      map.set(r.dateKey, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [onlineSalesRecords, posSalesRecords, sectionFocus]);

  // Export CSV separated cleanly by Channel
  const handleExportCSV = () => {
    const headers = [
      'Channel',
      'Orders / Bills',
      'Units Sold',
      'Gross Sales (INR)',
      'Discounts (INR)',
      'Shipping (INR)',
      'Net Sales (INR)',
      'COGS (INR)',
      'Packaging Cost (INR)',
      'Gross Profit (INR)',
    ];
    const rows = [
      [
        'ONLINE STORE',
        onlineSummary.ordersCount,
        onlineSummary.totalUnits,
        onlineSummary.grossSalesINR,
        onlineSummary.discountINR,
        onlineSummary.shippingINR,
        onlineSummary.netSalesINR,
        onlineSummary.cogsINR,
        0,
        onlineSummary.grossProfitINR,
      ],
      [
        'STORE POS',
        posSummary.ordersCount,
        posSummary.totalUnits,
        posSummary.grossSalesINR,
        posSummary.discountINR,
        0,
        posSummary.netSalesINR,
        posSummary.cogsINR,
        posSummary.packagingCostINR,
        posSummary.netProfitAfterPackagingINR,
      ],
      [
        'COMBINED TOTAL',
        combinedSummary.ordersCount,
        combinedSummary.totalUnits,
        combinedSummary.grossSalesINR,
        combinedSummary.discountINR,
        combinedSummary.shippingINR,
        combinedSummary.netSalesINR,
        combinedSummary.cogsINR,
        combinedSummary.packagingCostINR,
        combinedSummary.netProfitAfterPackagingINR,
      ],
    ];

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.href = encodeURI(csvContent);
    link.download = `OX_Channel_Revenue_Report_${todayKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowNotification('Exported Online & Store POS Revenue Report CSV.');
  };

  return (
    <div className="space-y-6">
      {/* 1. HEADER & SIMPLE DATE FILTER BAR */}
      <div className="bg-neutral-950 p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded uppercase tracking-wider font-bold">
                CHANNEL REVENUE REPORTS
              </span>
              <span className="text-[10px] font-mono text-neutral-400">
                • Period: {dateRangeBounds.label}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-serif text-white uppercase tracking-wider mt-1.5 flex items-center space-x-2">
              <BarChart3 className="w-5 h-5 text-amber-400" />
              <span>Sales &amp; Revenue Report</span>
            </h2>
            <p className="text-xs font-mono text-neutral-400 mt-1">
              Separated reporting for Website Online Orders and Store POS Billing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Section Focus Switcher */}
            <div className="flex items-center bg-neutral-900 p-1 rounded-xl border border-neutral-800">
              {([
                { id: 'BOTH', label: 'Both Channels' },
                { id: 'ONLINE', label: 'Online Only' },
                { id: 'POS', label: 'Store POS Only' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSectionFocus(tab.id)}
                  className={`px-3 py-1.5 rounded-lg font-mono text-[11px] uppercase tracking-wider transition-all cursor-pointer ${
                    sectionFocus === tab.id
                      ? 'bg-amber-400 text-black font-bold shadow'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCSV}
              className="flex items-center space-x-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 px-3.5 py-2 rounded-xl font-mono text-xs uppercase tracking-wider transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setIsClearReportsModalOpen(true)}
              className="flex items-center space-x-1.5 bg-red-950/40 hover:bg-red-900/60 text-red-400 hover:text-red-300 border border-red-800/80 px-3.5 py-2 rounded-xl font-mono text-xs uppercase tracking-wider transition-all cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Reports</span>
            </button>
          </div>
        </div>

        {/* Simple Date Filter Presets */}
        <div className="pt-3 border-t border-neutral-800/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-wider mr-1 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              Date Filter:
            </span>
            {([
              { id: 'TODAY', label: 'Today' },
              { id: 'LAST_7_DAYS', label: 'Last 7 Days' },
              { id: 'THIS_MONTH', label: 'This Month' },
              { id: 'LAST_MONTH', label: 'Last Month' },
              { id: 'CUSTOM', label: 'Custom Range' },
              { id: 'ALL_TIME', label: 'All Time' },
            ] as const).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDatePreset(preset.id)}
                className={`px-3 py-1.5 rounded-lg font-mono text-[11px] uppercase tracking-wider transition-all cursor-pointer ${
                  datePreset === preset.id
                    ? 'bg-white text-black font-bold'
                    : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {datePreset === 'CUSTOM' && (
            <div className="flex flex-wrap items-center gap-2 bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-1.5 text-xs font-mono">
              <span className="text-[10px] text-neutral-400 uppercase">From:</span>
              <input
                type="date"
                value={customFromDate}
                onChange={(e) => setCustomFromDate(e.target.value)}
                className="bg-neutral-950 border border-neutral-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <span className="text-[10px] text-neutral-400 uppercase">To:</span>
              <input
                type="date"
                value={customToDate}
                onChange={(e) => setCustomToDate(e.target.value)}
                className="bg-neutral-950 border border-neutral-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          )}
        </div>
      </div>

      {/* Reports Cleared Active Status Banner */}
      {reportsResetConfig.clearedAt && (
        <div className="bg-red-950/20 border border-red-800/60 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono">
          <div className="flex items-center space-x-3">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <div>
              <p className="text-white font-bold uppercase tracking-wider">
                Sales &amp; Revenue Reports Reset Active
              </p>
              <p className="text-neutral-400 text-[11px]">
                Showing records after{' '}
                {new Date(reportsResetConfig.clearedAt).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
                .
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRestoreReports}
            disabled={isRestoringReports}
            className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-amber-400 rounded-lg font-mono text-[11px] uppercase flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isRestoringReports ? 'Restoring...' : 'Restore Historical Data'}</span>
          </button>
        </div>
      )}

      {/* 2. COMBINED TOTALS SNAPSHOT */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800">
          <span className="text-[10px] font-mono text-neutral-400 uppercase block">Total Orders + Bills</span>
          <div className="text-xl font-serif text-white font-bold mt-1">
            {combinedSummary.ordersCount}
          </div>
          <span className="text-[10px] font-mono text-neutral-500">
            {onlineSummary.ordersCount} Online • {posSummary.ordersCount} POS
          </span>
        </div>

        <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800">
          <span className="text-[10px] font-mono text-neutral-400 uppercase block">Combined Gross Sales</span>
          <div className="text-xl font-serif text-white font-bold mt-1">
            ₹{combinedSummary.grossSalesINR.toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] font-mono text-neutral-500">
            {combinedSummary.totalUnits} total pieces sold
          </span>
        </div>

        <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800">
          <span className="text-[10px] font-mono text-amber-400 uppercase block">Combined Discounts</span>
          <div className="text-xl font-serif text-amber-300 font-bold mt-1">
            -₹{combinedSummary.discountINR.toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] font-mono text-neutral-500">
            Online promos &amp; POS offers
          </span>
        </div>

        <div className="bg-neutral-950 p-4 rounded-2xl border border-emerald-800/40">
          <span className="text-[10px] font-mono text-emerald-400 uppercase block font-bold">Combined Net Sales</span>
          <div className="text-xl font-serif text-emerald-400 font-bold mt-1">
            ₹{combinedSummary.netSalesINR.toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] font-mono text-neutral-400">
            Realized revenue across channels
          </span>
        </div>

        <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800 col-span-2 lg:col-span-1">
          <span className="text-[10px] font-mono text-neutral-400 uppercase block">Est. Net Profit</span>
          <div className="text-xl font-serif text-white font-bold mt-1">
            ₹{combinedSummary.netProfitAfterPackagingINR.toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] font-mono text-neutral-500">
            Margin: {combinedSummary.grossMarginPct}%
          </span>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. SECTION 1: ONLINE SALES REPORT                                     */}
      {/* ===================================================================== */}
      {(sectionFocus === 'BOTH' || sectionFocus === 'ONLINE') && (
        <section className="bg-neutral-950 rounded-2xl border border-sky-900/60 overflow-hidden shadow-xl">
          <div className="p-5 border-b border-neutral-800 bg-gradient-to-r from-sky-950/40 to-neutral-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-serif font-bold text-white uppercase tracking-wider">
                  1. Online Sales Report (Website &amp; Razorpay)
                </h3>
                <p className="text-[11px] font-mono text-neutral-400">
                  Non-cancelled online orders for {dateRangeBounds.label}
                </p>
              </div>
            </div>
            <div className="text-xs font-mono text-sky-300 bg-sky-950/60 border border-sky-800/60 px-3 py-1.5 rounded-lg">
              {onlineSummary.ordersCount} Orders • Net: ₹{onlineSummary.netSalesINR.toLocaleString('en-IN')}
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* Online Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono">
              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-neutral-400 uppercase block">Orders</span>
                <span className="text-lg font-bold text-white block mt-0.5">{onlineSummary.ordersCount}</span>
                <span className="text-[10px] text-neutral-500">{onlineSummary.totalUnits} pieces</span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-neutral-400 uppercase block">Gross Sales</span>
                <span className="text-lg font-bold text-white block mt-0.5">
                  ₹{onlineSummary.grossSalesINR.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">Pre-discount value</span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-amber-400 uppercase block">Discounts</span>
                <span className="text-lg font-bold text-amber-300 block mt-0.5">
                  -₹{onlineSummary.discountINR.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">Promo + Combo ₹100</span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-sky-800/50">
                <span className="text-[10px] text-sky-400 uppercase block font-bold">Net Sales</span>
                <span className="text-lg font-bold text-sky-300 block mt-0.5">
                  ₹{onlineSummary.netSalesINR.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">
                  Incl. ₹{onlineSummary.shippingINR.toLocaleString('en-IN')} ship
                </span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-neutral-400 uppercase block">Payment Split</span>
                <span className="text-xs font-bold text-white block mt-1">
                  Online: ₹{(onlineSummary.onlineGatewaySalesINR + onlineSummary.cardSalesINR + onlineSummary.upiSalesINR).toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500 block">
                  COD: ₹{onlineSummary.codSalesINR.toLocaleString('en-IN')} ({onlineSummary.codCount})
                </span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-emerald-400 uppercase block">Est. Profit</span>
                <span className="text-lg font-bold text-emerald-400 block mt-0.5">
                  ₹{onlineSummary.grossProfitINR.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">
                  COGS: ₹{onlineSummary.cogsINR.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Online Orders Table */}
            <div className="rounded-xl border border-neutral-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-neutral-900/80 border-b border-neutral-800 flex items-center justify-between text-[11px] font-mono">
                <span className="text-white font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-sky-400" />
                  Online Orders Included ({onlineSalesRecords.length})
                </span>
                <span className="text-neutral-500">Sorted newest first</span>
              </div>
              {onlineSalesRecords.length === 0 ? (
                <div className="p-6 text-center text-xs font-mono text-neutral-500">
                  No online orders recorded in {dateRangeBounds.label}.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left font-mono text-xs text-neutral-300">
                    <thead className="bg-neutral-900/60 text-[10px] text-neutral-400 uppercase sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3">Order ID</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Customer</th>
                        <th className="py-2.5 px-3 text-center">Units</th>
                        <th className="py-2.5 px-3">Payment</th>
                        <th className="py-2.5 px-3 text-right">Gross</th>
                        <th className="py-2.5 px-3 text-right">Discount</th>
                        <th className="py-2.5 px-3 text-right text-white">Net Total</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-900">
                      {onlineSalesRecords.map((rec) => (
                        <tr key={rec.id} className="hover:bg-neutral-900/40">
                          <td className="py-2.5 px-3 font-bold text-white whitespace-nowrap">{rec.referenceId}</td>
                          <td className="py-2.5 px-3 text-neutral-400 whitespace-nowrap">
                            {rec.date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{rec.customerLabel}</td>
                          <td className="py-2.5 px-3 text-center">{rec.totalUnits}</td>
                          <td className="py-2.5 px-3 text-[10px] uppercase text-sky-300">{rec.paymentRaw}</td>
                          <td className="py-2.5 px-3 text-right">₹{rec.grossSalesINR.toLocaleString('en-IN')}</td>
                          <td className="py-2.5 px-3 text-right text-amber-400">
                            {rec.discountINR > 0 ? `-₹${rec.discountINR.toLocaleString('en-IN')}` : '₹0'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-white">
                            ₹{rec.netSalesINR.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className="px-2 py-0.5 rounded bg-neutral-800 text-[10px] text-neutral-200 uppercase">
                              {rec.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 4. SECTION 2: STORE POS SALES REPORT                                  */}
      {/* ===================================================================== */}
      {(sectionFocus === 'BOTH' || sectionFocus === 'POS') && (
        <section className="bg-neutral-950 rounded-2xl border border-emerald-900/60 overflow-hidden shadow-xl">
          <div className="p-5 border-b border-neutral-800 bg-gradient-to-r from-emerald-950/40 to-neutral-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-serif font-bold text-white uppercase tracking-wider">
                  2. Store POS Sales Report (In-Store Counter)
                </h3>
                <p className="text-[11px] font-mono text-neutral-400">
                  Active POS bills for {dateRangeBounds.label} (archived &amp; voided bills excluded)
                </p>
              </div>
            </div>
            <div className="text-xs font-mono text-emerald-300 bg-emerald-950/60 border border-emerald-800/60 px-3 py-1.5 rounded-lg">
              {posSummary.ordersCount} Bills • Net: ₹{posSummary.netSalesINR.toLocaleString('en-IN')}
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* POS Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono">
              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-neutral-400 uppercase block">POS Bills</span>
                <span className="text-lg font-bold text-white block mt-0.5">{posSummary.ordersCount}</span>
                <span className="text-[10px] text-neutral-500">{posSummary.totalUnits} pieces</span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-neutral-400 uppercase block">Gross Sales</span>
                <span className="text-lg font-bold text-white block mt-0.5">
                  ₹{posSummary.grossSalesINR.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">Pre-discount billed</span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-amber-400 uppercase block">Discounts</span>
                <span className="text-lg font-bold text-amber-300 block mt-0.5">
                  -₹{posSummary.discountINR.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">Counter markdowns</span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-emerald-800/50">
                <span className="text-[10px] text-emerald-400 uppercase block font-bold">Net Sales</span>
                <span className="text-lg font-bold text-emerald-300 block mt-0.5">
                  ₹{posSummary.netSalesINR.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">Store counter revenue</span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-neutral-400 uppercase block">COGS &amp; Pkg</span>
                <span className="text-sm font-bold text-neutral-200 block mt-1">
                  ₹{posSummary.cogsINR.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">
                  Pkg: ₹{posSummary.packagingCostINR.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="bg-neutral-900/70 p-3.5 rounded-xl border border-neutral-800">
                <span className="text-[10px] text-emerald-400 uppercase block">Net Profit</span>
                <span className="text-lg font-bold text-emerald-400 block mt-0.5">
                  ₹{posSummary.netProfitAfterPackagingINR.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-neutral-500">Margin: {posSummary.grossMarginPct}%</span>
              </div>
            </div>

            {/* POS Payment Modes Split */}
            <div className="grid grid-cols-3 gap-3 font-mono">
              <div className="bg-neutral-900/50 p-3 rounded-xl border border-neutral-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-emerald-400 flex items-center gap-1 uppercase font-bold">
                    <Banknote className="w-3.5 h-3.5" /> Cash ({posSummary.cashCount})
                  </span>
                  <span className="text-sm font-bold text-white block mt-0.5">
                    ₹{posSummary.cashSalesINR.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
              <div className="bg-neutral-900/50 p-3 rounded-xl border border-neutral-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-sky-400 flex items-center gap-1 uppercase font-bold">
                    <QrCode className="w-3.5 h-3.5" /> UPI ({posSummary.upiCount})
                  </span>
                  <span className="text-sm font-bold text-white block mt-0.5">
                    ₹{posSummary.upiSalesINR.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
              <div className="bg-neutral-900/50 p-3 rounded-xl border border-neutral-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-purple-400 flex items-center gap-1 uppercase font-bold">
                    <CreditCard className="w-3.5 h-3.5" /> Card ({posSummary.cardCount})
                  </span>
                  <span className="text-sm font-bold text-white block mt-0.5">
                    ₹{posSummary.cardSalesINR.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            {/* POS Bills Table */}
            <div className="rounded-xl border border-neutral-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-neutral-900/80 border-b border-neutral-800 flex items-center justify-between text-[11px] font-mono">
                <span className="text-white font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-emerald-400" />
                  Store POS Bills Included ({posSalesRecords.length})
                </span>
                <span className="text-neutral-500">Sorted newest first</span>
              </div>
              {posSalesRecords.length === 0 ? (
                <div className="p-6 text-center text-xs font-mono text-neutral-500">
                  No active Store POS bills recorded in {dateRangeBounds.label}.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left font-mono text-xs text-neutral-300">
                    <thead className="bg-neutral-900/60 text-[10px] text-neutral-400 uppercase sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3">Bill #</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Customer</th>
                        <th className="py-2.5 px-3 text-center">Units</th>
                        <th className="py-2.5 px-3">Payment</th>
                        <th className="py-2.5 px-3 text-right">Gross</th>
                        <th className="py-2.5 px-3 text-right">Discount</th>
                        <th className="py-2.5 px-3 text-right text-white">Net Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-900">
                      {posSalesRecords.map((rec) => (
                        <tr key={rec.id} className="hover:bg-neutral-900/40">
                          <td className="py-2.5 px-3 font-bold text-white whitespace-nowrap">{rec.referenceId}</td>
                          <td className="py-2.5 px-3 text-neutral-400 whitespace-nowrap">
                            {rec.date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{rec.customerLabel}</td>
                          <td className="py-2.5 px-3 text-center">{rec.totalUnits}</td>
                          <td className="py-2.5 px-3 text-[10px] uppercase text-emerald-300">{rec.paymentMethod}</td>
                          <td className="py-2.5 px-3 text-right">₹{rec.grossSalesINR.toLocaleString('en-IN')}</td>
                          <td className="py-2.5 px-3 text-right text-amber-400">
                            {rec.discountINR > 0 ? `-₹${rec.discountINR.toLocaleString('en-IN')}` : '₹0'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-white">
                            ₹{rec.netSalesINR.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 5. DAILY CHANNEL COMPARISON SUMMARY TABLE */}
      <div className="bg-neutral-950 rounded-2xl border border-neutral-800 overflow-hidden shadow-xl">
        <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
          <span className="font-mono text-xs uppercase tracking-wider text-white font-bold">
            Daily Channel Summary ({dateRangeBounds.label})
          </span>
          <span className="text-[10px] font-mono text-neutral-400">Online vs Store POS by Date</span>
        </div>
        {dailyBreakdown.length === 0 ? (
          <div className="p-6 text-center font-mono text-xs text-neutral-500">
            No sales recorded for this date filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs text-neutral-300">
              <thead className="bg-neutral-900/80 text-[10px] text-neutral-400 uppercase border-b border-neutral-800">
                <tr>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-3 text-right text-sky-400">Online Orders</th>
                  <th className="py-2.5 px-3 text-right text-sky-300">Online Net</th>
                  <th className="py-2.5 px-3 text-right text-emerald-400">POS Bills</th>
                  <th className="py-2.5 px-3 text-right text-emerald-300">POS Net</th>
                  <th className="py-2.5 px-3 text-right text-amber-400">Discounts</th>
                  <th className="py-2.5 px-4 text-right text-white">Combined Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-900">
                {dailyBreakdown.map((day) => (
                  <tr key={day.dateKey} className="hover:bg-neutral-900/40">
                    <td className="py-2.5 px-4 font-bold text-white">{day.dateKey}</td>
                    <td className="py-2.5 px-3 text-right">{day.onlineOrders}</td>
                    <td className="py-2.5 px-3 text-right text-sky-300">₹{day.onlineNet.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3 text-right">{day.posBills}</td>
                    <td className="py-2.5 px-3 text-right text-emerald-300">₹{day.posNet.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3 text-right text-amber-400">-₹{day.discounts.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-4 text-right font-bold text-white">₹{day.netTotal.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CLEAR ALL REPORTS CONFIRMATION MODAL */}
      {isClearReportsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-lg flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-neutral-800 bg-neutral-950">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white font-serif uppercase tracking-wider">
                    Clear Sales &amp; Revenue Reports
                  </h3>
                  <p className="text-xs text-neutral-400 font-mono">
                    Reset report view timestamp to zero
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsClearReportsModalOpen(false)}
                className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 font-mono text-xs">
              <p className="text-neutral-300 leading-relaxed">
                Are you sure you want to clear sales and revenue report metrics? You can restore historical visibility at any time.
              </p>

              <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-4 space-y-2">
                <div className="flex items-center space-x-2 text-emerald-400 font-bold uppercase text-[11px] tracking-wider">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>GUARANTEED DATA SAFETY</span>
                </div>
                <ul className="text-neutral-300 space-y-1.5 list-disc list-inside text-[11px]">
                  <li><strong className="text-white">Customer Orders:</strong> 100% preserved.</li>
                  <li><strong className="text-white">POS Bills &amp; Inventory:</strong> 100% preserved.</li>
                  <li><strong className="text-white">Categories &amp; Products:</strong> 100% preserved.</li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 p-4 border-t border-neutral-800 bg-neutral-950/80">
              <button
                type="button"
                onClick={() => setIsClearReportsModalOpen(false)}
                disabled={isClearingReports}
                className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-xs uppercase tracking-wider rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClearReports}
                disabled={isClearingReports}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-mono font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center space-x-2 cursor-pointer"
              >
                {isClearingReports ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>CLEARING...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>CONFIRM &amp; CLEAR REPORTS</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
