import { NextRequest, NextResponse } from 'next/server';

import { getCurrentUser } from '@/backend/lib/session';
import { PersonalizedRetargetingService } from '@/backend/services/personalized-retargeting.service';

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
        authHeader === 'navya_prod_sync_taxonomy_secret_2026')),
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

/**
 * GET / POST /api/v1/admin/marketing/retargeting/run
 * Executes the 2x/day Personalized Style Retargeting Engine (Emails + Web Push + In-App alerts).
 */
export async function GET(request: NextRequest) {
  return handleRetargetingRun(request);
}

export async function POST(request: NextRequest) {
  return handleRetargetingRun(request);
}

async function handleRetargetingRun(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!isAuthorized(request, user)) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin or valid cron secret required.' },
        { status: 403 },
      );
    }

    const force = request.nextUrl.searchParams.get('force') === 'true';
    const result = await PersonalizedRetargetingService.runDailyDigest({ force });

    return NextResponse.json({
      success: result.success,
      message: `Evaluated ${result.usersEvaluated} shopper(s): ${result.emailsSent} personalized email(s) sent, ${result.pushQueued} push alert(s) queued.`,
      data: result,
    });
  } catch (error: any) {
    console.error('[API_RETARGETING_RUN_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Retargeting run failed.' },
      { status: 500 },
    );
  }
}
