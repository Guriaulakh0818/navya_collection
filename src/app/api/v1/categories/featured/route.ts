import { unstable_cache } from 'next/cache';
import { NextResponse } from 'next/server';

import { CategoryService } from '@/features/categories/services/category.service';

export const revalidate = 7200;

const getCachedFeaturedCategories = unstable_cache(
  async () => {
    const res = await CategoryService.getFeaturedCategories();
    return JSON.parse(JSON.stringify(res));
  },
  ['categories-featured-api-v1'],
  { revalidate: 7200, tags: ['categories', 'marketplace-catalog'] },
);

/**
 * GET /api/v1/categories/featured
 *
 * Public endpoint to fetch featured categories for home page showcase.
 */
export async function GET() {
  try {
    const result =
      process.env.NODE_ENV === 'test'
        ? await CategoryService.getFeaturedCategories()
        : await getCachedFeaturedCategories();

    return NextResponse.json(
      {
        success: result.success,
        message: result.message,
        data: result.data,
      },
      {
        status: result.statusCode,
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=7200, stale-while-revalidate=14400',
        },
      },
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message: 'Internal server error while fetching featured categories.',
      },
      { status: 500 },
    );
  }
}
