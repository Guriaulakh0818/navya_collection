import { unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

import { ensureUserExists } from '@/backend/lib/ensure-user';
import { getCurrentUser } from '@/backend/lib/session';
import { ReviewService } from '@/backend/services/review.service';
import { prisma } from '@/lib/prisma';

async function fetchPublicTargetReviews(targetType: 'PRODUCT' | 'SHOP', targetId: string) {
  const isProduct = targetType === 'PRODUCT';
  const [summary, reviews] = await Promise.all([
    ReviewService.getRatingSummary(
      isProduct ? targetId : undefined,
      isProduct ? undefined : targetId,
    ),
    isProduct
      ? prisma.review.findMany({
          where: { deletedAt: null, productId: targetId, status: 'APPROVED' },
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { id: true, name: true, avatar: true } },
            product: { select: { id: true, name: true } },
          },
        })
      : prisma.shopReview.findMany({
          where: { deletedAt: null, shopId: targetId, status: 'APPROVED' },
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { id: true, name: true, avatar: true } },
            shop: { select: { id: true, name: true } },
          },
        }),
  ]);

  return JSON.parse(JSON.stringify({ summary, reviews }));
}

const getCachedPublicTargetReviews = unstable_cache(
  fetchPublicTargetReviews,
  ['public-target-reviews-v1'],
  { revalidate: 1800, tags: ['reviews', 'products', 'shops'] },
);

async function revalidateReviewTargets(productId?: string, shopId?: string) {
  try {
    const { revalidatePath, revalidateTag } = await import('next/cache');
    revalidateTag('reviews');

    if (productId) {
      const prod = await prisma.product.findUnique({
        where: { id: productId },
        select: { slug: true },
      });
      if (prod?.slug) {
        revalidatePath(`/product/${prod.slug}`);
      }
    }

    if (shopId) {
      const shop = await prisma.shop.findUnique({
        where: { id: shopId },
        select: { slug: true },
      });
      if (shop?.slug) {
        revalidatePath(`/shop/${shop.slug}`);
      }
    }
  } catch (err) {
    console.warn('[REVIEWS_REVALIDATE_WARN]', err);
  }
}

/**
 * GET /api/v1/reviews
 * Fetch reviews for a product or shop with rating summary breakdown.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get('productId') || undefined;
    const shopId = searchParams.get('shopId') || undefined;
    const includeAll = searchParams.get('includeAll') === 'true';

    // Public storefront cached path (product or shop page reviews)
    if (!includeAll && (productId || shopId)) {
      const targetType = productId ? 'PRODUCT' : 'SHOP';
      const targetId = (productId || shopId)!;
      const cachedData =
        process.env.NODE_ENV === 'test'
          ? await fetchPublicTargetReviews(targetType, targetId)
          : await getCachedPublicTargetReviews(targetType, targetId);

      return NextResponse.json(
        {
          success: true,
          data: {
            reviews: cachedData.reviews,
            summary: cachedData.summary,
          },
        },
        {
          headers: {
            'Cache-Control': 'public, max-age=0, s-maxage=1800, stale-while-revalidate=3600',
          },
        },
      );
    }

    const summary = await ReviewService.getRatingSummary(productId, shopId);

    const where: any = { deletedAt: null };
    if (productId) where.productId = productId;
    if (shopId) where.shopId = shopId;
    if ((productId || shopId) && !includeAll) {
      where.status = 'APPROVED';
    }

    let reviews: any[] = [];
    if (productId) {
      reviews = await prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, name: true, avatar: true } },
          product: { select: { id: true, name: true } },
        },
      });
    } else if (shopId) {
      reviews = await prisma.shopReview.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, name: true, avatar: true } },
          shop: { select: { id: true, name: true } },
        },
      });
    } else {
      // Admin moderation center: Fetch both product reviews and shop reviews concurrently
      const [productReviews, shopReviews] = await Promise.all([
        prisma.review.findMany({
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            user: { select: { id: true, name: true, avatar: true } },
            product: { select: { id: true, name: true } },
          },
        }),
        prisma.shopReview.findMany({
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            user: { select: { id: true, name: true, avatar: true } },
            shop: { select: { id: true, name: true } },
          },
        }),
      ]);

      reviews = [
        ...productReviews.map((r) => ({ ...r, reviewTargetType: 'PRODUCT' })),
        ...shopReviews.map((r) => ({ ...r, reviewTargetType: 'SHOP' })),
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          summary,
          reviews,
        },
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      },
    );
  } catch (error: any) {
    console.error('❌ GET Reviews Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to fetch reviews.' },
      { status: 500 },
    );
  }
}

/**
 * POST /api/v1/reviews
 * Submit Product or Shop Review
 */
export async function POST(request: NextRequest) {
  try {
    const sessionUser = await getCurrentUser(undefined, request);
    const body = await request.json();
    const { userId: bodyUserId, productId, shopId, rating, comment, reviewerName } = body;

    const rawUserId = sessionUser?.id || bodyUserId;
    if (!rawUserId || String(rawUserId).startsWith('guest-')) {
      return NextResponse.json(
        { success: false, message: 'Please log in to your account to submit a public review.' },
        { status: 401 },
      );
    }

    if ((!productId && !shopId) || !rating || !comment) {
      return NextResponse.json(
        { success: false, message: 'Missing required review fields (rating, comment).' },
        { status: 400 },
      );
    }

    const validUserId = await ensureUserExists(String(rawUserId), sessionUser?.email || undefined);

    const cleanReviewerName = typeof reviewerName === 'string' ? reviewerName.trim() : '';
    if (cleanReviewerName) {
      const existingUser = await prisma.user.findUnique({
        where: { id: validUserId },
        select: { name: true },
      });
      if (
        existingUser &&
        (!existingUser.name ||
          existingUser.name.trim() === '' ||
          existingUser.name === 'Valued Customer' ||
          existingUser.name === 'Customer')
      ) {
        await prisma.user
          .update({
            where: { id: validUserId },
            data: { name: cleanReviewerName.slice(0, 80) },
          })
          .catch(() => {});
      }
    }

    const parsedRating = Math.min(5, Math.max(1, parseInt(String(rating), 10) || 5));

    const review = await ReviewService.createReview({
      userId: validUserId,
      productId,
      shopId,
      rating: parsedRating,
      comment: String(comment).trim(),
    });

    await revalidateReviewTargets(productId, shopId);

    const coinsAwarded = (review as any)?.coinsAwarded || 0;

    return NextResponse.json({
      success: true,
      message:
        coinsAwarded > 0
          ? `Review submitted successfully! You earned +${coinsAwarded} Jiivaa Coin! 🎉`
          : 'Review submitted successfully.',
      data: review,
      coinsAwarded,
    });
  } catch (error: any) {
    console.error('❌ POST Review Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to submit review.' },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/v1/reviews
 * Merchant Seller Reply or Admin Review Moderation
 */
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const { reviewId, replyText, isShopReview, status } = body;

    if (!reviewId) {
      return NextResponse.json(
        { success: false, message: 'Review ID is required.' },
        { status: 400 },
      );
    }

    if (replyText) {
      const updated = await ReviewService.addSellerReply(reviewId, replyText, isShopReview);
      await revalidateReviewTargets((updated as any)?.productId, (updated as any)?.shopId);
      return NextResponse.json({
        success: true,
        message: 'Seller reply posted successfully.',
        data: updated,
      });
    }

    if (status) {
      const updated = await ReviewService.updateReviewStatus(reviewId, status, isShopReview);
      await revalidateReviewTargets((updated as any)?.productId, (updated as any)?.shopId);
      return NextResponse.json({
        success: true,
        message: `Review status updated to ${status}.`,
        data: updated,
      });
    }

    return NextResponse.json(
      { success: false, message: 'No valid update action provided.' },
      { status: 400 },
    );
  } catch (error: any) {
    console.error('❌ PATCH Review Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to update review.' },
      { status: 500 },
    );
  }
}
