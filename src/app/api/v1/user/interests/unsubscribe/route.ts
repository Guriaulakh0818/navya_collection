import { NextRequest, NextResponse } from 'next/server';

import { ensurePersonalizationSchema } from '@/backend/lib/personalization-schema-guard';
import { verifyUnsubscribeSignature } from '@/backend/services/personalized-retargeting.service';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/user/interests/unsubscribe?uid=...&sig=...
 * 1-click signed email opt-out for personalized retargeting digests.
 */
export async function GET(request: NextRequest) {
  try {
    await ensurePersonalizationSchema();
    const uid = request.nextUrl.searchParams.get('uid')?.trim() || '';
    const sig = request.nextUrl.searchParams.get('sig')?.trim() || '';

    if (!uid || !sig || !verifyUnsubscribeSignature(uid, sig)) {
      return new NextResponse(
        `<html><body style="font-family:sans-serif;padding:40px;text-align:center;">
          <h2>Invalid Unsubscribe Link</h2>
          <p>Please check your email link or update preferences from your JiivaaKart account.</p>
        </body></html>`,
        { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
      );
    }

    await prisma.$executeRawUnsafe(
      `UPDATE "user_browse_interests"
       SET "email_opt_out" = true, "updated_at" = CURRENT_TIMESTAMP
       WHERE "user_id" = $1;`,
      uid,
    );

    return new NextResponse(
      `<html><body style="font-family:sans-serif;padding:48px;text-align:center;background:#f8fafc;">
        <div style="max-width:460px;margin:0 auto;background:#fff;padding:32px;border-radius:16px;border:1px solid #e2e8f0;">
          <h2 style="color:#0f2142;margin-bottom:8px;">Unsubscribed Successfully</h2>
          <p style="color:#475569;font-size:14px;line-height:1.6;">
            You will no longer receive personalized style recommendation emails from JiivaaKart.
          </p>
          <a href="https://jiivaakart.com" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#f97316;color:#fff;text-decoration:none;border-radius:999px;font-weight:bold;font-size:13px;">
            Visit JiivaaKart
          </a>
        </div>
      </body></html>`,
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  } catch {
    return new NextResponse('Something went wrong.', { status: 500 });
  }
}
