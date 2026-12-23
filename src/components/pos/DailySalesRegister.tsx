import React, { useState, useEffect, useMemo } from 'react';
import {
  Receipt,
  Search,
  Filter,
  Printer,
  X,
  Clock,
  User,
  ShoppingBag,
  CreditCard,
  Banknote,
  QrCode,
  Calendar,
  CheckCircle2,
  ArrowLeft,
  ChevronRight,
  FileText,
  Phone,
  RotateCcw,
  Lock,
  Edit3,
  Trash2,
  AlertTriangle,
  Loader2,
  History,
} from 'lucide-react';
import { POSTransaction, POSPaymentMethod, Product, StoreProfileSettings } from '../../types';
import { RegisterClosingModal } from './RegisterClosingModal';
import { subscribeToStoreProfile, DEFAULT_STORE_PROFILE } from '../../services/firestoreService';
import {
  resolveBillCustomer,
  isBillArchived,
  parseBillMetaAndNotes,
  updatePOSBillCustomerInfo,
  archivePOSBill,
} from '../../services/posService';

interface DailySalesRegisterProps {
  transactions: POSTransaction[];
  products?: Product[];
  onBackToBilling: () => void;
  currentCashierName?: string;
  cashierRole?: string;
  cashierUid?: string;
  onInitiateExchange?: (billNumber: string) => void;
}

export const DailySalesRegister: React.FC<DailySalesRegisterProps> = ({
  transactions,
  products = [],
  onBackToBilling,
  currentCashierName = 'Store Cashier',
  cashierRole = 'CASHIER',
  cashierUid = 'pos-terminal-01',
  onInitiateExchange,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | POSPaymentMethod>('ALL');
  const [dateFilter, setDateFilter] = useState<'TODAY' | 'ALL'>('TODAY');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ARCHIVED' | 'ALL'>('ACTIVE');
  const [selectedBill, setSelectedBill] = useState<POSTransaction | null>(null);
  const [isClosingModalOpen, setIsClosingModalOpen] = useState(false);
  const [storeProfile, setStoreProfile] = useState<StoreProfileSettings>(DEFAULT_STORE_PROFILE);
  const [actionToast, setActionToast] = useState<{ message: string; isError?: boolean } | null>(null);

  // Edit Customer Modal State
  const [editingBill, setEditingBill] = useState<POSTransaction | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Archive / Safe Delete Confirmation Modal State
  const [archivingBill, setArchivingBill] = useState<POSTransaction | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [isArchiving, setIsArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const showToast = (message: string, isError: boolean = false) => {
    setActionToast({ message, isError });
    setTimeout(() => setActionToast(null), 4000);
  };

  // Subscribe to live store profile for receipts
  useEffect(() => {
    const unsub = subscribeToStoreProfile((loaded) => {
      if (loaded) setStoreProfile(loaded);
    });
    return () => unsub();
  }, []);

  // Keep selectedBill synced if transactions list updates via snapshot
  const liveSelectedBill = useMemo(() => {
    if (!selectedBill) return null;
    return transactions.find((t) => t.id === selectedBill.id) || selectedBill;
  }, [selectedBill, transactions]);

  // Helper to test if a transaction timestamp is today
  const isToday = (isoString: string) => {
    try {
      const d = new Date(isoString);
      const today = new Date();
      return (
        d.getDate() === today.getDate() &&
        d.getMonth() === today.getMonth() &&
        d.getFullYear() === today.getFullYear()
      );
    } catch (_) {
      return false;
    }
  };

  // 1. Compute Today's KPIs (strictly active, non-archived/non-voided bills)
  const todayKPIs = useMemo(() => {
    const todayBills = transactions.filter(
      (t) => isToday(t.timestamp) && !isBillArchived(t) && t.status !== 'REFUNDED'
    );
    const totalSales = todayBills.reduce((sum, t) => sum + (t.totalINR || 0), 0);
    const cashTotal = todayBills
      .filter((t) => t.paymentMethod === 'CASH')
      .reduce((sum, t) => sum + (t.totalINR || 0), 0);
    const upiTotal = todayBills
      .filter((t) => t.paymentMethod === 'UPI')
      .reduce((sum, t) => sum + (t.totalINR || 0), 0);
    const cardTotal = todayBills
      .filter((t) => t.paymentMethod === 'CARD')
      .reduce((sum, t) => sum + (t.totalINR || 0), 0);
    const garmentsCount = todayBills.reduce((sum, t) => sum + (t.itemCount || 0), 0);

    // Wholesale COGS & Actual Profit calculation with Packaging deductions
    let todayCOGS = 0;
    let todayPackagingCost = 0;
    let unverifiedCostItemsCount = 0;
    todayBills.forEach((b) => {
      todayPackagingCost += b.packagingCostINR || 0;
      b.items.forEach((item) => {
        const qty = item.quantity || 1;
        let unitCost: number | null = null;
        if (typeof item.unitCostPriceINR === 'number' && item.unitCostPriceINR >= 0) {
          unitCost = item.unitCostPriceINR;
        } else if (typeof (item.product as any)?.costPriceINR === 'number' && (item.product as any).costPriceINR >= 0) {
          unitCost = (item.product as any).costPriceINR;
        } else if (typeof item.totalCostINR === 'number' && item.totalCostINR >= 0 && qty > 0) {
          unitCost = Math.round(item.totalCostINR / qty);
        }

        if (unitCost !== null) {
          todayCOGS += unitCost * qty;
        } else {
          unverifiedCostItemsCount += qty;
        }
      });
    });
    const todayTax = todayBills.reduce((sum, b) => sum + (b.taxINR || 0), 0);
    const todayNetSales = Math.max(0, totalSales - todayTax);
    const productGrossProfit = Math.max(0, todayNetSales - todayCOGS);
    const grossMarginPercent = todayNetSales > 0 ? Math.round((productGrossProfit / todayNetSales) * 100) : 0;
    const grossProfitAfterPackaging = Math.max(0, productGrossProfit - todayPackagingCost);
    const adjustedGrossMarginPercent =
      todayNetSales > 0 ? Math.round((grossProfitAfterPackaging / todayNetSales) * 100) : 0;

    return {
      billCount: todayBills.length,
      totalSales,
      todayNetSales,
      todayTax,
      todayCOGS,
      todayPackagingCost,
      productGrossProfit,
      grossMarginPercent,
      grossProfitAfterPackaging,
      adjustedGrossMarginPercent,
      actualProfit: grossProfitAfterPackaging,
      marginPercent: adjustedGrossMarginPercent,
      unverifiedCostItemsCount,
      cashTotal,
      upiTotal,
      cardTotal,
      garmentsCount,
    };
  }, [transactions, products]);

  // 2. Filter transactions list
  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      const archived = isBillArchived(t);
      if (statusFilter === 'ACTIVE' && archived) {
        return false;
      }
      if (statusFilter === 'ARCHIVED' && !archived) {
        return false;
      }

      // Date filter
      if (dateFilter === 'TODAY' && !isToday(t.timestamp)) {
        return false;
      }

      // Payment filter
      if (paymentFilter !== 'ALL' && t.paymentMethod !== paymentFilter) {
        return false;
      }

      // Search term (Bill #, Customer Name, Customer Phone, Cashier, or Garment)
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim();
        const cleanQueryDigits = query.replace(/\D/g, '');
        const resolved = resolveBillCustomer(t);
        const storedPhoneDigits = (resolved.customerPhone || '').replace(/\D/g, '');
        const matchesBill = t.billNumber.toLowerCase().includes(query);
        const matchesCustomer = resolved.customerName ? resolved.customerName.toLowerCase().includes(query) : false;
        const matchesPhone = resolved.customerPhone
          ? resolved.customerPhone.toLowerCase().includes(query) ||
            (cleanQueryDigits.length >= 4 && storedPhoneDigits.includes(cleanQueryDigits))
          : false;
        const matchesCashier = t.cashierName ? t.cashierName.toLowerCase().includes(query) : false;
        const matchesItem = t.items.some((i) => i.product?.name?.toLowerCase().includes(query));

        if (!matchesBill && !matchesCustomer && !matchesPhone && !matchesCashier && !matchesItem) {
          return false;
        }
      }

      return true;
    });
  }, [transactions, dateFilter, paymentFilter, statusFilter, searchTerm]);

  const openEditCustomerModal = (bill: POSTransaction) => {
    const resolved = resolveBillCustomer(bill);
    setEditingBill(bill);
    setEditCustomerName(resolved.customerName);
    setEditCustomerPhone(resolved.customerPhone);
    setEditError(null);
  };

  const handleSaveCustomerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBill) return;
    setIsSavingEdit(true);
    setEditError(null);
    try {
      await updatePOSBillCustomerInfo({
        bill: editingBill,
        customerName: editCustomerName,
        customerPhone: editCustomerPhone,
        editedBy: `${currentCashierName} (${cashierRole})`,
      });
      showToast(`Customer details updated on bill ${editingBill.billNumber}. Financial & inventory records preserved.`);
      setEditingBill(null);
    } catch (err: any) {
      setEditError(err?.message || 'Failed to update customer details.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const openArchiveConfirmModal = (bill: POSTransaction) => {
    setArchivingBill(bill);
    setArchiveReason('');
    setArchiveError(null);
  };

  const handleConfirmArchiveBill = async () => {
    if (!archivingBill) return;
    setIsArchiving(true);
    setArchiveError(null);
    try {
      await archivePOSBill({
        bill: archivingBill,
        reason: archiveReason || 'Archived via Store Billing Register',
        archivedBy: `${currentCashierName} (${cashierRole})`,
      });
      showToast(`Bill ${archivingBill.billNumber} safely archived (marked VOIDED). Financial & audit records preserved.`);
      setArchivingBill(null);
    } catch (err: any) {
      setArchiveError(err?.message || 'Failed to archive bill.');
    } finally {
      setIsArchiving(false);
    }
  };

  // Print helper for receipt reprint (strictly read-only)
  const handleReprint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const formatDateTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch (_) {
      return isoString;
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-neutral-100 overflow-hidden font-sans relative">
      {actionToast && (
        <div
          className={`fixed top-16 right-6 z-50 px-4 py-3 rounded-xl shadow-2xl font-mono text-xs flex items-center space-x-2 border ${
            actionToast.isError
              ? 'bg-red-950 text-red-200 border-red-700'
              : 'bg-neutral-900 text-white border-neutral-700'
          }`}
        >
          <CheckCircle2 className={`w-4 h-4 ${actionToast.isError ? 'text-red-400' : 'text-emerald-400'}`} />
          <span>{actionToast.message}</span>
        </div>
      )}
      {/* 1. TOP STATS BAR (Today's Register Summary) */}
      <div className="bg-white border-b border-neutral-200 px-6 py-4 flex-shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 bg-neutral-900 text-white text-[10px] font-mono tracking-widest uppercase rounded">
                SALES REGISTER
              </span>
              <span className="text-neutral-400 text-xs font-mono">• Live Real-Time Feed</span>
            </div>
            <h2 className="text-xl font-serif font-bold text-neutral-900 mt-1">
              Daily Sales & Receipt History
            </h2>
          </div>

          {/* Payment Breakdown Cards */}
          <div className="grid grid-cols-3 gap-2.5">
            {/* Cash */}
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-2.5 min-w-[100px]">
              <div className="flex items-center space-x-1 text-emerald-600">
                <Banknote className="w-3 h-3" />
                <span className="text-[10px] font-mono uppercase tracking-wider font-semibold">Cash</span>
              </div>
              <span className="text-sm font-bold font-mono text-neutral-900 block mt-0.5">
                ₹{todayKPIs.cashTotal.toLocaleString('en-IN')}
              </span>
            </div>

            {/* UPI */}
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-2.5 min-w-[100px]">
              <div className="flex items-center space-x-1 text-blue-600">
                <QrCode className="w-3 h-3" />
                <span className="text-[10px] font-mono uppercase tracking-wider font-semibold">UPI</span>
              </div>
              <span className="text-sm font-bold font-mono text-neutral-900 block mt-0.5">
                ₹{todayKPIs.upiTotal.toLocaleString('en-IN')}
              </span>
            </div>

            {/* Card */}
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-2.5 min-w-[100px]">
              <div className="flex items-center space-x-1 text-purple-600">
                <CreditCard className="w-3 h-3" />
                <span className="text-[10px] font-mono uppercase tracking-wider font-semibold">Card</span>
              </div>
              <span className="text-sm font-bold font-mono text-neutral-900 block mt-0.5">
                ₹{todayKPIs.cardTotal.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. SEARCH & FILTER TOOLBAR */}
      <div className="bg-neutral-50 border-b border-neutral-200 px-6 py-3 flex-shrink-0 flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by Bill #, Customer Name, Phone, or Garment..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white border border-neutral-300 rounded-lg pl-9 pr-8 py-2 text-xs font-mono text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-black"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filters Group */}
        <div className="flex items-center space-x-2 flex-wrap gap-y-2">
          {/* Status Filter: Active / Archived / All */}
          <div className="inline-flex rounded-lg border border-neutral-300 bg-white p-0.5 text-xs font-mono">
            {(['ACTIVE', 'ARCHIVED', 'ALL'] as const).map((statusMode) => (
              <button
                key={statusMode}
                type="button"
                onClick={() => setStatusFilter(statusMode)}
                className={`px-2.5 py-1.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                  statusFilter === statusMode
                    ? statusMode === 'ARCHIVED'
                      ? 'bg-red-700 text-white shadow-xs'
                      : 'bg-black text-white shadow-xs'
                    : 'text-neutral-600 hover:text-black'
                }`}
              >
                {statusMode === 'ACTIVE' ? 'Active' : statusMode === 'ARCHIVED' ? 'Archived' : 'All'}
              </button>
            ))}
          </div>

          {/* Date Filter */}
          <div className="inline-flex rounded-lg border border-neutral-300 bg-white p-0.5 text-xs font-mono">
            <button
              onClick={() => setDateFilter('TODAY')}
              className={`px-3 py-1.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                dateFilter === 'TODAY'
                  ? 'bg-black text-white shadow-xs'
                  : 'text-neutral-600 hover:text-black'
              }`}
            >
              Today's Bills
            </button>
            <button
              onClick={() => setDateFilter('ALL')}
              className={`px-3 py-1.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                dateFilter === 'ALL'
                  ? 'bg-black text-white shadow-xs'
                  : 'text-neutral-600 hover:text-black'
              }`}
            >
              All Recent
            </button>
          </div>

          {/* Payment Method Filter */}
          <div className="inline-flex rounded-lg border border-neutral-300 bg-white p-0.5 text-xs font-mono">
            {(['ALL', 'CASH', 'UPI', 'CARD'] as const).map((method) => (
              <button
                key={method}
                onClick={() => setPaymentFilter(method)}
                className={`px-2.5 py-1.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                  paymentFilter === method
                    ? 'bg-neutral-900 text-white shadow-xs'
                    : 'text-neutral-600 hover:text-black'
                }`}
              >
                {method}
              </button>
            ))}
          </div>

          {/* Action buttons */}
          <div className="flex items-center space-x-2 ml-auto">
            <button
              onClick={() => setIsClosingModalOpen(true)}
              className="px-3.5 py-1.5 bg-neutral-900 hover:bg-black text-white font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs"
              title="Close drawer and print daily Z-Report"
            >
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Close Register (Z-Report)</span>
            </button>

            <button
              onClick={onBackToBilling}
              className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-black font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Open Register</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. BILLS TABLE */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {filteredTransactions.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center bg-white rounded-xl border border-neutral-200 p-8 space-y-3">
            <div className="w-12 h-12 bg-neutral-100 rounded-full flex items-center justify-center text-neutral-400">
              <Receipt className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold font-mono text-neutral-800 uppercase tracking-wider">
                No Bills Found
              </h4>
              <p className="text-xs text-neutral-500 font-mono mt-1">
                {searchTerm || paymentFilter !== 'ALL'
                  ? 'No completed bills match your current search or filter criteria.'
                  : 'No completed sales recorded for this period yet.'}
              </p>
            </div>
            {searchTerm && (
              <button
                onClick={() => {
                  setSearchTerm('');
                  setPaymentFilter('ALL');
                }}
                className="text-xs font-mono text-amber-600 hover:underline cursor-pointer"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono">
                <thead>
                  <tr className="bg-neutral-100 text-neutral-500 uppercase tracking-wider border-b border-neutral-200 text-[10px]">
                    <th className="py-3 px-4 font-semibold">Bill Number</th>
                    <th className="py-3 px-4 font-semibold">Date & Time</th>
                    <th className="py-3 px-4 font-semibold">Customer</th>
                    <th className="py-3 px-4 font-semibold">Items</th>
                    <th className="py-3 px-4 font-semibold">Payment</th>
                    <th className="py-3 px-4 font-semibold text-right">Amount (₹)</th>
                    <th className="py-3 px-4 font-semibold text-center">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-neutral-900">
                  {filteredTransactions.map((bill) => {
                    const resolvedCustomer = resolveBillCustomer(bill);
                    const archived = isBillArchived(bill);
                    const paymentBadgeColor =
                      bill.paymentMethod === 'CASH'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : bill.paymentMethod === 'UPI'
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-purple-50 text-purple-700 border-purple-200';

                    return (
                      <tr
                        key={bill.id}
                        onClick={() => setSelectedBill(bill)}
                        className={`transition-colors cursor-pointer group ${
                          archived ? 'bg-neutral-50/80 opacity-75 hover:bg-neutral-100' : 'hover:bg-neutral-50'
                        }`}
                      >
                        {/* Bill # */}
                        <td className="py-3.5 px-4 font-bold text-neutral-900 whitespace-nowrap">
                          <div className="flex items-center space-x-1.5">
                            <Receipt className="w-3.5 h-3.5 text-neutral-400 group-hover:text-black transition-colors" />
                            <span>{bill.billNumber}</span>
                          </div>
                        </td>

                        {/* Date/Time */}
                        <td className="py-3.5 px-4 text-neutral-600 whitespace-nowrap">
                          {formatDateTime(bill.timestamp)}
                        </td>

                        {/* Customer */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {resolvedCustomer.customerName || resolvedCustomer.customerPhone ? (
                            <div>
                              <span className="font-semibold block text-neutral-900">
                                {resolvedCustomer.customerName || 'Walk-in Customer'}
                                {resolvedCustomer.isEdited && (
                                  <span className="ml-1.5 text-[9px] font-mono text-amber-700 bg-amber-50 border border-amber-200 px-1 py-0.2 rounded">
                                    edited
                                  </span>
                                )}
                              </span>
                              {resolvedCustomer.customerPhone && (
                                <span className="text-[10px] text-neutral-500 block font-mono">
                                  {resolvedCustomer.customerPhone}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-neutral-400 italic">Walk-in Customer</span>
                          )}
                        </td>

                        {/* Items summary */}
                        <td className="py-3.5 px-4 text-neutral-700 whitespace-nowrap">
                          <span className="font-semibold">{bill.itemCount || bill.items?.length || 1}</span>{' '}
                          <span className="text-neutral-400 text-[11px]">
                            {bill.itemCount === 1 ? 'piece' : 'pieces'}
                          </span>
                        </td>

                        {/* Payment */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border inline-flex items-center space-x-1 ${paymentBadgeColor}`}
                          >
                            <span>{bill.paymentMethod}</span>
                          </span>
                        </td>

                        {/* Total Amount */}
                        <td className="py-3.5 px-4 text-right font-bold text-sm whitespace-nowrap text-neutral-900">
                          ₹{bill.totalINR?.toLocaleString('en-IN')}
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              archived
                                ? 'bg-red-100 text-red-800 border border-red-200'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {archived ? 'ARCHIVED' : bill.status || 'COMPLETED'}
                          </span>
                        </td>

                        {/* Action */}
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end space-x-1.5">
                            {onInitiateExchange && !archived && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onInitiateExchange(bill.billNumber);
                                }}
                                title="Initiate Size-to-Size Exchange"
                                className="px-2 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded font-semibold text-[11px] transition-all flex items-center space-x-1 cursor-pointer shadow-xs"
                              >
                                <RotateCcw className="w-3 h-3 text-amber-700" />
                                <span>Exchange</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditCustomerModal(bill);
                              }}
                              title="Edit Customer Name & Phone"
                              className="px-2 py-1 bg-white hover:bg-neutral-100 border border-neutral-300 text-neutral-800 hover:text-black rounded font-semibold text-[11px] transition-all flex items-center space-x-1 cursor-pointer shadow-xs"
                            >
                              <Edit3 className="w-3 h-3 text-neutral-600" />
                              <span>Edit</span>
                            </button>
                            {!archived && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openArchiveConfirmModal(bill);
                                }}
                                title="Delete / Archive Bill (Safely voids bill while preserving financial & inventory records)"
                                className="px-2.5 py-1 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 rounded font-semibold text-[11px] transition-all flex items-center space-x-1 cursor-pointer shadow-xs"
                              >
                                <Trash2 className="w-3 h-3 text-red-600" />
                                <span>Delete</span>
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedBill(bill);
                              }}
                              className="px-2.5 py-1 bg-white hover:bg-neutral-100 border border-neutral-300 rounded text-neutral-700 hover:text-black font-semibold text-[11px] transition-all flex items-center space-x-1 cursor-pointer shadow-xs"
                            >
                              <FileText className="w-3 h-3 text-neutral-500" />
                              <span>Receipt</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Table Footer */}
            <div className="bg-neutral-50 px-4 py-3 border-t border-neutral-200 flex items-center justify-between text-xs text-neutral-500 font-mono">
              <span>Showing {filteredTransactions.length} of {transactions.length} total recorded bills</span>
              <span className="text-[11px]">Click any row to view complete bill & reprint</span>
            </div>
          </div>
        )}
      </div>

      {/* 4. DETAILED BILL / RECEIPT REPRINT MODAL (STRICTLY READ-ONLY) */}
      {liveSelectedBill && (() => {
        const selectedCustomer = resolveBillCustomer(liveSelectedBill);
        const selectedArchived = isBillArchived(liveSelectedBill);
        const selectedParsed = parseBillMetaAndNotes(liveSelectedBill);
        return (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-neutral-900 text-white flex items-center justify-between flex-shrink-0">
              <div className="flex items-center space-x-2">
                <Receipt className="w-4 h-4 text-amber-400" />
                <span className="font-serif font-bold uppercase tracking-wider text-sm">
                  TAX INVOICE / RECEIPT
                </span>
                {selectedArchived && (
                  <span className="px-2 py-0.5 bg-red-600 text-white text-[9px] font-mono font-bold uppercase rounded">
                    ARCHIVED / VOIDED
                  </span>
                )}
              </div>
              <button
                onClick={() => setSelectedBill(null)}
                className="text-neutral-400 hover:text-white p-1 rounded transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Printable Receipt Body */}
            <div id="ox-printable-pos-receipt" className="ox-receipt-100x150 flex-1 overflow-y-auto p-6 space-y-4 font-mono text-xs text-neutral-900 bg-white">
              {selectedArchived && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-[11px] font-semibold text-red-800 space-y-0.5">
                  <div className="font-bold uppercase">ARCHIVED / VOIDED BILL RECORD</div>
                  <div>Reason: {selectedParsed.meta.archiveReason || 'Archived by Admin'}</div>
                </div>
              )}

              {/* Store Identity */}
              <div className="text-center pb-3 border-b border-neutral-300 space-y-1">
                <h3 className="font-serif text-xl font-bold uppercase tracking-widest text-black">
                  {storeProfile.storeName || 'OX ATELIER'}
                </h3>
                {storeProfile.tagline && (
                  <p className="text-[11px] font-semibold text-neutral-700 uppercase tracking-widest">
                    {storeProfile.tagline}
                  </p>
                )}
                <p className="text-[10.5px] font-semibold text-neutral-700 max-w-sm mx-auto leading-snug">
                  {storeProfile.address}
                </p>
                <p className="text-[10.5px] font-semibold text-neutral-700">
                  Ph: {storeProfile.phone} • {storeProfile.email}
                </p>
                <p className="text-[10.5px] text-neutral-900 font-bold">
                  GSTIN: {storeProfile.gstin}
                </p>
                <div className="pt-1">
                  <span className="inline-block border border-neutral-900 px-2 py-0.5 text-[9.5px] font-bold uppercase text-black">
                    {storeProfile.receiptHeader || 'TAX INVOICE / CASH MEMO'}
                  </span>
                </div>
              </div>

              {/* Bill & Customer Metadata */}
              <div className="grid grid-cols-2 gap-2 text-[11px] py-1 border-b border-neutral-200">
                <div>
                  <span className="text-neutral-600 font-semibold block text-[10px] uppercase">Invoice No:</span>
                  <span className="font-bold text-black">{liveSelectedBill.billNumber}</span>
                </div>
                <div className="text-right">
                  <span className="text-neutral-600 font-semibold block text-[10px] uppercase">Date & Time:</span>
                  <span className="font-semibold text-neutral-900">{formatDateTime(liveSelectedBill.timestamp)}</span>
                </div>
                <div>
                  <span className="text-neutral-600 font-semibold block text-[10px] uppercase">Cashier:</span>
                  <span className="font-semibold text-neutral-800">{liveSelectedBill.cashierName || 'Store Cashier'}</span>
                </div>
                <div className="text-right">
                  <span className="text-neutral-600 font-semibold block text-[10px] uppercase">Customer:</span>
                  <span className="font-semibold text-neutral-800">
                    {selectedCustomer.customerName || 'Walk-in Guest'}
                    {selectedCustomer.customerPhone ? ` (${selectedCustomer.customerPhone})` : ''}
                  </span>
                </div>
              </div>

              {/* Garment Line Items Table */}
              <div className="ox-receipt-items">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-300 text-neutral-700 font-semibold text-[10px] uppercase">
                      <th className="py-1.5 text-left font-semibold">Item Description</th>
                      <th className="py-1.5 text-center font-semibold">Size</th>
                      <th className="py-1.5 text-center font-semibold">Qty</th>
                      <th className="py-1.5 text-right font-semibold">Price</th>
                      <th className="py-1.5 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {liveSelectedBill.items.map((item, idx) => (
                      <tr key={idx} className="py-1.5">
                        <td className="py-2 pr-2">
                          <span className="font-semibold block text-neutral-900">{item.product?.name}</span>
                          {item.sku && (
                            <span className="text-[9.5px] font-semibold text-neutral-600 block font-mono">
                              SKU: {item.sku}
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-center text-neutral-800 font-semibold">{item.selectedSize}</td>
                        <td className="py-2 text-center text-neutral-800 font-semibold">{item.quantity}</td>
                        <td className="py-2 text-right text-neutral-800 font-semibold">₹{item.unitPriceINR?.toLocaleString('en-IN')}</td>
                        <td className="py-2 text-right font-bold text-black">₹{item.totalINR?.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Financial Calculation Breakdown */}
              <div className="border-t border-neutral-300 pt-3 space-y-1.5 text-xs bg-neutral-50 p-3 rounded-lg border border-neutral-300">
                <div className="flex justify-between font-semibold text-neutral-700">
                  <span>Subtotal ({liveSelectedBill.itemCount} items):</span>
                  <span>₹{liveSelectedBill.subtotalINR?.toLocaleString('en-IN')}</span>
                </div>

                {liveSelectedBill.discountINR > 0 && (
                  <div className="flex justify-between font-semibold text-emerald-700">
                    <span>Discount Applied:</span>
                    <span>-₹{liveSelectedBill.discountINR?.toLocaleString('en-IN')}</span>
                  </div>
                )}

                <div className="flex justify-between font-semibold text-neutral-700">
                  <span>CGST (2.5%) + SGST (2.5%):</span>
                  <span>₹{liveSelectedBill.taxINR?.toLocaleString('en-IN')}</span>
                </div>

                <div className="flex justify-between text-sm font-bold text-black pt-1 border-t border-neutral-300">
                  <span>NET PAYABLE TOTAL:</span>
                  <span>₹{liveSelectedBill.totalINR?.toLocaleString('en-IN')}</span>
                </div>
              </div>

              {/* Payment Details */}
              <div className="p-3 bg-neutral-100 rounded-lg text-xs space-y-1 border border-neutral-300">
                <div className="flex justify-between items-center">
                  <span className="text-neutral-700 font-semibold uppercase text-[10px]">Payment Method:</span>
                  <span className="font-bold text-black uppercase px-2 py-0.5 bg-white border border-neutral-300 rounded text-[11px]">
                    {liveSelectedBill.paymentMethod}
                  </span>
                </div>

                {liveSelectedBill.amountTenderedINR !== undefined && (
                  <div className="flex justify-between font-semibold text-neutral-700 text-[11px]">
                    <span>Amount Tendered:</span>
                    <span>₹{liveSelectedBill.amountTenderedINR.toLocaleString('en-IN')}</span>
                  </div>
                )}

                {liveSelectedBill.changeReturnedINR !== undefined && (
                  <div className="flex justify-between text-emerald-700 font-semibold text-[11px]">
                    <span>Change Returned:</span>
                    <span>₹{liveSelectedBill.changeReturnedINR.toLocaleString('en-IN')}</span>
                  </div>
                )}

                <div className="flex justify-between font-semibold text-neutral-700 text-[10.5px] pt-1">
                  <span>Transaction Status:</span>
                  <span className={`font-bold uppercase ${selectedArchived ? 'text-red-600' : 'text-emerald-700'}`}>
                    {selectedArchived ? 'ARCHIVED / VOIDED' : liveSelectedBill.status}
                  </span>
                </div>
              </div>

              {selectedParsed.meta.audit && selectedParsed.meta.audit.length > 0 && (
                <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-lg text-[10px] space-y-1 print:hidden">
                  <div className="flex items-center space-x-1 font-bold text-amber-900 uppercase">
                    <History className="w-3 h-3" />
                    <span>Audit Trail</span>
                  </div>
                  {selectedParsed.meta.audit.map((entry, idx) => (
                    <div key={idx} className="text-neutral-700">
                      • [{formatDateTime(entry.at)}] <strong>{entry.by}</strong>: {entry.details}
                    </div>
                  ))}
                </div>
              )}

              {/* Receipt Footer Message */}
              <div className="ox-receipt-footer text-center pt-2 text-[10px] font-semibold text-neutral-700 space-y-0.5 border-t border-dashed border-neutral-300">
                <p>{storeProfile.receiptFooter}</p>
                {storeProfile.returnExchangePolicy && (
                  <p className="font-bold text-[9.5px] text-black">
                    Policy: {storeProfile.returnExchangePolicy}
                  </p>
                )}
                <p className="font-mono text-[9px] font-semibold text-neutral-600">*** REPRINT COPY (ORIGINAL PAID) ***</p>
              </div>
            </div>

            {/* Modal Bottom Action Bar */}
            <div className="px-6 py-3.5 bg-neutral-100 border-t border-neutral-200 flex items-center justify-between flex-shrink-0">
              <span className="text-[11px] text-neutral-500 font-mono">
                Reprinting does not alter inventory or transactions.
              </span>
              <div className="flex items-center space-x-2 flex-wrap gap-y-1.5">
                <button
                  type="button"
                  onClick={() => openEditCustomerModal(liveSelectedBill)}
                  className="px-3 py-2 bg-white border border-neutral-300 hover:bg-neutral-50 text-neutral-800 rounded-lg font-mono text-xs font-bold transition-colors flex items-center space-x-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                {!selectedArchived && (
                  <button
                    type="button"
                    onClick={() => openArchiveConfirmModal(liveSelectedBill)}
                    className="px-3 py-2 bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 rounded-lg font-mono text-xs font-bold transition-colors flex items-center space-x-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
                {onInitiateExchange && !selectedArchived && (
                  <button
                    type="button"
                    onClick={() => {
                      const num = liveSelectedBill.billNumber;
                      setSelectedBill(null);
                      onInitiateExchange(num);
                    }}
                    className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-black rounded-lg font-mono text-xs font-bold transition-all shadow flex items-center space-x-1.5 cursor-pointer uppercase tracking-wider"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Exchange</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedBill(null)}
                  className="px-4 py-2 bg-white border border-neutral-300 hover:bg-neutral-50 text-neutral-700 rounded-lg font-mono text-xs font-bold transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleReprint}
                  className="px-5 py-2 bg-black hover:bg-neutral-800 text-white rounded-lg font-mono text-xs font-bold transition-all shadow flex items-center space-x-2 cursor-pointer uppercase tracking-wider"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Reprint Receipt</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Edit Customer Name / Phone Modal */}
      {editingBill && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 bg-neutral-900 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Edit3 className="w-4 h-4 text-amber-400" />
                <span className="font-serif font-bold uppercase tracking-wider text-sm">
                  Edit Customer Details
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingBill(null)}
                className="text-neutral-400 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomerEdit} className="p-5 space-y-4 font-mono text-xs text-neutral-900">
              {/* Locked Financial Summary */}
              <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-lg space-y-1">
                <div className="flex justify-between">
                  <span className="text-neutral-500">Bill Number:</span>
                  <span className="font-bold">{editingBill.billNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Payment &amp; Total (Locked):</span>
                  <span className="font-bold">
                    {editingBill.paymentMethod} • ₹{editingBill.totalINR?.toLocaleString('en-IN')}
                  </span>
                </div>
                <p className="text-[10px] text-neutral-400 pt-1">
                  Totals, line items, payment details &amp; stock records remain untouched.
                </p>
              </div>

              {editError && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg text-[11px]">
                  {editError}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase text-neutral-600 mb-1">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={editCustomerName}
                  onChange={(e) => setEditCustomerName(e.target.value)}
                  placeholder="Enter customer full name"
                  maxLength={100}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:border-black"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-neutral-600 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={editCustomerPhone}
                  onChange={(e) => setEditCustomerPhone(e.target.value)}
                  placeholder="Enter 10-digit mobile number"
                  maxLength={30}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:border-black"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-neutral-200">
                <button
                  type="button"
                  onClick={() => setEditingBill(null)}
                  disabled={isSavingEdit}
                  className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-lg font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-4 py-2 bg-black hover:bg-neutral-800 disabled:opacity-50 text-white rounded-lg font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  {isSavingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Customer Info</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe Archive / Delete Yes/No Confirmation Modal */}
      {archivingBill && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 bg-red-950 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span className="font-serif font-bold uppercase tracking-wider text-sm">
                  Delete / Archive Bill?
                </span>
              </div>
              <button
                type="button"
                onClick={() => setArchivingBill(null)}
                className="text-red-200 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 font-mono text-xs text-neutral-900">
              <p className="text-neutral-700 leading-relaxed">
                Are you sure you want to delete (archive) bill <strong>{archivingBill.billNumber}</strong>?
              </p>

              <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-lg space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-neutral-500">Customer:</span>
                  <span className="font-semibold">
                    {resolveBillCustomer(archivingBill).customerName || 'Walk-in Customer'}
                    {resolveBillCustomer(archivingBill).customerPhone
                      ? ` (${resolveBillCustomer(archivingBill).customerPhone})`
                      : ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Amount &amp; Payment:</span>
                  <span className="font-bold">
                    ₹{archivingBill.totalINR?.toLocaleString('en-IN')} ({archivingBill.paymentMethod})
                  </span>
                </div>
              </div>

              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900">
                <strong>Safe Delete (Archive) Guarantee:</strong> Financial totals, payment details, stock movements, and audit history are never permanently erased. Clicking <strong>Yes</strong> safely marks this bill <strong>VOIDED / ARCHIVED</strong> and excludes it from active sales totals.
              </div>

              {archiveError && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg text-[11px]">
                  {archiveError}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase text-neutral-600 mb-1">
                  Reason (Optional)
                </label>
                <input
                  type="text"
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  placeholder="e.g. Duplicate entry or cancelled bill"
                  maxLength={140}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:border-black"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-neutral-200">
                <button
                  type="button"
                  onClick={() => setArchivingBill(null)}
                  disabled={isArchiving}
                  className="px-5 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-lg font-bold cursor-pointer"
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={handleConfirmArchiveBill}
                  disabled={isArchiving}
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  {isArchiving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Yes, Delete</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* End-of-Day Register Closing (Z-Report) Modal */}
      <RegisterClosingModal
        isOpen={isClosingModalOpen}
        onClose={() => setIsClosingModalOpen(false)}
        transactions={transactions}
        cashierName={currentCashierName}
        cashierRole={cashierRole}
        cashierUid={cashierUid}
      />
    </div>
  );
};
