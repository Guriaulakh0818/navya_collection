import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { GET, PATCH, POST } from '../../src/app/api/v1/admin/products/variant-showcase/route';
import { buildSmartShowcaseUpdateForProduct } from '../../src/backend/lib/product-showcase-schema-guard';
import {
  expandProductsForStorefront,
  getEffectiveProductStock,
} from '../../src/shared/utils/product-showcase';
import {
  generateBoostCardTitles,
  generateColorCardTitle,
  generateVariantCardTitle,
} from '../../src/shared/utils/showcase-title-generator';

const {
  mockGetAdminUser,
  mockEnsureSchema,
  mockPrismaProductFindMany,
  mockPrismaProductUpdate,
  mockPrismaProductUpdateMany,
  mockPrismaVariantUpdateMany,
  mockPrismaShopFindMany,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetAdminUser: vi.fn(),
  mockEnsureSchema: vi.fn().mockResolvedValue(undefined),
  mockPrismaProductFindMany: vi.fn(),
  mockPrismaProductUpdate: vi.fn(),
  mockPrismaProductUpdateMany: vi.fn(),
  mockPrismaVariantUpdateMany: vi.fn(),
  mockPrismaShopFindMany: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@/backend/lib/session', () => ({
  getAdminUser: mockGetAdminUser,
}));

vi.mock('@/backend/lib/product-showcase-schema-guard', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    ensureProductShowcaseSchema: mockEnsureSchema,
  };
});

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    product: {
      findMany: mockPrismaProductFindMany,
      update: mockPrismaProductUpdate,
      updateMany: mockPrismaProductUpdateMany,
    },
    productVariant: {
      updateMany: mockPrismaVariantUpdateMany,
    },
    shop: {
      findMany: mockPrismaShopFindMany,
    },
    $transaction: mockTransaction,
  },
}));

describe('Variant Showcase & High-Stock Split', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation(async (callback: any) =>
      callback({
        product: { update: mockPrismaProductUpdate },
        productVariant: { updateMany: mockPrismaVariantUpdateMany },
      }),
    );
  });

  it('computes effective stock from parent vs variant totals', () => {
    expect(
      getEffectiveProductStock({
        stock: 5,
        variants: [
          { stock: 12, availableStock: 10 },
          { stock: 25, availableStock: 22 },
        ],
      }),
    ).toBe(32);
    expect(getEffectiveProductStock({ stock: 40, variants: [] })).toBe(40);
  });

  it('splits BY_COLOR into one card per in-stock color while keeping shared backend product id', () => {
    const product = {
      id: 'prod-kurti-1',
      name: 'Cotton Kurti',
      slug: 'cotton-kurti',
      price: 799,
      compareAtPrice: 1299,
      stock: 15,
      variantShowcaseMode: 'BY_COLOR',
      boostSplitCount: 1,
      images: [{ id: 'img-1', imageUrl: 'https://cdn.example.com/default.jpg', isPrimary: true }],
      variants: [
        {
          id: 'var-red-m',
          color: 'Red',
          size: 'M',
          stock: 5,
          availableStock: 5,
          price: 799,
          imageUrl: 'https://cdn.example.com/red.jpg',
        },
        {
          id: 'var-red-l',
          color: 'Red',
          size: 'L',
          stock: 4,
          availableStock: 4,
          price: 799,
        },
        {
          id: 'var-blue-m',
          color: 'Blue',
          size: 'M',
          stock: 6,
          availableStock: 6,
          price: 849,
          imageUrl: 'https://cdn.example.com/blue.jpg',
        },
        {
          id: 'var-green-m',
          color: 'Green',
          size: 'M',
          stock: 0,
          availableStock: 0,
          price: 799,
          imageUrl: 'https://cdn.example.com/green.jpg',
        },
      ],
    };

    const cards = expandProductsForStorefront([product]);

    // Green is out of stock so only Red & Blue render
    expect(cards).toHaveLength(2);

    expect(cards[0].id).toBe('prod-kurti-1');
    expect(cards[0].name).toContain('Red');
    expect(cards[0].name).not.toBe('Cotton Kurti');
    expect(cards[0].stock).toBe(9);
    expect(cards[0].preselectedVariantId).toBe('var-red-m');
    expect(cards[0].preselectedColor).toBe('Red');
    expect(cards[0].preselectedImageUrl).toBe('https://cdn.example.com/red.jpg');
    expect(cards[0].showcaseHref).toBe('/product/cotton-kurti?variant=var-red-m&color=Red');
    expect(cards[0].showcaseKey).toBe('prod-kurti-1::clr::red');

    expect(cards[1].id).toBe('prod-kurti-1');
    expect(cards[1].name).toContain('Blue');
    expect(cards[1].name).not.toBe(cards[0].name);
    expect(cards[1].price).toBe(849);
    expect(cards[1].stock).toBe(6);
    expect(cards[1].preselectedVariantId).toBe('var-blue-m');
    expect(cards[1].showcaseHref).toBe('/product/cotton-kurti?variant=var-blue-m&color=Blue');
  });

  it('splits CUSTOM mode only for checked in-stock variants using custom titles', () => {
    const product = {
      id: 'prod-shoe-1',
      name: 'Sport Sneaker',
      slug: 'sport-sneaker',
      price: 1499,
      stock: 20,
      variantShowcaseMode: 'CUSTOM',
      images: [{ id: 'img-main', imageUrl: 'https://cdn.example.com/main.jpg', isPrimary: true }],
      variants: [
        {
          id: 'var-blk-8',
          color: 'Black',
          size: 'UK 8',
          stock: 10,
          availableStock: 10,
          showAsSeparateCard: true,
          showcaseTitle: 'Sport Sneaker Stealth Black',
          imageUrl: 'https://cdn.example.com/black.jpg',
        },
        {
          id: 'var-wht-9',
          color: 'White',
          size: 'UK 9',
          stock: 10,
          availableStock: 10,
          showAsSeparateCard: false,
        },
        {
          id: 'var-red-7',
          color: 'Red',
          size: 'UK 7',
          stock: 0,
          availableStock: 0,
          showAsSeparateCard: true,
        },
      ],
    };

    const cards = expandProductsForStorefront([product]);
    expect(cards).toHaveLength(1);
    expect(cards[0].name).toBe('Sport Sneaker Stealth Black');
    expect(cards[0].showcaseKey).toBe('prod-shoe-1::var::var-blk-8');
    expect(cards[0].preselectedVariantId).toBe('var-blk-8');
  });

  it('expands High-Stock Boost into 3 distinct cards and collapses automatically below safety threshold', () => {
    const highStockProduct = {
      id: 'prod-bag-1',
      name: 'Leather Tote',
      slug: 'leather-tote',
      price: 1200,
      stock: 35,
      variantShowcaseMode: 'NONE',
      boostSplitCount: 3,
      boostConfig: {
        minStockThreshold: 5,
        slots: [
          { title: 'Leather Tote', imageUrl: 'https://cdn.example.com/1.jpg' },
          { title: 'Leather Tote - Side View', imageUrl: 'https://cdn.example.com/2.jpg' },
          { title: 'Leather Tote - Inside Pocket', imageUrl: 'https://cdn.example.com/3.jpg' },
        ],
      },
      images: [
        { id: 'i1', imageUrl: 'https://cdn.example.com/1.jpg', isPrimary: true },
        { id: 'i2', imageUrl: 'https://cdn.example.com/2.jpg', isPrimary: false },
        { id: 'i3', imageUrl: 'https://cdn.example.com/3.jpg', isPrimary: false },
      ],
      variants: [],
    };

    const boostedCards = expandProductsForStorefront([highStockProduct]);
    expect(boostedCards).toHaveLength(3);
    expect(boostedCards.map((c) => c.id)).toEqual(['prod-bag-1', 'prod-bag-1', 'prod-bag-1']);
    expect(boostedCards.map((c) => c.showcaseKey)).toEqual([
      'prod-bag-1',
      'prod-bag-1::boost::1',
      'prod-bag-1::boost::2',
    ]);
    expect(boostedCards[1].name).toBe('Leather Tote - Side View');
    expect(boostedCards[2].preselectedImageUrl).toBe('https://cdn.example.com/3.jpg');

    const lowStockProduct = { ...highStockProduct, stock: 4 };
    const collapsedCards = expandProductsForStorefront([lowStockProduct]);
    expect(collapsedCards).toHaveLength(1);
    expect(collapsedCards[0].showcaseKey).toBe('prod-bag-1');
  });

  it('weaves extra split cards after primary cards so identical products do not clump', () => {
    const p1 = {
      id: 'p1',
      name: 'Product 1',
      slug: 'p1',
      stock: 40,
      boostSplitCount: 3,
      images: [
        { imageUrl: 'https://cdn.example.com/p1-a.jpg', isPrimary: true },
        { imageUrl: 'https://cdn.example.com/p1-b.jpg' },
        { imageUrl: 'https://cdn.example.com/p1-c.jpg' },
      ],
      variants: [],
    };
    const p2 = {
      id: 'p2',
      name: 'Product 2',
      slug: 'p2',
      stock: 40,
      boostSplitCount: 2,
      images: [
        { imageUrl: 'https://cdn.example.com/p2-a.jpg', isPrimary: true },
        { imageUrl: 'https://cdn.example.com/p2-b.jpg' },
      ],
      variants: [],
    };

    const expanded = expandProductsForStorefront([p1, p2]);
    expect(expanded.map((c) => c.showcaseKey)).toEqual([
      'p1',
      'p2',
      'p1::boost::1',
      'p2::boost::1',
      'p1::boost::2',
    ]);

    const limited = expandProductsForStorefront([p1, p2], { limit: 3 });
    expect(limited).toHaveLength(3);
  });

  it('spaces extra boost cards evenly across larger catalogs so cards never sit adjacent', () => {
    const catalog = Array.from({ length: 24 }, (_, idx) => ({
      id: `prod-${idx}`,
      name: `Item ${idx}`,
      slug: `item-${idx}`,
      stock: idx === 0 ? 50 : 12,
      boostSplitCount: idx === 0 ? 3 : 1,
      images: [
        { imageUrl: `https://cdn.example.com/${idx}-1.jpg`, isPrimary: true },
        { imageUrl: `https://cdn.example.com/${idx}-2.jpg` },
        { imageUrl: `https://cdn.example.com/${idx}-3.jpg` },
      ],
      variants: [],
    }));

    const expanded = expandProductsForStorefront(catalog);
    expect(expanded).toHaveLength(26);

    const boostedIndices = expanded
      .map((item, pos) => (item.id === 'prod-0' ? pos : -1))
      .filter((pos) => pos !== -1);

    expect(boostedIndices).toHaveLength(3);
    expect(boostedIndices[1] - boostedIndices[0]).toBeGreaterThanOrEqual(4);
    expect(boostedIndices[2] - boostedIndices[1]).toBeGreaterThanOrEqual(4);
  });

  it('supports combined Both mode (Color Split + High-Stock Boost) with distinct gallery angles & smart titles', () => {
    const bagProduct = {
      id: 'prod-handbag-both',
      name: 'Latest Premium Women Handbag | Trendy Designer Shoulder Bag',
      slug: 'premium-handbag',
      price: 699,
      stock: 80,
      fabric: 'PU Leather',
      category: { name: 'Handbags & Purses', slug: 'women-bags' },
      variantShowcaseMode: 'BY_COLOR',
      boostSplitCount: 2,
      images: [
        { imageUrl: 'https://cdn.example.com/mint.jpg', isPrimary: true },
        { imageUrl: 'https://cdn.example.com/model.jpg' },
        { imageUrl: 'https://cdn.example.com/side.jpg' },
      ],
      variants: [
        {
          id: 'v-mint',
          color: 'Mint Green',
          size: 'Free Size',
          stock: 40,
          availableStock: 40,
          imageUrl: 'https://cdn.example.com/mint.jpg',
        },
        {
          id: 'v-tan',
          color: 'Tan Brown',
          size: 'Free Size',
          stock: 40,
          availableStock: 40,
          imageUrl: 'https://cdn.example.com/side.jpg',
        },
      ],
    };

    const titles = generateBoostCardTitles(bagProduct, 3);
    expect(titles).toHaveLength(3);
    expect(new Set(titles).size).toBe(3);
    expect(titles[1]).toContain('Shoulder');

    const varTitle = generateVariantCardTitle(bagProduct, bagProduct.variants[0]);
    expect(varTitle).toContain('Mint Green');

    const redShirtTitle = generateColorCardTitle(
      { name: "Men's Brown Casual Shirt", category: { name: 'Shirts', slug: 'men-shirts' } },
      'Blue',
      0,
    );
    const blackShirtTitle = generateColorCardTitle(
      { name: "Men's Brown Casual Shirt", category: { name: 'Shirts', slug: 'men-shirts' } },
      'Black',
      1,
    );
    expect(redShirtTitle).toContain('Blue');
    expect(redShirtTitle).not.toContain('Brown');
    expect(blackShirtTitle).toContain('Black');
    expect(blackShirtTitle.slice(0, 12)).not.toBe(redShirtTitle.slice(0, 12));

    const smartUpdate = buildSmartShowcaseUpdateForProduct(bagProduct, 30, 3);
    expect(smartUpdate?.variantShowcaseMode).toBe('BY_COLOR');
    expect(smartUpdate?.boostSplitCount).toBe(3);
    expect(smartUpdate?.boostConfig?.slots).toHaveLength(3);

    const cards = expandProductsForStorefront([bagProduct]);
    // 2 colors x 2 boost angles = 4 distinct storefront cards sharing backend id
    expect(cards).toHaveLength(4);
    expect(cards.every((c) => c.id === 'prod-handbag-both')).toBe(true);
    expect(new Set(cards.map((c) => c.showcaseKey)).size).toBe(4);
  });

  describe('Admin Variant Showcase API (/api/v1/admin/products/variant-showcase)', () => {
    it('blocks non-admin requests with 403', async () => {
      mockGetAdminUser.mockResolvedValue({ id: 'u1', role: 'CUSTOMER' });
      const req = new NextRequest('http://localhost/api/v1/admin/products/variant-showcase', {
        method: 'PATCH',
        body: JSON.stringify({ productId: 'p1' }),
      });
      const res = await PATCH(req);
      expect(res.status).toBe(403);
    });

    it('saves mode, boost config, and per-variant toggles in PATCH', async () => {
      mockGetAdminUser.mockResolvedValue({ id: 'admin-1', role: 'OWNER' });
      const req = new NextRequest('http://localhost/api/v1/admin/products/variant-showcase', {
        method: 'PATCH',
        body: JSON.stringify({
          productId: 'prod-1',
          variantShowcaseMode: 'CUSTOM',
          boostSplitCount: 3,
          boostConfig: { minStockThreshold: 5, slots: [] },
          variants: [{ id: 'var-1', showAsSeparateCard: true, showcaseTitle: 'Festive Red Kurti' }],
        }),
      });

      const res = await PATCH(req);
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(mockPrismaProductUpdate).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: {
          variantShowcaseMode: 'CUSTOM',
          boostSplitCount: 3,
          boostConfig: { minStockThreshold: 5, slots: [] },
        },
      });
      expect(mockPrismaVariantUpdateMany).toHaveBeenCalledWith({
        where: { id: 'var-1', productId: 'prod-1' },
        data: {
          showAsSeparateCard: true,
          showcaseTitle: 'Festive Red Kurti',
        },
      });
    });

    it('runs BULK_BOOST_HIGH_STOCK and RESET_ALL in POST', async () => {
      mockGetAdminUser.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
      mockPrismaProductFindMany.mockResolvedValue([
        { id: 'p-high', stock: 34, variants: [] },
        { id: 'p-low', stock: 10, variants: [] },
      ]);

      const boostReq = new NextRequest('http://localhost/api/v1/admin/products/variant-showcase', {
        method: 'POST',
        body: JSON.stringify({ action: 'BULK_BOOST_HIGH_STOCK', minStock: 30, boostCount: 3 }),
      });
      const boostRes = await POST(boostReq);
      const boostJson = await boostRes.json();
      expect(boostRes.status).toBe(200);
      expect(boostJson.updatedCount).toBe(1);
      expect(mockPrismaProductUpdateMany).toHaveBeenCalledWith({
        where: { id: { in: ['p-high'] } },
        data: { boostSplitCount: 3 },
      });

      mockPrismaProductUpdateMany.mockResolvedValue({ count: 12 });
      const resetReq = new NextRequest('http://localhost/api/v1/admin/products/variant-showcase', {
        method: 'POST',
        body: JSON.stringify({ action: 'RESET_ALL' }),
      });
      const resetRes = await POST(resetReq);
      const resetJson = await resetRes.json();
      expect(resetRes.status).toBe(200);
      expect(resetJson.updatedCount).toBe(12);
    });

    it('returns stats and product rows in GET', async () => {
      mockGetAdminUser.mockResolvedValue({ id: 'admin-1', role: 'SUPERVISOR' });
      mockPrismaProductFindMany.mockResolvedValue([
        {
          id: 'p1',
          name: 'Handbag',
          slug: 'handbag',
          sku: 'JVK-001',
          price: 999,
          compareAtPrice: 1499,
          stock: 32,
          variantShowcaseMode: 'NONE',
          boostSplitCount: 3,
          boostConfig: null,
          shop: { id: 's1', name: 'WUGO', slug: 'wugo' },
          category: { id: 'c1', name: 'Bags', slug: 'bags' },
          images: [{ id: 'i1', imageUrl: 'https://cdn.example.com/1.jpg', isPrimary: true }],
          variants: [],
        },
      ]);
      mockPrismaShopFindMany.mockResolvedValue([{ id: 's1', name: 'WUGO', slug: 'wugo' }]);

      const getReq = new NextRequest(
        'http://localhost/api/v1/admin/products/variant-showcase?tab=HIGH_STOCK&minStock=30',
      );
      const res = await GET(getReq);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.stats).toEqual({
        totalBackendProducts: 1,
        totalStorefrontCards: 3,
        highStockCount: 1,
        activeSplitsCount: 1,
      });
      expect(json.data.products).toHaveLength(1);
    });
  });
});
