import { NextResponse } from 'next/server';

import { getBharatShipTokenStatus } from '@/backend/services/shipping/bharatship-auth';
import { ShiprocketModule } from '@/backend/services/shipping/shiprocket-module';
import { BHARATSHIP_CONFIG } from '@/shared/config/bharatship';
import { LOGISTICS_PROVIDER_CONFIG } from '@/shared/config/logistics-provider';

/**
 * GET /api/v1/shipping/health
 * Reports health status of Primary (BharatShip) and Secondary (Shiprocket) logistics integrations.
 */
export async function GET() {
  try {
    const bharatshipConfigured = Boolean(
      process.env.BHARATSHIP_EMAIL && process.env.BHARATSHIP_PASSWORD,
    );
    const bharatshipToken = getBharatShipTokenStatus();
    const shiprocketHealth = await ShiprocketModule.getHealthStatus();

    const primaryHealthy =
      LOGISTICS_PROVIDER_CONFIG.primary === 'BHARATSHIP'
        ? bharatshipConfigured
        : shiprocketHealth.status === 'HEALTHY' || shiprocketHealth.status === 'DEGRADED';

    return NextResponse.json(
      {
        success: true,
        message: `Logistics health checked. Primary provider: ${LOGISTICS_PROVIDER_CONFIG.primary}`,
        statusCode: 200,
        data: {
          primaryProvider: LOGISTICS_PROVIDER_CONFIG.primary,
          secondaryProvider: LOGISTICS_PROVIDER_CONFIG.secondary,
          autoFallbackEnabled: LOGISTICS_PROVIDER_CONFIG.autoFallbackEnabled,
          bharatship: {
            configured: bharatshipConfigured,
            baseUrl: BHARATSHIP_CONFIG.baseUrl,
            tokenCached: bharatshipToken.hasToken,
            tokenExpiresAt: bharatshipToken.expiresAt,
          },
          shiprocketSecondary: shiprocketHealth,
          primaryConfigured: primaryHealthy,
        },
      },
      { status: 200 },
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to perform shipping health check.',
        statusCode: 500,
        error: {
          code: 'HEALTH_CHECK_ERROR',
          details: error.message,
        },
      },
      { status: 500 },
    );
  }
}
