import { NextRequest, NextResponse } from 'next/server';

import {
  ADMIN_SESSION_COOKIE_NAME,
  clearAuthCookie,
  getCurrentUser,
  SESSION_COOKIE_NAME,
  SESSION_HINT_COOKIE_NAME,
} from '@/backend/lib/session';
import { AccountDeletionService } from '@/backend/services/account-deletion.service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/account
 *
 * Returns authenticated user's account deletion eligibility summary and GST retention metadata.
 * Supports both Web session cookies and Mobile App Authorization Bearer tokens.
 */
export async function GET(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser(undefined, request);
    if (!currentUser) {
      return NextResponse.json(
        { success: false, message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const summary = await AccountDeletionService.getAccountSummary(currentUser.id);
    if (!summary) {
      return NextResponse.json(
        { success: false, message: 'Account not found or already deleted.' },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          ...summary,
          retentionPolicy: {
            gstInvoicesRetained: true,
            statutoryBasis: 'CGST Act, 2017 (Section 36) & Income Tax Act, 1961',
            anonymizedFields: ['name', 'email', 'mobile', 'avatar', 'streetAddress'],
          },
        },
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  } catch (error: any) {
    console.error('[API_ACCOUNT_SUMMARY_ERROR]', error);
    return NextResponse.json(
      { success: false, message: 'Failed to retrieve account deletion summary.' },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/v1/account
 *
 * Permanently deletes/anonymizes personal data of the authenticated user while retaining
 * anonymized Order & GST Tax Invoice records required by Indian tax law.
 * Supports both Web cookies and Mobile App `Authorization: Bearer <token>`.
 */
export async function DELETE(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser(undefined, request);
    if (!currentUser) {
      return NextResponse.json(
        { success: false, message: 'Authentication required to delete your account.' },
        { status: 401 },
      );
    }

    const result = await AccountDeletionService.deleteAndAnonymizeAccount(currentUser.id);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message,
        },
        { status: result.statusCode },
      );
    }

    await clearAuthCookie();

    const response = NextResponse.json(
      {
        success: true,
        message: result.message,
        deletedAt: result.deletedAt,
        retainedOrdersCount: result.retainedOrdersCount ?? 0,
        retainedGstInvoices: Boolean(result.retainedGstInvoices),
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );

    const expiredCookieOpts = {
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    };

    response.cookies.set(SESSION_COOKIE_NAME, '', { ...expiredCookieOpts, httpOnly: true });
    response.cookies.set(ADMIN_SESSION_COOKIE_NAME, '', { ...expiredCookieOpts, httpOnly: true });
    response.cookies.set(SESSION_HINT_COOKIE_NAME, '', { ...expiredCookieOpts, httpOnly: false });

    return response;
  } catch (error: any) {
    console.error('[API_DELETE_ACCOUNT_ERROR]', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to process account deletion. Please contact helpdesk@jiivaakart.com.',
      },
      { status: 500 },
    );
  }
}
