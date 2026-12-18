import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { POST as resetSellerPasswordPost } from '../../src/app/api/v1/seller/auth/reset-password/route';
import {
  decryptOnboardingPassword,
  encryptOnboardingPassword,
} from '../../src/backend/lib/seller-credentials-crypto';
import { resolveSessionCookieDomain } from '../../src/backend/lib/session';
import { OtpService } from '../../src/frontend/features/auth/services/otp.service';
import { prisma } from '../../src/lib/prisma';
import { basicInfoSchema } from '../../src/shared/validations/seller-registration.schema';

describe('Seller Password Onboarding, Crypto & Reset Flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('requires password (>= 6 chars) in seller basicInfoSchema', () => {
    const missing = basicInfoSchema.safeParse({
      fullName: 'Guri Singh',
      email: 'guri@example.com',
      password: '',
      mobile: '9876543210',
    });
    expect(missing.success).toBe(false);

    const shortPw = basicInfoSchema.safeParse({
      fullName: 'Guri Singh',
      email: 'guri@example.com',
      password: '123',
      mobile: '9876543210',
    });
    expect(shortPw.success).toBe(false);

    const valid = basicInfoSchema.safeParse({
      fullName: 'Guri Singh',
      email: 'guri@example.com',
      password: 'Strong@Password1',
      mobile: '9876543210',
    });
    expect(valid.success).toBe(true);
  });

  it('encrypts and decrypts onboarding password cleanly via AES-256-GCM and rejects tampering', () => {
    const raw = 'Jiivaa@Shop#2026!';
    const encrypted = encryptOnboardingPassword(raw);
    expect(encrypted).not.toContain(raw);
    expect(encrypted.split('.')).toHaveLength(3);
    expect(decryptOnboardingPassword(encrypted)).toBe(raw);

    const tampered = `${encrypted.slice(0, -3)}xxx`;
    expect(decryptOnboardingPassword(tampered)).toBeNull();
    expect(decryptOnboardingPassword('malformed')).toBeNull();
  });

  it('scopes cross-subdomain session cookie domain only to jiivaakart.com hosts', () => {
    expect(resolveSessionCookieDomain('jiivaakart.com')).toBe('.jiivaakart.com');
    expect(resolveSessionCookieDomain('seller.jiivaakart.com')).toBe('.jiivaakart.com');
    expect(resolveSessionCookieDomain('localhost:3000')).toBeUndefined();
    expect(resolveSessionCookieDomain('navya-collection.vercel.app')).toBeUndefined();
  });

  it('enforces seller account verification and OTP check in reset-password API', async () => {
    vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(null);
    const notFoundReq = new NextRequest('http://localhost:3000/api/v1/seller/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'missing@example.com',
        otp: '123456',
        newPassword: 'newpassword1',
      }),
    });
    const notFoundRes = await resetSellerPasswordPost(notFoundReq);
    expect(notFoundRes.status).toBe(404);

    vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'seller-1',
      email: 'seller@example.com',
      role: 'SELLER',
      ownedShops: [{ id: 'shop-1' }],
      sellerProfile: null,
    } as any);
    vi.spyOn(OtpService, 'verifyOtp').mockResolvedValueOnce({
      status: 'INVALID_OTP',
      message: 'Invalid verification code.',
      statusCode: 400,
    });
    const badOtpReq = new NextRequest('http://localhost:3000/api/v1/seller/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'seller@example.com',
        otp: '000000',
        newPassword: 'newpassword1',
      }),
    });
    const badOtpRes = await resetSellerPasswordPost(badOtpReq);
    expect(badOtpRes.status).toBe(400);

    vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'seller-1',
      email: 'seller@example.com',
      role: 'SELLER',
      ownedShops: [{ id: 'shop-1' }],
      sellerProfile: null,
    } as any);
    vi.spyOn(OtpService, 'verifyOtp').mockResolvedValueOnce({
      status: 'SUCCESS',
      message: 'Verified',
      statusCode: 200,
    });
    const updateSpy = vi
      .spyOn(prisma.user, 'update')
      .mockResolvedValueOnce({ id: 'seller-1' } as any);

    const okReq = new NextRequest('http://localhost:3000/api/v1/seller/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'seller@example.com',
        otp: '654321',
        newPassword: 'NewSellerPass#99',
      }),
    });
    const okRes = await resetSellerPasswordPost(okReq);
    expect(okRes.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    const updatedPasswordHash = updateSpy.mock.calls[0]?.[0]?.data?.password as string;
    expect(await bcrypt.compare('NewSellerPass#99', updatedPasswordHash)).toBe(true);
  });
});
