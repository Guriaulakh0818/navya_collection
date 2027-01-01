import { unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

import { MarketplaceSearchService } from '@/backend/services/marketplace-search.service';

export const dynamic = 'force-dynamic';

const getCachedSearchResults = unstable_cache(
  async (paramsJson: string) => {
    const params = JSON.parse(paramsJson);
    const res = await MarketplaceSearchService.search(params);
    return JSON.parse(JSON.stringify(res));
  },
  ['marketplace-search-results-v1'],
  {
    revalidate: 900,
    tags: ['marketplace-search', 'marketplace-catalog', 'products', 'shops', 'categories'],
  },
);

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const q = (searchParams.get('q') || '').trim();
    const type = (searchParams.get('type') || 'all') as any;
    const category = searchParams.get('category') || undefined;
    const shopId = searchParams.get('shopId') || undefined;
    const minPrice = parseFloat(searchParams.get('minPrice') || '0');
    const maxPrice = parseFloat(searchParams.get('maxPrice') || '1000000');
    const minRating = parseFloat(searchParams.get('minRating') || '0');
    const sort = (searchParams.get('sort') || 'relevance') as any;
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = Math.min(
      250,
      Math.max(1, parseInt(searchParams.get('limit') || '160', 10) || 160),
    );

    const searchPayload = {
      q: q.toLowerCase(),
      type,
      category,
      shopId,
      minPrice,
      maxPrice,
      minRating,
      sort,
      page,
      limit,
    };

    const result =
      process.env.NODE_ENV === 'test'
        ? await MarketplaceSearchService.search(searchPayload)
        : await getCachedSearchResults(JSON.stringify(searchPayload));

    return NextResponse.json(
      {
        success: true,
        data: result,
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=900, stale-while-revalidate=3600',
        },
      },
    );
  } catch (error: any) {
    console.error('❌ GET Marketplace Search Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Search execution failed.' },
      { status: 500 },
    );
  }
}
