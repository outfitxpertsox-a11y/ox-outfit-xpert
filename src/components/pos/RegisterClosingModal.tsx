import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Printer,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Clock,
  User,
  Shield,
  Banknote,
  QrCode,
  CreditCard,
  FileText,
  Lock,
  Unlock,
} from 'lucide-react';
import { POSTransaction, RegisterClosureRecord } from '../../types';
import {
  getRegisterClosureForDate,
  executeRegisterClosure,
  isBillArchived,
} from '../../services/posService';

interface RegisterClosingModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: POSTransaction[];
  cashierName?: string;
  cashierUid?: string;
  cashierRole?: string;
}

export const RegisterClosingModal: React.FC<RegisterClosingModalProps> = ({
  isOpen,
  onClose,
  transactions,
  cashierName = 'Store Cashier',
  cashierUid = 'pos-terminal-01',
  cashierRole = 'CASHIER',
}) => {
  const isSuperAdmin = cashierRole === 'SUPER_ADMIN' || cashierRole === 'STORE_MANAGER';
  const businessDate = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Compute Today's Active Financials (excluding archived/voided/refunded bills)
  const todayTransactions = useMemo(() => {
    return transactions.filter(
      (t) => t.timestamp.startsWith(businessDate) && !isBillArchived(t) && t.status !== 'REFUNDED'
    );
  }, [transactions, businessDate]);

  const totalSalesINR = useMemo(() => {
    return todayTransactions.reduce((sum, t) => sum + (t.totalINR || 0), 0);
  }, [todayTransactions]);

  const cashSalesINR = useMemo(() => {
    return todayTransactions
      .filter((t) => t.paymentMethod === 'CASH')
      .reduce((sum, t) => sum + (t.totalINR || 0), 0);
  }, [todayTransactions]);

  const upiSalesINR = useMemo(() => {
    return todayTransactions
      .filter((t) => t.paymentMethod === 'UPI')
      .reduce((sum, t) => sum + (t.totalINR || 0), 0);
  }, [todayTransactions]);

  const cardSalesINR = useMemo(() => {
    return todayTransactions
      .filter((t) => t.paymentMethod === 'CARD')
      .reduce((sum, t) => sum + (t.totalINR || 0), 0);
  }, [todayTransactions]);

  const expectedCashINR = cashSalesINR;

  // State
  const [actualCountedCash, setActualCountedCash] = useState<string>('');
  const [closingNotes, setClosingNotes] = useState<string>('');
  const [existingClosure, setExistingClosure] = useState<RegisterClosureRecord | null>(null);
  const [allowOverride, setAllowOverride] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Check for existing closure on modal open
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setIsLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    getRegisterClosureForDate(businessDate)
      .then((record) => {
        if (!isMounted) return;
        if (record) {
          setExistingClosure(record);
          setActualCountedCash(record.actualCountedCashINR.toString());
          if (record.notes) setClosingNotes(record.notes);
        } else {
          setExistingClosure(null);
          setActualCountedCash(expectedCashINR.toString());
        }
      })
      .catch((err) => {
        console.error('Error fetching register closure:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, businessDate, expectedCashINR]);

  // Variance Calculation
  const countedNum = Number(actualCountedCash) || 0;
  const varianceINR = countedNum - expectedCashINR;
  const varianceStatus: 'BALANCED' | 'SHORT' | 'OVER' =
    varianceINR === 0 ? 'BALANCED' : varianceINR < 0 ? 'SHORT' : 'OVER';

  // Handle Commit Register Closure
  const handleCommitClosure = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isNaN(countedNum) || countedNum < 0) {
      setErrorMessage('Please enter a valid non-negative counted cash amount.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const record = await executeRegisterClosure(
        {
          businessDate,
          closedAt: new Date().toISOString(),
          cashierUid,
          cashierName,
          expectedCashINR,
          actualCountedCashINR: countedNum,
          varianceINR,
          varianceStatus,
          billsCount: todayTransactions.length,
          totalSalesINR,
          cashSalesINR,
          upiSalesINR,
          cardSalesINR,
          notes: closingNotes.trim() || undefined,
        },
        allowOverride
      );

      setExistingClosure(record);
      setSuccessMessage(`Register for ${businessDate} successfully closed! Z-Report ready to print.`);
    } catch (err: any) {
      console.error('Error closing register:', err);
      setErrorMessage(err.message || 'Failed to close register.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePrintZReport = () => {
    window.print();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-neutral-900 text-white flex items-center justify-between flex-shrink-0">
          <div className="flex items-center space-x-2">
            <Lock className="w-4 h-4 text-amber-400" />
            <span className="font-serif font-bold uppercase tracking-wider text-sm">
              END-OF-DAY REGISTER CLOSING (Z-REPORT)
            </span>
          </div>
          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1 rounded transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 font-mono text-xs text-neutral-900">
          {/* Status Banners */}
          {existingClosure && !allowOverride && (
            <div className="p-3 bg-amber-50 border border-amber-300 text-amber-900 rounded-lg space-y-1">
              <div className="flex items-center space-x-1.5 font-bold">
                <Lock className="w-4 h-4 text-amber-700" />
                <span>REGISTER IS CLOSED FOR {businessDate}</span>
              </div>
              <p className="text-[11px] text-amber-800">
                Closed by <strong>{existingClosure.cashierName}</strong> at{' '}
                {new Date(existingClosure.closedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}.
              </p>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setAllowOverride(true)}
                  className="mt-1 text-[10px] text-amber-900 underline font-bold hover:text-black cursor-pointer"
                >
                  Admin: Unlock to re-close register
                </button>
              )}
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-lg flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{successMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-300 text-red-700 rounded-lg flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Today's Sales Overview Breakdown */}
          <div className="bg-neutral-50 rounded-xl p-4 border border-neutral-200 space-y-2">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
              <span className="text-[10px] uppercase font-bold text-neutral-500">Business Date</span>
              <span className="font-bold text-neutral-900">{businessDate}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-neutral-600">
              <div>Total Bills Processed:</div>
              <div className="text-right font-bold text-neutral-900">{todayTransactions.length} bills</div>

              <div>Gross Store Sales:</div>
              <div className="text-right font-bold text-neutral-900">₹{totalSalesINR.toLocaleString('en-IN')}</div>

              <div className="flex items-center space-x-1">
                <Banknote className="w-3 h-3 text-emerald-600" />
                <span>Cash Sales (Expected):</span>
              </div>
              <div className="text-right font-bold text-emerald-700">₹{expectedCashINR.toLocaleString('en-IN')}</div>

              <div className="flex items-center space-x-1">
                <QrCode className="w-3 h-3 text-sky-600" />
                <span>UPI Payments:</span>
              </div>
              <div className="text-right font-bold text-neutral-800">₹{upiSalesINR.toLocaleString('en-IN')}</div>

              <div className="flex items-center space-x-1">
                <CreditCard className="w-3 h-3 text-purple-600" />
                <span>Card Swipes:</span>
              </div>
              <div className="text-right font-bold text-neutral-800">₹{cardSalesINR.toLocaleString('en-IN')}</div>
            </div>
          </div>

          {/* Cash Drawer Balancing Form */}
          <form onSubmit={handleCommitClosure} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 block">
                Actual Physical Cash Counted in Till (₹): <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="1"
                disabled={Boolean(existingClosure && !allowOverride)}
                value={actualCountedCash}
                onChange={(e) => setActualCountedCash(e.target.value)}
                placeholder="Count cash in till..."
                className="w-full bg-white border border-neutral-300 rounded-lg px-3.5 py-2.5 text-sm font-mono font-bold text-neutral-900 focus:outline-none focus:border-black disabled:bg-neutral-100"
              />
            </div>

            {/* Live Variance Calculation Banner */}
            <div
              className={`p-3 rounded-xl border flex items-center justify-between text-xs font-mono font-bold ${
                varianceStatus === 'BALANCED'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : varianceStatus === 'SHORT'
                  ? 'bg-red-50 border-red-300 text-red-800'
                  : 'bg-blue-50 border-blue-300 text-blue-800'
              }`}
            >
              <div className="flex items-center space-x-2">
                {varianceStatus === 'BALANCED' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
                <span>
                  DRAWER STATUS:{' '}
                  {varianceStatus === 'BALANCED'
                    ? 'PERFECTLY BALANCED'
                    : varianceStatus === 'SHORT'
                    ? 'CASH SHORTAGE'
                    : 'CASH OVERAGE'}
                </span>
              </div>
              <span className="text-sm">
                {varianceINR === 0
                  ? '₹0'
                  : varianceINR > 0
                  ? `+₹${varianceINR.toLocaleString('en-IN')}`
                  : `-₹${Math.abs(varianceINR).toLocaleString('en-IN')}`}
              </span>
            </div>

            {/* Closing Notes */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600 block">
                Closing Notes (Optional):
              </label>
              <textarea
                rows={2}
                disabled={Boolean(existingClosure && !allowOverride)}
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="e.g. Petty cash ₹200 added for change, cash handed to safe"
                className="w-full bg-white border border-neutral-300 rounded-lg p-2.5 text-xs font-mono text-neutral-900 focus:outline-none focus:border-black disabled:bg-neutral-100"
              />
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex items-center space-x-2">
              <button
                type="button"
                onClick={handlePrintZReport}
                className="px-4 py-2.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-mono text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Z-Report</span>
              </button>

              <button
                type="submit"
                disabled={isSubmitting || Boolean(existingClosure && !allowOverride)}
                className="flex-1 py-2.5 bg-black hover:bg-neutral-800 disabled:opacity-50 text-white font-mono text-xs font-bold uppercase rounded-lg transition-all shadow-md flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <Lock className="w-4 h-4 text-amber-400" />
                <span>
                  {existingClosure && allowOverride
                    ? 'Update & Re-Close Register'
                    : existingClosure
                    ? 'Register Already Closed'
                    : 'Close Register & Save Z-Report'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* HIDDEN PRINT CONTAINER (Rendered during window.print()) */}
      <div id="ox-printable-z-report" className="hidden">
        <div style={{ maxWidth: '80mm', margin: '0 auto', fontFamily: 'monospace', fontSize: '11px', lineHeight: '1.3' }}>
          <div style={{ textAlign: 'center', borderBottom: '1px dashed #000', paddingBottom: '8px', marginBottom: '8px' }}>
            <h2 style={{ fontSize: '14px', margin: '0 0 2px 0', fontWeight: 'bold' }}>OX ATELIER</h2>
            <p style={{ margin: '0', fontSize: '9px', letterSpacing: '1px' }}>END-OF-DAY REGISTER Z-REPORT</p>
          </div>

          <div style={{ marginBottom: '8px', fontSize: '10px' }}>
            <div>Date: {businessDate}</div>
            <div>Closed At: {new Date().toLocaleString('en-IN')}</div>
            <div>Cashier: {cashierName} ({cashierRole})</div>
          </div>

          <div style={{ borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '6px 0', margin: '8px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Total Bills:</span>
              <strong>{todayTransactions.length}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Gross Sales:</span>
              <strong>₹{totalSalesINR.toLocaleString('en-IN')}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>UPI Payments:</span>
              <strong>₹{upiSalesINR.toLocaleString('en-IN')}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Card Swipes:</span>
              <strong>₹{cardSalesINR.toLocaleString('en-IN')}</strong>
            </div>
          </div>

          <div style={{ padding: '6px 0', margin: '8px 0', borderBottom: '1px dashed #000' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Expected Cash in Till:</span>
              <strong>₹{expectedCashINR.toLocaleString('en-IN')}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Actual Counted Cash:</span>
              <strong>₹{countedNum.toLocaleString('en-IN')}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px', fontSize: '11px' }}>
              <span>Variance:</span>
              <strong>
                {varianceINR === 0
                  ? '₹0 (BALANCED)'
                  : varianceINR > 0
                  ? `+₹${varianceINR.toLocaleString('en-IN')} (OVER)`
                  : `-₹${Math.abs(varianceINR).toLocaleString('en-IN')} (SHORT)`}
              </strong>
            </div>
          </div>

          {closingNotes.trim() && (
            <div style={{ margin: '8px 0', fontSize: '9px' }}>
              <em>Notes: {closingNotes.trim()}</em>
            </div>
          )}

          <div style={{ marginTop: '24px', paddingTop: '12px', borderTop: '1px solid #000', display: 'flex', justifyContent: 'space-between', fontSize: '9px' }}>
            <div>Cashier Sign: _________</div>
            <div>Manager Verified: _________</div>
          </div>
        </div>
      </div>
    </div>
  );
};
