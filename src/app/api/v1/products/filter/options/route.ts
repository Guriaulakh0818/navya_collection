import { unstable_cache } from 'next/cache';
import { NextResponse } from 'next/server';

import { FilterService } from '@/features/filters/services/filter.service';

export const revalidate = 3600;

const getCachedFilterOptions = unstable_cache(
  async () => {
    const res = await FilterService.getFilterOptions();
    return JSON.parse(JSON.stringify(res));
  },
  ['products-filter-options-v1'],
  { revalidate: 3600, tags: ['marketplace-catalog', 'products', 'categories'] },
);

/**
 * GET /api/v1/products/filter/options
 *
 * Public API to fetch dynamic available filter options metadata for PLP sidebars.
 */
export async function GET() {
  try {
    const result =
      process.env.NODE_ENV === 'test'
        ? await FilterService.getFilterOptions()
        : await getCachedFilterOptions();

    return NextResponse.json(
      {
        success: result.success,
        message: result.message,
        data: result.data,
      },
      {
        status: result.statusCode,
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=3600, stale-while-revalidate=7200',
        },
      },
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message: 'Internal server error while fetching filter options.',
      },
      { status: 500 },
    );
  }
}
