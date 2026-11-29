import React, { useState, useMemo } from 'react';
import {
  Package,
  Layers,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Search,
  Download,
  ChevronDown,
  ChevronUp,
  Plus,
  Minus,
  X,
  Check,
  RefreshCw,
  ArrowUpDown,
  SlidersHorizontal,
  Info,
} from 'lucide-react';
import { Product, OrderDetails, CurrencyConfig } from '../types';
import { updateProductStockInFirestore, getLastFirestoreError } from '../services/firestoreService';

interface StockManagementProps {
  products: Product[];
  orders: OrderDetails[];
  currency: CurrencyConfig;
  onShowNotification: (msg: string, isError?: boolean) => void;
}

export interface StockCalculationItem {
  product: Product;
  initialStock: number;
  unitsSold: number;
  calculatedStock: number;
  currentStock: number;
  stockDifference: number;
  totalRevenueINR: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
  salesBySize: Record<string, number>;
  ordersCount: number;
}

export const StockManagement: React.FC<StockManagementProps> = ({
  products,
  orders,
  currency,
  onShowNotification,
}) => {
  // Search, Category, and Stock Status Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'>('ALL');
  const [sortBy, setSortBy] = useState<'name-asc' | 'stock-asc' | 'stock-desc' | 'sales-desc'>('name-asc');

  // Expanded product row for audit details (preserves units sold, initial allocation, etc.)
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  // Selected product for size-wise stock management modal
  const [selectedProductForSizes, setSelectedProductForSizes] = useState<StockCalculationItem | null>(null);
  const [modalSizeStockDraft, setModalSizeStockDraft] = useState<Record<string, number>>({});
  const [manualTotalStockDraft, setManualTotalStockDraft] = useState<number>(0);
  const [modalCustomSizeInput, setModalCustomSizeInput] = useState('');
  const [isSavingSizeStock, setIsSavingSizeStock] = useState(false);
  const [autoSyncTotalStock, setAutoSyncTotalStock] = useState(true);
  const [modalError, setModalError] = useState<string | null>(null);

  // Derive unique categories from products
  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort();
  }, [products]);

  // Aggregate Sales and Calculate Automated Stock for every product
  const stockItems: StockCalculationItem[] = useMemo(() => {
    const salesMap: Record<string, { count: number; revenueINR: number; ordersCount: number; bySize: Record<string, number> }> = {};

    orders.forEach((order) => {
      if (order.status === 'CANCELLED') return;

      if (order.items && Array.isArray(order.items)) {
        order.items.forEach((item) => {
          const pId = item.product?.id;
          const pName = item.product?.name;
          const qty = Number(item.quantity) || 1;
          const price = Number(item.product?.priceUSD) || 100;
          const priceINR = order.currency === 'USD' ? price * currency.rate : price;

          if (pId) {
            if (!salesMap[pId]) {
              salesMap[pId] = { count: 0, revenueINR: 0, ordersCount: 0, bySize: {} };
            }
            salesMap[pId].count += qty;
            salesMap[pId].revenueINR += priceINR * qty;
            salesMap[pId].ordersCount += 1;

            if (item.selectedSize) {
              salesMap[pId].bySize[item.selectedSize] = (salesMap[pId].bySize[item.selectedSize] || 0) + qty;
            }
          } else if (pName) {
            const matchedProd = products.find((p) => p.name.toLowerCase() === pName.toLowerCase());
            if (matchedProd) {
              const matchedId = matchedProd.id;
              if (!salesMap[matchedId]) {
                salesMap[matchedId] = { count: 0, revenueINR: 0, ordersCount: 0, bySize: {} };
              }
              salesMap[matchedId].count += qty;
              salesMap[matchedId].revenueINR += priceINR * qty;
              salesMap[matchedId].ordersCount += 1;
              if (item.selectedSize) {
                salesMap[matchedId].bySize[item.selectedSize] = (salesMap[matchedId].bySize[item.selectedSize] || 0) + qty;
              }
            }
          }
        });
      }
    });

    return products.map((prod) => {
      const sales = salesMap[prod.id] || { count: 0, revenueINR: 0, ordersCount: 0, bySize: {} };
      const currentStock = typeof prod.stockCount === 'number' ? prod.stockCount : 25;
      const initialStock = typeof prod.initialStock === 'number' ? prod.initialStock : currentStock + sales.count;
      const calculatedStock = Math.max(0, initialStock - sales.count);
      const stockDifference = currentStock - calculatedStock;
      const lowStockThreshold = typeof prod.lowStockThreshold === 'number' ? prod.lowStockThreshold : 5;

      const isOutOfStock = currentStock <= 0;
      const isLowStock = !isOutOfStock && currentStock <= lowStockThreshold;

      return {
        product: prod,
        initialStock,
        unitsSold: sales.count,
        calculatedStock,
        currentStock,
        stockDifference,
        totalRevenueINR: sales.revenueINR,
        lowStockThreshold,
        isLowStock,
        isOutOfStock,
        salesBySize: sales.bySize,
        ordersCount: sales.ordersCount,
      };
    });
  }, [products, orders, currency.rate]);

  // Overall Inventory Metrics (Clean & Compact)
  const overviewStats = useMemo(() => {
    const totalInventoryUnits = stockItems.reduce((sum, item) => sum + item.currentStock, 0);
    const outOfStockCount = stockItems.filter((i) => i.isOutOfStock).length;
    const lowStockCount = stockItems.filter((i) => i.isLowStock).length;
    const inStockCount = stockItems.filter((i) => !i.isOutOfStock && !i.isLowStock).length;
    const totalSoldUnits = stockItems.reduce((sum, item) => sum + item.unitsSold, 0);
    const totalSalesRevenueINR = stockItems.reduce((sum, item) => sum + item.totalRevenueINR, 0);

    return {
      totalProducts: stockItems.length,
      totalInventoryUnits,
      outOfStockCount,
      lowStockCount,
      inStockCount,
      totalSoldUnits,
      totalSalesRevenueINR,
    };
  }, [stockItems]);

  // Filtered & Sorted Stock Items
  const filteredStockItems = useMemo(() => {
    return stockItems
      .filter((item) => {
        // Search filter: product name or SKU
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchName = item.product.name.toLowerCase().includes(q);
          const matchSku = (item.product.sku || '').toLowerCase().includes(q);
          const matchCategory = (item.product.category || '').toLowerCase().includes(q);
          const matchId = item.product.id.toLowerCase().includes(q);
          if (!matchName && !matchSku && !matchCategory && !matchId) return false;
        }

        // Category filter
        if (categoryFilter !== 'ALL' && item.product.category !== categoryFilter) {
          return false;
        }

        // Stock status filter
        if (statusFilter === 'OUT_OF_STOCK' && !item.isOutOfStock) return false;
        if (statusFilter === 'LOW_STOCK' && !item.isLowStock) return false;
        if (statusFilter === 'IN_STOCK' && (item.isLowStock || item.isOutOfStock)) return false;

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name-asc') return a.product.name.localeCompare(b.product.name);
        if (sortBy === 'stock-asc') return a.currentStock - b.currentStock;
        if (sortBy === 'stock-desc') return b.currentStock - a.currentStock;
        if (sortBy === 'sales-desc') return b.unitsSold - a.unitsSold;
        return 0;
      });
  }, [stockItems, searchQuery, categoryFilter, statusFilter, sortBy]);

  // Open Size Stock Modal for a product
  const handleOpenSizeModal = (item: StockCalculationItem) => {
    setSelectedProductForSizes(item);
    const prodSizes = item.product.sizes && item.product.sizes.length > 0
      ? item.product.sizes
      : ['S', 'M', 'L', 'XL'];

    const draft: Record<string, number> = {};
    if (item.product.sizeStock && Object.keys(item.product.sizeStock).length > 0) {
      prodSizes.forEach((sz) => {
        draft[sz] = item.product.sizeStock?.[sz] !== undefined ? item.product.sizeStock[sz] : 0;
      });
      Object.keys(item.product.sizeStock).forEach((k) => {
        draft[k] = item.product.sizeStock![k];
      });
    } else {
      const basePerSize = Math.max(0, Math.floor(item.currentStock / Math.max(1, prodSizes.length)));
      const remainder = item.currentStock % prodSizes.length;
      prodSizes.forEach((sz, idx) => {
        draft[sz] = basePerSize + (idx === 0 ? remainder : 0);
      });
    }

    setModalSizeStockDraft(draft);
    setManualTotalStockDraft(Math.max(0, item.currentStock));
    setAutoSyncTotalStock(true);
    setModalCustomSizeInput('');
    setModalError(null);
  };

  // Adjust size draft (+1 / -1 / direct value)
  const handleModalSizeAdjust = (size: string, delta: number) => {
    setModalSizeStockDraft((prev) => {
      const current = prev[size] !== undefined ? prev[size] : 0;
      const newVal = Math.max(0, current + delta);
      return { ...prev, [size]: newVal };
    });
  };

  const handleModalSizeSet = (size: string, value: number) => {
    setModalSizeStockDraft((prev) => ({
      ...prev,
      [size]: Math.max(0, value),
    }));
  };

  // Add custom size (e.g. "XXS", "3XL")
  const handleAddCustomSize = () => {
    const trimmed = modalCustomSizeInput.trim().toUpperCase();
    if (!trimmed) return;
    if (modalSizeStockDraft[trimmed] !== undefined) {
      onShowNotification(`Size "${trimmed}" already exists.`);
      return;
    }
    setModalSizeStockDraft((prev) => ({
      ...prev,
      [trimmed]: 0,
    }));
    setModalCustomSizeInput('');
  };

  // Remove a size
  const handleRemoveSize = (size: string) => {
    setModalSizeStockDraft((prev) => {
      const copy = { ...prev };
      delete copy[size];
      return copy;
    });
  };

  // Bulk actions in modal
  const handleBulkSetAll = (amount: number) => {
    setModalSizeStockDraft((prev) => {
      const next: Record<string, number> = {};
      Object.keys(prev).forEach((sz) => {
        next[sz] = amount;
      });
      return next;
    });
  };

  const handleBulkAddAll = (delta: number) => {
    setModalSizeStockDraft((prev) => {
      const next: Record<string, number> = {};
      Object.keys(prev).forEach((sz) => {
        next[sz] = Math.max(0, prev[sz] + delta);
      });
      return next;
    });
  };

  // Compute total size stock sum in modal
  const totalModalSizeStock = useMemo(() => {
    return Object.values(modalSizeStockDraft).reduce((sum: number, val: number) => sum + (Number(val) || 0), 0);
  }, [modalSizeStockDraft]);

  // Save Size Stocks to Firestore via atomic partial updateDoc
  const handleSaveSizeStockToFirestore = async () => {
    if (!selectedProductForSizes) return;
    setIsSavingSizeStock(true);
    setModalError(null);

    const activeSizes = Object.keys(modalSizeStockDraft);
    const newTotalStock = autoSyncTotalStock
      ? totalModalSizeStock
      : Math.max(0, Math.floor(Number(manualTotalStockDraft) || 0));

    const success = await updateProductStockInFirestore(selectedProductForSizes.product.id, {
      stockCount: Math.max(0, newTotalStock),
      sizeStock: { ...modalSizeStockDraft },
      sizes: activeSizes.length > 0 ? activeSizes : selectedProductForSizes.product.sizes,
    });
    setIsSavingSizeStock(false);

    if (success) {
      onShowNotification(
        `Saved Successfully! Updated stock for "${selectedProductForSizes.product.name}" (${newTotalStock} total units across ${activeSizes.length} sizes).`
      );
      setSelectedProductForSizes(null);
      setModalError(null);
    } else {
      const errMsg =
        getLastFirestoreError() ||
        'Failed to update stock in database. Please verify your admin Google sign-in and try again.';
      setModalError(errMsg);
      onShowNotification(errMsg, true);
    }
  };

  // Export Stock CSV
  const handleExportStockCSV = () => {
    if (stockItems.length === 0) {
      onShowNotification('No inventory items to export.');
      return;
    }

    const headers = [
      'Product ID',
      'Product Name',
      'SKU',
      'Category',
      'Price (INR)',
      'Total Available Stock',
      'Size Stock Breakdown',
      'Status',
      'Units Sold',
      'Sales Revenue (INR)',
    ];

    const rows = stockItems.map((item) => {
      const sizeBreakdownStr = item.product.sizeStock
        ? Object.entries(item.product.sizeStock)
            .map(([sz, count]) => `${sz}: ${count}`)
            .join(' | ')
        : 'Not Configured';

      return [
        `"${item.product.id}"`,
        `"${item.product.name.replace(/"/g, '""')}"`,
        `"${item.product.sku || 'N/A'}"`,
        `"${item.product.category || 'N/A'}"`,
        item.product.retailPriceINR || Math.round(item.product.priceUSD * currency.rate),
        item.currentStock,
        `"${sizeBreakdownStr}"`,
        item.isOutOfStock ? 'OUT OF STOCK' : item.isLowStock ? 'LOW STOCK' : 'IN STOCK',
        item.unitsSold,
        Math.round(item.totalRevenueINR),
      ];
    });

    const csvContent =
      'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `OX_Inventory_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowNotification('Inventory report exported successfully.');
  };

  return (
    <div id="stock-management-container" className="space-y-6 text-neutral-100">
      {/* 1. TOP HEADER & SUMMARY METRICS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-neutral-800/80">
        <div>
          <h2 className="text-xl sm:text-2xl font-serif text-white tracking-wide">
            INVENTORY MANAGEMENT
          </h2>
          <p className="text-xs text-neutral-400 mt-0.5">
            Real-time stock tracking and size inventory across all catalog items.
          </p>
        </div>

        <button
          type="button"
          id="btn-export-stock-csv"
          onClick={handleExportStockCSV}
          className="self-start sm:self-auto flex items-center space-x-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 px-3.5 py-2 rounded-lg text-xs font-mono transition-colors cursor-pointer"
          title="Export CSV report"
        >
          <Download className="w-3.5 h-3.5 text-neutral-400" />
          <span>EXPORT CSV</span>
        </button>
      </div>

      {/* 4 ESSENTIAL METRICS CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Metric 1: Total Products */}
        <div className="bg-neutral-900/60 p-4 rounded-xl border border-neutral-800/80 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono tracking-wider text-neutral-400 uppercase block">
              TOTAL PRODUCTS
            </span>
            <span className="text-2xl sm:text-3xl font-semibold text-white mt-1 block tracking-tight">
              {overviewStats.totalProducts}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-neutral-800/60 flex items-center justify-center text-neutral-400">
            <Package className="w-4 h-4" />
          </div>
        </div>

        {/* Metric 2: Total Stock Units */}
        <div className="bg-neutral-900/60 p-4 rounded-xl border border-neutral-800/80 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono tracking-wider text-neutral-400 uppercase block">
              TOTAL STOCK UNITS
            </span>
            <span className="text-2xl sm:text-3xl font-semibold text-white mt-1 block tracking-tight">
              {overviewStats.totalInventoryUnits.toLocaleString()}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-neutral-800/60 flex items-center justify-center text-neutral-400">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        {/* Metric 3: Low Stock Products */}
        <div className="bg-neutral-900/60 p-4 rounded-xl border border-neutral-800/80 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono tracking-wider text-neutral-400 uppercase block">
              LOW STOCK
            </span>
            <span className="text-2xl sm:text-3xl font-semibold text-amber-400 mt-1 block tracking-tight">
              {overviewStats.lowStockCount}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-400">
            <AlertTriangle className="w-4 h-4" />
          </div>
        </div>

        {/* Metric 4: Out of Stock Products */}
        <div className="bg-neutral-900/60 p-4 rounded-xl border border-neutral-800/80 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono tracking-wider text-neutral-400 uppercase block">
              OUT OF STOCK
            </span>
            <span className="text-2xl sm:text-3xl font-semibold text-red-400 mt-1 block tracking-tight">
              {overviewStats.outOfStockCount}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-red-500/10 flex items-center justify-center text-red-400">
            <XCircle className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* 2. SEARCH AND FILTERS */}
      <div className="bg-neutral-900/40 p-3 sm:p-4 rounded-xl border border-neutral-800/80 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search Field */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            id="input-stock-search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products by name or SKU..."
            className="w-full pl-9 pr-8 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white p-0.5"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Essential Status Filters */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'IN_STOCK', label: 'In Stock' },
              { id: 'LOW_STOCK', label: 'Low Stock' },
              { id: 'OUT_OF_STOCK', label: 'Out of Stock' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              onClick={() => setStatusFilter(st.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === st.id
                  ? 'bg-neutral-100 text-neutral-950 font-semibold shadow-xs'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {/* Dropdowns: Category & Sort */}
        <div className="flex items-center gap-2">
          {/* Category Dropdown */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-neutral-600 transition-colors cursor-pointer"
          >
            <option value="ALL">All Categories</option>
            {uniqueCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {/* Sort Dropdown */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-neutral-600 transition-colors cursor-pointer"
          >
            <option value="name-asc">Name (A-Z)</option>
            <option value="stock-asc">Lowest Stock</option>
            <option value="stock-desc">Highest Stock</option>
            <option value="sales-desc">Top Sales</option>
          </select>
        </div>
      </div>

      {/* 3. SIMPLIFIED PRODUCT INVENTORY LIST */}
      <div className="bg-neutral-900/40 rounded-xl border border-neutral-800/80 overflow-hidden">
        {filteredStockItems.length === 0 ? (
          <div className="p-12 text-center space-y-2 text-neutral-500">
            <Package className="w-8 h-8 mx-auto text-neutral-600 stroke-1" />
            <p className="text-sm font-medium text-neutral-300">No products match your criteria</p>
            <p className="text-xs">Try adjusting your search terms or filters above.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-800 bg-neutral-900/60 text-neutral-400 text-[11px] font-mono uppercase tracking-wider">
                  <th className="py-3 px-4 font-medium">PRODUCT</th>
                  <th className="py-3 px-4 font-medium">SKU</th>
                  <th className="py-3 px-4 font-medium">PRICE</th>
                  <th className="py-3 px-4 font-medium">AVAILABLE STOCK</th>
                  <th className="py-3 px-4 font-medium">STATUS</th>
                  <th className="py-3 px-4 font-medium text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/60 font-sans">
                {filteredStockItems.map((item) => {
                  const prod = item.product;
                  const priceINR = prod.retailPriceINR || Math.round(prod.priceUSD * currency.rate);
                  const isExpanded = expandedRowId === prod.id;

                  // Compute size summary snippet
                  const sizeKeys = Object.keys(item.salesBySize || {});
                  const configuredSizeStock = prod.sizeStock && Object.keys(prod.sizeStock).length > 0
                    ? prod.sizeStock
                    : null;

                  return (
                    <React.Fragment key={prod.id}>
                      <tr className="hover:bg-neutral-800/30 transition-colors">
                        {/* A. Product Thumbnail & Name */}
                        <td className="py-3 px-4">
                          <div className="flex items-center space-x-3">
                            <img
                              src={prod.images?.[0] || 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?q=80&w=200&auto=format&fit=crop'}
                              alt={prod.name}
                              className="w-10 h-12 object-cover rounded-md bg-neutral-900 border border-neutral-800 shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="font-medium text-white block truncate">
                                {prod.name}
                              </span>
                              <span className="text-[11px] text-neutral-500 font-mono block">
                                {prod.category || 'Apparel'}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* C. SKU */}
                        <td className="py-3 px-4 font-mono text-neutral-300">
                          {prod.sku || <span className="text-neutral-500">—</span>}
                        </td>

                        {/* D. Selling Price */}
                        <td className="py-3 px-4 font-mono text-white">
                          ₹{priceINR.toLocaleString('en-IN')}
                        </td>

                        {/* E. Total Available Stock */}
                        <td className="py-3 px-4">
                          <div className="space-y-0.5">
                            <span className="font-semibold text-white font-mono text-sm">
                              {item.currentStock}{' '}
                              <span className="text-xs text-neutral-500 font-normal">units</span>
                            </span>
                            {configuredSizeStock ? (
                              <div className="text-[10px] font-mono text-neutral-400 truncate max-w-[200px]">
                                {Object.entries(configuredSizeStock)
                                  .map(([s, q]) => `${s}: ${q}`)
                                  .join(' · ')}
                              </div>
                            ) : null}
                          </div>
                        </td>

                        {/* F. Stock Status */}
                        <td className="py-3 px-4">
                          {item.isOutOfStock ? (
                            <span className="inline-flex items-center space-x-1.5 text-xs text-red-400 font-medium font-mono">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" />
                              <span>Out of Stock</span>
                            </span>
                          ) : item.isLowStock ? (
                            <span className="inline-flex items-center space-x-1.5 text-xs text-amber-400 font-medium font-mono">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                              <span>Low Stock</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1.5 text-xs text-emerald-400 font-medium font-mono">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                              <span>In Stock</span>
                            </span>
                          )}
                        </td>

                        {/* G. Actions */}
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end space-x-2">
                            {/* Primary Action: Manage Stock */}
                            <button
                              type="button"
                              onClick={() => handleOpenSizeModal(item)}
                              className="px-3 py-1.5 bg-white hover:bg-neutral-200 text-neutral-950 font-medium text-xs rounded-lg transition-colors cursor-pointer"
                              title="Manage size-wise stock"
                            >
                              Manage Stock
                            </button>

                            {/* Secondary Audit Details Toggle */}
                            <button
                              type="button"
                              onClick={() => setExpandedRowId(isExpanded ? null : prod.id)}
                              className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
                              title={isExpanded ? 'Hide audit details' : 'View audit & sales history'}
                              aria-label="Toggle audit details"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Preserved Audit & Historical Breakdown Row */}
                      {isExpanded && (
                        <tr className="bg-neutral-950/70 border-b border-neutral-800/80">
                          <td colSpan={6} className="py-3 px-6 text-xs font-mono text-neutral-400">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-1">
                              <div>
                                <span className="text-[10px] uppercase text-neutral-500 block">Initial Allocation</span>
                                <span className="text-white font-medium">{item.initialStock} units</span>
                              </div>
                              <div>
                                <span className="text-[10px] uppercase text-neutral-500 block">Units Sold</span>
                                <span className="text-white font-medium">{item.unitsSold} units ({item.ordersCount} orders)</span>
                              </div>
                              <div>
                                <span className="text-[10px] uppercase text-neutral-500 block">Calculated Formula Stock</span>
                                <span className="text-white font-medium">{item.calculatedStock} units</span>
                              </div>
                              <div>
                                <span className="text-[10px] uppercase text-neutral-500 block">Sales Revenue Generated</span>
                                <span className="text-white font-medium">₹{Math.round(item.totalRevenueINR).toLocaleString('en-IN')}</span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. SIZE-WISE STOCK MANAGEMENT MODAL */}
      {selectedProductForSizes && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl max-w-lg w-full p-5 sm:p-6 space-y-5 text-neutral-200 shadow-2xl max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-neutral-800 pb-4">
              <div className="flex items-center space-x-3">
                <img
                  src={selectedProductForSizes.product.images?.[0] || 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?q=80&w=200&auto=format&fit=crop'}
                  alt={selectedProductForSizes.product.name}
                  className="w-12 h-14 object-cover rounded-md border border-neutral-800 bg-neutral-950 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-base font-medium text-white truncate">
                    {selectedProductForSizes.product.name}
                  </h3>
                  <div className="flex items-center space-x-2 text-xs font-mono text-neutral-400 mt-0.5">
                    <span>SKU: {selectedProductForSizes.product.sku || 'N/A'}</span>
                    <span>·</span>
                    <span>
                      ₹{(
                        selectedProductForSizes.product.retailPriceINR ||
                        Math.round(selectedProductForSizes.product.priceUSD * currency.rate)
                      ).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setSelectedProductForSizes(null)}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Inline Error Alert inside Modal */}
            {modalError && (
              <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 flex items-start space-x-2.5 text-xs font-mono text-red-200">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{modalError}</span>
              </div>
            )}

            {/* Total Available Stock Display / Manual Override */}
            <div className="bg-neutral-950/60 p-3.5 rounded-lg border border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-mono text-neutral-400 uppercase block">
                  Total Available Stock
                </span>
                {autoSyncTotalStock ? (
                  <span className="text-xl font-semibold text-white font-mono mt-0.5 block">
                    {totalModalSizeStock} <span className="text-xs text-neutral-500 font-normal">units</span>
                  </span>
                ) : (
                  <div className="inline-flex items-center space-x-1.5 bg-neutral-900 border border-neutral-700 rounded-md p-1 mt-1">
                    <button
                      type="button"
                      onClick={() => setManualTotalStockDraft((prev) => Math.max(0, prev - 1))}
                      className="p-1 hover:bg-neutral-800 rounded text-neutral-300 hover:text-white transition-colors cursor-pointer"
                      title="Decrease Total Stock"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={manualTotalStockDraft}
                      onChange={(e) => setManualTotalStockDraft(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      className="w-16 text-center text-sm font-bold font-mono text-amber-400 bg-transparent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setManualTotalStockDraft((prev) => prev + 1)}
                      className="p-1 hover:bg-neutral-800 rounded text-neutral-300 hover:text-white transition-colors cursor-pointer"
                      title="Increase Total Stock"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] text-neutral-400 pr-1.5 font-mono">units</span>
                  </div>
                )}
              </div>

              <label className="flex items-center space-x-2 cursor-pointer select-none text-xs text-neutral-300">
                <input
                  type="checkbox"
                  checked={autoSyncTotalStock}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    if (!checked) {
                      setManualTotalStockDraft(totalModalSizeStock);
                    }
                    setAutoSyncTotalStock(checked);
                  }}
                  className="w-4 h-4 rounded text-white bg-neutral-800 border-neutral-700 focus:ring-0 cursor-pointer accent-white"
                />
                <span>Auto-sync total from sizes</span>
              </label>
            </div>

            {/* Simple Size Table */}
            <div className="space-y-2">
              <div className="border border-neutral-800 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="bg-neutral-950/80 border-b border-neutral-800 text-neutral-400 uppercase text-[11px]">
                      <th className="py-2.5 px-3 font-medium">Size</th>
                      <th className="py-2.5 px-3 font-medium">Available Stock</th>
                      <th className="py-2.5 px-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/60">
                    {Object.keys(modalSizeStockDraft).map((size) => {
                      const qty = modalSizeStockDraft[size] !== undefined ? modalSizeStockDraft[size] : 0;
                      const isOOS = qty <= 0;

                      return (
                        <tr key={size} className="hover:bg-neutral-800/20">
                          {/* Size */}
                          <td className="py-2.5 px-3 font-bold text-white">
                            {size}
                          </td>

                          {/* Available Stock */}
                          <td className="py-2.5 px-3">
                            <div className="flex items-center space-x-2">
                              <div className="inline-flex items-center space-x-1 bg-neutral-950 border border-neutral-800 rounded-md p-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleModalSizeAdjust(size, -1)}
                                  className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white transition-colors cursor-pointer"
                                  title="Decrease"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  value={qty}
                                  onChange={(e) => handleModalSizeSet(size, parseInt(e.target.value) || 0)}
                                  className="w-12 text-center text-xs font-semibold text-white bg-transparent focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleModalSizeAdjust(size, 1)}
                                  className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white transition-colors cursor-pointer"
                                  title="Increase"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>

                              {isOOS && (
                                <span className="text-[10px] text-red-400 font-medium">
                                  Out of Stock
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Action */}
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex items-center justify-end space-x-1.5">
                              <button
                                type="button"
                                onClick={() => handleModalSizeSet(size, 0)}
                                className="px-2 py-1 text-[11px] text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors cursor-pointer"
                                title="Set to 0"
                              >
                                Set 0
                              </button>
                              <button
                                type="button"
                                onClick={() => handleModalSizeAdjust(size, 5)}
                                className="px-2 py-1 text-[11px] text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors cursor-pointer"
                                title="Add 5"
                              >
                                +5
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveSize(size)}
                                className="p-1 text-neutral-500 hover:text-red-400 rounded transition-colors cursor-pointer"
                                title="Remove size"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Add Custom Size Field */}
              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="text"
                  value={modalCustomSizeInput}
                  onChange={(e) => setModalCustomSizeInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddCustomSize()}
                  placeholder="Add custom size (e.g. XXL, 3XL)..."
                  className="flex-1 px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
                />
                <button
                  type="button"
                  onClick={handleAddCustomSize}
                  className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-mono rounded-lg transition-colors cursor-pointer"
                >
                  Add Size
                </button>
              </div>
            </div>

            {/* Quick Bulk Presets */}
            <div className="flex items-center justify-between text-xs text-neutral-400 pt-1">
              <span>Quick Presets:</span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => handleBulkSetAll(5)}
                  className="hover:text-white transition-colors cursor-pointer underline text-[11px]"
                >
                  Set all to 5
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => handleBulkSetAll(10)}
                  className="hover:text-white transition-colors cursor-pointer underline text-[11px]"
                >
                  Set all to 10
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => handleBulkSetAll(0)}
                  className="text-red-400 hover:text-red-300 transition-colors cursor-pointer underline text-[11px]"
                >
                  Zero all (OOS)
                </button>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end space-x-2.5 pt-3 border-t border-neutral-800">
              <button
                type="button"
                onClick={() => setSelectedProductForSizes(null)}
                className="px-3.5 py-2 text-neutral-400 hover:text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSaveSizeStockToFirestore}
                disabled={isSavingSizeStock}
                className="flex items-center space-x-1.5 px-4 py-2 bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSavingSizeStock ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Changes</span>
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
