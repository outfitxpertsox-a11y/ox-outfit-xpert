import React, { useEffect, useMemo, useState } from 'react';
import { Check, Printer, MessageCircle, X } from 'lucide-react';
import { OrderDetails, POSCartItem, Product, StoreProfileSettings } from '../types';
import {
  subscribeToStoreProfile,
  DEFAULT_STORE_PROFILE,
} from '../services/firestoreService';
import { shareReceiptImageToWhatsApp } from '../utils/receiptImageGenerator';

interface OnlineOrderReceiptModalProps {
  order: OrderDetails;
  products: Product[];
  currencyRate: number;
  onClose: () => void;
}

export const OnlineOrderReceiptModal: React.FC<OnlineOrderReceiptModalProps> = ({
  order,
  products,
  currencyRate,
  onClose,
}) => {
  const [storeProfile, setStoreProfile] = useState<StoreProfileSettings>(DEFAULT_STORE_PROFILE);
  const [isSendingBillImage, setIsSendingBillImage] = useState(false);
  const [sendBillFeedback, setSendBillFeedback] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeToStoreProfile((profile) => {
      setStoreProfile(profile);
    });
    return () => unsub();
  }, []);

  const rateMultiplier = order.currency === 'USD' ? currencyRate : 1;

  const receiptData = useMemo(() => {
    const items: POSCartItem[] = (order.items || []).map((item, idx) => {
      const catalogMatch = products.find((p) => p.id === item.product?.id);
      const rawUnitPrice = Number(
        (item as any).price ??
          item.product?.retailPriceINR ??
          item.product?.priceUSD ??
          catalogMatch?.retailPriceINR ??
          catalogMatch?.priceUSD ??
          0
      );
      const unitPriceINR = Math.max(0, Math.round(rawUnitPrice * rateMultiplier));
      const qty = Math.max(1, Number(item.quantity) || 1);
      const lineTotalINR = unitPriceINR * qty;

      return {
        lineItemId: `online_${order.orderId}_${idx}`,
        product: {
          ...(catalogMatch || item.product),
          id: item.product?.id || catalogMatch?.id || `item-${idx}`,
          name: item.product?.name || catalogMatch?.name || 'OX Garment',
          subtitle: item.product?.subtitle || catalogMatch?.subtitle || '',
          priceUSD: Number(item.product?.priceUSD ?? unitPriceINR) || 0,
          category: item.product?.category || catalogMatch?.category || 'TOPS',
          images: item.product?.images || catalogMatch?.images || [],
          description: '',
          details: [],
          sizes: item.product?.sizes || [item.selectedSize || 'Standard'],
          colors: [],
        },
        selectedSize: item.selectedSize || 'Standard',
        selectedColor: item.selectedColor,
        quantity: qty,
        unitPriceINR,
        totalINR: lineTotalINR,
        availableStock: 0,
      };
    });

    const computedItemsSubtotal = items.reduce((sum, it) => sum + it.totalINR, 0);
    const subtotalINR =
      order.subtotal !== undefined
        ? Math.max(0, Math.round(Number(order.subtotal) * rateMultiplier))
        : computedItemsSubtotal;
    const shippingINR = Math.max(0, Math.round((Number(order.shipping) || 0) * rateMultiplier));
    const totalINR = Math.max(0, Math.round((Number(order.total) || 0) * rateMultiplier));

    const explicitDiscount = Math.max(
      0,
      Math.round((Number(order.discountINR) || 0) + (Number(order.comboDiscountINR) || 0))
    );
    const inferredDiscount = Math.max(0, subtotalINR + shippingINR - totalINR);
    const discountINR = explicitDiscount > 0 ? explicitDiscount : inferredDiscount;

    const fullAddress = [
      order.shippingAddress,
      order.city,
      order.state,
      order.postalCode,
      order.country,
    ]
      .filter((part) => typeof part === 'string' && part.trim().length > 0)
      .join(', ');

    return {
      billNumber: order.orderId.startsWith('#') ? order.orderId : `#${order.orderId}`,
      items,
      subtotalINR,
      shippingINR,
      discountINR,
      totalINR,
      fullAddress,
      paymentMethod: order.paymentMethod || 'ONLINE',
      timestamp: order.date || new Date().toLocaleString('en-IN'),
    };
  }, [order, products, rateMultiplier]);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        id="ox-printable-pos-receipt"
        className={`bg-white text-neutral-900 rounded-lg shadow-2xl ${
          storeProfile.receiptPaperWidth === '58mm'
            ? 'ox-receipt-58mm max-w-[300px]'
            : storeProfile.receiptPaperWidth === 'custom'
            ? 'ox-receipt-custom max-w-md'
            : 'ox-receipt-80mm max-w-md'
        } w-full p-5 space-y-4 animate-in zoom-in-95 duration-200 relative`}
        style={
          storeProfile.receiptPaperWidth === 'custom' && storeProfile.customReceiptWidthMM
            ? ({
                '--ox-receipt-width': `${Math.max(40, Math.min(120, storeProfile.customReceiptWidthMM))}mm`,
              } as React.CSSProperties)
            : undefined
        }
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 text-neutral-400 hover:text-neutral-900 p-1 rounded cursor-pointer print:hidden"
          title="Close Bill"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Store & Order Header (Matches Store Billing Customer Bill) */}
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
            ONLINE ORDER RECEIPT
          </p>
          <p className="text-xs font-mono font-bold text-neutral-900">
            {receiptData.billNumber}
          </p>
          <p className="text-[10px] font-mono text-neutral-400">
            {receiptData.timestamp}
          </p>
          <div className="pt-1 text-[10px] font-mono text-neutral-700 space-y-0.5">
            <p className="font-bold text-neutral-900">
              {[order.customerName, order.phone].filter(Boolean).join(' • ')}
            </p>
            {receiptData.fullAddress && (
              <p className="text-[9.5px] text-neutral-500 leading-snug max-w-xs mx-auto">
                {receiptData.fullAddress}
              </p>
            )}
          </div>
        </div>

        {/* Receipt Items */}
        <div className="max-h-56 overflow-y-auto divide-y divide-neutral-100 text-xs font-mono">
          {receiptData.items.map((it, idx) => (
            <div key={idx} className="py-1.5 flex justify-between">
              <div className="truncate pr-2">
                <span className="text-neutral-900">{it.product.name}</span>
                <span className="text-neutral-400 text-[10px] block">
                  Size: {it.selectedSize} × {it.quantity}
                  {it.selectedColor ? ` • ${it.selectedColor}` : ''}
                </span>
              </div>
              <span className="font-bold text-neutral-900 shrink-0">
                ₹{it.totalINR.toLocaleString('en-IN')}
              </span>
            </div>
          ))}
        </div>

        {/* Receipt Summary */}
        <div className="bg-neutral-50 p-3 rounded space-y-1 font-mono text-xs border border-neutral-200">
          {(receiptData.discountINR > 0 || receiptData.shippingINR > 0) && (
            <div className="flex justify-between text-neutral-600 text-[11px]">
              <span>Subtotal</span>
              <span>₹{receiptData.subtotalINR.toLocaleString('en-IN')}</span>
            </div>
          )}
          {receiptData.discountINR > 0 && (
            <div className="flex justify-between text-emerald-700 text-[11px]">
              <span>Discount Applied</span>
              <span>-₹{receiptData.discountINR.toLocaleString('en-IN')}</span>
            </div>
          )}
          <div className="flex justify-between text-neutral-500 text-[11px]">
            <span>Delivery</span>
            <span>
              {receiptData.shippingINR > 0
                ? `₹${receiptData.shippingINR.toLocaleString('en-IN')}`
                : 'FREE'}
            </span>
          </div>
          <div className="flex justify-between font-bold text-sm text-neutral-900 pt-1 border-t border-neutral-200">
            <span>TOTAL PAID</span>
            <span>₹{receiptData.totalINR.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-neutral-500 text-[11px]">
            <span>Payment Mode</span>
            <span>{receiptData.paymentMethod}</span>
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

        {/* Receipt Action Buttons (Hidden when printing) */}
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
              if (isSendingBillImage) return;
              setIsSendingBillImage(true);
              setSendBillFeedback(null);
              try {
                const result = await shareReceiptImageToWhatsApp(
                  {
                    billNumber: receiptData.billNumber,
                    totalINR: receiptData.totalINR,
                    subtotalINR: receiptData.subtotalINR,
                    discountINR: receiptData.discountINR,
                    shippingINR: receiptData.shippingINR,
                    items: receiptData.items,
                    paymentMethod: receiptData.paymentMethod,
                    customerName: order.customerName,
                    customerPhone: order.phone,
                    customerAddress: receiptData.fullAddress,
                    receiptHeaderOverride: 'ONLINE ORDER RECEIPT',
                    timestamp: receiptData.timestamp,
                  },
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
            title="Generate bill image and share on WhatsApp"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{isSendingBillImage ? 'Sending...' : 'Send Bill'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-2 bg-black hover:bg-neutral-800 text-white rounded text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
