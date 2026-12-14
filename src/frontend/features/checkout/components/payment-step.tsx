'use client';

import { AlertTriangle, ArrowRight, CreditCard, ShieldCheck, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { evaluateCartPaymentModes } from '@/shared/utils/product-payment';
import { useCartStore } from '@/stores';

import { useCheckout } from '../context/checkout-context';
import type { PaymentMethod } from '../types';

const PAYMENT_METHODS: PaymentMethod[] = [
  {
    id: 'cod',
    name: 'Cash on Delivery (COD)',
    description: 'Pay cash when your parcel is delivered to your doorstep.',
  },
  {
    id: 'online',
    name: 'Pay Online (UPI / Cards / NetBanking)',
    description: 'Instant, 100% secure payment via Razorpay, GooglePay, PhonePe, Cards.',
  },
];

export function PaymentStep() {
  const { paymentMethod, setPaymentMethod, nextStep, prevStep } = useCheckout();
  const cartItems = useCartStore((s) => s.items);
  const paymentPolicy = useMemo(() => evaluateCartPaymentModes(cartItems), [cartItems]);
  const [selectedId, setSelectedId] = useState<string>(paymentMethod?.id || 'cod');

  // Ensure initial/selected payment method honors product-level COD / Prepaid restrictions
  useEffect(() => {
    if (paymentPolicy.hasConflict) return;

    if (!paymentPolicy.allowsCod && paymentPolicy.allowsPrepaid) {
      if (selectedId !== 'online' || paymentMethod?.id !== 'online') {
        setSelectedId('online');
        setPaymentMethod(PAYMENT_METHODS[1]);
      }
      return;
    }

    if (!paymentPolicy.allowsPrepaid && paymentPolicy.allowsCod) {
      if (selectedId !== 'cod' || paymentMethod?.id !== 'cod') {
        setSelectedId('cod');
        setPaymentMethod(PAYMENT_METHODS[0]);
      }
      return;
    }

    if (!paymentMethod) {
      setPaymentMethod(PAYMENT_METHODS[0]);
    }
  }, [paymentMethod, paymentPolicy, selectedId, setPaymentMethod]);

  const handleSelect = (method: PaymentMethod) => {
    if (method.id === 'cod' && !paymentPolicy.allowsCod) return;
    if (method.id === 'online' && !paymentPolicy.allowsPrepaid) return;
    setSelectedId(method.id);
    setPaymentMethod(method);
  };

  return (
    <div className="rounded-2xl sm:rounded-3xl border border-slate-200 bg-white p-4 sm:p-8 shadow-xl space-y-5 sm:space-y-6">
      <div>
        <h2 className="font-heading text-xl sm:text-2xl font-bold text-navy">
          Select Payment Method
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Choose your preferred mode of payment to complete your order safely.
        </p>
      </div>

      {paymentPolicy.hasConflict && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs sm:text-sm font-semibold flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p>{paymentPolicy.conflictReason}</p>
        </div>
      )}

      <div className="space-y-3 sm:space-y-3.5">
        {PAYMENT_METHODS.map((method) => {
          const isSelected = selectedId === method.id;
          const isDisabled =
            (method.id === 'cod' && !paymentPolicy.allowsCod) ||
            (method.id === 'online' && !paymentPolicy.allowsPrepaid);
          const disabledNotice =
            method.id === 'cod'
              ? paymentPolicy.codBlockedReason
              : method.id === 'online'
                ? paymentPolicy.prepaidBlockedReason
                : undefined;

          return (
            <label
              key={method.id}
              onClick={() => !isDisabled && handleSelect(method)}
              className={`flex items-start gap-3 sm:gap-4 rounded-xl sm:rounded-2xl border-2 p-3.5 sm:p-5 transition-all duration-200 ${
                isDisabled
                  ? 'border-slate-200 bg-slate-100/70 opacity-60 cursor-not-allowed'
                  : isSelected
                    ? 'border-orange bg-orange/5 shadow-md cursor-pointer'
                    : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 cursor-pointer'
              }`}
            >
              <input
                type="radio"
                name="payment"
                checked={isSelected && !isDisabled}
                disabled={isDisabled}
                onChange={() => !isDisabled && handleSelect(method)}
                className="mt-1 h-4 w-4 sm:h-4.5 sm:w-4.5 accent-orange cursor-pointer shrink-0 disabled:cursor-not-allowed"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap sm:flex-nowrap">
                  {method.id === 'cod' ? (
                    <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl bg-orange/10 flex items-center justify-center text-orange shrink-0">
                      <Wallet className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                    </div>
                  ) : (
                    <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl bg-navy/10 flex items-center justify-center text-navy shrink-0">
                      <CreditCard className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-extrabold text-navy text-xs sm:text-base leading-tight">
                      {method.name}
                    </p>
                    {isDisabled ? (
                      <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200 inline-block mt-0.5">
                        {method.id === 'cod'
                          ? 'Unavailable • Prepaid Only Item'
                          : 'Unavailable • COD Only Item'}
                      </span>
                    ) : (
                      method.id === 'cod' && (
                        <span className="text-[10px] font-bold text-orange bg-orange/10 px-2 py-0.5 rounded-md border border-orange/20 inline-block mt-0.5">
                          1.5% COD fee applies • Non-refundable
                        </span>
                      )
                    )}
                  </div>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-600 mt-1.5 sm:mt-2 leading-relaxed">
                  {isDisabled && disabledNotice ? disabledNotice : method.description}
                </p>
              </div>
            </label>
          );
        })}
      </div>

      {/* Trust Badge Callout */}
      <div className="rounded-xl sm:rounded-2xl bg-slate-50 border border-slate-200/80 p-3 sm:p-3.5 flex items-center gap-2.5 sm:gap-3 text-[11px] sm:text-xs text-slate-600">
        <ShieldCheck className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 shrink-0" />
        <span>Your transaction is encrypted with 256-bit SSL banking grade security.</span>
      </div>

      {/* Action Footer Buttons */}
      <div className="mt-6 sm:mt-8 pt-4 border-t border-slate-100 flex items-center justify-between gap-2.5 sm:gap-4">
        <Button
          type="button"
          variant="outline"
          className="rounded-full border-slate-300 text-slate-700 hover:bg-slate-100 font-bold text-xs sm:text-sm px-3.5 sm:px-6 h-11 shrink-0 cursor-pointer"
          onClick={prevStep}
        >
          ← Back
        </Button>
        <Button
          type="button"
          onClick={nextStep}
          disabled={!paymentMethod || paymentPolicy.hasConflict}
          className="flex-1 sm:flex-initial rounded-full bg-orange hover:bg-orange-hover text-white font-extrabold text-xs sm:text-base px-3.5 sm:px-8 h-11 sm:h-12 shadow-lg shadow-orange/25 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2"
        >
          <span className="truncate">Continue to Final Review</span>
          <ArrowRight className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
        </Button>
      </div>
    </div>
  );
}
