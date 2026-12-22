'use client';

import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';

import { AppliedCoupon } from '@/features/coupons/components/CouponInputCard';
import { ShippingCalculationData } from '@/features/shipping/components/ShippingSummaryCard';
import { useCartStore } from '@/stores';

import type {
  Address,
  CartItem,
  CheckoutState,
  CheckoutStep,
  DeliveryMethod,
  PaymentMethod,
  TaxCalculationData,
} from '../types/checkout.types';

const CheckoutContext = createContext<CheckoutState | null>(null);

type CheckoutProviderProps = {
  children: ReactNode;
};

const STEPS: CheckoutStep[] = ['cart', 'address', 'delivery', 'payment', 'review'];

const calculateInstantShippingData = (
  items: CartItem[] = [],
  pincode?: string | null,
  deliveryMethodId?: string | null,
  paymentMethodCode?: string | null,
): ShippingCalculationData => {
  const isExpress = deliveryMethodId === 'express';
  const isCod = paymentMethodCode === 'COD';
  const threshold = isCod ? 1999 : 999;
  const rate = isExpress ? 99 : 49;

  // Group items by seller/shop
  const sellerSubtotals = new Map<string, number>();
  if (items.length === 0) {
    sellerSubtotals.set('default', 0);
  } else {
    for (const item of items) {
      const sId = (item as any).shopId || 'default';
      sellerSubtotals.set(sId, (sellerSubtotals.get(sId) || 0) + item.price * item.quantity);
    }
  }

  let totalShipping = 0;
  let allFree = true;
  let maxRemaining = 0;
  const breakdown: any[] = [];

  for (const [sId, subtotal] of sellerSubtotals.entries()) {
    // Express is always paid; Standard is free when seller subtotal >= threshold
    const isFree = !isExpress && subtotal >= threshold;
    const charge = isFree ? 0 : rate;
    totalShipping += charge;
    if (!isFree) {
      allFree = false;
      if (!isExpress) {
        maxRemaining = Math.max(maxRemaining, threshold - subtotal);
      }
    }
    breakdown.push({
      sellerId: sId,
      subtotal,
      shippingCharge: charge,
      freeShipping: isFree,
      reason: isExpress
        ? 'Express air shipping'
        : isFree
          ? `Seller shipment >= ₹${threshold}`
          : `Seller shipment < ₹${threshold}`,
    });
  }

  return {
    isServiceable: true,
    pincode: pincode || null,
    shippingCharge: Math.ceil(totalShipping),
    deliveryDays: isExpress ? '2-3 days' : '4-6 days',
    isFreeShipping: allFree,
    freeShippingThreshold: threshold,
    freeShippingRemaining: maxRemaining,
    savedShippingAmount: 0,
    shippingMethod: isExpress ? 'Express Delivery' : 'Standard Delivery',
    shippingMethodCode: isExpress ? 'EXPRESS' : 'STANDARD',
    bharatshipCodCharge: 0,
    sellerBreakdown: breakdown,
  };
};

export const CheckoutProvider: React.FC<{
  children: React.ReactNode;
  initialItems?: CartItem[];
}> = ({ children, initialItems = [] }) => {
  const cartItems = useCartStore((s) => s.items);
  const cartAppliedCoupon = useCartStore((s) => s.appliedCoupon);
  const setCartAppliedCoupon = useCartStore((s) => s.setAppliedCoupon);

  const [step, setStep] = useState<CheckoutStep>('cart');
  const [items, setItems] = useState<CartItem[]>(cartItems);

  useEffect(() => {
    setItems(cartItems);
  }, [cartItems]);

  const [address, setAddress] = useState<Address | null>(null);
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [appliedCoupon, setAppliedCouponState] = useState<AppliedCoupon | null>(
    cartAppliedCoupon || null,
  );

  useEffect(() => {
    if (cartAppliedCoupon && (!appliedCoupon || appliedCoupon.code !== cartAppliedCoupon.code)) {
      setAppliedCouponState(cartAppliedCoupon);
    } else if (!cartAppliedCoupon && appliedCoupon) {
      setAppliedCouponState(null);
    }
  }, [cartAppliedCoupon, appliedCoupon]);

  const initialSubtotal = (cartItems.length > 0 ? cartItems : initialItems).reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  const [shippingData, setShippingData] = useState<ShippingCalculationData | null>(() =>
    calculateInstantShippingData(items),
  );
  const [taxData, setTaxData] = useState<TaxCalculationData | null>(null);
  const [isShippingLoading, setIsShippingLoading] = useState<boolean>(false);
  const [isTaxLoading, setIsTaxLoading] = useState<boolean>(false);

  const recalculateShipping = useCallback(
    async (targetAddress?: Address | null) => {
      const activeAddr = targetAddress !== undefined ? targetAddress : address;
      const cartAmount = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const activePaymentCode = paymentMethod?.id ? paymentMethod.id.toUpperCase() : 'PREPAID';
      const activeMethodCode =
        deliveryMethod?.id && deliveryMethod.id !== 'same-day'
          ? deliveryMethod.id.toUpperCase()
          : 'STANDARD';

      // Preserve existing live BharatShip methods while refreshing
      setShippingData((prev) => {
        const instant = calculateInstantShippingData(
          items,
          activeAddr?.pincode,
          deliveryMethod?.id,
          activePaymentCode,
        );
        if (!prev?.availableMethods?.length) return instant;
        const matched = prev.availableMethods.find((m) => m.code === activeMethodCode);
        return {
          ...prev,
          pincode: activeAddr?.pincode || prev.pincode,
          shippingCharge: matched ? matched.price : instant.shippingCharge,
          deliveryDays: matched ? matched.estimatedDays : prev.deliveryDays,
          shippingMethod: matched ? matched.name : prev.shippingMethod,
          shippingMethodCode: activeMethodCode,
          paymentMethod: activePaymentCode,
          bharatshipCodCharge: matched?.codCharge ?? prev.bharatshipCodCharge,
        };
      });

      setIsShippingLoading(true);
      try {
        const res = await fetch('/api/v1/shipping/calculate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            addressId: activeAddr?.id || undefined,
            pincode: activeAddr?.pincode || undefined,
            state: activeAddr?.state || undefined,
            cartAmount,
            shippingMethodCode: activeMethodCode,
            paymentMethod: activePaymentCode,
            items: items.map((i) => ({
              productId: i.productId,
              price: i.price,
              quantity: i.quantity,
              shopId: (i as any).shopId || undefined,
            })),
          }),
        });

        const json = await res.json();
        if (res.ok && json.success && json.data) {
          setShippingData(json.data);
        }
      } catch (error) {
        console.error('[RECALCULATE_SHIPPING_ERROR]', error);
      } finally {
        setIsShippingLoading(false);
      }
    },
    [address, items, deliveryMethod, paymentMethod],
  );

  const recalculateTax = useCallback(
    async (targetAddress?: Address | null, targetCoupon?: AppliedCoupon | null) => {
      const activeAddr = targetAddress !== undefined ? targetAddress : address;
      const activeCoupon = targetCoupon !== undefined ? targetCoupon : appliedCoupon;
      setIsTaxLoading(true);

      try {
        const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
        const discount = activeCoupon ? activeCoupon.discountAmount : 0;
        const currentShipping = shippingData
          ? shippingData.shippingCharge
          : calculateInstantShippingData(items).shippingCharge;

        const res = await fetch('/api/v1/tax/calculate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            addressId: activeAddr?.id || undefined,
            subtotal,
            discount,
            shipping: currentShipping,
            couponCode: activeCoupon?.code || undefined,
            items: items.map((i) => ({
              productId: i.productId,
              variantId: i.variantId || undefined,
              shopId: (i as any).shopId || undefined,
              name: i.name,
              price: i.price,
              quantity: i.quantity,
            })),
          }),
        });

        const json = await res.json();
        if (res.ok && json.success && json.data) {
          setTaxData(json.data);
        }
      } catch (error) {
        console.error('[RECALCULATE_TAX_ERROR]', error);
      } finally {
        setIsTaxLoading(false);
      }
    },
    [address, appliedCoupon, items, shippingData],
  );

  const itemsKey = items.map((i) => `${i.productId}:${i.quantity}`).join(',');

  useEffect(() => {
    recalculateShipping();
    recalculateTax();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address?.id, itemsKey, appliedCoupon?.code, deliveryMethod?.id, paymentMethod?.id]);

  const handleSetDeliveryMethod = (newMethod: DeliveryMethod | null) => {
    setDeliveryMethod(newMethod);
    const activePaymentCode = paymentMethod?.id ? paymentMethod.id.toUpperCase() : 'PREPAID';
    const targetCode = newMethod?.id ? newMethod.id.toUpperCase() : 'STANDARD';
    setShippingData((prev) => {
      const matched = prev?.availableMethods?.find(
        (m) => m.code === targetCode || m.id === newMethod?.id,
      );
      if (prev && matched) {
        return {
          ...prev,
          shippingCharge: matched.price,
          deliveryDays: matched.estimatedDays,
          isFreeShipping: matched.isFree,
          shippingMethod: matched.name,
          shippingMethodCode: matched.code,
          bharatshipCodCharge: matched.codCharge ?? prev.bharatshipCodCharge,
        };
      }
      return calculateInstantShippingData(
        items,
        address?.pincode,
        newMethod?.id,
        activePaymentCode,
      );
    });
  };

  const handleSetAddress = (newAddress: Address | null) => {
    setAddress(newAddress);
    recalculateShipping(newAddress);
    recalculateTax(newAddress, appliedCoupon);
  };

  const handleSetAppliedCoupon = (newCoupon: AppliedCoupon | null) => {
    setAppliedCouponState(newCoupon);
    setCartAppliedCoupon(newCoupon);
    recalculateTax(address, newCoupon);
  };

  const nextStep = () => {
    const currentIndex = STEPS.indexOf(step);
    if (currentIndex < STEPS.length - 1) {
      setStep(STEPS[currentIndex + 1]);
    }
  };

  const prevStep = () => {
    const currentIndex = STEPS.indexOf(step);
    if (currentIndex > 0) {
      setStep(STEPS[currentIndex - 1]);
    }
  };

  const updateItemQuantity = (itemIdOrProductId: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(itemIdOrProductId);
      return;
    }
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemIdOrProductId || item.productId === itemIdOrProductId
          ? { ...item, quantity }
          : item,
      ),
    );
  };

  const removeItem = (itemIdOrProductId: string) => {
    setItems((prev) =>
      prev.filter((item) => item.id !== itemIdOrProductId && item.productId !== itemIdOrProductId),
    );
  };

  return (
    <CheckoutContext.Provider
      value={{
        step,
        items,
        address,
        deliveryMethod,
        paymentMethod,
        appliedCoupon,
        shippingData,
        taxData,
        isShippingLoading,
        isTaxLoading,
        setStep,
        nextStep,
        prevStep,
        updateItemQuantity,
        removeItem,
        setAddress: handleSetAddress,
        setDeliveryMethod: handleSetDeliveryMethod,
        setPaymentMethod,
        setAppliedCoupon: handleSetAppliedCoupon,
        recalculateShipping,
        recalculateTax,
      }}
    >
      {children}
    </CheckoutContext.Provider>
  );
};

export function useCheckout() {
  const context = useContext(CheckoutContext);
  if (!context) {
    throw new Error('useCheckout must be used within a CheckoutProvider');
  }
  return context;
}
