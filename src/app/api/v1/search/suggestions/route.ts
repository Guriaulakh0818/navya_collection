import { unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

import { MarketplaceSearchService } from '@/backend/services/marketplace-search.service';

export const dynamic = 'force-dynamic';

const getCachedSearchSuggestions = unstable_cache(
  async (normalizedQuery: string) => {
    const res = await MarketplaceSearchService.getSuggestions(normalizedQuery);
    return JSON.parse(JSON.stringify(res));
  },
  ['marketplace-search-suggestions-v1'],
  {
    revalidate: 900,
    tags: ['marketplace-search', 'marketplace-catalog', 'products', 'shops', 'categories'],
  },
);

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const normalizedQuery = (searchParams.get('q') || '').trim().toLowerCase();

    const result =
      process.env.NODE_ENV === 'test'
        ? await MarketplaceSearchService.getSuggestions(normalizedQuery)
        : await getCachedSearchSuggestions(normalizedQuery);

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
    console.error('❌ GET Search Suggestions Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Suggestions execution failed.' },
      { status: 500 },
    );
  }
}
