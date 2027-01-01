import { NextResponse } from 'next/server';

import { fetchPublicStoreCatalog } from '@/backend/services/marketplace-catalog.service';

export const dynamic = 'force-dynamic'; // Cached via unstable_cache + Edge CDN s-maxage=7200

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const customerState = (
      searchParams.get('customerState') ||
      searchParams.get('state') ||
      ''
    ).trim();
    const compactCards =
      searchParams.get('compact') === '1' || searchParams.get('compact') === 'true';

    const data = await fetchPublicStoreCatalog(customerState, { compactCards });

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
    console.error('❌ GET Marketplace Catalog Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to fetch catalog.' },
      { status: 500 },
    );
  }
}
