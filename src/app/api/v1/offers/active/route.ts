import { unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

import { getCurrentUser } from '@/backend/lib/session';
import { OfferService } from '@/backend/services/offer.service';

export const dynamic = 'force-dynamic';

const getCachedActiveOffersList = unstable_cache(
  async () => {
    const offers = await OfferService.getActiveOffers();
    return JSON.parse(JSON.stringify(offers));
  },
  ['public-active-offers-v1'],
  { revalidate: 3600, tags: ['offers'] },
);

/**
 * GET /api/v1/offers/active
 * Returns currently active offers, along with user eligibility (skipping DB first-order check for guests).
 */
export async function GET(request: NextRequest) {
  try {
    const hasSessionHint = Boolean(
      request.cookies.get('jk_logged_in')?.value ||
      request.cookies.get('navya_session')?.value ||
      request.headers.get('authorization'),
    );

    const [activeOffers, user] = await Promise.all([
      process.env.NODE_ENV === 'test'
        ? OfferService.getActiveOffers()
        : getCachedActiveOffersList(),
      hasSessionHint ? getCurrentUser(undefined, request) : Promise.resolve(null),
    ]);

    const firstOrderInfo = user?.id
      ? await OfferService.isUserFirstOrder(user.id)
      : { isEligible: true, orderCount: 0 };

    return NextResponse.json(
      {
        success: true,
        data: {
          offers: activeOffers,
          user: {
            isLoggedIn: Boolean(user?.id),
            isFirstOrderEligible: firstOrderInfo.isEligible,
            orderCount: firstOrderInfo.orderCount,
          },
        },
      },
      {
        headers: !hasSessionHint
          ? { 'Cache-Control': 'public, max-age=60, s-maxage=900, stale-while-revalidate=3600' }
          : { 'Cache-Control': 'private, no-store' },
      },
    );
  } catch (error: any) {
    console.error('[PUBLIC_ACTIVE_OFFERS_GET_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to fetch active offers.' },
      { status: 500 },
    );
  }
}
