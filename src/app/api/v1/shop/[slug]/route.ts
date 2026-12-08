import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/prisma';
import { diversifyProductOrder } from '@/shared/utils/product-diversifier';

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;

    if (!slug) {
      return NextResponse.json(
        { success: false, message: 'Shop slug is required.' },
        { status: 400 },
      );
    }

    const { searchParams } = new URL(request.url);
    const query = (searchParams.get('q') || '').trim().toLowerCase();
    const category = searchParams.get('category');
    const sort = searchParams.get('sort') || 'newest';

    const publicShopSelect = {
      id: true,
      name: true,
      slug: true,
      logo: true,
      banner: true,
      description: true,
      city: true,
      state: true,
      pincode: true,
      fullAddress: true,
      phone: true,
      email: true,
      rating: true,
      reviewCount: true,
      verificationBadge: true,
      shippingPolicy: true,
      returnPolicy: true,
      isClosed: true,
      vacationMessage: true,
    };

    // 1. Fetch Shop details: Require status = APPROVED and deletedAt = null for public storefront
    let shop = await prisma.shop.findFirst({
      where: {
        slug: slug.toLowerCase(),
        status: 'APPROVED',
        deletedAt: null,
      },
      select: publicShopSelect,
    });

    if (!shop) {
      shop = await prisma.shop.findFirst({
        where: {
          OR: [{ id: slug }, { name: { contains: slug.replace(/-/g, ' '), mode: 'insensitive' } }],
          status: 'APPROVED',
          deletedAt: null,
        },
        select: publicShopSelect,
      });
    }

    if (!shop) {
      return NextResponse.json(
        { success: false, message: 'Shop storefront unavailable or pending approval.' },
        { status: 404 },
      );
    }

    // 2. Build product filter conditions - 100% Strict Multi-Tenant Isolation by shopId
    const productWhere: any = {
      shopId: shop.id,
      status: 'active',
      deletedAt: null,
    };

    if (query) {
      productWhere.AND = [
        {
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { description: { contains: query, mode: 'insensitive' } },
            { sku: { contains: query, mode: 'insensitive' } },
          ],
        },
      ];
    }

    if (category && category !== 'all') {
      productWhere.category = {
        OR: [{ id: category }, { slug: category }],
      };
    }

    // 3. Determine sorting order
    let orderBy: any = { createdAt: 'desc' };
    if (sort === 'price_asc') orderBy = { price: 'asc' };
    if (sort === 'price_desc') orderBy = { price: 'desc' };
    if (sort === 'popular') orderBy = { rating: 'desc' };

    // 4. Fetch Products & Categories for Shop (Strict Isolation)
    const [products, shopCategories, relatedProducts] = await Promise.all([
      prisma.product.findMany({
        where: productWhere,
        orderBy,
        include: {
          images: {
            select: { imageUrl: true },
            take: 1,
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          },
          category: { select: { id: true, name: true, slug: true } },
        },
      }),
      prisma.category.findMany({
        where: {
          products: {
            some: {
              shopId: shop.id,
              status: 'active',
              deletedAt: null,
            },
          },
        },
        select: {
          id: true,
          name: true,
          slug: true,
        },
      }),
      prisma.product.findMany({
        where: {
          shopId: shop.id,
          status: 'active',
          deletedAt: null,
        },
        take: 4,
        orderBy: { createdAt: 'desc' },
        include: {
          images: {
            select: { imageUrl: true },
            take: 1,
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          },
          shop: { select: { id: true, name: true, slug: true } },
          category: { select: { id: true, name: true, slug: true } },
        },
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          shop: {
            ...shop,
            banner: '/images/default-shop-banner.png',
            logo:
              shop.slug === 'navya-collection' ||
              shop.name?.toLowerCase().trim() === 'navya collection'
                ? '/images/navya-logo.png'
                : shop.logo === '/images/navya-logo.png' || shop.logo === '/images/logo.png'
                  ? null
                  : shop.logo,
          },
          products: sort === 'newest' ? diversifyProductOrder(products) : products,
          categories: shopCategories,
          relatedProducts,
        },
      },
      {
        headers: {
          'Cache-Control': 'private, no-cache, no-store, must-revalidate',
          Vary: 'Cookie, Host, X-Shop-Slug',
        },
      },
    );
  } catch (error: any) {
    console.error('❌ GET Public Shop Storefront Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to load shop storefront.' },
      { status: 500 },
    );
  }
}
