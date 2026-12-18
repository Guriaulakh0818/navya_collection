import { Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';

import { checkRateLimit, getClientIp } from '@/backend/lib/rate-limit';
import { clearEncryptedOnboardingPassword } from '@/backend/lib/seller-credentials-crypto';
import { OtpService } from '@/features/auth/services/otp.service';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const resetSellerPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid registered email address'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be 6 digits'),
  newPassword: z.string().trim().min(6, 'New password must be at least 6 characters'),
});

/**
 * POST /api/v1/seller/auth/reset-password
 *
 * Allows registered sellers (including OTP-only or passwordless accounts) to reset
 * or create a Merchant Portal login password after verifying a 6-digit Email OTP.
 */
export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const ipLimit = checkRateLimit(`seller_pw_reset_ip_${clientIp}`, {
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!ipLimit.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Too many password reset attempts. Please try again in 15 minutes.',
        },
        { status: 429 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsed = resetSellerPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid password reset input.',
        },
        { status: 400 },
      );
    }

    const cleanEmail = parsed.data.email.toLowerCase().trim();
    const cleanOtp = parsed.data.otp.trim();
    const newPassword = parsed.data.newPassword.trim();

    const emailLimit = checkRateLimit(`seller_pw_reset_email_${cleanEmail}`, {
      limit: 7,
      windowMs: 15 * 60 * 1000,
    });
    if (!emailLimit.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Too many reset attempts for this email. Please wait 15 minutes.',
        },
        { status: 429 },
      );
    }

    // Verify seller account exists BEFORE calling verifyOtp (prevents creating ghost user records)
    const user = await prisma.user.findFirst({
      where: { email: cleanEmail },
      include: {
        ownedShops: { select: { id: true }, take: 1 },
        sellerProfile: { select: { id: true } },
      },
    });

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: 'No merchant account found with this email address.',
        },
        { status: 404 },
      );
    }

    const isSeller =
      user.role === Role.SELLER ||
      (user.ownedShops && user.ownedShops.length > 0) ||
      Boolean(user.sellerProfile);

    if (!isSeller) {
      return NextResponse.json(
        {
          success: false,
          message: 'This email is registered as a customer account, not a merchant account.',
        },
        { status: 403 },
      );
    }

    const otpTicket = request.cookies.get('navya_otp_ticket')?.value;
    const otpCheck = await OtpService.verifyOtp(cleanEmail, cleanOtp, otpTicket);

    if (otpCheck.status !== 'SUCCESS') {
      return NextResponse.json(
        {
          success: false,
          message: otpCheck.message || 'Invalid or expired verification code.',
        },
        { status: otpCheck.statusCode || 400 },
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: passwordHash,
        mustChangePassword: false,
      },
    });

    if (user.sellerProfile?.id) {
      await clearEncryptedOnboardingPassword(user.sellerProfile.id);
    }

    const response = NextResponse.json(
      {
        success: true,
        message:
          'Password updated successfully! You can now log in with your email and new password.',
      },
      { status: 200 },
    );

    response.cookies.set('navya_otp_ticket', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });

    return response;
  } catch (error: any) {
    console.error('❌ [SELLER_RESET_PASSWORD_ERROR]:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to reset password. Please try again later.',
      },
      { status: 500 },
    );
  }
}
