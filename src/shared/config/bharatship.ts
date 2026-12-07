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
