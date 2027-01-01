import { unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

import { searchSuggestionsQuerySchema } from '@/features/search/schemas/search.schema';
import { SearchService } from '@/features/search/services/search.service';

export const dynamic = 'force-dynamic';

const getCachedProductSuggestions = unstable_cache(
  async (paramsJson: string) => {
    const params = JSON.parse(paramsJson);
    const res = await SearchService.getSuggestions(params);
    return JSON.parse(JSON.stringify(res));
  },
  ['products-search-suggestions-v1'],
  {
    revalidate: 900,
    tags: ['marketplace-search', 'products', 'categories'],
  },
);

/**
 * GET /api/v1/products/search/suggestions
 *
 * Public endpoint to fetch live autocomplete suggestions (Products, Categories, Brands).
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawParams = Object.fromEntries(searchParams.entries());

    const validation = searchSuggestionsQuerySchema.safeParse(rawParams);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid suggestions query parameter.',
          errors: validation.error.format(),
        },
        { status: 400 },
      );
    }

    const result =
      process.env.NODE_ENV === 'test'
        ? await SearchService.getSuggestions(validation.data)
        : await getCachedProductSuggestions(JSON.stringify(validation.data));

    return NextResponse.json(
      {
        success: result.success,
        message: result.message,
        data: result.data,
      },
      {
        status: result.statusCode,
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=900, stale-while-revalidate=3600',
        },
      },
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message: 'Internal server error while fetching search suggestions.',
      },
      { status: 500 },
    );
  }
}
