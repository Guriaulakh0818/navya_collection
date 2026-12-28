import { NextRequest, NextResponse } from 'next/server';

import { getCurrentUser } from '@/backend/lib/session';
import { SettlementService } from '@/backend/services/settlement.service';
import { ShippingStatusSyncService } from '@/backend/services/shipping/shipping-status-sync.service';

export const dynamic = 'force-dynamic';

function isAuthorized(request: NextRequest, user: any): boolean {
  const cronSecret = process.env.CRON_SECRET;
  const syncSecret = process.env.INTERNAL_SYNC_SECRET;
  const authHeader = request.headers.get('authorization') || request.headers.get('x-sync-secret');

  const isSecretAuthorized = Boolean(
    (cronSecret && authHeader === `Bearer ${cronSecret}`) ||
    (syncSecret && (authHeader === syncSecret || authHeader === `Bearer ${syncSecret}`)) ||
    (process.env.NODE_ENV !== 'production' &&
      (authHeader === 'Bearer navya_settlement_secret_key' ||
        authHeader === 'navya_prod_sync_taxonomy_secret_2026' ||
        authHeader === 'Bearer navya_prod_sync_taxonomy_secret_2026')),
  );

  const isAdminAuthorized = Boolean(
    user && ['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes(user.role?.toUpperCase()),
  );

  const isVercelCron = request.headers.get('x-vercel-cron') === '1';
  const isVercelCronAuthorized =
    process.env.NODE_ENV !== 'production'
      ? isVercelCron
      : isVercelCron && (!cronSecret || authHeader === `Bearer ${cronSecret}`);

  return isSecretAuthorized || isAdminAuthorized || isVercelCronAuthorized;
}

async function handleSync(request: NextRequest) {
  try {
    const user = await getCurrentUser(undefined, request);
    if (!isAuthorized(request, user)) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin credentials or valid secret required.' },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '50', 10), 1), 100);

    const summary = await ShippingStatusSyncService.syncActiveBharatShipShipments({ limit });
    const settlementEligibility = await SettlementService.processSettlementEligibilityCron().catch(
      (err) => {
        console.warn('[CRON_SETTLEMENT_ELIGIBILITY_WARN]', err?.message || err);
        return null;
      },
    );

    return NextResponse.json({
      success: true,
      message: `Checked ${summary.checkedCount} active BharatShip shipment(s); updated ${summary.updatedCount}.`,
      data: {
        ...summary,
        settlementEligibility,
      },
    });
  } catch (error: any) {
    console.error('[CRON_BHARATSHIP_SYNC_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'BharatShip tracking sync failed.' },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  return handleSync(request);
}

export async function POST(request: NextRequest) {
  return handleSync(request);
}
