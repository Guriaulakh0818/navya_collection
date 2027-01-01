import { unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

import { productSearchQuerySchema } from '@/features/search/schemas/search.schema';
import { SearchService } from '@/features/search/services/search.service';

export const dynamic = 'force-dynamic';

const getCachedProductSearch = unstable_cache(
  async (paramsJson: string) => {
    const params = JSON.parse(paramsJson);
    const res = await SearchService.searchProducts(params);
    return JSON.parse(JSON.stringify(res));
  },
  ['products-search-api-v1'],
  {
    revalidate: 900,
    tags: ['marketplace-search', 'products', 'categories'],
  },
);

/**
 * GET /api/v1/products/search
 *
 * Public endpoint to search active products with keyword matching, filters, pagination, and multi-attribute sorting.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawParams = Object.fromEntries(searchParams.entries());

    const validation = productSearchQuerySchema.safeParse(rawParams);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid search query parameters.',
          errors: validation.error.format(),
        },
        { status: 400 },
      );
    }

    const result =
      process.env.NODE_ENV === 'test'
        ? await SearchService.searchProducts(validation.data)
        : await getCachedProductSearch(JSON.stringify(validation.data));

    return NextResponse.json(
      {
        success: result.success,
        message: result.message,
        data: result.data,
        meta: result.meta,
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
        message: 'Internal server error while searching products.',
      },
      { status: 500 },
    );
  }
}
