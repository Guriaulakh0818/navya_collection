import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createUnsubscribeSignature,
  PersonalizedRetargetingService,
  verifyUnsubscribeSignature,
} from '../../src/backend/services/personalized-retargeting.service';
import {
  expandInterestTokens,
  rankProductsByInterests,
} from '../../src/shared/utils/personalization-ranking';

const {
  mockEnsureSchema,
  mockPushEnsureTable,
  mockPushEnqueue,
  mockSendEmail,
  mockQueryRaw,
  mockExecuteRaw,
  mockProductFindMany,
  mockOrderItemFindMany,
  mockNotificationCreate,
} = vi.hoisted(() => ({
  mockEnsureSchema: vi.fn().mockResolvedValue(undefined),
  mockPushEnsureTable: vi.fn().mockResolvedValue(undefined),
  mockPushEnqueue: vi.fn().mockResolvedValue({ success: true, id: 'nq-1' }),
  mockSendEmail: vi.fn().mockResolvedValue(true),
  mockQueryRaw: vi.fn(),
  mockExecuteRaw: vi.fn().mockResolvedValue(1),
  mockProductFindMany: vi.fn(),
  mockOrderItemFindMany: vi.fn(),
  mockNotificationCreate: vi.fn().mockResolvedValue({ id: 'n1' }),
}));

vi.mock('@/backend/lib/personalization-schema-guard', () => ({
  ensurePersonalizationSchema: mockEnsureSchema,
}));

vi.mock('@/backend/services/push-notification.service', () => ({
  PushNotificationService: {
    ensureTable: mockPushEnsureTable,
    enqueueNotification: mockPushEnqueue,
  },
}));

vi.mock('@/backend/services/order-email.service', () => ({
  OrderEmailNotificationService: {
    sendTransactionalEmail: mockSendEmail,
  },
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRawUnsafe: mockQueryRaw,
    $executeRawUnsafe: mockExecuteRaw,
    product: { findMany: mockProductFindMany },
    orderItem: { findMany: mockOrderItemFindMany },
    notification: { create: mockNotificationCreate },
  },
}));

describe('Personalized Browse/Search Retargeting & 2x Daily Digest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('expands purse/shoe keywords with synonyms and promotes matching products to top of feed', () => {
    const tokens = expandInterestTokens('purse');
    expect(tokens).toContain('handbag');
    expect(tokens).toContain('clutch');

    const catalog = [
      {
        id: 'p-shirt',
        name: 'Men Blue Formal Shirt',
        category: { name: 'Shirts', slug: 'men-shirts' },
      },
      { id: 'p-shoe', name: 'Mens Running Shoes', category: { name: 'Shoes', slug: 'men-shoes' } },
      {
        id: 'p-bag',
        name: 'Latest Women Designer Handbag',
        category: { name: 'Handbags & Purses', slug: 'women-bags' },
      },
      {
        id: 'p-clutch',
        name: 'Bridal Golden Clutch Purse',
        category: { name: 'Clutches', slug: 'women-clutches' },
      },
    ];

    const result = rankProductsByInterests(catalog, {
      visitorId: 'v1',
      keywords: [{ term: 'purse', count: 2, updatedAt: new Date().toISOString() }],
      categories: [],
      recentProducts: [],
    });

    expect(result.primaryTopicLabel).toBe('Purse');
    expect(result.personalizedMatches.map((p) => p.id)).toEqual(['p-bag', 'p-clutch']);
    expect(result.rerankedProducts.slice(0, 2).map((p) => p.id)).toEqual(['p-bag', 'p-clutch']);
  });

  it('validates HMAC unsubscribe tokens safely', () => {
    const sig = createUnsubscribeSignature('user-123');
    expect(verifyUnsubscribeSignature('user-123', sig)).toBe(true);
    expect(verifyUnsubscribeSignature('user-456', sig)).toBe(false);
    expect(verifyUnsubscribeSignature('user-123', 'tampered')).toBe(false);
  });

  it('sends personalized email + in-app alert + targeted push and excludes already purchased items', async () => {
    mockQueryRaw.mockResolvedValue([
      {
        id: 'int-1',
        user_id: 'user-99',
        visitor_id: 'v-99',
        email: 'shopper@example.com',
        user_name: 'Priya Sharma',
        keywords: [{ term: 'purse', count: 3, updatedAt: new Date().toISOString() }],
        categories: [
          { slug: 'women-bags', name: 'Handbags', count: 2, updatedAt: new Date().toISOString() },
        ],
        recent_product_ids: [],
        emails_sent_today: 0,
        emails_sent_date: null,
      },
    ]);

    mockOrderItemFindMany.mockResolvedValue([{ productId: 'prod-bought' }]);

    mockProductFindMany.mockResolvedValue([
      {
        id: 'prod-bought',
        name: 'Bought Pink Purse',
        slug: 'bought-pink-purse',
        price: 799,
        compareAtPrice: 1299,
        category: { name: 'Handbags', slug: 'women-bags' },
        images: [{ imageUrl: 'https://cdn.example.com/bought.jpg' }],
      },
      {
        id: 'prod-purse-2',
        name: 'Pastel Mint Designer Handbag Purse',
        slug: 'pastel-mint-handbag',
        price: 599,
        compareAtPrice: 999,
        category: { name: 'Handbags', slug: 'women-bags' },
        images: [{ imageUrl: 'https://cdn.example.com/mint.jpg' }],
      },
      {
        id: 'prod-shirt',
        name: 'Cotton Shirt',
        slug: 'cotton-shirt',
        price: 499,
        category: { name: 'Shirts', slug: 'men-shirts' },
        images: [],
      },
    ]);

    const summary = await PersonalizedRetargetingService.runDailyDigest();
    expect(summary.emailsSent).toBe(1);
    expect(summary.pushQueued).toBe(1);

    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    const emailArg = mockSendEmail.mock.calls[0][0];
    expect(emailArg.toEmail).toBe('shopper@example.com');
    expect(emailArg.subject).toContain('Purse');
    expect(emailArg.htmlContent).toContain('Pastel Mint Designer Handbag Purse');
    expect(emailArg.htmlContent).not.toContain('Bought Pink Purse');
    expect(emailArg.htmlContent).toContain('/api/v1/user/interests/unsubscribe');

    expect(mockNotificationCreate).toHaveBeenCalledTimes(1);
    expect(mockPushEnqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        targetUserId: 'user-99',
        type: 'PROMO',
      }),
    );
    expect(mockExecuteRaw).toHaveBeenCalled();
  });
});
