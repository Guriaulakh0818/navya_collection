import { unstable_cache } from 'next/cache';
import { NextResponse } from 'next/server';

import { prisma } from '@/lib/prisma';
import {
  canSellerDeliverToState,
  getSellerDeliveryScope,
  isShopGstRegistered,
} from '@/shared/utils/gst-eligibility';
import { diversifyProductOrder } from '@/shared/utils/product-diversifier';

export const dynamic = 'force-dynamic'; // Cached via unstable_cache + Edge CDN s-maxage=7200

const getCachedMarketplaceHomeApiRaw = unstable_cache(
  async () => {
    const [
      featuredShops,
      recentShops,
      trendingProducts,
      newArrivals,
      bestSellers,
      categories,
      coupons,
    ] = await Promise.all([
      // 1. Featured Shops (Verified & Approved)
      prisma.shop.findMany({
        where: {
          status: 'APPROVED',
          deletedAt: null,
        },
        take: 6,
        orderBy: { rating: 'desc' },
        select: {
          id: true,
          name: true,
          slug: true,
          logo: true,
          banner: true,
          rating: true,
          reviewCount: true,
          verificationBadge: true,
          city: true,
          state: true,
          gstin: true,
          sellerProfile: { select: { gstin: true } },
          _count: {
            select: { products: { where: { deletedAt: null, status: 'active' } } },
          },
        },
      }),
      // 2. Recently Added Shops
      prisma.shop.findMany({
        where: {
          status: 'APPROVED',
          deletedAt: null,
        },
        take: 6,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          slug: true,
          logo: true,
          verificationBadge: true,
          city: true,
          state: true,
          gstin: true,
          sellerProfile: { select: { gstin: true } },
          createdAt: true,
        },
      }),
      // 3. Trending Products (Only from Approved Shops - wider pool for diversity)
      prisma.product.findMany({
        where: {
          status: 'active',
          deletedAt: null,
          shop: {
            status: 'APPROVED',
            deletedAt: null,
          },
        },
        take: 32,
        orderBy: [{ rating: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          compareAtPrice: true,
          rating: true,
          reviewCount: true,
          stock: true,
          images: {
            select: { imageUrl: true },
            take: 1,
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          },
          shop: {
            select: {
              id: true,
              name: true,
              slug: true,
              verificationBadge: true,
              state: true,
              gstin: true,
              sellerProfile: { select: { gstin: true } },
            },
          },
          category: { select: { id: true, name: true, slug: true } },
        },
      }),
      // 4. New Arrivals Products
      prisma.product.findMany({
        where: {
          status: 'active',
          deletedAt: null,
          shop: {
            status: 'APPROVED',
            deletedAt: null,
          },
        },
        take: 48,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          compareAtPrice: true,
          rating: true,
          reviewCount: true,
          stock: true,
          createdAt: true,
          isNewArrival: true,
          images: {
            select: { imageUrl: true },
            take: 1,
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          },
          shop: {
            select: {
              id: true,
              name: true,
              slug: true,
              state: true,
              gstin: true,
              sellerProfile: { select: { gstin: true } },
            },
          },
          category: { select: { id: true, name: true, slug: true } },
        },
      }),
      // 5. Best Sellers Products
      prisma.product.findMany({
        where: {
          status: 'active',
          deletedAt: null,
          shop: {
            status: 'APPROVED',
            deletedAt: null,
          },
        },
        take: 32,
        orderBy: [{ price: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          compareAtPrice: true,
          rating: true,
          reviewCount: true,
          stock: true,
          images: {
            select: { imageUrl: true },
            take: 1,
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          },
          shop: {
            select: {
              id: true,
              name: true,
              slug: true,
              state: true,
              gstin: true,
              sellerProfile: { select: { gstin: true } },
            },
          },
          category: { select: { id: true, name: true, slug: true } },
        },
      }),
      // 6. Active Categories
      prisma.category.findMany({
        where: {
          status: 'active',
          deletedAt: null,
          slug: {
            notIn: ['jewellery-accessories', 'kundan-necklaces', 'jhumkas-earrings'],
          },
        },
        take: 8,
        orderBy: { displayOrder: 'asc' },
        select: {
          id: true,
          name: true,
          slug: true,
          image: true,
          _count: { select: { products: { where: { deletedAt: null, status: 'active' } } } },
        },
      }),
      // 7. Active Coupons/Promotions
      prisma.coupon.findMany({
        where: { isActive: true, deletedAt: null },
        take: 2,
        select: {
          id: true,
          code: true,
          discountType: true,
          discountValue: true,
          minOrderAmount: true,
        },
      }),
    ]);

    return JSON.parse(
      JSON.stringify({
        featuredShops,
        recentShops,
        trendingProducts,
        newArrivals,
        bestSellers,
        categories,
        coupons,
      }),
    );
  },
  ['marketplace-home-api-raw-v1'],
  {
    revalidate: 7200,
    tags: ['marketplace-home', 'marketplace-catalog', 'products', 'shops', 'categories'],
  },
);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const customerState = (
      searchParams.get('customerState') ||
      searchParams.get('state') ||
      ''
    ).trim();

    const {
      featuredShops,
      recentShops,
      trendingProducts,
      newArrivals,
      bestSellers,
      categories,
      coupons,
    } = await getCachedMarketplaceHomeApiRaw();

    const sanitizeShopCompliance = (s: any) => ({
      ...s,
      gstin: undefined,
      sellerProfile: undefined,
      hasGst: isShopGstRegistered(s),
      deliveryScope: getSellerDeliveryScope(s),
      banner: '/images/default-shop-banner.png',
      logo:
        s.slug === 'navya-collection' || s.name?.toLowerCase().trim() === 'navya collection'
          ? '/images/navya-logo.png'
          : s.logo === '/images/navya-logo.png' || s.logo === '/images/logo.png'
            ? null
            : s.logo,
    });

    const filterAndSanitizeProduct = (p: any) => ({
      ...p,
      shop: p.shop
        ? {
            ...p.shop,
            gstin: undefined,
            sellerProfile: undefined,
            hasGst: isShopGstRegistered(p.shop),
            deliveryScope: getSellerDeliveryScope(p.shop),
          }
        : null,
    });

    const matchesState = (shop: any) =>
      !customerState || !shop || canSellerDeliverToState(shop, customerState).allowed;

    const diversifiedTrending = diversifyProductOrder(
      (trendingProducts || [])
        .filter((p: any) => matchesState(p.shop))
        .map(filterAndSanitizeProduct),
      { limit: 8 },
    );
    const trendingIds = diversifiedTrending.map((p: any) => String(p.id));

    const diversifiedNewArrivals = diversifyProductOrder(
      (newArrivals || []).filter((p: any) => matchesState(p.shop)).map(filterAndSanitizeProduct),
      { limit: 12, preferDistinctFromIds: trendingIds },
    );
    const seenIds = [...trendingIds, ...diversifiedNewArrivals.map((p: any) => String(p.id))];

    const diversifiedBestSellers = diversifyProductOrder(
      (bestSellers || []).filter((p: any) => matchesState(p.shop)).map(filterAndSanitizeProduct),
      { limit: 12, preferDistinctFromIds: seenIds },
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          featuredShops: (featuredShops || []).filter(matchesState).map(sanitizeShopCompliance),
          recentShops: (recentShops || []).filter(matchesState).map(sanitizeShopCompliance),
          trendingProducts: diversifiedTrending,
          newArrivals: diversifiedNewArrivals,
          bestSellers: diversifiedBestSellers,
          categories,
          coupons,
        },
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=7200, stale-while-revalidate=14400',
        },
      },
    );
  } catch (error: any) {
    console.error('❌ GET Marketplace Home Data Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to load marketplace home data.' },
      { status: 500 },
    );
  }
}
