import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { GET, POST } from '@/app/api/v1/reviews/route';

const mockPrisma = vi.hoisted(() => ({
  review: {
    findMany: vi.fn(),
  },
  shopReview: {
    findMany: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  product: {
    findUnique: vi.fn(),
  },
  shop: {
    findUnique: vi.fn(),
  },
}));

const mockReviewService = vi.hoisted(() => ({
  getRatingSummary: vi.fn(),
  createReview: vi.fn(),
  addSellerReply: vi.fn(),
  updateReviewStatus: vi.fn(),
}));

const mockGetCurrentUser = vi.hoisted(() => vi.fn());
const mockEnsureUserExists = vi.hoisted(() => vi.fn());
const mockRevalidatePath = vi.hoisted(() => vi.fn());
const mockRevalidateTag = vi.hoisted(() => vi.fn());

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/backend/services/review.service', () => ({ ReviewService: mockReviewService }));
vi.mock('@/backend/lib/session', () => ({ getCurrentUser: mockGetCurrentUser }));
vi.mock('@/backend/lib/ensure-user', () => ({ ensureUserExists: mockEnsureUserExists }));
vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
  revalidateTag: mockRevalidateTag,
  unstable_cache: (fn: any) => fn,
}));

describe('Reviews Public Visibility & Cache Sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/v1/reviews?productId=... queries APPROVED reviews and sets CDN s-maxage Cache-Control', async () => {
    mockReviewService.getRatingSummary.mockResolvedValue({
      averageRating: 5,
      totalCount: 1,
      distribution: { 5: 1, 4: 0, 3: 0, 2: 0, 1: 0 },
      percentages: { 5: 100, 4: 0, 3: 0, 2: 0, 1: 0 },
    });
    mockPrisma.review.findMany.mockResolvedValue([
      {
        id: 'rev_1',
        rating: 5,
        comment: 'Great fabric',
        status: 'APPROVED',
        user: { id: 'usr_1', name: 'Ananya', avatar: null },
      },
    ]);

    const req = new NextRequest('http://localhost:3000/api/v1/reviews?productId=prod_1');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('s-maxage=1800');
    expect(mockPrisma.review.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deletedAt: null,
          productId: 'prod_1',
          status: 'APPROVED',
        }),
      }),
    );
    expect(json.data.reviews).toHaveLength(1);
  });

  it('POST /api/v1/reviews rejects unauthenticated guest IDs with 401 cleanly', async () => {
    mockGetCurrentUser.mockResolvedValue(null);

    const req = new NextRequest('http://localhost:3000/api/v1/reviews', {
      method: 'POST',
      body: JSON.stringify({
        userId: 'guest-123456',
        productId: 'prod_1',
        rating: 5,
        comment: 'Nice kurti',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockReviewService.createReview).not.toHaveBeenCalled();
  });

  it('POST /api/v1/reviews saves review for authenticated user and revalidates product cache', async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: 'usr_1',
      email: 'buyer@jiivaakart.com',
      name: 'Valued Customer',
    });
    mockEnsureUserExists.mockResolvedValue('usr_1');
    mockPrisma.user.findUnique.mockResolvedValue({ name: 'Valued Customer' });
    mockPrisma.user.update.mockResolvedValue({ id: 'usr_1', name: 'Priya' });
    mockReviewService.createReview.mockResolvedValue({
      id: 'rev_2',
      userId: 'usr_1',
      productId: 'prod_1',
      rating: 5,
      comment: 'Loved the stitching',
      status: 'APPROVED',
      coinsAwarded: 1,
    });
    mockPrisma.product.findUnique.mockResolvedValue({ slug: 'cotton-kurti' });

    const req = new NextRequest('http://localhost:3000/api/v1/reviews', {
      method: 'POST',
      body: JSON.stringify({
        productId: 'prod_1',
        rating: 5,
        comment: 'Loved the stitching',
        reviewerName: 'Priya',
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mockReviewService.createReview).toHaveBeenCalledWith({
      userId: 'usr_1',
      productId: 'prod_1',
      shopId: undefined,
      rating: 5,
      comment: 'Loved the stitching',
    });
    expect(mockRevalidateTag).toHaveBeenCalledWith('reviews');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/product/cotton-kurti');
  });
});
