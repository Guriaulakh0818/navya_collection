import { describe, expect, it } from 'vitest';

import { BharatShipOrderService } from '@/backend/services/shipping/bharatship-order.service';
import { BharatShipRateService } from '@/backend/services/shipping/bharatship-rate.service';
import {
  BHARATSHIP_STATUS_MAP,
  normalizeBharatShipStatus,
} from '@/backend/services/shipping/bharatship-tracking.service';
import { buildBharatShipWarehouseName } from '@/backend/services/shipping/pickup-location.service';
import { BHARATSHIP_CONFIG, formatBharatShipWeight } from '@/shared/config/bharatship';
import { LOGISTICS_PROVIDER_CONFIG } from '@/shared/config/logistics-provider';

describe('BharatShip Primary Logistics Integration', () => {
  it('configures BharatShip as primary and keeps Shiprocket as secondary', () => {
    expect(LOGISTICS_PROVIDER_CONFIG.primary).toBe('BHARATSHIP');
    expect(LOGISTICS_PROVIDER_CONFIG.secondary).toBe('SHIPROCKET');
    expect(BHARATSHIP_CONFIG.baseUrl).toBe('https://app.bharatship.com/api');
    expect(BHARATSHIP_CONFIG.endpoints.AUTH_TOKEN).toBe('/authToken');
    expect(BHARATSHIP_CONFIG.endpoints.CREATE_WAREHOUSE).toBe('/v1/create-warehouse');
    expect(BHARATSHIP_CONFIG.endpoints.WAREHOUSE_LIST).toBe('/v1/warehouse-list');
    expect(BHARATSHIP_CONFIG.endpoints.CREATE_ORDER).toBe('/v1/create-order');
    expect(BHARATSHIP_CONFIG.endpoints.CANCEL_ORDER).toBe('/v1/cancel-order');
    expect(BHARATSHIP_CONFIG.endpoints.TRACKING_ORDER).toBe('/v1/tracking-order');
    expect(BHARATSHIP_CONFIG.endpoints.RATE_CALCULATOR).toBe('/v1/rate-calculator');
    expect(BHARATSHIP_CONFIG.endpoints.ORDER_LABEL).toBe('/v1/order-label');
    expect(BHARATSHIP_CONFIG.endpoints.CREATE_REVERSE_ORDER).toBe('/v1/create-reverse-order');
  });

  it('builds BharatShip-compliant unique warehouse names (5..20 chars, valid charset)', () => {
    const generated = buildBharatShipWarehouseName({
      shopName: 'Navya Royal Ethnic Couture Boutique!',
      shopId: 'shop_abc12345',
      pickupLocationId: 'pkp_998877',
    });

    expect(generated.length).toBeGreaterThanOrEqual(5);
    expect(generated.length).toBeLessThanOrEqual(20);
    expect(/^[a-zA-Z0-9\s_-]+$/.test(generated)).toBe(true);

    const shortShop = buildBharatShipWarehouseName({
      shopName: 'A',
      shopId: '1',
      pickupLocationId: '2',
    });
    expect(shortShop.length).toBeGreaterThanOrEqual(5);
    expect(shortShop.length).toBeLessThanOrEqual(20);
  });

  it('maps BharatShip numeric status codes accurately without Shiprocket collision', () => {
    expect(Object.keys(BHARATSHIP_STATUS_MAP).length).toBeGreaterThanOrEqual(24);
    expect(normalizeBharatShipStatus(1).normalizedStatus).toBe('PACKED');
    expect(normalizeBharatShipStatus(5).normalizedStatus).toBe('DELIVERED');
    expect(normalizeBharatShipStatus(6).normalizedStatus).toBe('CANCELLED');
    expect(normalizeBharatShipStatus(11).normalizedStatus).toBe('UNDELIVERED');
    expect(normalizeBharatShipStatus(12).normalizedStatus).toBe('RTO_IN_TRANSIT');
    expect(normalizeBharatShipStatus(22).normalizedStatus).toBe('OUT_FOR_DELIVERY');
    expect(normalizeBharatShipStatus(28).normalizedStatus).toBe('PENDING');
  });

  it('validates cancel-order AWB and rate-calculator pincode constraints locally', async () => {
    const cancelRes = await BharatShipOrderService.cancelOrderByAwb('');
    expect(cancelRes.success).toBe(false);

    const rateRes = await BharatShipRateService.calculateRates({
      sourcePincode: '123',
      destinationPincode: '121001',
      paymentMode: 'PPD',
      invoiceAmount: 1000,
    });
    expect(rateRes.success).toBe(false);
    expect(rateRes.message).toContain('6-digit');
  });

  it('formats package weight according to BHARATSHIP_WEIGHT_UNIT', () => {
    const prevUnit = process.env.BHARATSHIP_WEIGHT_UNIT;
    try {
      process.env.BHARATSHIP_WEIGHT_UNIT = 'kg';
      expect(formatBharatShipWeight(0.5)).toBe(0.5);

      process.env.BHARATSHIP_WEIGHT_UNIT = 'grams';
      expect(formatBharatShipWeight(0.5)).toBe(500);
    } finally {
      if (prevUnit === undefined) delete process.env.BHARATSHIP_WEIGHT_UNIT;
      else process.env.BHARATSHIP_WEIGHT_UNIT = prevUnit;
    }
  });
});
