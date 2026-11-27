import React, { useState, useEffect, useMemo } from 'react';
import {
  Truck,
  Search,
  Calendar,
  Building2,
  FileText,
  DollarSign,
  X,
  Layers,
  ArrowDownRight,
  TrendingUp,
  Download,
} from 'lucide-react';
import { WholesalerPurchaseRecord } from '../../types';
import { subscribeToWholesalerPurchases } from '../../services/firestoreService';

interface WholesalerPurchaseLedgerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenNewPurchase?: () => void;
}

export const WholesalerPurchaseLedgerModal: React.FC<WholesalerPurchaseLedgerModalProps> = ({
  isOpen,
  onClose,
  onOpenNewPurchase,
}) => {
  const [purchases, setPurchases] = useState<WholesalerPurchaseRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRecord, setSelectedRecord] = useState<WholesalerPurchaseRecord | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const unsub = subscribeToWholesalerPurchases((list) => {
      setPurchases(list);
    });
    return () => unsub();
  }, [isOpen]);

  const filteredPurchases = useMemo(() => {
    if (!searchQuery.trim()) return purchases;
    const q = searchQuery.toLowerCase().trim();
    return purchases.filter((p) => {
      return (
        p.supplierName.toLowerCase().includes(q) ||
        p.productName.toLowerCase().includes(q) ||
        (p.invoiceNumber && p.invoiceNumber.toLowerCase().includes(q)) ||
        p.id.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q))
      );
    });
  }, [purchases, searchQuery]);

  const totalUnitsReceived = useMemo(() => {
    return purchases.reduce((sum, p) => sum + (p.totalUnits || 0), 0);
  }, [purchases]);

  const totalPurchaseValueINR = useMemo(() => {
    return purchases.reduce((sum, p) => sum + (p.totalPurchaseAmountINR || 0), 0);
  }, [purchases]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-4xl text-white shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="p-6 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/80">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-serif tracking-wider uppercase font-bold text-white">
                Wholesaler Purchase Ledger
              </h3>
              <p className="text-xs font-mono text-neutral-400 mt-0.5">
                History of supplier stock inwards, landed cost prices, and purchase invoices.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {onOpenNewPurchase && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewPurchase();
                }}
                className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-black font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 uppercase cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>+ Inward Stock</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Top Summary Bar */}
        <div className="bg-neutral-950 px-6 py-3 border-b border-neutral-800 grid grid-cols-3 gap-4 text-xs font-mono">
          <div>
            <span className="text-[10px] text-neutral-400 uppercase block">Total Shipments Inwarded</span>
            <span className="text-sm font-bold text-white">{purchases.length} Purchase Batches</span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-400 uppercase block">Total Inward Volume</span>
            <span className="text-sm font-bold text-emerald-400">{totalUnitsReceived} Garments</span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-400 uppercase block">Cumulative Wholesale Value</span>
            <span className="text-sm font-bold text-amber-400">
              ₹{totalPurchaseValueINR.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        {/* Search Toolbar */}
        <div className="p-4 bg-neutral-900 border-b border-neutral-800 flex items-center space-x-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              placeholder="Search by Supplier, Garment, Invoice #, or PO ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-700 rounded-lg pl-9 pr-4 py-2 text-xs font-mono text-white placeholder-neutral-500 focus:border-amber-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Purchases Table */}
        <div className="flex-1 overflow-y-auto">
          {filteredPurchases.length === 0 ? (
            <div className="p-12 text-center text-neutral-400 font-mono text-xs space-y-2">
              <Truck className="w-8 h-8 mx-auto text-neutral-600 mb-2" />
              <p>No wholesaler purchase records found.</p>
              <p className="text-[11px] text-neutral-500">
                Click "+ Inward Stock" to receive your first shipment from a supplier or mill.
              </p>
            </div>
          ) : (
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-neutral-950 text-neutral-400 uppercase text-[10px] sticky top-0 border-b border-neutral-800">
                <tr>
                  <th className="py-2.5 px-4">PO / Date</th>
                  <th className="py-2.5 px-4">Supplier & Invoice</th>
                  <th className="py-2.5 px-4">Garment Item</th>
                  <th className="py-2.5 px-4 text-center">Inward Qty</th>
                  <th className="py-2.5 px-4 text-right">Cost / Pc</th>
                  <th className="py-2.5 px-4 text-right">Total Amount</th>
                  <th className="py-2.5 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800">
                {filteredPurchases.map((p) => {
                  const dateStr = p.timestamp ? new Date(p.timestamp).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }) : 'N/A';

                  return (
                    <tr key={p.id} className="hover:bg-neutral-800/50 transition-colors">
                      <td className="py-3 px-4">
                        <span className="font-bold text-white block">{p.id}</span>
                        <span className="text-[10px] text-neutral-400">{dateStr}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-amber-300 font-bold block">{p.supplierName}</span>
                        <span className="text-[10px] text-neutral-400">
                          Inv: {p.invoiceNumber || '—'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-white block truncate max-w-[180px]">{p.productName}</span>
                        <span className="text-[10px] text-neutral-400 font-mono">{p.sku || 'No SKU'}</span>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-emerald-400">
                        +{p.totalUnits} pcs
                      </td>
                      <td className="py-3 px-4 text-right text-neutral-300">
                        ₹{p.costPricePerUnitINR?.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-white">
                        ₹{p.totalPurchaseAmountINR?.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedRecord(p)}
                          className="px-2 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded text-[10px] uppercase cursor-pointer"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Selected Record Detail Modal */}
        {selectedRecord && (
          <div className="p-4 bg-neutral-950 border-t border-neutral-800 text-xs font-mono space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-400 uppercase text-xs">
                Batch Breakdown: {selectedRecord.id} ({selectedRecord.productName})
              </span>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="text-neutral-400 hover:text-white"
              >
                ✕ Close
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-neutral-900 p-3 rounded-lg border border-neutral-800">
              {Object.entries(selectedRecord.sizeQuantities || {}).map(([size, qty]) => (
                <div key={size} className="flex justify-between p-1 bg-neutral-950 rounded px-2">
                  <span className="font-bold text-neutral-300">Size {size}:</span>
                  <span className="text-emerald-400 font-bold">+{qty} pcs</span>
                </div>
              ))}
            </div>
            {selectedRecord.notes && (
              <p className="text-[11px] text-neutral-400 italic">
                Note: {selectedRecord.notes}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
