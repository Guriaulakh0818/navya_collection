import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

import { getCurrentUser } from '@/backend/lib/session';
import { checkRateLimit } from '@/backend/security';
import { AdminRewardsService } from '@/backend/services/admin-rewards.service';
import { ReferralService } from '@/backend/services/referral.service';

export async function POST(request: NextRequest) {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
    const rateCheck = checkRateLimit(`referral_claim:${ip}`, 5, 3600000); // Max 5 claims/hr per IP
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: 'Too many referral claims from your network. Please try again later.',
        },
        { status: 429 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const { code, friendName } = body;
    const cleanCode = (code || '')
      .trim()
      .toUpperCase()
      .replace(/^JIIVAA-/, '');

    // Fetch live rewards settings from PostgreSQL first
    const settings = await AdminRewardsService.getSettings().catch(() => null);

    // Strictly verify code resolves to an existing registered user in DB (no fake/dummy codes)
    const resolved = await ReferralService.resolveReferrerAsync(cleanCode);
    if (!cleanCode || !resolved.valid || !resolved.referrerUserId) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid referral code. Please enter a valid friend invite code.',
        },
        { status: 400 },
      );
    }

    // Never trust client-supplied body.userId — always authenticate strictly via session
    const sessionUser =
      (await getCurrentUser().catch(() => null)) ||
      (await getCurrentUser('navya_session', request).catch(() => null));
    const activeUserId = sessionUser?.id || undefined;
    const displayName = friendName || sessionUser?.name || sessionUser?.email || 'Friend';

    // Prevent self-referral
    if (activeUserId && resolved.referrerUserId === activeUserId) {
      return NextResponse.json(
        { success: false, message: 'Aap apna khud ka referral code use nahi kar sakte.' },
        { status: 400 },
      );
    }

    // Record validated click
    await ReferralService.recordClick(resolved.code);

    const cookieStore = await cookies();
    // Store in cookie for 30 days so subsequent registration/checkout honors attribution
    cookieStore.set('jiivaa_referral_code', resolved.code, {
      maxAge: 30 * 24 * 60 * 60,
      path: '/',
      httpOnly: false,
      sameSite: 'lax',
    });

    const discountInr = settings?.referralRefereeDiscountInr ?? resolved.discountInr;
    const minOrderInr = settings?.referralRefereeMinOrderInr ?? resolved.minOrderInr;

    // If user is a guest (not authenticated yet), save valid code in cookie and prompt login/signup
    if (!activeUserId) {
      return NextResponse.json({
        success: true,
        isGuest: true,
        message: `Referral code "${resolved.code}" saved! Sign up or log in to unlock ₹${discountInr} OFF on your 1st order of ₹${minOrderInr}+.`,
        data: {
          code: resolved.code,
          referrerName: resolved.referrerName,
          discountInr,
          minOrderInr,
          coinsCredited: 0,
          requiresAuth: true,
        },
      });
    }

    // Authenticated user: Record friend joined attribution (no duplicate/unverified coin farming)
    const result = await ReferralService.recordFriendJoined({
      code: resolved.code,
      friendName: displayName,
      friendUserId: activeUserId,
    });

    if (!result.success) {
      return NextResponse.json({ success: false, message: result.message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      data: {
        code: resolved.code,
        referrerName: resolved.referrerName,
        discountInr: result.discountInr ?? discountInr,
        minOrderInr,
        coinsCredited: result.coinsCredited || 0,
      },
    });
  } catch (err: any) {
    console.error('[API_REFERRAL_CLAIM_ERROR]', err);
    return NextResponse.json(
      { success: false, message: 'Failed to claim referral' },
      { status: 500 },
    );
  }
}
