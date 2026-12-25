import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { ProductRepository } from '@/frontend/features/products/repositories/product.repository';
import { SEO_CONSTANTS } from '@/frontend/features/seo/constants/seo.constants';
import { generateCategoryMetadata } from '@/frontend/features/seo/utils/category-seo-engine';

import middleware from '../../src/middleware';

const mockFindFirst = vi.hoisted(() => vi.fn());

vi.mock('@/lib/prisma', () => ({
  prisma: {
    product: {
      findFirst: mockFindFirst,
    },
  },
}));

describe('Google Search Console Indexing Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps active taxonomy categories indexable even when temporarily at 0 products', () => {
    for (const slug of ['men-formal-shirts', 'men-kurtas', 'kids-ethnic-girls', 'women-shirts']) {
      const meta = generateCategoryMetadata(
        { name: slug, slug, status: 'active' },
        { slug, hasPublicProducts: false },
      );
      expect((meta.robots as any)?.index).toBe(true);
      expect((meta.robots as any)?.follow).toBe(true);
      expect(meta.alternates?.canonical).toBe(`${SEO_CONSTANTS.SITE_URL}/category/${slug}`);
    }
  });

  it('only 308-redirects duplicate suffixed product slugs to active base products and returns null for deleted products', async () => {
    const deletedRes = await ProductRepository.findFallbackRedirectTarget('state-pant');
    expect(deletedRes).toBeNull();
    expect(mockFindFirst).not.toHaveBeenCalled();

    mockFindFirst.mockResolvedValueOnce({ slug: 'men-plain-white-shirt' });
    const dupRes = await ProductRepository.findFallbackRedirectTarget('men-plain-white-shirt-2');
    expect(dupRes).toBe('/product/men-plain-white-shirt');
  });

  it('308-redirects legacy ?group= and ?category= query URLs to canonical paths without breaking interactive /shop filters', async () => {
    const groupMenReq = new NextRequest('https://jiivaakart.com/category?group=men');
    const groupMenRes = await middleware(groupMenReq);
    expect(groupMenRes.status).toBe(308);
    expect(groupMenRes.headers.get('location')).toBe('https://jiivaakart.com/category/men');

    const groupSpotReq = new NextRequest('https://jiivaakart.com/category?group=spotlight');
    const groupSpotRes = await middleware(groupSpotReq);
    expect(groupSpotRes.status).toBe(308);
    expect(groupSpotRes.headers.get('location')).toBe('https://jiivaakart.com/category');

    const shopKidsCatReq = new NextRequest(
      'https://jiivaakart.com/shop?gender=kids&category=girls-fashion',
    );
    const shopKidsCatRes = await middleware(shopKidsCatReq);
    expect(shopKidsCatRes.status).toBe(308);
    expect(shopKidsCatRes.headers.get('location')).toBe(
      'https://jiivaakart.com/category/girls-fashion',
    );

    const interactiveShopReq = new NextRequest('https://jiivaakart.com/shop?view=shops');
    const interactiveShopRes = await middleware(interactiveShopReq);
    expect(interactiveShopRes.status).toBe(200);
  });
});
