import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { ReferralService } from '@/backend/services/referral.service';
import { verifyOtpSchema } from '@/features/auth/schemas/auth.schemas';
import { OtpService } from '@/features/auth/services/otp.service';
import {
  createUserSession,
  SESSION_COOKIE_NAME,
  SESSION_EXPIRY_SECONDS,
  SESSION_HINT_COOKIE_NAME,
} from '@/lib/session';

/**
 * POST /api/v1/auth/verify-otp
 *
 * Production-ready Email OTP Verification API endpoint for Navya Collection via Brevo.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const validation = verifyOtpSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            validation.error.issues[0]?.message ||
            'Invalid email address or 6-digit verification code',
        },
        { status: 400 },
      );
    }

    const email = validation.data.email;
    const otp = validation.data.otp;

    const cookieStore = await cookies();
    const otpTicket = cookieStore.get('navya_otp_ticket')?.value;

    const result = await OtpService.verifyOtp(email, otp, otpTicket);

    if (result.status === 'SUCCESS' && result.user) {
      let attribution: { linked: boolean; code?: string; message?: string } = { linked: false };
      const explicitRawCode = validation.data.referralCode || body?.referralCode || body?.ref;

      // Register new user's own referral code & allow referral attribution ONLY on first-time login
      if (result.isNewUser) {
        const ownCode = ReferralService.generateCode(
          result.user.id,
          result.user.name || result.user.email,
        );
        await ReferralService.registerUserCode(
          result.user.id,
          ownCode,
          result.user.name || result.user.email || 'Jiivaa Shopper',
        ).catch(() => {});

        const incomingRawCode = explicitRawCode || cookieStore.get('jiivaa_referral_code')?.value;
        attribution = await ReferralService.tryAttributeOnSignIn({
          rawCode: incomingRawCode,
          userId: result.user.id,
          userName: result.user.name || result.user.email,
        });
      }

      // 1. Generate session token for authenticated user
      const sessionResult = await createUserSession(result.user);

      // 2. Return JSON response with explicit Set-Cookie header on NextResponse
      const response = NextResponse.json(
        {
          success: true,
          message: result.message,
          user: result.user,
          isNewUser: Boolean(result.isNewUser),
          referralLinked: attribution.linked,
          referralMessage: explicitRawCode ? attribution.message : undefined,
          token: sessionResult?.token,
        },
        { status: 200 },
      );

      if (attribution.linked && attribution.code) {
        response.cookies.set('jiivaa_referral_code', attribution.code, {
          httpOnly: false,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: 30 * 24 * 60 * 60,
        });
      }

      // Clear the temporary OTP ticket cookie
      response.cookies.set('navya_otp_ticket', '', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
      });

      if (sessionResult?.token) {
        response.cookies.set(SESSION_COOKIE_NAME, sessionResult.token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: SESSION_EXPIRY_SECONDS,
        });
        response.cookies.set(SESSION_HINT_COOKIE_NAME, '1', {
          httpOnly: false,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: SESSION_EXPIRY_SECONDS,
        });
      }

      return response;
    }

    return NextResponse.json(
      {
        success: false,
        message: result.message,
      },
      { status: result.statusCode },
    );
  } catch (error: any) {
    console.error('❌ Failed to verify OTP:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to verify code. Please try again later.',
      },
      { status: 500 },
    );
  }
}
