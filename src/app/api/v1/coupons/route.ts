import { unstable_cache } from 'next/cache';
import { NextResponse } from 'next/server';

import { CouponService } from '@/features/coupons/services/coupon.service';

export const dynamic = 'force-dynamic';

const getCachedActiveCoupons = unstable_cache(
  async () => CouponService.getActiveCoupons(),
  ['public-active-coupons'],
  { revalidate: 1800, tags: ['coupons'] },
);

/**
 * GET /api/v1/coupons
 * Returns active public coupons for customer checkout & promo code picker
 */
export async function GET() {
  try {
    const response =
      process.env.NODE_ENV === 'test'
        ? await CouponService.getActiveCoupons()
        : await getCachedActiveCoupons();
    return NextResponse.json(response, {
      status: response.statusCode,
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=1800, stale-while-revalidate=3600',
      },
    });
  } catch (error: any) {
    console.error('[API_GET_ACTIVE_COUPONS_ERROR]', error);
    return NextResponse.json(
      { success: false, message: 'Internal server error.' },
      { status: 500 },
    );
  }
}
