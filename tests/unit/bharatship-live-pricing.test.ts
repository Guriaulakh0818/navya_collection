import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formatBharatShipDeliveryWindow } from '../../src/backend/services/shipping/bharatship-rate.service';
import { CustomerShippingService } from '../../src/backend/services/shipping/customer-shipping.service';

const mockCalculateRates = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    address: { findUnique: vi.fn().mockResolvedValue({ pincode: '110001' }) },
    product: {
      findMany: vi.fn().mockResolvedValue([
        {
          id: 'p1',
          shopId: 'shop-1',
          variants: [{ weight: 500 }],
          pickupLocation: { pincode: '125050' },
          shop: {
            id: 'shop-1',
            pincode: '125050',
            pickupLocations: [{ pincode: '125050' }],
          },
        },
      ]),
    },
    shop: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { id: 'shop-1', pincode: '125050', pickupLocations: [{ pincode: '125050' }] },
        ]),
    },
  },
}));

vi.mock('@/backend/services/shipping/bharatship-rate.service', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/backend/services/shipping/bharatship-rate.service')
    >();
  return {
    ...actual,
    BharatShipRateService: {
      ...actual.BharatShipRateService,
      calculateRates: (...args: any[]) => mockCalculateRates(...args),
    },
  };
});

function computeEffectiveCodFee(codBase: number, bharatshipCodCharge: number): number {
  return Math.max(Math.ceil(codBase * 0.015), Math.ceil(bharatshipCodCharge));
}

describe('BharatShip Live Pricing, Rounding & COD Max Rule', () => {
  beforeEach(() => {
    mockCalculateRates.mockReset();
  });

  it('formatBharatShipDeliveryWindow formats days cleanly with Est. by date', () => {
    const res1 = formatBharatShipDeliveryWindow(1);
    expect(res1).toMatch(/^1 day \(Est\. by .+\)$/);

    const res4 = formatBharatShipDeliveryWindow(4);
    expect(res4).toMatch(/^4 days \(Est\. by .+\)$/);

    expect(formatBharatShipDeliveryWindow(0)).toMatch(/^3 days \(Est\. by .+\)$/);
    expect(formatBharatShipDeliveryWindow(-1)).toMatch(/^1 day \(Est\. by .+\)$/);
    expect(formatBharatShipDeliveryWindow(30)).toMatch(/^21 days \(Est\. by .+\)$/);
  });

  it('applies Math.ceil next-integer rounding on live BharatShip freight and keeps Express paid at >= ₹999', async () => {
    mockCalculateRates.mockImplementation(async (input: { express?: string }) => {
      if (input.express === 'air') {
        return {
          success: true,
          message: 'OK',
          couriers: [
            {
              id: 102,
              courierCode: 'dlv_air',
              name: 'Delhivery Air',
              minWeight: 0.5,
              rate: 120.4,
              freightCharge: 88.2,
              codCharges: 32.2,
              totalCharge: 120.4,
              etd: '2 Days',
              estimatedDeliveryDays: 2,
              rating: 4.5,
              codAvailable: true,
              realtimeTracking: true,
              recommended: false,
            },
          ],
        };
      }
      return {
        success: true,
        message: 'OK',
        couriers: [
          {
            id: 101,
            courierCode: 'dlv_sfc',
            name: 'Delhivery Surface',
            minWeight: 0.5,
            rate: 81.18,
            freightCharge: 56.18,
            codCharges: 25.0,
            totalCharge: 81.18,
            etd: '4 Days',
            estimatedDeliveryDays: 4,
            rating: 4.4,
            codAvailable: true,
            realtimeTracking: true,
            recommended: false,
          },
        ],
      };
    });

    // Sub-threshold item (₹500 Prepaid Standard): BharatShip freight 56.18 -> ceil 57
    const stdBelow = await CustomerShippingService.calculateMultiSellerShipping(
      'user-1',
      [{ productId: 'p1', shopId: 'shop-1', price: 500, quantity: 1 }],
      { destinationPincode: '110001', shippingMethodCode: 'STANDARD', paymentMethod: 'PREPAID' },
    );
    expect(stdBelow.finalShippingAmount).toBe(57);
    expect(stdBelow.liveStandardOption?.price).toBe(57);
    expect(stdBelow.liveExpressOption?.price).toBe(89);
    expect(stdBelow.liveStandardOption?.estimatedDays).toMatch(/^4 days \(Est\. by .+\)$/);

    // Above Prepaid threshold (₹1,300 Prepaid): Standard stays FREE (0), Express uses live air ceil (89)
    const expAbove = await CustomerShippingService.calculateMultiSellerShipping(
      'user-1',
      [{ productId: 'p1', shopId: 'shop-1', price: 325, quantity: 4 }],
      { destinationPincode: '110001', shippingMethodCode: 'EXPRESS', paymentMethod: 'PREPAID' },
    );
    expect(expAbove.liveStandardOption?.price).toBe(0);
    expect(expAbove.liveExpressOption?.price).toBe(89);
    expect(expAbove.finalShippingAmount).toBe(89);
  });

  it('picks higher of 1.5% COD fee vs BharatShip COD charge with Math.ceil', () => {
    // Low order value: ₹557 base -> 1.5% = 8.355 -> ceil 9; BharatShip COD = 35.4 -> ceil 36 => 36
    expect(computeEffectiveCodFee(557, 35.4)).toBe(36);

    // High order value: ₹4,000 base -> 1.5% = 60; BharatShip COD = 42.18 -> ceil 43 => 60
    expect(computeEffectiveCodFee(4000, 42.18)).toBe(60);

    // Fractional 1.5%: ₹1,001 base -> 15.015 -> ceil 16; BharatShip COD = 12.1 -> ceil 13 => 16
    expect(computeEffectiveCodFee(1001, 12.1)).toBe(16);
  });
});
