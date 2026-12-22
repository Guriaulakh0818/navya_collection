'use client';

import { AlertTriangle, Gift, Sparkles, Truck } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { useCheckout } from '@/features/checkout/context/checkout-context';

import type { DeliveryMethod } from '../types';

export function DeliveryStep() {
  const { items, deliveryMethod, shippingData, setDeliveryMethod, nextStep, prevStep } =
    useCheckout();

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const isFirstOrderFree = Boolean(shippingData?.isFirstOrderFreeDelivery);

  // Group items by seller/shop to determine seller-level shipping charges (BM-04)
  const sellerSubtotals = new Map<string, number>();
  for (const item of items) {
    const sId = (item as any).shopId || 'default-shop';
    sellerSubtotals.set(sId, (sellerSubtotals.get(sId) || 0) + item.price * item.quantity);
  }

  const defaultStandardPrice = shippingData?.availableMethods?.find(
    (m) => m.code === 'STANDARD',
  )?.price;
  const standardFallback = (() => {
    if (items.length === 0 || isFirstOrderFree) return 0;
    let total = 0;
    for (const [, sTotal] of sellerSubtotals.entries()) {
      if (sTotal < 999) total += 49;
    }
    return total;
  })();

  const expressFallback = (() => {
    if (items.length === 0) return 0;
    return Math.max(99, sellerSubtotals.size * 99);
  })();

  const liveStd = shippingData?.availableMethods?.find((m) => m.code === 'STANDARD');
  const liveExp = shippingData?.availableMethods?.find((m) => m.code === 'EXPRESS');

  const methodsToRender: (DeliveryMethod & { originalPrice: number; courierName?: string })[] = [
    {
      id: 'standard',
      name: liveStd?.name || 'Standard Delivery',
      description: liveStd?.description || 'Delivered within 4-6 days',
      originalPrice: liveStd?.originalPrice ?? Math.max(defaultStandardPrice ?? 49, 49),
      price: Math.ceil(liveStd ? liveStd.price : standardFallback),
      estimatedDays: liveStd?.estimatedDays || '4-6 days',
      courierName: liveStd?.courierName,
    },
    {
      id: 'express',
      name: liveExp?.name || 'Express Delivery',
      description: liveExp?.description || 'Priority air delivery within 2-3 days',
      originalPrice: liveExp?.originalPrice ?? expressFallback,
      price: Math.ceil(liveExp ? liveExp.price : expressFallback),
      estimatedDays: liveExp?.estimatedDays || '2-3 days',
      courierName: liveExp?.courierName,
    },
  ];

  const defaultMethod = methodsToRender[0];

  const [selectedId, setSelectedId] = useState<string>(deliveryMethod?.id || defaultMethod.id);

  useEffect(() => {
    if (!deliveryMethod) {
      setDeliveryMethod(defaultMethod);
      setSelectedId(defaultMethod.id);
    } else {
      const current = methodsToRender.find((m) => m.id === deliveryMethod.id) || defaultMethod;
      if (
        current.price !== deliveryMethod.price ||
        current.name !== deliveryMethod.name ||
        current.estimatedDays !== deliveryMethod.estimatedDays
      ) {
        setDeliveryMethod(current);
      }
      setSelectedId(current.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    subtotal,
    deliveryMethod?.id,
    isFirstOrderFree,
    liveStd?.price,
    liveStd?.estimatedDays,
    liveExp?.price,
    liveExp?.estimatedDays,
  ]);

  const handleSelect = (method: DeliveryMethod) => {
    setSelectedId(method.id);
    setDeliveryMethod(method);
  };

  return (
    <div className="rounded-2xl sm:rounded-3xl border border-slate-200 bg-white p-4 sm:p-8 shadow-card space-y-5 sm:space-y-6">
      <div>
        <h2 className="font-heading text-xl sm:text-2xl font-bold text-navy">
          Select Delivery Method
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Choose Standard or Express delivery speed with live courier delivery estimates.
        </p>
      </div>

      {/* Pincode / Area Non-Serviceable Alert */}
      {shippingData && shippingData.isServiceable === false && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs sm:text-sm font-semibold flex items-start gap-2.5 shadow-xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-extrabold">Area Currently Unserviceable</p>
            <p className="text-xs text-amber-900 leading-relaxed">
              {(shippingData as any).restrictionReason ||
                (shippingData as any).stateRestrictedItems?.[0]?.reason ||
                'Currently your area is unserviceable for one or more items in your cart.'}
            </p>
          </div>
        </div>
      )}

      {/* Guest Login Prompt for First Order Free Delivery */}
      {shippingData?.guestOfferPrompt && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>{shippingData.guestOfferPrompt}</span>
          </div>
          <a
            href="/login?callbackUrl=/checkout"
            className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 rounded-full font-bold shrink-0 transition"
          >
            Log In
          </a>
        </div>
      )}

      {/* First Order Free Delivery Active Banner */}
      {isFirstOrderFree && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs sm:text-sm font-extrabold flex items-center gap-2.5 shadow-xs">
          <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{shippingData?.offerTitle || 'First order — Free Standard delivery applied!'}</span>
        </div>
      )}

      <div className="space-y-3 sm:space-y-3.5">
        {methodsToRender.map((method) => {
          const isSelected = selectedId === method.id;
          const isThisMethodFree = method.price === 0;
          const showFirstOrderBadge =
            isFirstOrderFree && method.id === 'standard' && isThisMethodFree;

          return (
            <label
              key={method.id}
              onClick={() => handleSelect(method)}
              className={`flex items-start gap-3 sm:gap-4 rounded-xl sm:rounded-2xl border-2 p-3.5 sm:p-5 cursor-pointer transition-all duration-200 ${
                isSelected
                  ? 'border-orange bg-orange/5 shadow-md'
                  : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
              }`}
            >
              <input
                type="radio"
                name="delivery"
                checked={isSelected}
                onChange={() => handleSelect(method)}
                className="mt-1 h-4 w-4 sm:h-4.5 sm:w-4.5 accent-orange cursor-pointer shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
                  <div className="flex items-center gap-2 sm:gap-2.5">
                    <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl bg-navy/10 flex items-center justify-center text-navy shrink-0">
                      <Truck className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                    </div>
                    <div>
                      <span className="font-extrabold text-navy text-xs sm:text-base block leading-tight">
                        {method.name}
                      </span>
                      {showFirstOrderBadge ? (
                        <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200 inline-block mt-0.5">
                          ⭐ First Order — Free Delivery
                        </span>
                      ) : isThisMethodFree ? (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 inline-block mt-0.5">
                          ✓ Free Shipping Unlocked!
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {isThisMethodFree ? (
                      <div className="flex items-center gap-1.5">
                        <span className="line-through text-slate-400 font-bold text-xs">
                          ₹{method.originalPrice}
                        </span>
                        <span className="text-sm sm:text-base font-black text-emerald-600">₹0</span>
                      </div>
                    ) : (
                      <span className="text-sm sm:text-base font-black text-navy">
                        ₹{method.price}
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-[11px] sm:text-xs font-semibold text-slate-600 mt-1">
                  {method.description}
                </p>
                <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 mt-0.5">
                  Estimated: {method.estimatedDays}
                </p>
              </div>
            </label>
          );
        })}
      </div>

      <div className="mt-6 sm:mt-8 pt-4 border-t border-slate-100 flex items-center justify-between gap-2.5 sm:gap-4">
        <Button
          variant="outline"
          className="rounded-full font-bold text-xs sm:text-sm px-4 sm:px-6 h-11 border-slate-300 shrink-0 cursor-pointer"
          onClick={prevStep}
        >
          ← Back
        </Button>
        <button
          className="flex-1 sm:flex-initial rounded-full bg-orange hover:bg-orange-600 text-white font-extrabold text-xs sm:text-sm px-4 sm:px-8 h-11 sm:h-12 shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
          onClick={nextStep}
          disabled={!deliveryMethod || shippingData?.isServiceable === false}
        >
          <span>Continue to Payment</span>
          <span>→</span>
        </button>
      </div>
    </div>
  );
}
