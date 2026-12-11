import { NextResponse } from 'next/server';

import { getMarketplaceCatalogData } from '@/backend/services/marketplace-catalog.service';

export const revalidate = 120; // 2 minutes Edge CDN cache

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const customerState = (
      searchParams.get('customerState') ||
      searchParams.get('state') ||
      ''
    ).trim();

    const data = await getMarketplaceCatalogData(customerState);

    return NextResponse.json(
      {
        success: true,
        data,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600',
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
