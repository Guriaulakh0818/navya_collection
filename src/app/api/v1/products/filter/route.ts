import { unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

import { productFilterQuerySchema } from '@/features/filters/schemas/filter.schema';
import { FilterService } from '@/features/filters/services/filter.service';

export const dynamic = 'force-dynamic';

const getCachedFilteredProducts = unstable_cache(
  async (paramsJson: string) => {
    const res = await FilterService.filterProducts(JSON.parse(paramsJson));
    return JSON.parse(JSON.stringify(res));
  },
  ['products-filter-api-v1'],
  { revalidate: 900, tags: ['marketplace-catalog', 'products', 'categories'] },
);

/**
 * GET /api/v1/products/filter
 *
 * Public API to filter, search, sort, and paginate active products.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawParams = Object.fromEntries(searchParams.entries());

    const validation = productFilterQuerySchema.safeParse(rawParams);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid product filter parameters.',
          errors: validation.error.format(),
        },
        { status: 400 },
      );
    }

    const result =
      process.env.NODE_ENV === 'test'
        ? await FilterService.filterProducts(validation.data)
        : await getCachedFilteredProducts(JSON.stringify(validation.data));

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
        message: 'Internal server error while filtering products.',
      },
      { status: 500 },
    );
  }
}
