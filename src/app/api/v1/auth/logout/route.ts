import { NextRequest, NextResponse } from 'next/server';

import { logout, resolveSessionCookieDomain, SESSION_HINT_COOKIE_NAME } from '@/lib/session';

/**
 * POST /api/v1/auth/logout
 *
 * Production Logout & Session Cleanup API for Navya Collection.
 * Reused for both CUSTOMER and ADMIN sessions.
 * Verifies JWT token, revokes active UserSession in Prisma, clears HTTP-Only cookie,
 * and returns a standardized success response.
 */
export async function POST(request?: NextRequest) {
  const clearHint = (response: NextResponse) => {
    const cookieDomain = resolveSessionCookieDomain(
      request?.headers?.get('x-forwarded-host') || request?.headers?.get('host'),
    );
    response.cookies.set(SESSION_HINT_COOKIE_NAME, '', {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      expires: new Date(0),
      ...(cookieDomain ? { domain: cookieDomain } : {}),
    });
    return response;
  };

  try {
    await logout();

    return clearHint(
      NextResponse.json(
        {
          success: true,
          message: 'Logged out successfully.',
        },
        { status: 200 },
      ),
    );
  } catch {
    return clearHint(
      NextResponse.json(
        {
          success: true,
          message: 'Logged out successfully.',
        },
        { status: 200 },
      ),
    );
  }
}
