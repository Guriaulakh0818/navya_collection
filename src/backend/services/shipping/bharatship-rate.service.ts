import { bharatshipClient } from '@/backend/lib/bharatship';
import { BHARATSHIP_CONFIG, formatBharatShipWeight } from '@/shared/config/bharatship';

import type { CourierCompany } from './types';

export interface BharatShipRateInput {
  sourcePincode: string;
  destinationPincode: string;
  paymentMode: 'COD' | 'PPD';
  invoiceAmount: number;
  codAmount?: number;
  express?: 'air' | 'surface';
  mps?: 'yes' | 'no';
  appointment?: 'yes' | 'no';
  courierShipType?: 1 | 2;
  insurance?: 0 | 1;
  boxes?: Array<{
    noBox: number;
    length: number;
    width: number;
    height: number;
    weight: number;
  }>;
}

export interface BharatShipRateResult {
  success: boolean;
  message: string;
  couriers: CourierCompany[];
  raw?: any;
}

function stableNumericIdFromCode(code: string, fallbackIndex: number): number {
  let hash = 0;
  for (let i = 0; i < code.length; i++) {
    hash = (hash * 31 + code.charCodeAt(i)) % 1000000;
  }
  return hash > 0 ? hash : 900000 + fallbackIndex;
}

const RATE_CACHE_TTL_MS = 15 * 60 * 1000;
const rateCache = new Map<string, { result: BharatShipRateResult; expiresAt: number }>();

export function formatBharatShipDeliveryWindow(days: number): string {
  const safeDays = Math.max(1, Math.min(21, Math.round(Number(days) || 3)));
  const etaDate = new Date(Date.now() + safeDays * 86_400_000);
  const formattedDate = etaDate.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${safeDays} ${safeDays === 1 ? 'day' : 'days'} (Est. by ${formattedDate})`;
}

/**
 * BharatShip Rate Calculator Service (POST /api/v1/rate-calculator).
 */
export class BharatShipRateService {
  static async calculateRates(input: BharatShipRateInput): Promise<BharatShipRateResult> {
    const sourcePin = String(input.sourcePincode || '')
      .replace(/\D/g, '')
      .slice(0, 6);
    const destPin = String(input.destinationPincode || '')
      .replace(/\D/g, '')
      .slice(0, 6);

    if (!/^\d{6}$/.test(sourcePin) || !/^\d{6}$/.test(destPin)) {
      return {
        success: false,
        message:
          'Both source_pincode and destination_pincode must be exact 6-digit Indian pincodes.',
        couriers: [],
      };
    }

    const boxes =
      input.boxes && input.boxes.length > 0
        ? input.boxes
        : [{ noBox: 1, length: 10, width: 10, height: 10, weight: 0.5 }];

    const totalWeightKey = boxes.reduce((s, b) => s + Math.max(0.1, Number(b.weight || 0.5)), 0);
    const expressMode = input.express || 'surface';
    const cacheKey = `${sourcePin}:${destPin}:${input.paymentMode}:${expressMode}:${Math.round(totalWeightKey * 100)}`;
    const cached = rateCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.result;
    }

    const invoiceAmount = Math.max(1, Math.round(Number(input.invoiceAmount || 500)));
    const codAmount =
      input.paymentMode === 'COD'
        ? Math.max(0, Math.round(Number(input.codAmount ?? invoiceAmount)))
        : 0;

    const payload = {
      source_pincode: sourcePin,
      destination_pincode: destPin,
      payment_mode: input.paymentMode,
      invoice_amount: invoiceAmount,
      express: input.express || 'surface',
      cod_amount: codAmount,
      mps: input.mps || 'no',
      appointment: input.appointment || 'no',
      courier_ship_type: input.courierShipType || 1,
      insurance: input.insurance ?? 0,
      no_box: boxes.map((b) => Math.max(1, Number(b.noBox || 1))),
      length: boxes.map((b) => Math.max(1, Number(b.length || 10))),
      width: boxes.map((b) => Math.max(1, Number(b.width || 10))),
      height: boxes.map((b) => Math.max(1, Number(b.height || 10))),
      weight: boxes.map((b) => formatBharatShipWeight(b.weight)),
    };

    try {
      const response = await bharatshipClient.post(
        BHARATSHIP_CONFIG.endpoints.RATE_CALCULATOR,
        payload,
        { timeout: 4500 },
      );
      const respData = response.data || {};
      const rawList: any[] = Array.isArray(respData)
        ? respData
        : Array.isArray(respData.data)
          ? respData.data
          : Array.isArray(respData.rates)
            ? respData.rates
            : Array.isArray(respData.couriers)
              ? respData.couriers
              : Array.isArray(respData.data?.rates)
                ? respData.data.rates
                : Array.isArray(respData.data?.couriers)
                  ? respData.data.couriers
                  : [];

      const couriers: CourierCompany[] = rawList.map((c: any, idx: number) => {
        const courierCode = String(
          c.courier_code || c.code || c.courier || c.courier_name || c.name || `BS_${idx + 1}`,
        ).trim();
        const courierName = String(c.courier_name || c.name || c.courier || courierCode).trim();
        const freightCharge = Number(
          c.forward_charges ??
            c.charges_total ??
            c.freight_charge ??
            c.base_charge ??
            c.rate ??
            c.shipping_charge ??
            0,
        );
        const codCharges = Number(c.cod_charges ?? c.cod_charge ?? 0);
        const totalCharge = Number(
          c.total_amount ??
            c.total_charge ??
            c.total ??
            c.price ??
            freightCharge + (input.paymentMode === 'COD' ? codCharges : 0),
        );
        const numericId = Number(c.courier_company_id ?? c.courier_id ?? c.id);
        const id =
          !Number.isNaN(numericId) && numericId > 0
            ? numericId
            : stableNumericIdFromCode(courierCode, idx);

        let estimatedDeliveryDays = 3;
        if (typeof c.edd === 'string' && /^\d{4}-\d{2}-\d{2}/.test(c.edd.trim())) {
          const eddMs = Date.parse(c.edd.trim());
          if (!Number.isNaN(eddMs)) {
            estimatedDeliveryDays = Math.max(1, Math.ceil((eddMs - Date.now()) / 86_400_000));
          }
        } else {
          const rawDays = String(c.estimated_delivery_days || c.etd || c.tat || '3');
          const parsedDays = parseInt(rawDays.replace(/\D/g, ''), 10);
          if (!Number.isNaN(parsedDays) && parsedDays > 0) {
            estimatedDeliveryDays = parsedDays;
          }
        }

        return {
          id,
          courierCode,
          name: courierName,
          minWeight: Number(c.base_weight ?? c.min_weight ?? 0.5),
          rate: totalCharge,
          freightCharge,
          codCharges,
          totalCharge,
          etd: String(c.edd || c.etd || c.tat || `${estimatedDeliveryDays} Days`),
          estimatedDeliveryDays,
          rating: Number(c.rating || 4.3),
          codAvailable: c.cod !== undefined ? Number(c.cod) === 1 || c.cod === true : true,
          realtimeTracking: true,
          recommended: false,
        };
      });

      const finalRes: BharatShipRateResult = {
        success: couriers.length > 0,
        message:
          couriers.length > 0
            ? 'BharatShip courier rates fetched successfully.'
            : respData.message || 'No serviceable BharatShip couriers returned for this lane.',
        couriers,
        raw: respData,
      };
      if (finalRes.success) {
        rateCache.set(cacheKey, { result: finalRes, expiresAt: Date.now() + RATE_CACHE_TTL_MS });
      }
      return finalRes;
    } catch (error: any) {
      const errData = error?.response?.data || {};
      const msg =
        errData?.message ||
        (typeof errData?.errors === 'object' ? JSON.stringify(errData.errors) : '') ||
        error?.message ||
        'BharatShip rate calculator failed.';
      console.error('[BHARATSHIP_RATE_CALC_ERROR]', msg, errData);

      return {
        success: false,
        message: msg,
        couriers: [],
        raw: errData,
      };
    }
  }
}
