import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/prisma';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST /api/v1/auth/referral-eligibility
 *
 * Returns whether the given email is signing in for the very first time (no existing User record),
 * so the Sign-In UI only shows the Referral Code input for first-time users.
 */
export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rate = checkRateLimit(`ref_elig_${clientIp}`, {
      limit: 30,
      windowMs: 10 * 60 * 1000,
    });

    if (!rate.success) {
      return NextResponse.json(
        { success: false, message: 'Too many requests. Please wait a moment.' },
        { status: 429 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = String(body?.email || '')
      .trim()
      .toLowerCase();

    if (!email || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { success: false, message: 'Valid email address is required.' },
        { status: 400 },
      );
    }

    const existingUser = await prisma.user
      .findFirst({
        where: {
          email: {
            equals: email,
            mode: 'insensitive',
          },
        },
        select: { id: true },
      })
      .catch(() => null);

    return NextResponse.json({
      success: true,
      data: {
        isFirstTimeUser: !existingUser,
      },
    });
  } catch (err) {
    console.error('[REFERRAL_ELIGIBILITY_ERROR]', err);
    return NextResponse.json(
      { success: false, message: 'Failed to check referral eligibility.' },
      { status: 500 },
    );
  }
}
