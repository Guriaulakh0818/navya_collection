import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

import { AdminRewardsService } from '@/backend/services/admin-rewards.service';
import { ReferralService } from '@/backend/services/referral.service';
import { REWARDS_CONFIG } from '@/shared/config/rewards.config';

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const cleanCode = (code || '')
    .trim()
    .toUpperCase()
    .replace(/^JIIVAA-/, '');
  const cookieStore = await cookies();

  const host = request.headers.get('host') || 'localhost:3000';
  const proto =
    request.headers.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');

  // Verify referral code belongs to a real registered user before recording clicks or setting cookies
  const resolved = await ReferralService.resolveReferrerAsync(cleanCode).catch(() => null);
  if (!resolved || !resolved.valid || !resolved.referrerUserId) {
    const invalidRedirect = new URL('/shop', `${proto}://${host}`);
    invalidRedirect.searchParams.set('referral_error', 'invalid');
    return NextResponse.redirect(invalidRedirect);
  }

  // Record real link click
  await ReferralService.recordClick(resolved.code).catch(() => {});

  // Fetch live settings from DB
  const settings = await AdminRewardsService.getSettings().catch(() => null);
  const discountInr =
    settings?.referralRefereeDiscountInr ||
    resolved.discountInr ||
    REWARDS_CONFIG.referralRefereeDiscountInr ||
    50;

  // Store verified referral code in cookie for 30 days
  cookieStore.set('jiivaa_referral_code', resolved.code, {
    maxAge: 30 * 24 * 60 * 60,
    path: '/',
    httpOnly: false,
    sameSite: 'lax',
  });

  const redirectUrl = new URL('/shop', `${proto}://${host}`);
  redirectUrl.searchParams.set('ref', resolved.code);
  redirectUrl.searchParams.set('welcome_discount', String(discountInr));

  return NextResponse.redirect(redirectUrl);
}
