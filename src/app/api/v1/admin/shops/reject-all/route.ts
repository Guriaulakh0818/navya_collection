import { NextRequest, NextResponse } from 'next/server';

import { getAdminUser } from '@/backend/lib/session';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * GET disabled — destructive bulk actions must require authenticated OWNER POST.
 */
export async function GET() {
  return NextResponse.json(
    { success: false, message: 'Method not allowed. Use authenticated OWNER POST.' },
    { status: 405 },
  );
}

export async function POST(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin || !['OWNER', 'SUPER_ADMIN'].includes((admin.role || '').toUpperCase())) {
    return NextResponse.json(
      { success: false, message: 'Forbidden. Owner authorization required.' },
      { status: 403 },
    );
  }

  const body = await request.json().catch(() => ({}));
  if (body?.confirmRejectAll !== true) {
    return NextResponse.json(
      { success: false, message: 'Explicit confirmation flag confirmRejectAll: true is required.' },
      { status: 400 },
    );
  }

  try {
    const updateResult = await prisma.shop.updateMany({
      data: {
        status: 'REJECTED',
      },
    });

    const currentShops = await prisma.shop.findMany({
      select: { id: true, name: true, status: true },
    });

    return NextResponse.json({
      success: true,
      message: `Updated ${updateResult.count} shops to REJECTED`,
      shops: currentShops,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
