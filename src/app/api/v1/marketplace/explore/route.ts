import { NextResponse } from 'next/server';

import { queryMarketplaceExplorePage } from '@/frontend/features/marketplace/services/marketplace-data';

export const dynamic = 'force-dynamic'; // Cached via unstable_cache + Edge CDN s-maxage=7200

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(48, Math.max(12, parseInt(searchParams.get('limit') || '24', 10) || 24));
    const filter = (searchParams.get('filter') || 'all').trim();
    const customerState = (
      searchParams.get('customerState') ||
      searchParams.get('state') ||
      ''
    ).trim();

    const data = await queryMarketplaceExplorePage({
      page,
      limit,
      filter,
      customerState,
    });

    return NextResponse.json(
      {
        success: true,
        data,
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=7200, stale-while-revalidate=14400',
        },
      },
    );
  } catch (error: any) {
    console.error('❌ GET Marketplace Explore Feed Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to load explore feed.' },
      { status: 500 },
    );
  }
}
