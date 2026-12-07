export type LogisticsProvider = 'BHARATSHIP' | 'SHIPROCKET';

const rawPrimary = (process.env.LOGISTICS_PRIMARY_PROVIDER || 'BHARATSHIP').toUpperCase();
const rawSecondary = (process.env.LOGISTICS_SECONDARY_PROVIDER || 'SHIPROCKET').toUpperCase();

export const LOGISTICS_PROVIDER_CONFIG = {
  primary: (rawPrimary === 'SHIPROCKET' ? 'SHIPROCKET' : 'BHARATSHIP') as LogisticsProvider,
  secondary: (rawSecondary === 'BHARATSHIP' ? 'BHARATSHIP' : 'SHIPROCKET') as LogisticsProvider,
  autoFallbackEnabled: process.env.LOGISTICS_AUTO_FALLBACK === 'true',
} as const;
