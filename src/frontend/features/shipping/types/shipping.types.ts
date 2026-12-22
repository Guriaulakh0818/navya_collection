export interface AvailableShippingMethod {
  id: string;
  code: string;
  name: string;
  description: string;
  price: number;
  originalPrice?: number;
  isFree: boolean;
  estimatedDays: string;
  courierName?: string;
  codCharge?: number;
  isCodAvailable?: boolean;
}

export interface ShippingCalculationData {
  isServiceable: boolean;
  pincode?: string | null;
  state?: string | null;
  shippingCharge: number;
  deliveryDays: string;
  estimatedDeliveryDateText?: string | null;
  isFreeShipping: boolean;
  freeShippingThreshold?: number;
  freeShippingRemaining?: number;
  savedShippingAmount?: number;
  shippingMethod: string;
  shippingMethodCode?: string;
  paymentMethod?: 'PREPAID' | 'COD' | string;
  isCodAvailable?: boolean;
  bharatshipCodCharge?: number;
  isFirstOrderFreeDelivery?: boolean;
  offerTitle?: string | null;
  guestOfferPrompt?: string | null;
  availableMethods?: AvailableShippingMethod[];
  sellerBreakdown?: Array<{
    sellerId?: string;
    shopId?: string;
    subtotal: number;
    shippingCharge: number;
    freeShipping: boolean;
    reason?: string;
    liveCourierName?: string;
    liveEstimatedDays?: number;
    liveCodCharge?: number;
  }>;
}
