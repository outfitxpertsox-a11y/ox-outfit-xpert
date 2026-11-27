import React, { useState, useMemo } from 'react';
import {
  Boxes,
  Search,
  Filter,
  Plus,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  X,
  ArrowLeft,
  Barcode,
  Tag,
  ShieldAlert,
  Save,
  Layers,
  ShoppingBag,
  ExternalLink,
  Truck,
  Building2,
} from 'lucide-react';
import { Product } from '../../types';
import {
  executeStockAdjustment,
  executeBatchRestockTransaction,
  getProductEffectivePriceINR,
  generateUniqueOXBarcode,
  generateUniqueOXSKU,
  validateUniqueBarcodeAndSKU,
} from '../../services/posService';
import { saveProductToFirestore } from '../../services/firestoreService';
import { Code128Barcode } from '../../utils/barcodeGenerator';
import { WholesalerPurchaseModal } from './WholesalerPurchaseModal';
import { WholesalerPurchaseLedgerModal } from './WholesalerPurchaseLedgerModal';

interface GarmentStockManagerProps {
  products: Product[];
  cashierRole?: string;
  cashierName?: string;
  cashierUid?: string;
  onBackToBilling: () => void;
}

export const GarmentStockManager: React.FC<GarmentStockManagerProps> = ({
  products,
  cashierRole = 'CASHIER',
  cashierName = 'Store Cashier',
  cashierUid = 'pos-terminal-01',
  onBackToBilling,
}) => {
  const isSuperAdmin = cashierRole === 'SUPER_ADMIN' || cashierRole === 'STORE_MANAGER' || cashierRole === 'MANAGER';

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [stockStatusFilter, setStockStatusFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'>('ALL');

  // Batch Restock (Inward Receiving) State
  const [isRestockModalOpen, setIsRestockModalOpen] = useState(false);
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);
  const [restockQuantities, setRestockQuantities] = useState<Record<string, number>>({});
  const [restockNotes, setRestockNotes] = useState<string>('');
  const [isRestocking, setIsRestocking] = useState(false);
  const [restockErrorMessage, setRestockErrorMessage] = useState<string | null>(null);

  // Adjustment Modal State (Store Managers & Super Admins)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedSize, setSelectedSize] = useState<string>('M');
  const [targetStock, setTargetStock] = useState<number>(0);
  const [adjustmentReason, setAdjustmentReason] = useState<string>('Physical stock count audit');
  const [editName, setEditName] = useState<string>('');
  const [editCategory, setEditCategory] = useState<string>('');
  const [editSubtitle, setEditSubtitle] = useState<string>('');
  const [editSellingPrice, setEditSellingPrice] = useState<string>('');
  const [editCostPrice, setEditCostPrice] = useState<string>('');
  const [editSku, setEditSku] = useState<string>('');
  const [editBarcode, setEditBarcode] = useState<string>('');
  const [newCustomSize, setNewCustomSize] = useState<string>('');

  // Wholesaler Inward Purchase State
  const [isWholesalerModalOpen, setIsWholesalerModalOpen] = useState(false);
  const [isWholesalerLedgerOpen, setIsWholesalerLedgerOpen] = useState(false);
  const [wholesalerProduct, setWholesalerProduct] = useState<Product | null>(null);

  // Processing state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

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
      // Category
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) {
        return false;
      }

      // Stock status
      const totalStock = typeof p.stockCount === 'number' ? p.stockCount : 0;
      const threshold = p.lowStockThreshold || 5;

      if (stockStatusFilter === 'OUT_OF_STOCK' && totalStock > 0) return false;
      if (stockStatusFilter === 'LOW_STOCK' && (totalStock === 0 || totalStock > threshold)) return false;
      if (stockStatusFilter === 'IN_STOCK' && totalStock === 0) return false;

      // Text search
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim();
        const matchesName = p.name.toLowerCase().includes(query);
        const matchesSku = p.sku ? p.sku.toLowerCase().includes(query) : false;
        const matchesBarcode = p.barcode ? p.barcode.toLowerCase().includes(query) : false;
        const matchesCategory = p.category ? p.category.toLowerCase().includes(query) : false;
        const matchesSubtitle = p.subtitle ? p.subtitle.toLowerCase().includes(query) : false;

        if (!matchesName && !matchesSku && !matchesBarcode && !matchesCategory && !matchesSubtitle) {
          return false;
        }
      }

      return true;
    });
  }, [products, selectedCategory, stockStatusFilter, searchTerm]);

  // Open Adjustment Modal
  const handleOpenAdjustment = (product: Product, sizeToSelect?: string) => {
    if (!isSuperAdmin) {
      showToast('Stock adjustments and cost editing are restricted to Super Admin.');
      return;
    }

    const availableSizes =
      product.sizes && product.sizes.length > 0
        ? product.sizes
        : ['S', 'M', 'L', 'XL'];
    const initialSize = sizeToSelect || availableSizes[0] || 'M';
    const currentStockForSize =
      product.sizeStock && product.sizeStock[initialSize] !== undefined
        ? product.sizeStock[initialSize]
        : 0;

    setSelectedProduct(product);
    setSelectedSize(initialSize);
    setTargetStock(currentStockForSize);
    setAdjustmentReason('Physical stock count audit');
    setEditName(product.name || '');
    setEditCategory(product.category || 'TOPS');
    setEditSubtitle(product.subtitle || '');
    setEditSellingPrice(String(getProductEffectivePriceINR(product)));
    setEditCostPrice(product.costPriceINR !== undefined ? String(product.costPriceINR) : '');
    setEditSku(product.sku || '');
    setEditBarcode(product.barcode || '');
    setErrorMessage(null);
  };

  // Change selected size inside modal
  const handleSizeChangeInModal = (size: string) => {
    setSelectedSize(size);
    if (selectedProduct) {
      const currentStock =
        selectedProduct.sizeStock && selectedProduct.sizeStock[size] !== undefined
          ? selectedProduct.sizeStock[size]
          : 0;
      setTargetStock(currentStock);
    }
  };

  // Add custom size to product dynamically
  const handleAddCustomSizeToModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomSize.trim() || !selectedProduct) return;
    const cleanSize = newCustomSize.trim().toUpperCase();

    const currentSizes = selectedProduct.sizes || ['S', 'M', 'L', 'XL'];
    if (!currentSizes.includes(cleanSize)) {
      const updatedSizes = [...currentSizes, cleanSize];
      setSelectedProduct({
        ...selectedProduct,
        sizes: updatedSizes,
      });
      setSelectedSize(cleanSize);
      setTargetStock(0);
      showToast(`Added size "${cleanSize}" to garment`);
    } else {
      setSelectedSize(cleanSize);
    }
    setNewCustomSize('');
  };

  // Generate unique Code-128 barcode
  const handleAutoGenerateBarcode = async () => {
    try {
      const code = await generateUniqueOXBarcode();
      setEditBarcode(code);
      showToast(`Generated Unique Code-128: ${code}`);
    } catch (err: any) {
      setErrorMessage('Failed to generate barcode');
    }
  };

  // Generate unique SKU
  const handleAutoGenerateSKU = async () => {
    if (!selectedProduct) return;
    try {
      const sku = await generateUniqueOXSKU(selectedProduct.category);
      setEditSku(sku);
      showToast(`Generated Unique SKU: ${sku}`);
    } catch (err: any) {
      setErrorMessage('Failed to generate SKU');
    }
  };

  // Submit Stock Adjustment to Firestore
  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !isSuperAdmin) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      // Validate uniqueness across Firestore products
      if (editBarcode.trim() || editSku.trim()) {
        const validation = await validateUniqueBarcodeAndSKU({
          currentProductId: selectedProduct.id,
          barcode: editBarcode.trim() || undefined,
          sku: editSku.trim() || undefined,
        });

        if (!validation.isBarcodeUnique) {
          setErrorMessage(
            `Barcode "${editBarcode}" is already assigned to "${validation.barcodeConflictName}". Please use a unique barcode.`
          );
          setIsSubmitting(false);
          return;
        }

        if (!validation.isSkuUnique) {
          setErrorMessage(
            `SKU "${editSku}" is already assigned to "${validation.skuConflictName}". Please use a unique SKU.`
          );
          setIsSubmitting(false);
          return;
        }
      }

      const parsedSellingPrice = Number(editSellingPrice);
      const parsedCostPrice = editCostPrice ? Number(editCostPrice) : undefined;

      const adjustedStock = Math.max(0, targetStock);
      const adjustmentResult = await executeStockAdjustment({
        productId: selectedProduct.id,
        size: selectedSize,
        newStock: adjustedStock,
        reason: adjustmentReason.trim() || 'Physical inventory reconciliation',
        performedBy: cashierName,
        staffId: cashierUid || 'admin-01',
        retailPriceINR: parsedSellingPrice > 0 ? parsedSellingPrice : undefined,
        costPriceINR: parsedCostPrice,
        sku: editSku.trim() || undefined,
        barcode: editBarcode.trim() || undefined,
        newSizesList: selectedProduct.sizes,
      });

      // Update product name, category, and subtitle if modified (preserving the freshly adjusted stock)
      if (
        (editName.trim() && editName.trim() !== selectedProduct.name) ||
        (editCategory.trim() && editCategory.trim() !== selectedProduct.category) ||
        editSubtitle !== selectedProduct.subtitle
      ) {
        const updatedSizeStock = {
          ...(selectedProduct.sizeStock || {}),
          [selectedSize]: adjustedStock,
        };
        const saved = await saveProductToFirestore({
          ...selectedProduct,
          name: editName.trim() || selectedProduct.name,
          category: (editCategory.trim() || selectedProduct.category) as any,
          subtitle: editSubtitle.trim() || selectedProduct.subtitle,
          retailPriceINR: parsedSellingPrice > 0 ? parsedSellingPrice : selectedProduct.retailPriceINR,
          priceUSD: parsedSellingPrice > 0 ? parsedSellingPrice : selectedProduct.priceUSD,
          costPriceINR: parsedCostPrice ?? selectedProduct.costPriceINR,
          sku: editSku.trim() || selectedProduct.sku,
          barcode: editBarcode.trim() || selectedProduct.barcode,
          stockCount: adjustmentResult.newTotalStock,
          sizeStock: updatedSizeStock,
        });
        if (!saved) {
          throw new Error('Stock was adjusted, but saving updated product details failed.');
        }
      }

      showToast(`Stock updated for ${selectedProduct.name} (Size: ${selectedSize})`);
      setSelectedProduct(null);
    } catch (err: any) {
      console.error('Adjustment error:', err);
      setErrorMessage(err.message || 'Failed to adjust stock. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Restock Modal
  const handleOpenRestock = (product: Product) => {
    setRestockProduct(product);
    const initialQtys: Record<string, number> = {};
    const availableSizes =
      product.sizes && product.sizes.length > 0
        ? product.sizes
        : ['S', 'M', 'L', 'XL'];
    availableSizes.forEach((s) => {
      initialQtys[s] = 0;
    });
    setRestockQuantities(initialQtys);
    setRestockNotes('');
    setRestockErrorMessage(null);
    setIsRestockModalOpen(true);
  };

  // Modify restock quantity for size
  const handleRestockQtyChange = (size: string, val: number) => {
    setRestockQuantities((prev) => ({
      ...prev,
      [size]: Math.max(0, Math.floor(val || 0)),
    }));
  };

  // Quick increment for size
  const handleQuickAddRestock = (size: string, amount: number) => {
    setRestockQuantities((prev) => ({
      ...prev,
      [size]: Math.max(0, (prev[size] || 0) + amount),
    }));
  };

  // Bulk add to all sizes
  const handleBulkAddRestock = (amount: number) => {
    setRestockQuantities((prev) => {
      const next: Record<string, number> = {};
      Object.keys(prev).forEach((size) => {
        next[size] = (prev[size] || 0) + amount;
      });
      return next;
    });
  };

  // Clear restock quantities
  const handleClearRestockQuantities = () => {
    setRestockQuantities((prev) => {
      const next: Record<string, number> = {};
      Object.keys(prev).forEach((size) => {
        next[size] = 0;
      });
      return next;
    });
  };

  // Calculate total incoming restock units
  const totalIncomingUnits = useMemo(() => {
    return Object.values(restockQuantities).reduce<number>(
      (sum, q) => sum + (Number(q) || 0),
      0
    );
  }, [restockQuantities]);

  // Submit batch restock
  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockProduct) return;

    if (totalIncomingUnits <= 0) {
      setRestockErrorMessage('Please enter at least 1 unit to receive in stock.');
      return;
    }

    setIsRestocking(true);
    setRestockErrorMessage(null);

    try {
      await executeBatchRestockTransaction({
        productId: restockProduct.id,
        sizeAdditions: restockQuantities,
        cashierUid: cashierUid || 'pos-terminal-01',
        cashierName,
        batchNote: restockNotes.trim() || undefined,
      });

      showToast(`Successfully received +${totalIncomingUnits} pcs into stock for ${restockProduct.name}!`);
      setIsRestockModalOpen(false);
      setRestockProduct(null);
    } catch (err: any) {
      console.error('Batch restock error:', err);
      setRestockErrorMessage(err.message || 'Failed to process inward batch restock.');
    } finally {
      setIsRestocking(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-neutral-100 overflow-hidden font-sans select-none">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 right-6 z-50 bg-neutral-900 text-white border border-neutral-700 px-5 py-3 rounded-xl shadow-2xl font-mono text-xs flex items-center space-x-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. TOP HEADER & SUMMARY BAR */}
      <div className="bg-white border-b border-neutral-200 px-6 py-4 flex-shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 bg-neutral-900 text-white text-[10px] font-mono tracking-widest uppercase rounded">
                INVENTORY CONTROL
              </span>
              <span className="text-neutral-400 text-xs font-mono">• Garment Size Matrix</span>
            </div>
            <h2 className="text-xl font-serif font-bold text-neutral-900 mt-1">
              Garment Size-Stock Management
            </h2>
            <p className="text-xs font-mono text-neutral-500 mt-0.5">
              Live size-level inventory shared instantaneously between store counter and online boutique.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            {!isSuperAdmin && (
              <div className="px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs font-mono flex items-center space-x-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                <span>Read-Only View (Billing Staff)</span>
              </div>
            )}
            <button
              onClick={() => {
                setWholesalerProduct(products[0] || null);
                setIsWholesalerModalOpen(true);
              }}
              className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-black font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs uppercase tracking-wider"
              title="Receive inward stock from wholesaler/mill and record purchase cost"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>+ Wholesaler Inward</span>
            </button>
            <button
              onClick={() => setIsWholesalerLedgerOpen(true)}
              className="px-3.5 py-2 bg-white hover:bg-neutral-100 text-neutral-800 border border-neutral-300 font-mono text-xs font-semibold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs"
              title="View past wholesaler purchases and invoice history"
            >
              <Building2 className="w-3.5 h-3.5 text-neutral-600" />
              <span>Wholesale Ledger</span>
            </button>
            <button
              onClick={() => {
                if (products.length > 0) {
                  handleOpenRestock(products[0]);
                }
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs"
              title="Receive inward shipment of garments"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Restock</span>
            </button>
            <button
              onClick={onBackToBilling}
              className="px-3.5 py-2 bg-neutral-900 hover:bg-black text-white font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Back to Billing</span>
            </button>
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
            placeholder="Search garment name, SKU, Barcode, category..."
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

        {/* Filter Chips */}
        <div className="flex items-center space-x-2 flex-wrap gap-y-2">
          {/* Category Filter */}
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

          {/* Stock Status Filter */}
          <div className="inline-flex rounded-lg border border-neutral-300 bg-white p-0.5 text-xs font-mono">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'IN_STOCK', label: 'In Stock' },
              { id: 'LOW_STOCK', label: 'Low Stock (≤5)' },
              { id: 'OUT_OF_STOCK', label: 'Out of Stock' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setStockStatusFilter(f.id as any)}
                className={`px-2.5 py-1.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                  stockStatusFilter === f.id
                    ? 'bg-neutral-900 text-white shadow-xs'
                    : 'text-neutral-600 hover:text-black'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3. GARMENT CATALOG & SIZE MATRIX TABLE */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {filteredProducts.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center bg-white rounded-xl border border-neutral-200 p-8 space-y-3">
            <div className="w-12 h-12 bg-neutral-100 rounded-full flex items-center justify-center text-neutral-400">
              <Boxes className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold font-mono text-neutral-800 uppercase tracking-wider">
                No Garments Found
              </h4>
              <p className="text-xs text-neutral-500 font-mono mt-1">
                No garments match your current search or stock filters.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredProducts.map((product) => {
              const sellingPriceINR = getProductEffectivePriceINR(product);
              const totalStock = typeof product.stockCount === 'number' ? product.stockCount : 0;
              const availableSizes =
                product.sizes && product.sizes.length > 0
                  ? product.sizes
                  : ['S', 'M', 'L', 'XL'];

              return (
                <div
                  key={product.id}
                  className="bg-white rounded-xl border border-neutral-200 p-4 shadow-xs hover:border-neutral-400 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  {/* Left: Garment Identity & Thumbnail */}
                  <div className="flex items-center space-x-3.5 min-w-[280px]">
                    <div className="w-14 h-16 bg-neutral-100 rounded-lg overflow-hidden border border-neutral-200 flex-shrink-0">
                      {product.images && product.images[0] ? (
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-neutral-400">
                          <Boxes className="w-5 h-5" />
                        </div>
                      )}
                    </div>

                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center space-x-1.5">
                        <span className="px-1.5 py-0.2 bg-neutral-100 text-neutral-600 rounded text-[9px] font-mono uppercase font-bold">
                          {product.category}
                        </span>
                        {product.sku && (
                          <span className="text-[10px] font-mono text-neutral-400">
                            SKU: {product.sku}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-neutral-900 truncate font-serif">
                        {product.name}
                      </h4>
                      <div className="flex items-center space-x-3 text-xs font-mono">
                        <span className="text-neutral-900 font-bold">
                          ₹{sellingPriceINR.toLocaleString('en-IN')}
                        </span>
                        {isSuperAdmin && typeof product.costPriceINR === 'number' && (
                          <span className="text-[10px] text-neutral-400">
                            Cost: ₹{product.costPriceINR.toLocaleString('en-IN')}
                          </span>
                        )}
                        {product.barcode && (
                          <span className="text-[10px] text-neutral-400">
                            BAR: {product.barcode}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Middle: Interactive Garment Size Matrix */}
                  <div className="flex-1 flex flex-col space-y-1.5">
                    <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                      Size-Wise Stock Breakdown:
                    </span>
                    <div className="flex items-center flex-wrap gap-1.5">
                      {availableSizes.map((size) => {
                        const sizeStock =
                          product.sizeStock && product.sizeStock[size] !== undefined
                            ? product.sizeStock[size]
                            : 0;

                        const badgeColor =
                          sizeStock === 0
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : sizeStock <= 3
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-neutral-50 text-neutral-800 border-neutral-300';

                        return (
                          <button
                            key={size}
                            disabled={!isSuperAdmin}
                            onClick={() => handleOpenAdjustment(product, size)}
                            title={isSuperAdmin ? `Click to adjust stock for size ${size}` : `Size ${size}: ${sizeStock} in stock`}
                            className={`px-2.5 py-1 rounded border text-xs font-mono flex items-center space-x-1.5 transition-all ${badgeColor} ${
                              isSuperAdmin
                                ? 'hover:border-black cursor-pointer hover:shadow-xs'
                                : 'cursor-default'
                            }`}
                          >
                            <span className="font-bold">{size}:</span>
                            <span>{sizeStock}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right: Total Stock & Actions */}
                  <div className="flex items-center justify-between md:justify-end space-x-4 border-t md:border-t-0 pt-2 md:pt-0 border-neutral-100 flex-shrink-0 font-mono">
                    <div className="text-right">
                      <span className="text-[10px] text-neutral-400 uppercase block">Total Stock</span>
                      <span
                        className={`text-base font-bold ${
                          totalStock === 0
                            ? 'text-red-600'
                            : totalStock <= 5
                            ? 'text-amber-600'
                            : 'text-neutral-900'
                        }`}
                      >
                        {totalStock} {totalStock === 1 ? 'pc' : 'pcs'}
                      </span>
                    </div>

                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => {
                          setWholesalerProduct(product);
                          setIsWholesalerModalOpen(true);
                        }}
                        className="px-3 py-2 bg-amber-400 hover:bg-amber-300 text-black rounded-lg text-xs font-mono font-semibold flex items-center space-x-1.5 cursor-pointer shadow-xs transition-colors"
                        title="Record inward purchase from wholesaler for this garment"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Wholesale Inward</span>
                      </button>

                      <button
                        onClick={() => handleOpenRestock(product)}
                        className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-mono font-semibold flex items-center space-x-1.5 cursor-pointer shadow-xs transition-colors"
                        title="Receive new stock for this garment"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Restock</span>
                      </button>

                      {isSuperAdmin && (
                        <button
                          onClick={() => handleOpenAdjustment(product)}
                          className="px-3 py-2 bg-neutral-900 hover:bg-black text-white rounded-lg text-xs font-mono font-semibold flex items-center space-x-1.5 cursor-pointer shadow-xs transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                          <span>Edit / Adjust</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. STOCK ADJUSTMENT MODAL (SUPER_ADMIN ONLY) */}
      {selectedProduct && isSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-neutral-900 text-white flex items-center justify-between flex-shrink-0">
              <div className="flex items-center space-x-2">
                <Boxes className="w-4 h-4 text-amber-400" />
                <span className="font-serif font-bold uppercase tracking-wider text-sm">
                  ADJUST GARMENT INVENTORY
                </span>
              </div>
              <button
                onClick={() => setSelectedProduct(null)}
                className="text-neutral-400 hover:text-white p-1 rounded transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleSaveAdjustment} className="flex-1 overflow-y-auto p-6 space-y-4 font-mono text-xs text-neutral-900">
              {errorMessage && (
                <div className="p-3 bg-red-50 text-red-700 rounded-lg border border-red-200 text-xs">
                  {errorMessage}
                </div>
              )}

              {/* Product Header */}
              <div className="flex items-center space-x-3 pb-3 border-b border-neutral-200">
                <div className="w-12 h-14 bg-neutral-100 rounded border border-neutral-200 overflow-hidden flex-shrink-0">
                  {selectedProduct.images?.[0] ? (
                    <img
                      src={selectedProduct.images[0]}
                      alt={selectedProduct.name}
                      className="w-full h-full object-cover"
                    />
                  ) : null}
                </div>
                <div>
                  <h4 className="font-bold text-sm font-serif text-neutral-900">{selectedProduct.name}</h4>
                  <p className="text-[11px] text-neutral-500">{selectedProduct.category} • Current Total: {selectedProduct.stockCount || 0} pcs</p>
                </div>
              </div>

              {/* Editable Product Metadata (Self-Management) */}
              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 space-y-2.5">
                <span className="font-bold text-[10px] uppercase tracking-wider text-neutral-500 block">
                  Garment Catalog Details (Self-Editable)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] uppercase text-neutral-500 block mb-1">Product Name</label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full bg-white border border-neutral-300 rounded px-2.5 py-1 text-xs font-mono font-bold text-neutral-900 focus:outline-none focus:border-black"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-neutral-500 block mb-1">Category</label>
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="w-full bg-white border border-neutral-300 rounded px-2.5 py-1 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                    >
                      {categoriesList.filter((c) => c !== 'ALL').map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-neutral-500 block mb-1">Brand / Subtitle</label>
                    <input
                      type="text"
                      value={editSubtitle}
                      onChange={(e) => setEditSubtitle(e.target.value)}
                      placeholder="e.g. LUXURY CAPSULE"
                      className="w-full bg-white border border-neutral-300 rounded px-2.5 py-1 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                    />
                  </div>
                </div>
              </div>

              {/* Select Size to Adjust */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 block">
                  Select Size to Adjust:
                </label>
                <div className="flex items-center flex-wrap gap-1.5">
                  {(selectedProduct.sizes || ['S', 'M', 'L', 'XL']).map((size) => {
                    const count = selectedProduct.sizeStock?.[size] ?? 0;
                    const isSelected = selectedSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => handleSizeChangeInModal(size)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-black text-white border-black shadow-xs'
                            : 'bg-neutral-50 text-neutral-700 border-neutral-300 hover:border-neutral-500'
                        }`}
                      >
                        {size} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Add Custom Size dynamically */}
              <div className="pt-1">
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    placeholder="Add custom size (e.g. XXL, 32, 34)..."
                    value={newCustomSize}
                    onChange={(e) => setNewCustomSize(e.target.value)}
                    className="flex-1 bg-neutral-50 border border-neutral-300 rounded-lg px-3 py-1.5 text-xs font-mono uppercase"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomSizeToModal}
                    className="px-3 py-1.5 bg-neutral-200 hover:bg-neutral-300 text-neutral-800 rounded-lg text-xs font-mono font-bold cursor-pointer"
                  >
                    + Add Size
                  </button>
                </div>
              </div>

              {/* New Stock Input */}
              <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs">Target Physical Stock for Size {selectedSize}:</span>
                  <span className="text-[11px] text-neutral-500">
                    Current: {selectedProduct.sizeStock?.[selectedSize] ?? 0} pcs
                  </span>
                </div>

                <div className="flex items-center space-x-3">
                  <input
                    type="number"
                    min="0"
                    required
                    value={targetStock}
                    onChange={(e) => setTargetStock(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-32 bg-white border border-neutral-300 rounded-lg px-3 py-2 text-base font-bold font-mono text-neutral-900 focus:outline-none focus:border-black"
                  />
                  <span className="text-xs text-neutral-500 font-mono">
                    Change:{' '}
                    <strong
                      className={
                        targetStock - (selectedProduct.sizeStock?.[selectedSize] ?? 0) >= 0
                          ? 'text-emerald-700'
                          : 'text-red-600'
                      }
                    >
                      {targetStock - (selectedProduct.sizeStock?.[selectedSize] ?? 0) >= 0 ? '+' : ''}
                      {targetStock - (selectedProduct.sizeStock?.[selectedSize] ?? 0)} pcs
                    </strong>
                  </span>
                </div>
              </div>

              {/* Mandatory Reason for Audit Log */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 block">
                  Mandatory Audit Reason: <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Physical inventory count reconciliation, Restock from factory"
                  value={adjustmentReason}
                  onChange={(e) => setAdjustmentReason(e.target.value)}
                  className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs font-mono text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-black"
                />
                <span className="text-[10px] text-neutral-400 block">
                  This reason is permanently recorded in the immutable Stock Movements ledger.
                </span>
              </div>

              {/* Garment Pricing & Barcode Extension */}
              <div className="pt-2 border-t border-neutral-200 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block mb-1">
                    Selling Price (₹ INR):
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editSellingPrice}
                    onChange={(e) => setEditSellingPrice(e.target.value)}
                    placeholder="e.g. 2990"
                    className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block mb-1">
                    Cost Price (₹ INR):
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editCostPrice}
                    onChange={(e) => setEditCostPrice(e.target.value)}
                    placeholder="e.g. 1400"
                    className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block">
                      SKU Code:
                    </label>
                    <button
                      type="button"
                      onClick={handleAutoGenerateSKU}
                      className="text-[10px] font-mono text-amber-700 hover:text-black font-bold cursor-pointer"
                    >
                      + Auto-Gen SKU
                    </button>
                  </div>
                  <input
                    type="text"
                    value={editSku}
                    onChange={(e) => setEditSku(e.target.value.toUpperCase())}
                    placeholder="e.g. OX-WHT-SHIRT"
                    className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black uppercase"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block">
                      Barcode (Code-128 / EAN):
                    </label>
                    <button
                      type="button"
                      onClick={handleAutoGenerateBarcode}
                      className="text-[10px] font-mono text-amber-700 hover:text-black font-bold cursor-pointer"
                    >
                      + Auto-Gen Code-128
                    </button>
                  </div>
                  <input
                    type="text"
                    value={editBarcode}
                    onChange={(e) => setEditBarcode(e.target.value)}
                    placeholder="e.g. OX849201"
                    className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                  />
                  {editBarcode && (
                    <div className="mt-2 p-2 bg-white border border-neutral-200 rounded text-center">
                      <Code128Barcode value={editBarcode} height={28} showValue={true} />
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-neutral-200 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 rounded-lg font-mono text-xs font-bold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !adjustmentReason.trim()}
                  className="px-5 py-2 bg-black hover:bg-neutral-800 text-white rounded-lg font-mono text-xs font-bold transition-all shadow-md flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5 text-amber-400" />
                  <span>{isSubmitting ? 'Saving Atomically...' : 'Save & Record Audit'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. BATCH STOCK INWARD (RESTOCK) MODAL */}
      {isRestockModalOpen && restockProduct && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-neutral-900 text-white flex items-center justify-between flex-shrink-0">
              <div className="flex items-center space-x-2">
                <Boxes className="w-4 h-4 text-emerald-400" />
                <span className="font-serif font-bold uppercase tracking-wider text-sm">
                  BATCH STOCK INWARD (RESTOCK)
                </span>
              </div>
              <button
                onClick={() => {
                  setIsRestockModalOpen(false);
                  setRestockProduct(null);
                }}
                className="text-neutral-400 hover:text-white p-1 rounded transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleConfirmRestock} className="flex-1 overflow-y-auto p-6 space-y-4 font-mono text-xs text-neutral-900">
              {/* Product Selector Dropdown if user wants to switch garment */}
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                  Garment Being Received:
                </label>
                <select
                  value={restockProduct.id}
                  onChange={(e) => {
                    const prod = products.find((p) => p.id === e.target.value);
                    if (prod) handleOpenRestock(prod);
                  }}
                  className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black cursor-pointer uppercase"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.sku ? `(${p.sku})` : ''} — Current Stock: {p.stockCount || 0} pcs
                    </option>
                  ))}
                </select>
              </div>

              {/* Product Info Card */}
              <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3 flex items-center justify-between">
                <div>
                  <h4 className="font-serif font-bold text-sm text-neutral-900">{restockProduct.name}</h4>
                  <div className="flex items-center space-x-2 mt-0.5 text-[10px] text-neutral-500">
                    <span className="uppercase px-1.5 py-0.5 bg-neutral-200 rounded text-neutral-800 font-bold">
                      {restockProduct.category}
                    </span>
                    {restockProduct.sku && <span>SKU: {restockProduct.sku}</span>}
                    {restockProduct.barcode && <span>BAR: {restockProduct.barcode}</span>}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-neutral-400 uppercase block">Current Stock</span>
                  <span className="text-sm font-bold text-neutral-900">{restockProduct.stockCount || 0} pcs</span>
                </div>
              </div>

              {restockErrorMessage && (
                <div className="p-3 bg-red-50 border border-red-300 text-red-700 rounded-lg flex items-center space-x-2 text-xs">
                  <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
                  <span>{restockErrorMessage}</span>
                </div>
              )}

              {/* Quick Bulk Action Buttons */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                  Size Inward Matrix:
                </span>
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => handleBulkAddRestock(5)}
                    className="px-2 py-1 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-[10px] font-bold rounded cursor-pointer transition-colors"
                  >
                    +5 All
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkAddRestock(10)}
                    className="px-2 py-1 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-[10px] font-bold rounded cursor-pointer transition-colors"
                  >
                    +10 All
                  </button>
                  <button
                    type="button"
                    onClick={handleClearRestockQuantities}
                    className="px-2 py-1 bg-neutral-100 hover:bg-neutral-200 text-neutral-500 hover:text-black text-[10px] font-bold rounded cursor-pointer transition-colors"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Sizes Inward Grid */}
              <div className="space-y-2 border border-neutral-200 rounded-xl p-3 bg-white">
                {(restockProduct.sizes && restockProduct.sizes.length > 0
                  ? restockProduct.sizes
                  : ['S', 'M', 'L', 'XL']
                ).map((size) => {
                  const currentStock = restockProduct.sizeStock?.[size] || 0;
                  const addQty = restockQuantities[size] || 0;
                  const resultingStock = currentStock + addQty;

                  return (
                    <div
                      key={size}
                      className={`flex items-center justify-between p-2.5 rounded-lg border transition-all ${
                        addQty > 0
                          ? 'border-emerald-300 bg-emerald-50/50'
                          : 'border-neutral-100 bg-neutral-50/50 hover:bg-neutral-50'
                      }`}
                    >
                      <div className="flex items-center space-x-3 w-28">
                        <span className="w-8 h-8 rounded-lg bg-neutral-900 text-white font-bold flex items-center justify-center text-xs">
                          {size}
                        </span>
                        <div>
                          <span className="text-[10px] text-neutral-400 block uppercase">In Stock</span>
                          <span className="font-bold text-neutral-800 text-xs">{currentStock}</span>
                        </div>
                      </div>

                      {/* Quick delta buttons */}
                      <div className="flex items-center space-x-1">
                        <button
                          type="button"
                          onClick={() => handleQuickAddRestock(size, 1)}
                          className="px-2 py-1 bg-white hover:bg-neutral-100 border border-neutral-300 rounded text-[11px] font-semibold text-neutral-700 cursor-pointer"
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAddRestock(size, 5)}
                          className="px-2 py-1 bg-white hover:bg-neutral-100 border border-neutral-300 rounded text-[11px] font-semibold text-neutral-700 cursor-pointer"
                        >
                          +5
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAddRestock(size, 10)}
                          className="px-2 py-1 bg-white hover:bg-neutral-100 border border-neutral-300 rounded text-[11px] font-semibold text-neutral-700 cursor-pointer"
                        >
                          +10
                        </button>
                      </div>

                      {/* Incoming Qty Input */}
                      <div className="flex items-center space-x-2">
                        <div className="relative w-20">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={addQty === 0 ? '' : addQty}
                            onChange={(e) => handleRestockQtyChange(size, parseInt(e.target.value) || 0)}
                            placeholder="0"
                            className="w-full bg-white border border-neutral-300 rounded-lg py-1.5 px-2 text-center text-xs font-bold text-neutral-900 focus:outline-none focus:border-black"
                          />
                        </div>
                        <div className="w-16 text-right">
                          <span className="text-[10px] text-neutral-400 block uppercase">New Stock</span>
                          <span className={`text-xs font-bold ${addQty > 0 ? 'text-emerald-700' : 'text-neutral-700'}`}>
                            {resultingStock}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Total Summary Footer */}
              <div className="p-3.5 bg-neutral-900 text-white rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase text-neutral-400 block">Total Receiving (This Batch)</span>
                  <span className="text-xl font-bold font-mono text-emerald-400">
                    +{totalIncomingUnits} pcs
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase text-neutral-400 block">New Garment Total</span>
                  <span className="text-xl font-bold font-mono text-white">
                    {(restockProduct.stockCount || 0) + totalIncomingUnits} pcs
                  </span>
                </div>
              </div>

              {/* Shipment Notes */}
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block mb-1">
                  Batch Reference / Supplier Invoice Note (Optional):
                </label>
                <input
                  type="text"
                  value={restockNotes}
                  onChange={(e) => setRestockNotes(e.target.value)}
                  placeholder="e.g. PO-8492, Supplier delivery, Atelier tailored batch"
                  className="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-neutral-200 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsRestockModalOpen(false);
                    setRestockProduct(null);
                  }}
                  className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 rounded-lg font-mono text-xs font-bold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRestocking || totalIncomingUnits <= 0}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-mono text-xs font-bold transition-all shadow-md flex items-center space-x-1.5 cursor-pointer uppercase tracking-wider"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isRestocking ? 'Restocking Atomically...' : 'Confirm Stock Inward'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. WHOLESALER INWARD PURCHASE MODAL */}
      <WholesalerPurchaseModal
        isOpen={isWholesalerModalOpen}
        onClose={() => {
          setIsWholesalerModalOpen(false);
          setWholesalerProduct(null);
        }}
        products={products}
        selectedProduct={wholesalerProduct}
        cashierName={cashierName}
        cashierUid={cashierUid}
        onSuccess={showToast}
      />

      {/* 6. WHOLESALER PURCHASE LEDGER */}
      <WholesalerPurchaseLedgerModal
        isOpen={isWholesalerLedgerOpen}
        onClose={() => setIsWholesalerLedgerOpen(false)}
        onOpenNewPurchase={() => {
          setWholesalerProduct(products[0] || null);
          setIsWholesalerModalOpen(true);
        }}
      />
    </div>
  );
};
