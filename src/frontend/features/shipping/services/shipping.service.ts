import { validateItemsStateDelivery } from '@/backend/services/gst-order-guard';
import { AddressRepository } from '@/features/addresses/repositories/address.repository';
import { CartService } from '@/features/cart/services/cart.service';

import { ShippingRepository } from '../repositories/shipping.repository';
import { CalculateShippingInput } from '../schemas/shipping.schema';

export interface ServiceResponse<T = any> {
  success: boolean;
  message: string;
  statusCode: number;
  data?: T;
}

export class ShippingService {
  /**
   * Dynamically calculates shipping charges, estimated delivery dates, and method availability.
   */
  static async calculateShipping(
    userId: string,
    input: CalculateShippingInput,
  ): Promise<ServiceResponse> {
    try {
      let pincode = input.pincode || null;
      let state = input.state || null;

      // 1. Resolve Address Details if addressId provided
      if (input.addressId && userId) {
        const address = await AddressRepository.findById(input.addressId);
        if (address && address.userId === userId) {
          pincode = address.pincode;
          state = address.state;
        }
      }

      // 2. Validate PIN Code Servicability
      if (pincode && !ShippingRepository.isPincodeServiceable(pincode)) {
        return {
          success: true,
          message: `Delivery is currently non-serviceable to Pincode ${pincode}. Please enter an alternative delivery address.`,
          statusCode: 200,
          data: {
            isServiceable: false,
            pincode,
            state,
            shippingCharge: 0,
            deliveryDays: 'Non-serviceable',
            isFreeShipping: false,
            shippingMethod: 'N/A',
            availableMethods: [],
          },
        };
      }

      // 3. Resolve Items for Seller-Level Grouping
      let resolvedItems: any[] = [];
      if (input.items && Array.isArray(input.items) && input.items.length > 0) {
        resolvedItems = input.items;
      } else if (userId) {
        const cartRes = await CartService.getCart(userId);
        if (cartRes.success && cartRes.data?.items) {
          resolvedItems = cartRes.data.items;
        }
      }

      // 3B. Enforce GST Intra-State Compliance (Non-GST sellers can ship only within their registered state)
      if (resolvedItems.length > 0 && (state || input.addressId)) {
        const stateCheck = await validateItemsStateDelivery({
          items: resolvedItems,
          customerState: state,
          addressId: input.addressId,
        });
        if (!stateCheck.allowed && stateCheck.restrictedItems.length > 0) {
          const firstReason =
            stateCheck.restrictedItems[0].reason || 'Currently your area is unserviceable.';
          return {
            success: true,
            message: firstReason,
            statusCode: 200,
            data: {
              isServiceable: false,
              pincode,
              state: stateCheck.customerState || state,
              shippingCharge: 0,
              deliveryDays: 'Currently Unserviceable',
              isFreeShipping: false,
              shippingMethod: 'N/A',
              availableMethods: [],
              stateRestrictedItems: stateCheck.restrictedItems,
              restrictionReason: firstReason,
            },
          };
        }
      }

      // Fallback if no item list available but cartAmount was provided
      if (resolvedItems.length === 0) {
        const amount =
          typeof input.cartAmount === 'number' && input.cartAmount > 0 ? input.cartAmount : 0;
        resolvedItems = [
          { productId: 'generic-item', shopId: 'default-shop', price: amount, quantity: 1 },
        ];
      }

      const totalCartSubtotal = resolvedItems.reduce(
        (sum, item) => sum + Number(item.price || 0) * Math.max(1, Number(item.quantity || 1)),
        0,
      );

      // 4. Resolve Matching Shipping Zone & Rules
      const matchedZone = await ShippingRepository.findMatchingZoneAndRules(state, pincode);
      const rules = matchedZone.rules || [];
      const selectedPaymentMethod = (input.paymentMethod || 'PREPAID').toUpperCase().trim();
      const isCod = selectedPaymentMethod === 'COD';
      const rawMethodCode = (input.shippingMethodCode || 'STANDARD')
        .toUpperCase()
        .trim()
        .replace('_', '-');
      const selectedMethodCode = rawMethodCode === 'EXPRESS' ? 'EXPRESS' : 'STANDARD';

      // 5. Evaluate First-Order / Promotional Free Delivery Offer
      const { CustomerShippingService } =
        await import('@/backend/services/shipping/customer-shipping.service');
      const { OfferService } = await import('@/backend/services/offer.service');
      const offerEvaluation = await OfferService.evaluateShippingOffer(
        userId,
        totalCartSubtotal,
        CustomerShippingService.STANDARD_SHIPPING_CHARGE,
      );

      // 6. Calculate Authoritative Live BharatShip + Policy Seller-Level Shipping
      const shippingCalc = await CustomerShippingService.calculateMultiSellerShipping(
        userId,
        resolvedItems,
        {
          customerAddressId: input.addressId,
          destinationPincode: pincode,
          shippingMethodCode: selectedMethodCode,
          paymentMethod: selectedPaymentMethod,
          isFirstOrder: offerEvaluation.isFreeDelivery,
        },
      );

      if (shippingCalc.isServiceable === false) {
        return {
          success: true,
          message: 'Delivery is currently unavailable to this pincode.',
          statusCode: 200,
          data: {
            isServiceable: false,
            pincode,
            state,
            shippingCharge: 0,
            deliveryDays: 'Currently Unserviceable',
            isFreeShipping: false,
            shippingMethod: 'N/A',
            availableMethods: [],
            restrictionReason: 'Our courier partners currently do not service this pincode.',
          },
        };
      }

      // 7. Build Available Shipping Methods Array (STANDARD & EXPRESS only — no Same-Day)
      const standardRule = rules.find(
        (r: any) => (r.methodCode || '').toUpperCase() === 'STANDARD',
      );
      const expressRule = rules.find((r: any) => (r.methodCode || '').toUpperCase() === 'EXPRESS');

      const stdFallbackCalc =
        shippingCalc.liveStandardOption || selectedMethodCode === 'STANDARD'
          ? null
          : CustomerShippingService.calculateCustomerShipping({
              items: resolvedItems,
              shippingMethodCode: 'STANDARD',
              paymentMethod: selectedPaymentMethod,
              isFirstOrder: offerEvaluation.isFreeDelivery,
              destinationPincode: pincode,
            });

      const expFallbackCalc =
        shippingCalc.liveExpressOption || selectedMethodCode === 'EXPRESS'
          ? null
          : CustomerShippingService.calculateCustomerShipping({
              items: resolvedItems,
              shippingMethodCode: 'EXPRESS',
              paymentMethod: selectedPaymentMethod,
              isFirstOrder: offerEvaluation.isFreeDelivery,
              destinationPincode: pincode,
            });

      const stdPrice = Math.ceil(
        Number(
          shippingCalc.liveStandardOption?.price ??
            (selectedMethodCode === 'STANDARD'
              ? shippingCalc.finalShippingAmount
              : (stdFallbackCalc?.finalShippingAmount ?? 49)),
        ),
      );
      const stdDays =
        shippingCalc.liveStandardOption?.estimatedDays ||
        (selectedMethodCode === 'STANDARD' ? shippingCalc.estimatedDeliveryDays : '') ||
        standardRule?.estimatedDeliveryDays ||
        '4-6 days';
      const stdOrigPrice = Math.max(
        stdPrice,
        Math.ceil(
          Number(
            shippingCalc.sellers?.reduce(
              (sum, s) =>
                sum + (s.baseShippingCharge || CustomerShippingService.STANDARD_SHIPPING_CHARGE),
              0,
            ) || CustomerShippingService.STANDARD_SHIPPING_CHARGE,
          ),
        ),
      );

      const expPrice = Math.ceil(
        Number(
          shippingCalc.liveExpressOption?.price ??
            (selectedMethodCode === 'EXPRESS'
              ? shippingCalc.finalShippingAmount
              : (expFallbackCalc?.finalShippingAmount ?? 99)),
        ),
      );
      const expDays =
        shippingCalc.liveExpressOption?.estimatedDays ||
        (selectedMethodCode === 'EXPRESS' ? shippingCalc.estimatedDeliveryDays : '') ||
        expressRule?.estimatedDeliveryDays ||
        '2-3 days';

      const availableMethods = [
        {
          id: 'standard',
          code: 'STANDARD',
          name: 'Standard Delivery',
          description: shippingCalc.liveStandardOption?.courierName
            ? `Est. delivery in ${stdDays} via ${shippingCalc.liveStandardOption.courierName}`
            : `Est. delivery in ${stdDays}`,
          price: stdPrice,
          originalPrice: stdOrigPrice,
          isFree: stdPrice === 0,
          estimatedDays: stdDays,
          courierName: shippingCalc.liveStandardOption?.courierName,
          codCharge: Math.ceil(Number(shippingCalc.liveStandardOption?.codCharge ?? 0)),
          isCodAvailable: standardRule?.isCodAvailable ?? true,
        },
        {
          id: 'express',
          code: 'EXPRESS',
          name: 'Express Delivery',
          description: shippingCalc.liveExpressOption?.courierName
            ? `Priority air delivery in ${expDays} via ${shippingCalc.liveExpressOption.courierName}`
            : `Priority delivery in ${expDays}`,
          price: expPrice,
          originalPrice: expPrice,
          isFree: expPrice === 0,
          estimatedDays: expDays,
          courierName: shippingCalc.liveExpressOption?.courierName,
          codCharge: Math.ceil(Number(shippingCalc.liveExpressOption?.codCharge ?? 0)),
          isCodAvailable: expressRule?.isCodAvailable ?? true,
        },
      ];

      const threshold = isCod
        ? CustomerShippingService.COD_FREE_SHIPPING_THRESHOLD
        : CustomerShippingService.PREPAID_FREE_SHIPPING_THRESHOLD;
      const savedShipping = shippingCalc.savedShippingAmount;
      const roundedFinalShipping = Math.ceil(Number(shippingCalc.finalShippingAmount || 0));

      return {
        success: true,
        message: 'Shipping calculated successfully.',
        statusCode: 200,
        data: {
          isServiceable: true,
          pincode,
          state,
          shippingCharge: roundedFinalShipping,
          totalCustomerShipping: Math.ceil(Number(shippingCalc.totalCustomerShipping || 0)),
          totalShippingTax: Math.ceil(Number(shippingCalc.totalShippingTax || 0)),
          finalShippingAmount: roundedFinalShipping,
          deliveryDays: shippingCalc.estimatedDeliveryDays,
          estimatedDeliveryDateText:
            (shippingCalc as any).estimatedDeliveryDateText || shippingCalc.estimatedDeliveryDays,
          isFreeShipping: shippingCalc.isAllFreeShipping,
          freeShippingThreshold: threshold,
          freeShippingRemaining: shippingCalc.sellers.reduce(
            (maxRem, s) => Math.max(maxRem, s.freeShippingRemaining),
            0,
          ),
          savedShippingAmount: savedShipping,
          shippingMethod: shippingCalc.shippingMethodName,
          shippingMethodCode: shippingCalc.shippingMethodCode,
          paymentMethod: isCod ? 'COD' : 'PREPAID',
          isCodAvailable: true,
          bharatshipCodCharge: Math.ceil(Number(shippingCalc.liveCodChargesTotal || 0)),
          isFirstOrderFreeDelivery:
            offerEvaluation.isFreeDelivery && selectedMethodCode === 'STANDARD',
          offerTitle: offerEvaluation.message || null,
          guestOfferPrompt: offerEvaluation.guestPrompt || null,
          availableMethods,
          sellers: shippingCalc.sellers,
          sellerBreakdown: shippingCalc.sellers,
          totalSellerShipments: shippingCalc.totalSellerShipments,
          freeShipmentCount: shippingCalc.freeShipmentCount,
          paidShipmentCount: shippingCalc.paidShipmentCount,
          totalSellerFundedShippingCost: shippingCalc.totalSellerFundedShippingCost,
        },
      };
    } catch (error: any) {
      console.error('[SHIPPING_SERVICE_CALCULATE_ERROR]', error);
      return {
        success: false,
        message: 'Failed to calculate shipping charges.',
        statusCode: 500,
      };
    }
  }
}
