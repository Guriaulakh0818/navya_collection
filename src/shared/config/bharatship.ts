export type BharatShipWeightUnit = 'kg' | 'grams';

export function getBharatShipWeightUnit(): BharatShipWeightUnit {
  const raw = (process.env.BHARATSHIP_WEIGHT_UNIT || 'kg').trim().toLowerCase();
  return raw === 'grams' || raw === 'g' || raw === 'gm' ? 'grams' : 'kg';
}

/**
 * Converts internal package weight (stored in kg) to BharatShip's configured unit (`kg` or `grams`).
 */
export function formatBharatShipWeight(weightKg?: number | null): number {
  const safeKg = Math.max(0.1, Number(weightKg || 0.5));
  if (getBharatShipWeightUnit() === 'grams') {
    return Math.max(50, Math.round(safeKg * 1000));
  }
  return Math.round(safeKg * 100) / 100;
}

export const BHARATSHIP_CONFIG = {
  email: process.env.BHARATSHIP_EMAIL || '',
  password: process.env.BHARATSHIP_PASSWORD || '',
  baseUrl: (process.env.BHARATSHIP_BASE_URL || 'https://app.bharatship.com/api').replace(
    /\/+$/,
    '',
  ),
  requestTimeoutMs: 15_000,
  /** Default token cache window (12 hours) when API response does not include explicit expiry */
  defaultTokenTtlMs: 12 * 60 * 60 * 1000,
  endpoints: {
    AUTH_TOKEN: '/authToken',
    CREATE_WAREHOUSE: '/v1/create-warehouse',
    WAREHOUSE_LIST: '/v1/warehouse-list',
    CREATE_ORDER: '/v1/create-order',
    CANCEL_ORDER: '/v1/cancel-order',
    TRACKING_ORDER: '/v1/tracking-order',
    RATE_CALCULATOR: '/v1/rate-calculator',
    ORDER_LABEL: '/v1/order-label',
    CREATE_REVERSE_ORDER: '/v1/create-reverse-order',
  },
} as const;
