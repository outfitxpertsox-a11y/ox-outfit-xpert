import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, CheckCircle2, ShieldCheck, ArrowRight, ArrowLeft, Edit3, ShoppingBag, Loader2, Check, AlertCircle, Sparkles, CreditCard, Truck } from 'lucide-react';
import { CartItem, CurrencyConfig, OrderDetails, DeliverySettings, ShopTheLookItem, Product } from '../types';
import {
  subscribeToDeliverySettings,
  subscribeToLooks,
  saveOrderToFirestore,
  cacheOrderLocally,
  getRazorpaySettingsFromFirestore,
  sanitizeOrderItemsForFirestore,
  getLastFirestoreError,
} from '../services/firestoreService';
import { calculateComboDiscount } from '../utils/comboDiscount';
import { DEFAULT_LOOKS } from '../constants/lookDefaults';
import {
  loadCustomerSavedAddress,
  saveCustomerAddress,
  clearCustomerSavedAddress,
  SavedCustomerAddress,
} from '../services/customerAddressService';
import { GlobalBackButton } from './GlobalBackButton';
import { LoadedImage } from './LoadedImage';

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const loadRazorpayScript = (): Promise<boolean> => {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as any).Razorpay) return resolve(true);

    const existing = document.getElementById('razorpay-checkout-script');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.id = 'razorpay-checkout-script';
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  allProducts?: Product[];
  currency: CurrencyConfig;
  promoCode?: string;
  currentUser?: { uid?: string; email?: string | null; displayName?: string | null; isAnonymous?: boolean } | null;
  onOrderComplete: (orderDetails: OrderDetails) => void;
  comboDiscountAmountINR?: number;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  cartItems,
  allProducts,
  currency,
  promoCode,
  currentUser,
  onOrderComplete,
  comboDiscountAmountINR,
}) => {
  // Step 1: Form details, Step 2: Verification & Razorpay Payment, Step 3: Success Confirmation
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [pendingPaidOrder, setPendingPaidOrder] = useState<OrderDetails | null>(null);
  const [razorpayKeyId, setRazorpayKeyId] = useState<string>('rzp_live_TuXOVIqGfAFzrT');
  const [isRazorpayEnabled, setIsRazorpayEnabled] = useState<boolean>(true);
  const [deliverySettings, setDeliverySettings] = useState<DeliverySettings | null>(null);
  const [saveDetailsForNextTime, setSaveDetailsForNextTime] = useState(true);
  const [hasAutofilled, setHasAutofilled] = useState(false);
  const [looks, setLooks] = useState<ShopTheLookItem[]>(() => {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('ox_cache_looks');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (_) {}
      }
    }
    return [];
  });

  useEffect(() => {
    const unsubDelivery = subscribeToDeliverySettings((settings) => {
      setDeliverySettings(settings);
    });
    const unsubLooks = subscribeToLooks((items) => {
      setLooks(items || []);
    });
    return () => {
      unsubDelivery();
      unsubLooks();
    };
  }, []);

  // Preload Razorpay script, fetch active payment config, and recover any interrupted paid order
  useEffect(() => {
    if (!isOpen) return;
    loadRazorpayScript().catch(() => {});

    fetch('/api/payment/config')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.success) {
          if (data.keyId) setRazorpayKeyId(data.keyId);
          if (data.isEnabled !== undefined) setIsRazorpayEnabled(data.isEnabled);
        }
      })
      .catch(() => {
        getRazorpaySettingsFromFirestore().then((res) => {
          if (res.keyId) setRazorpayKeyId(res.keyId);
          if (res.isEnabled !== undefined) setIsRazorpayEnabled(res.isEnabled);
        });
      });

    try {
      const failedRaw = localStorage.getItem('ox_failed_paid_order');
      if (failedRaw) {
        const parsedFailed = JSON.parse(failedRaw) as OrderDetails;
        if (parsedFailed && parsedFailed.orderId) {
          setPendingPaidOrder(parsedFailed);
          setCheckoutError(
            `A previously paid order (${parsedFailed.orderId}) could not finish saving. Click "Retry Saving Order" below (do not pay again).`
          );
          setStep(2);
          return;
        }
      }

      const pendingRaw = localStorage.getItem('ox_pending_razorpay_order');
      if (pendingRaw) {
        const pending = JSON.parse(pendingRaw);
        const ageMs = Date.now() - Number(pending?.startedAt || 0);
        if (pending?.clientOrderId && ageMs < 30 * 60 * 1000) {
          fetch('/api/payment/reconcile-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientOrderId: pending.clientOrderId,
              razorpayOrderId: pending.razorpayOrderId,
              draft: pending.draft,
            }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((res) => {
              if (res && res.success && res.found && res.details) {
                localStorage.removeItem('ox_pending_razorpay_order');
                cacheOrderLocally(res.details);
                setCreatedOrder(res.details);
                onOrderComplete(res.details);
                setStep(3);
              }
            })
            .catch(() => {});
        } else if (ageMs >= 30 * 60 * 1000) {
          localStorage.removeItem('ox_pending_razorpay_order');
        }
      }
    } catch (_) {}
  }, [isOpen]);

  // Form State
  const [formData, setFormData] = useState({
    customerName: '',
    email: '',
    mobileNumber: '',
    shippingAddress: '', // House/door number and street address
    areaLocality: '',    // Area / locality
    landmark: '',        // Landmark
    city: '',
    state: 'Maharashtra',
    pincode: '',
    country: 'India',
  });

  // Autofill saved customer address when modal opens
  useEffect(() => {
    if (isOpen) {
      const saved = loadCustomerSavedAddress(currentUser);
      if (saved) {
        setFormData({
          customerName: saved.customerName || currentUser?.displayName || '',
          email: saved.email || currentUser?.email || '',
          mobileNumber: saved.mobileNumber || '',
          shippingAddress: saved.houseNumberAndStreet || '',
          areaLocality: saved.areaLocality || '',
          landmark: saved.landmark || '',
          city: saved.city || '',
          state: saved.state || 'Maharashtra',
          pincode: saved.pincode || '',
          country: saved.country || 'India',
        });
        setHasAutofilled(true);
      } else {
        setFormData((prev) => ({
          ...prev,
          customerName: prev.customerName || currentUser?.displayName || '',
          email: prev.email || currentUser?.email || '',
        }));
        setHasAutofilled(false);
      }
    }
  }, [isOpen, currentUser]);

  const handleClearSavedAddress = () => {
    clearCustomerSavedAddress(currentUser);
    setFormData({
      customerName: currentUser?.displayName || '',
      email: currentUser?.email || '',
      mobileNumber: '',
      shippingAddress: '',
      areaLocality: '',
      landmark: '',
      city: '',
      state: 'Maharashtra',
      pincode: '',
      country: 'India',
    });
    setHasAutofilled(false);
  };

  const [createdOrder, setCreatedOrder] = useState<OrderDetails | null>(null);

  let discountMultiplier = 0;
  if (promoCode) {
    const code = promoCode.trim().toUpperCase();
    if (code === 'OXLAUNCH' || code === 'OX10' || code === 'SAINT10' || code === 'WELCOME10') {
      discountMultiplier = 0.1;
    } else if (code === 'OX20' || code === 'SAINT20' || code === 'VIP20') {
      discountMultiplier = 0.2;
    } else if (code === 'FREESHIP') {
      discountMultiplier = 0.05;
    }
  }

  // Dynamically resolve each cart item against live allProducts or local storage cache
  // so any price updates made in the Admin page immediately reflect here
  const activeCartItems: CartItem[] = useMemo(() => {
    return cartItems.map((item) => {
      let live = allProducts?.find((p) => p.id === item.product.id);
      if (!live && typeof window !== 'undefined') {
        try {
          const cached = localStorage.getItem('ox_cache_products');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              live = parsed.find((p: Product) => p && p.id === item.product.id);
            }
          }
        } catch (_) {}
      }
      if (live) {
        const livePrice =
          typeof live.retailPriceINR === 'number' && live.retailPriceINR > 0
            ? live.retailPriceINR
            : typeof live.priceUSD === 'number' && live.priceUSD > 0
            ? live.priceUSD
            : item.product.retailPriceINR ?? item.product.priceUSD ?? 0;

        return {
          ...item,
          product: {
            ...item.product,
            ...live,
            retailPriceINR: livePrice,
            priceUSD: livePrice,
          },
        };
      }
      return item;
    });
  }, [cartItems, allProducts]);

  const rawSubtotalINR = activeCartItems.reduce(
    (sum, item) => sum + (item.product.retailPriceINR || item.product.priceUSD || 0) * item.quantity,
    0
  );

  const resolvedDiscountINR = typeof comboDiscountAmountINR === 'number' && comboDiscountAmountINR >= 0
    ? comboDiscountAmountINR
    : 100;

  // Evaluate eligible shirt + trouser combos (configured discount per matched pair, no double counting)
  const comboDiscountResult = useMemo(() => {
    return calculateComboDiscount(activeCartItems, looks, resolvedDiscountINR);
  }, [activeCartItems, looks, resolvedDiscountINR]);

  const comboDiscountINR = comboDiscountResult.discountINR;
  const promoDiscountINR = Math.round(rawSubtotalINR * discountMultiplier);
  const totalDiscountINR = comboDiscountINR + promoDiscountINR;
  const discountedSubtotalINR = Math.max(0, rawSubtotalINR - totalDiscountINR);

  const displayRawSubtotal = Math.round(rawSubtotalINR * currency.rate);
  const displayComboDiscount = Math.round(comboDiscountINR * currency.rate);
  const displayPromoDiscount = Math.round(promoDiscountINR * currency.rate);
  const displaySubtotal = Math.round(discountedSubtotalINR * currency.rate);

  // Delivery rules calculation
  const freeShippingThreshold = deliverySettings
    ? Math.round(deliverySettings.freeDeliveryThresholdINR * currency.rate)
    : Math.round(1000 * currency.rate);

  const isFreeDeliveryQualified = Boolean(
    deliverySettings?.enableFreeShipping &&
    (discountedSubtotalINR >= (deliverySettings?.freeDeliveryThresholdINR ?? 1000) || (deliverySettings && deliverySettings.flatFeeINR === 0))
  );

  const standardFee = deliverySettings
    ? Math.round(deliverySettings.flatFeeINR * currency.rate)
    : Math.round(150 * currency.rate);

  const displayShipping = isFreeDeliveryQualified ? 0 : standardFee;
  const displayTotal = displaySubtotal + displayShipping;

  const handleContinueToVerification = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !formData.customerName.trim() ||
      !formData.email.trim() ||
      !formData.mobileNumber.trim() ||
      !formData.shippingAddress.trim() ||
      !formData.city.trim() ||
      !formData.pincode.trim()
    ) {
      return;
    }

    if (saveDetailsForNextTime) {
      saveCustomerAddress(
        {
          customerName: formData.customerName.trim(),
          email: formData.email.trim(),
          mobileNumber: formData.mobileNumber.trim(),
          houseNumberAndStreet: formData.shippingAddress.trim(),
          areaLocality: formData.areaLocality.trim(),
          landmark: formData.landmark.trim(),
          city: formData.city.trim(),
          state: formData.state.trim(),
          pincode: formData.pincode.trim(),
          country: formData.country.trim(),
        },
        currentUser
      );
    }
    setStep(2);
  };

  const handleProceedToRazorpayPayment = async () => {
    setCheckoutError(null);
    setIsProcessing(true);

    try {
      // 1. Verify Razorpay script is loaded
      const isScriptLoaded = await loadRazorpayScript();
      if (!isScriptLoaded || typeof (window as any).Razorpay === 'undefined') {
        throw new Error('Could not load Razorpay payment gateway. Please check your internet connection or disable ad blockers and try again.');
      }

      const addressParts = [
        formData.shippingAddress.trim(),
        formData.areaLocality ? formData.areaLocality.trim() : '',
        formData.landmark ? `(Landmark: ${formData.landmark.trim()})` : '',
      ].filter(Boolean);
      const fullShippingAddress = addressParts.join(', ');

      if (saveDetailsForNextTime) {
        saveCustomerAddress(
          {
            customerName: formData.customerName.trim(),
            email: formData.email.trim(),
            mobileNumber: formData.mobileNumber.trim(),
            houseNumberAndStreet: formData.shippingAddress.trim(),
            areaLocality: formData.areaLocality.trim(),
            landmark: formData.landmark.trim(),
            city: formData.city.trim(),
            state: formData.state.trim(),
            pincode: formData.pincode.trim(),
            country: formData.country.trim(),
          },
          currentUser
        );
      }

      // 2. Compute expected payable amount in integer paise (1 INR = 100 paise)
      const expectedTotalPaise = Math.round(displayTotal * 100);
      const generatedClientOrderId = `OX-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
      const checkoutCustomerInfo = {
        customerName: formData.customerName.trim().slice(0, 120),
        email: formData.email.trim().slice(0, 200),
        phone: formData.mobileNumber.trim().slice(0, 40),
        shippingAddress: fullShippingAddress.slice(0, 500),
        city: formData.city.trim().slice(0, 100),
        state: (formData.state || 'Maharashtra').slice(0, 100),
        postalCode: formData.pincode.trim().slice(0, 32),
        country: (formData.country.trim() || 'India').slice(0, 100),
      };
      const verifiedUserId = currentUser && !currentUser.isAnonymous ? currentUser.uid : undefined;

      // 3. Initiate server-side Razorpay order with checkout snapshot
      const sanitizedCartItems = sanitizeOrderItemsForFirestore(activeCartItems);
      let serverOrderData: any = null;
      try {
        const orderRes = await fetch('/api/payment/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientOrderId: generatedClientOrderId,
            userId: verifiedUserId,
            customerInfo: checkoutCustomerInfo,
            items: sanitizedCartItems,
            promoCode,
            expectedTotalINR: displayTotal,
            expectedTotalPaise,
          }),
        });

        if (orderRes.ok) {
          const json = await orderRes.json();
          if (json && json.success) {
            serverOrderData = json;
          } else if (json && json.error) {
            throw new Error(json.error);
          }
        }
      } catch (backendErr: any) {
        if (backendErr.message && !backendErr.message.includes('fetch')) {
          throw backendErr;
        }
        console.info('[Checkout] Backend create-order unreachable (static mode), fallback to direct checkout:', backendErr);
      }

      const activeKey = (serverOrderData?.keyId || razorpayKeyId || 'rzp_live_TuXOVIqGfAFzrT').trim();
      const rzpOrderId = serverOrderData?.razorpayOrderId || null;
      const amountPaise = serverOrderData?.amount || expectedTotalPaise;
      const stableOrderId = serverOrderData?.clientOrderId || generatedClientOrderId;

      // Persist pending checkout draft locally so UPI app switch / page refresh can auto-reconcile
      try {
        localStorage.setItem(
          'ox_pending_razorpay_order',
          JSON.stringify({
            clientOrderId: stableOrderId,
            razorpayOrderId: rzpOrderId,
            startedAt: Date.now(),
            draft: {
              userId: verifiedUserId,
              customerInfo: checkoutCustomerInfo,
              items: sanitizedCartItems,
              subtotal: displaySubtotal,
              shipping: displayShipping,
              total: displayTotal,
              discount: totalDiscountINR,
              comboDiscount: comboDiscountINR,
              promoCode: promoCode || null,
            },
          })
        );
      } catch (_) {}

      // 4. Configure Razorpay modal options
      const options = {
        key: activeKey,
        amount: amountPaise,
        currency: 'INR',
        name: 'OX Outfit Xpert',
        description: `Order Payment (${activeCartItems.length} item${activeCartItems.length === 1 ? '' : 's'})`,
        image: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?q=80&w=200&auto=format&fit=crop',
        order_id: rzpOrderId || undefined,
        prefill: {
          name: checkoutCustomerInfo.customerName,
          email: checkoutCustomerInfo.email,
          contact: checkoutCustomerInfo.phone,
        },
        notes: {
          clientOrderId: stableOrderId,
        },
        theme: {
          color: '#000000',
        },
        modal: {
          ondismiss: () => {
            try { localStorage.removeItem('ox_pending_razorpay_order'); } catch (_) {}
            setIsProcessing(false);
            setCheckoutError('Payment was not completed. Your order has not been placed. You can retry whenever you are ready.');
          },
        },
        handler: async (response: any) => {
          // CRITICAL: Order is confirmed and recorded ONLY when payment confirmation is returned
          try {
            setIsProcessing(true);
            const paymentId = response?.razorpay_payment_id;
            if (!paymentId) {
              throw new Error('Payment confirmation ID is missing from Razorpay.');
            }

            const orderPayload: OrderDetails = {
              orderId: stableOrderId,
              ...(verifiedUserId ? { userId: verifiedUserId } : {}),
              customerName: checkoutCustomerInfo.customerName,
              email: checkoutCustomerInfo.email,
              phone: checkoutCustomerInfo.phone,
              shippingAddress: checkoutCustomerInfo.shippingAddress,
              city: checkoutCustomerInfo.city,
              state: checkoutCustomerInfo.state,
              postalCode: checkoutCustomerInfo.postalCode,
              country: checkoutCustomerInfo.country,
              paymentMethod: `Razorpay (${paymentId})`.slice(0, 120),
              items: sanitizedCartItems,
              subtotal: displaySubtotal,
              shipping: displayShipping,
              total: displayTotal,
              currency: 'INR',
              date: new Date().toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              }),
              status: 'RECEIVED',
              createdAt: new Date().toISOString(),
              discountINR: totalDiscountINR,
              comboDiscountINR: comboDiscountINR,
              promoCode: promoCode || undefined,
            };

            let confirmedDetails: OrderDetails = orderPayload;
            let savedToDatabase = false;

            // Attempt server-side verification and recording
            try {
              const verifyRes = await fetch('/api/payment/verify-and-record-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  orderId: stableOrderId,
                  razorpayOrderId: response.razorpay_order_id || rzpOrderId || '',
                  razorpayPaymentId: paymentId,
                  razorpaySignature: response.razorpay_signature || '',
                  userId: verifiedUserId,
                  customerInfo: checkoutCustomerInfo,
                  items: sanitizedCartItems,
                  subtotal: displaySubtotal,
                  shipping: displayShipping,
                  total: displayTotal,
                  discount: totalDiscountINR,
                  comboDiscount: comboDiscountINR,
                  promoCode: promoCode || undefined,
                }),
              });

              if (verifyRes.ok) {
                const resJson = await verifyRes.json();
                if (resJson && resJson.success) {
                  confirmedDetails = resJson.details || orderPayload;
                  savedToDatabase = true;
                  // Server already committed to Firestore; only update local cache without firing redundant transaction
                  cacheOrderLocally(confirmedDetails);
                }
              }
            } catch (verifyFetchErr) {
              console.info('[Checkout] Backend verify endpoint unreachable, falling back to direct Firestore:', verifyFetchErr);
            }

            // Direct Firestore atomic transaction fallback (only if server verify didn't confirm persistence)
            if (!savedToDatabase) {
              savedToDatabase = await saveOrderToFirestore(orderPayload, verifiedUserId || currentUser?.uid);
              confirmedDetails = orderPayload;
            }

            try { localStorage.removeItem('ox_pending_razorpay_order'); } catch (_) {}

            if (!savedToDatabase) {
              try { localStorage.setItem('ox_failed_paid_order', JSON.stringify(orderPayload)); } catch (_) {}
              setPendingPaidOrder(orderPayload);
              setIsProcessing(false);
              setCheckoutError(
                `Payment (${paymentId}) was received, but saving your order to the database failed: ${
                  getLastFirestoreError() || 'Database connection interrupted'
                }. Please click "Retry Saving Order" below (do not pay again).`
              );
              return;
            }

            try { localStorage.removeItem('ox_failed_paid_order'); } catch (_) {}
            setPendingPaidOrder(null);
            setCreatedOrder(confirmedDetails);
            onOrderComplete(confirmedDetails);
            setIsProcessing(false);
            setStep(3); // ORDER CONFIRMED!
          } catch (handlerErr: any) {
            console.error('[Payment Handler Error]', handlerErr);
            setIsProcessing(false);
            setCheckoutError('Payment received, but failed to record order details: ' + (handlerErr?.message || 'Please contact support with payment ID.'));
          }
        },
      };

      const razorpayInstance = new (window as any).Razorpay(options);
      razorpayInstance.on('payment.failed', function (failureResponse: any) {
        try { localStorage.removeItem('ox_pending_razorpay_order'); } catch (_) {}
        setIsProcessing(false);
        const desc = failureResponse?.error?.description || failureResponse?.error?.reason || 'Payment failed or was declined by bank.';
        setCheckoutError(`Payment Failed: ${desc}. No order was placed.`);
      });

      razorpayInstance.open();
    } catch (err: any) {
      console.error('[Razorpay Checkout Error]', err);
      setCheckoutError(err.message || 'Could not initiate Razorpay payment. Please try again.');
      setIsProcessing(false);
    }
  };

  const handleRetrySaveOrder = async () => {
    if (!pendingPaidOrder) return;
    setIsProcessing(true);
    setCheckoutError(null);
    try {
      const saved = await saveOrderToFirestore(pendingPaidOrder, currentUser?.uid);
      if (saved) {
        try {
          localStorage.removeItem('ox_failed_paid_order');
          localStorage.removeItem('ox_pending_razorpay_order');
        } catch (_) {}
        const finalized = pendingPaidOrder;
        setPendingPaidOrder(null);
        setCreatedOrder(finalized);
        onOrderComplete(finalized);
        setStep(3);
      } else {
        setCheckoutError(
          `Retry failed: ${getLastFirestoreError() || 'Database still unreachable'}. Your Payment ID is ${pendingPaidOrder.paymentMethod}.`
        );
      }
    } catch (err: any) {
      setCheckoutError(`Retry failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCloseModal = () => {
    setStep(1);
    setIsProcessing(false);
    setCheckoutError(null);
    setPendingPaidOrder(null);
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={step === 3 ? handleCloseModal : undefined}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="relative w-full max-w-lg bg-white rounded-xl sm:rounded-2xl shadow-2xl text-neutral-900 z-10 overflow-hidden my-auto p-6 sm:p-8 border border-neutral-100 max-h-[92vh] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-neutral-100 shrink-0">
              <div className="flex items-center space-x-3 sm:space-x-4">
                {step !== 3 && (
                  <GlobalBackButton
                    id="btn-checkout-header-back"
                    onClick={step === 2 ? () => setStep(1) : handleCloseModal}
                    ariaLabel={step === 2 ? 'Back to details' : 'Back to shopping'}
                  />
                )}
                <h2 className="text-base sm:text-lg font-bold tracking-widest uppercase text-neutral-900">
                  {step === 1 && 'CHECKOUT DETAILS'}
                  {step === 2 && 'VERIFY ORDER & PAY'}
                  {step === 3 && 'ORDER CONFIRMATION'}
                </h2>
              </div>
            </div>

            {/* STEP 1: CUSTOMER & ADDRESS DETAILS */}
            {step === 1 && (
              <form onSubmit={handleContinueToVerification} className="space-y-4 overflow-y-auto pr-1">
                {/* Autofill Notice Banner */}
                {hasAutofilled && (
                  <div className="flex items-center justify-between p-2.5 bg-neutral-100 border border-neutral-200 rounded-lg text-xs text-neutral-800">
                    <div className="flex items-center space-x-2">
                      <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="font-medium">Saved delivery details autofilled from your account</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearSavedAddress}
                      className="text-neutral-500 hover:text-black font-semibold underline text-[11px] ml-2 shrink-0 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {/* FULL NAME */}
                <div>
                  <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                    FULL NAME *
                  </label>
                  <input
                    id="checkout-full-name"
                    type="text"
                    required
                    value={formData.customerName}
                    onChange={(e) =>
                      setFormData({ ...formData, customerName: e.target.value })
                    }
                    className="w-full bg-white border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-900 placeholder:text-neutral-400 text-sm font-normal focus:outline-none focus:border-black transition-colors"
                  />
                </div>

                {/* EMAIL ADDRESS */}
                <div>
                  <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                    EMAIL ADDRESS *
                  </label>
                  <input
                    id="checkout-email"
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    className="w-full bg-white border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-900 placeholder:text-neutral-400 text-sm font-normal focus:outline-none focus:border-black transition-colors"
                  />
                </div>

                {/* MOBILE NUMBER */}
                <div>
                  <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                    MOBILE NUMBER *
                  </label>
                  <input
                    id="checkout-mobile"
                    type="tel"
                    required
                    value={formData.mobileNumber}
                    onChange={(e) =>
                      setFormData({ ...formData, mobileNumber: e.target.value })
                    }
                    className="w-full bg-white border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-900 placeholder:text-neutral-400 text-sm font-normal focus:outline-none focus:border-black transition-colors"
                  />
                </div>

                {/* HOUSE / DOOR NO. & STREET ADDRESS */}
                <div>
                  <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                    HOUSE / DOOR NO. & STREET ADDRESS *
                  </label>
                  <input
                    id="checkout-shipping-address"
                    type="text"
                    required
                    value={formData.shippingAddress}
                    onChange={(e) =>
                      setFormData({ ...formData, shippingAddress: e.target.value })
                    }
                    className="w-full bg-white border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-900 placeholder:text-neutral-400 text-sm font-normal focus:outline-none focus:border-black transition-colors"
                  />
                </div>

                {/* AREA / LOCALITY & LANDMARK */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                      AREA / LOCALITY
                    </label>
                    <input
                      id="checkout-area-locality"
                      type="text"
                      placeholder="e.g. Bandra West"
                      value={formData.areaLocality}
                      onChange={(e) =>
                        setFormData({ ...formData, areaLocality: e.target.value })
                      }
                      className="w-full bg-white border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-900 placeholder:text-neutral-400 text-sm font-normal focus:outline-none focus:border-black transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                      LANDMARK
                    </label>
                    <input
                      id="checkout-landmark"
                      type="text"
                      placeholder="e.g. Near Linking Road"
                      value={formData.landmark}
                      onChange={(e) =>
                        setFormData({ ...formData, landmark: e.target.value })
                      }
                      className="w-full bg-white border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-900 placeholder:text-neutral-400 text-sm font-normal focus:outline-none focus:border-black transition-colors"
                    />
                  </div>
                </div>

                {/* CITY, STATE & PINCODE */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                  <div>
                    <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                      CITY *
                    </label>
                    <input
                      id="checkout-city"
                      type="text"
                      required
                      value={formData.city}
                      onChange={(e) =>
                        setFormData({ ...formData, city: e.target.value })
                      }
                      className="w-full bg-white border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-900 placeholder:text-neutral-400 text-sm font-normal focus:outline-none focus:border-black transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                      STATE *
                    </label>
                    <select
                      id="checkout-state"
                      required
                      value={formData.state}
                      onChange={(e) =>
                        setFormData({ ...formData, state: e.target.value })
                      }
                      className="w-full bg-white border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-900 text-sm font-normal focus:outline-none focus:border-black transition-colors"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                      PINCODE *
                    </label>
                    <input
                      id="checkout-pincode"
                      type="text"
                      required
                      value={formData.pincode}
                      onChange={(e) =>
                        setFormData({ ...formData, pincode: e.target.value })
                      }
                      className="w-full bg-white border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-900 placeholder:text-neutral-400 text-sm font-normal focus:outline-none focus:border-black transition-colors"
                    />
                  </div>
                </div>

                {/* COUNTRY */}
                <div>
                  <label className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-neutral-700 block mb-1.5">
                    COUNTRY
                  </label>
                  <input
                    id="checkout-country"
                    type="text"
                    readOnly
                    value={formData.country}
                    className="w-full bg-neutral-100 border border-neutral-200 rounded-md sm:rounded-lg px-3.5 py-3 text-neutral-600 text-sm font-normal cursor-not-allowed"
                  />
                </div>

                {/* SAVE DETAILS CHECKBOX */}
                <div className="pt-1">
                  <label className="flex items-center space-x-2.5 text-xs text-neutral-800 cursor-pointer select-none">
                    <input
                      id="checkout-save-details-checkbox"
                      type="checkbox"
                      checked={saveDetailsForNextTime}
                      onChange={(e) => setSaveDetailsForNextTime(e.target.checked)}
                      className="w-4 h-4 rounded border-neutral-300 text-black focus:ring-black accent-black cursor-pointer"
                    />
                    <span className="font-medium">Save delivery details for faster checkout next time</span>
                  </label>
                </div>

                {/* ACTION BUTTONS */}
                <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-4 border-t border-neutral-100">
                  <button
                    id="btn-checkout-back-to-bag"
                    type="button"
                    onClick={handleCloseModal}
                    className="w-full py-3.5 sm:py-4 px-4 bg-white border border-neutral-200 text-neutral-900 font-bold text-xs sm:text-sm tracking-widest uppercase rounded-none hover:bg-neutral-50 transition-colors cursor-pointer text-center"
                  >
                    BACK TO BAG
                  </button>

                  <button
                    id="btn-checkout-continue"
                    type="submit"
                    className="w-full py-3.5 sm:py-4 px-4 bg-black text-white font-bold text-xs sm:text-sm tracking-widest uppercase rounded-none hover:bg-neutral-800 transition-colors cursor-pointer text-center flex items-center justify-center space-x-1.5"
                  >
                    <span>CONTINUE</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            )}

            {/* STEP 2: VERIFICATION & RAZORPAY PAYMENT */}
            {step === 2 && (
              <div className="space-y-4 overflow-y-auto pr-1">
                {/* Customer Verification Box */}
                <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-3.5 sm:p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
                    <span className="font-bold tracking-wider uppercase text-neutral-800">
                      DELIVERY & CONTACT DETAILS
                    </span>
                    <button
                      id="btn-edit-details"
                      onClick={() => setStep(1)}
                      className="flex items-center space-x-1 text-black font-semibold hover:underline cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>EDIT</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-neutral-600">
                    <div>
                      <p className="text-neutral-400 text-[10px] uppercase font-semibold tracking-wider">NAME & PHONE</p>
                      <p className="font-medium text-neutral-900">{formData.customerName}</p>
                      <p className="text-neutral-700 font-normal">{formData.mobileNumber}</p>
                    </div>
                    <div>
                      <p className="text-neutral-400 text-[10px] uppercase font-semibold tracking-wider">EMAIL</p>
                      <p className="font-medium text-neutral-900">{formData.email}</p>
                    </div>
                  </div>
                  <div className="pt-1">
                    <p className="text-neutral-400 text-[10px] uppercase font-semibold tracking-wider">DELIVERY ADDRESS</p>
                    <p className="font-medium text-neutral-900">
                      {formData.shippingAddress}
                      {formData.areaLocality ? `, ${formData.areaLocality}` : ''}
                      {formData.landmark ? `, Landmark: ${formData.landmark}` : ''}
                    </p>
                    <p className="text-neutral-700">
                      {formData.city}, {formData.state} - {formData.pincode}, {formData.country}
                    </p>
                  </div>
                </div>

                {/* Products Verification List */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-neutral-800">
                    <span>ORDERED ITEMS ({cartItems.length})</span>
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-2 border border-neutral-100 rounded-lg p-2 bg-white">
                    {cartItems.map((item, idx) => (
                      <div
                        key={`${item.product.id}-${item.selectedSize}-${item.selectedColor}-${idx}`}
                        className="flex items-center space-x-3 p-1.5 bg-neutral-50 rounded"
                      >
                        <LoadedImage
                          src={item.product?.images?.[0]}
                          alt={item.product?.name || 'Product'}
                          tone="light"
                          spinnerSize="sm"
                          wrapperClassName="w-12 h-14 rounded bg-neutral-200 shrink-0 overflow-hidden relative"
                          className="w-full h-full object-cover"
                        />
                        <div className="flex-1 min-w-0 text-xs">
                          <h4 className="font-semibold text-neutral-900 truncate">{item.product.name}</h4>
                          <p className="text-neutral-500 font-normal text-[11px]">
                            Size: {item.selectedSize} | Qty: {item.quantity}
                          </p>
                        </div>
                        <div className="text-right text-xs font-bold text-neutral-900">
                          {currency.symbol}{Math.round(item.product.priceUSD * currency.rate * item.quantity).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Razorpay Secure Payment Badge */}
                <div className="p-3.5 bg-neutral-950 text-white rounded-lg flex items-center justify-between border border-neutral-800 shadow-sm">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-amber-400/20 text-amber-400 border border-amber-400/30 rounded flex items-center justify-center font-bold">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center space-x-2">
                        <p className="text-xs font-bold tracking-wide text-white">Razorpay Secure Online Payment</p>
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-400 font-bold px-1.5 py-0.5 rounded border border-emerald-500/30">
                          100% SECURE
                        </span>
                      </div>
                      <p className="text-[10px] text-neutral-400 font-normal mt-0.5">
                        UPI (GPay, PhonePe, Paytm, BHIM), Cards (Visa, Mastercard, RuPay) &amp; NetBanking
                      </p>
                    </div>
                  </div>
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                </div>

                <div className="p-3 bg-neutral-100 border border-neutral-200 rounded-lg text-neutral-800 text-xs flex items-start space-x-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-[11px] leading-relaxed">
                    <span className="font-bold">Instant Order Confirmation:</span> Complete payment securely via Razorpay. Your order and invoice will be confirmed immediately once the transaction succeeds.
                  </div>
                </div>

                {checkoutError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-mono space-y-2">
                    <div className="flex items-center space-x-1.5 font-bold">
                      <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                      <span>Checkout Notice</span>
                    </div>
                    <p>{checkoutError}</p>
                    {pendingPaidOrder && (
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={handleRetrySaveOrder}
                        className="w-full py-2.5 px-3 bg-red-600 hover:bg-red-700 text-white font-bold uppercase tracking-wider rounded transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isProcessing ? 'Retrying Save...' : 'Retry Saving Order'}
                      </button>
                    )}
                  </div>
                )}

                {/* Amount Breakdown */}
                <div className="bg-neutral-50 p-3.5 rounded-lg border border-neutral-200 text-xs space-y-2">
                  <div className="flex justify-between text-neutral-600">
                    <span className="font-normal">
                      {comboDiscountINR > 0 ? 'Original Subtotal' : 'Subtotal'}
                    </span>
                    <span className={`font-normal ${comboDiscountINR > 0 ? 'line-through text-neutral-400' : 'text-neutral-900'}`}>
                      {currency.symbol}{displayRawSubtotal.toLocaleString()}
                    </span>
                  </div>

                  {/* Look Combo Savings: -₹100 */}
                  {comboDiscountINR > 0 && (
                    <div className="flex items-center justify-between text-emerald-700 bg-emerald-50/90 px-2.5 py-1.5 rounded border border-emerald-200 text-[11px] sm:text-xs font-medium">
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          Look Combo Savings: -{currency.symbol}{displayComboDiscount.toLocaleString()}
                          {comboDiscountResult.matchedPairsCount > 1 ? ` (${comboDiscountResult.matchedPairsCount} pairs)` : ''}
                        </span>
                      </span>
                      <span className="font-bold">
                        -{currency.symbol}{displayComboDiscount.toLocaleString()}
                      </span>
                    </div>
                  )}

                  {/* Promo Code Discount */}
                  {promoDiscountINR > 0 && (
                    <div className="flex justify-between text-emerald-700 text-[11px] sm:text-xs">
                      <span className="font-normal">Promo Discount ({promoCode?.trim().toUpperCase()})</span>
                      <span className="font-semibold">
                        -{currency.symbol}{displayPromoDiscount.toLocaleString()}
                      </span>
                    </div>
                  )}

                  {comboDiscountINR > 0 && (
                    <div className="flex justify-between text-neutral-600">
                      <span className="font-normal">Discounted Subtotal</span>
                      <span className="font-semibold text-neutral-900">
                        {currency.symbol}{displaySubtotal.toLocaleString()}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between text-neutral-600">
                    <span className="font-normal">Delivery Fee</span>
                    <span className="font-normal text-neutral-900">
                      {displayShipping === 0 ? 'FREE' : `${currency.symbol}${displayShipping.toLocaleString()}`}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-neutral-200 flex justify-between text-sm text-neutral-900">
                    <span className="font-bold uppercase tracking-wider">Total Payable Amount</span>
                    <span className="font-bold text-base">{currency.symbol}{displayTotal.toLocaleString()}</span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-2">
                  <button
                    id="btn-verify-back"
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setStep(1)}
                    className="w-full py-3.5 sm:py-4 px-4 bg-white border border-neutral-200 text-neutral-900 font-bold text-xs sm:text-sm tracking-widest uppercase rounded-none hover:bg-neutral-50 transition-colors cursor-pointer text-center flex items-center justify-center space-x-1.5"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>BACK</span>
                  </button>

                  <button
                    id="btn-proceed-to-pay"
                    type="button"
                    disabled={isProcessing}
                    onClick={handleProceedToRazorpayPayment}
                    className="w-full py-3.5 sm:py-4 px-4 font-bold text-xs sm:text-sm tracking-widest uppercase rounded-none transition-colors text-center flex items-center justify-center space-x-2 bg-black text-white hover:bg-neutral-800 cursor-pointer shadow-md disabled:opacity-50"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>OPENING RAZORPAY...</span>
                      </>
                    ) : (
                      <>
                        <span>PAY WITH RAZORPAY — {currency.symbol}{displayTotal.toLocaleString()}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: ORDER CONFIRMED */}
            {step === 3 && createdOrder && (
              <div className="py-4 space-y-5 text-center overflow-y-auto">
                <div className="w-14 h-14 bg-emerald-500 text-white rounded-full flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
                  <Check className="w-8 h-8 stroke-[2.5]" />
                </div>

                <div>
                  <h3 className="text-xl sm:text-2xl font-bold uppercase tracking-wider text-neutral-900 font-serif">
                    ORDER CONFIRMED &amp; PAID
                  </h3>
                  <p className="text-xs text-neutral-500 mt-1 font-mono">
                    ORDER REFERENCE: <span className="text-black font-bold">{createdOrder.orderId}</span>
                  </p>
                </div>

                <div className="bg-neutral-50 p-4 rounded-xl border border-neutral-200 text-left text-xs space-y-2.5">
                  <div className="flex justify-between items-center text-neutral-500 pb-2 border-b border-neutral-200">
                    <span className="font-normal">DATE: {createdOrder.date}</span>
                    <span className="text-emerald-800 bg-emerald-50 border border-emerald-300 font-bold px-2 py-0.5 rounded text-[10px] tracking-wider uppercase flex items-center gap-1">
                      <CreditCard className="w-3 h-3 text-emerald-600" />
                      <span>PAID VIA RAZORPAY</span>
                    </span>
                  </div>
                  <div>
                    <p className="text-neutral-400 text-[10px] uppercase font-semibold">CUSTOMER</p>
                    <p className="text-neutral-900 font-semibold">{createdOrder.customerName} ({createdOrder.phone})</p>
                  </div>
                  <div>
                    <p className="text-neutral-400 text-[10px] uppercase font-semibold">DELIVERY ADDRESS</p>
                    <p className="text-neutral-700 font-normal">
                      {createdOrder.shippingAddress}, {createdOrder.city} - {createdOrder.postalCode}
                    </p>
                  </div>
                  <div>
                    <p className="text-neutral-400 text-[10px] uppercase font-semibold">PAYMENT METHOD</p>
                    <p className="text-emerald-700 font-mono text-xs font-semibold">
                      {createdOrder.paymentMethod}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-neutral-200 flex justify-between text-sm text-neutral-900">
                    <span className="font-bold uppercase tracking-wider">TOTAL PAID</span>
                    <span className="font-bold text-base text-neutral-900">
                      ₹{createdOrder.total.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-neutral-100 rounded-lg text-neutral-700 text-xs text-left leading-relaxed space-y-1">
                  <p className="font-semibold text-neutral-900 flex items-center space-x-1.5">
                    <span>📦 What happens next?</span>
                  </p>
                  <p className="text-[11px] text-neutral-600">
                    Your payment of <strong>₹{createdOrder.total.toLocaleString()}</strong> has been successfully received. Our atelier will prepare and dispatch your garments shortly.
                  </p>
                  <p className="text-[10px] text-neutral-500 pt-1">
                    Order confirmation and dispatch tracking updates will be sent to <strong className="text-neutral-800">{createdOrder.email}</strong>.
                  </p>
                </div>

                <button
                  id="btn-return-store"
                  onClick={handleCloseModal}
                  className="w-full py-3.5 bg-black text-white font-bold text-xs tracking-widest uppercase rounded-none hover:bg-neutral-800 transition-colors cursor-pointer shadow-md"
                >
                  RETURN TO STORE
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
