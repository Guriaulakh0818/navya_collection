import { NextResponse } from 'next/server';

import { fetchPublicStoreCatalog } from '@/backend/services/marketplace-catalog.service';

export const revalidate = 1800; // 30 minutes Edge CDN cache

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const customerState = (
      searchParams.get('customerState') ||
      searchParams.get('state') ||
      ''
    ).trim();

    const data = await fetchPublicStoreCatalog(customerState);

    return NextResponse.json(
      {
        success: true,
        data,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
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
