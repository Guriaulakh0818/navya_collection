import { cache } from 'react';
import { unstable_cache } from 'next/cache';

import { ensureProductShowcaseSchema } from '@/backend/lib/product-showcase-schema-guard';
import { prisma } from '@/lib/prisma';
import { optimizeCloudinaryUrl } from '@/shared/utils/cloudinary-url';
import {
  canSellerDeliverToState,
  getSellerDeliveryScope,
  isShopGstRegistered,
} from '@/shared/utils/gst-eligibility';
import { diversifyProductOrder } from '@/shared/utils/product-diversifier';
import { expandProductsForStorefront } from '@/shared/utils/product-showcase';

const safeCache = typeof cache === 'function' ? cache : (fn: any) => fn;

function sanitizeProduct(p: any) {
  if (!p) return null;
  return {
    id: String(p.id),
    name: String(p.name || ''),
    slug: String(p.slug || ''),
    price: Number(p.price || 0),
    compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
    rating: p.rating !== null && p.rating !== undefined ? Number(p.rating) : null,
    reviewCount: p.reviewCount ? Number(p.reviewCount) : 0,
    images: (p.images || []).map((img: any) => {
      const optimized = optimizeCloudinaryUrl(img.imageUrl || img.url || null, 500);
      return {
        imageUrl: optimized,
        url: optimized,
      };
    }),
    shop: p.shop
      ? {
          id: String(p.shop.id),
          name: String(p.shop.name || ''),
          slug: String(p.shop.slug || ''),
          logo: optimizeCloudinaryUrl(p.shop.logo || null, 120),
          verificationBadge: p.shop.verificationBadge || 'NONE',
          state: p.shop.state || null,
          hasGst: isShopGstRegistered(p.shop),
          deliveryScope: getSellerDeliveryScope(p.shop),
        }
      : null,
    category: p.category
      ? {
          id: String(p.category.id),
          name: String(p.category.name || ''),
          slug: String(p.category.slug || ''),
        }
      : null,
    stock: p.stock !== undefined && p.stock !== null ? Number(p.stock) : 0,
    variantShowcaseMode: p.variantShowcaseMode || 'NONE',
    boostSplitCount: Number(p.boostSplitCount || 1),
    boostConfig: p.boostConfig || null,
    variants: (p.variants || []).map((v: any) => ({
      id: String(v.id),
      name: v.name || null,
      sku: v.sku || '',
      size: v.size || null,
      color: v.color || null,
      price: Number(v.price ?? p.price ?? 0),
      compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
      stock:
        v.availableStock !== undefined && v.availableStock !== null
          ? Number(v.availableStock)
          : v.stock !== undefined && v.stock !== null
            ? Number(v.stock)
            : 0,
      availableStock:
        v.availableStock !== undefined && v.availableStock !== null
          ? Number(v.availableStock)
          : v.stock !== undefined && v.stock !== null
            ? Number(v.stock)
            : 0,
      imageUrl: optimizeCloudinaryUrl(v.imageUrl || null, 500),
      showAsSeparateCard: Boolean(v.showAsSeparateCard),
      showcaseTitle: v.showcaseTitle || null,
    })),
  };
}

function sanitizeShop(s: any) {
  if (!s) return null;
  return {
    id: String(s.id),
    name: String(s.name || ''),
    slug: String(s.slug || ''),
    logo:
      s.slug === 'navya-collection' || s.name?.toLowerCase().trim() === 'navya collection'
        ? '/images/navya-logo.png'
        : s.logo === '/images/navya-logo.png' || s.logo === '/images/logo.png'
          ? null
          : optimizeCloudinaryUrl(s.logo || null, 200),
    banner: '/images/default-shop-banner.png',
    rating: s.rating !== null && s.rating !== undefined ? Number(s.rating) : null,
    reviewCount: s.reviewCount ? Number(s.reviewCount) : 0,
    verificationBadge: s.verificationBadge || 'NONE',
    city: s.city || null,
    state: s.state || null,
    hasGst: isShopGstRegistered(s),
    deliveryScope: getSellerDeliveryScope(s),
    _count: {
      products: s._count?.products ? Number(s._count.products) : 0,
    },
    products: (s.products || []).map((p: any) => ({
      id: String(p.id),
      name: String(p.name || ''),
      images: (p.images || []).map((img: any) => ({
        imageUrl: optimizeCloudinaryUrl(img.imageUrl || img.url || null, 300),
      })),
    })),
  };
}

const fetchMarketplaceHomeData = async () => {
  try {
    await ensureProductShowcaseSchema().catch(() => {});
    const [featuredShops, trendingProducts, newArrivals, bestSellers] = await Promise.all([
      // 1. Featured Shops
      prisma.shop
        .findMany({
          where: { status: 'APPROVED', deletedAt: null },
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
            products: {
              where: { deletedAt: null, status: 'active' },
              take: 10,
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                name: true,
                category: { select: { id: true, name: true, slug: true } },
                images: {
                  select: { imageUrl: true },
                  take: 1,
                  orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
                },
              },
            },
          },
        })
        .catch(() => []),

      // 2. Trending Products (Only from Approved Shops - wider pool for diverse interleaving)
      prisma.product
        .findMany({
          where: {
            status: 'active',
            deletedAt: null,
            shop: { status: 'APPROVED', deletedAt: null },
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
            variantShowcaseMode: true,
            boostSplitCount: true,
            boostConfig: true,
            variants: {
              select: {
                id: true,
                name: true,
                sku: true,
                size: true,
                color: true,
                price: true,
                compareAtPrice: true,
                stock: true,
                availableStock: true,
                imageUrl: true,
                showAsSeparateCard: true,
                showcaseTitle: true,
              },
              take: 12,
            },
            images: {
              select: { imageUrl: true },
              take: 6,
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
        })
        .catch(() => []),

      // 3. New Arrivals Products (Only from Approved Active Shops - wider pool for diversity)
      prisma.product
        .findMany({
          where: {
            status: 'active',
            deletedAt: null,
            shop: { status: 'APPROVED', deletedAt: null },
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
            variantShowcaseMode: true,
            boostSplitCount: true,
            boostConfig: true,
            variants: {
              select: {
                id: true,
                name: true,
                sku: true,
                size: true,
                color: true,
                price: true,
                compareAtPrice: true,
                stock: true,
                availableStock: true,
                imageUrl: true,
                showAsSeparateCard: true,
                showcaseTitle: true,
              },
              take: 12,
            },
            images: {
              select: { imageUrl: true },
              take: 6,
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
        })
        .catch(() => []),

      // 4. Best Sellers Products (Only from Approved Active Shops - lightweight projection)
      prisma.product
        .findMany({
          where: {
            status: 'active',
            deletedAt: null,
            shop: { status: 'APPROVED', deletedAt: null },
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
        })
        .catch(() => []),
    ]);

    const isNonNullable = <T>(val: T): val is NonNullable<T> => Boolean(val);

    const sanitizedShops = (featuredShops || [])
      .map((s: any) =>
        sanitizeShop({
          ...s,
          products: diversifyProductOrder(s.products || [], { limit: 4 }),
        }),
      )
      .filter(isNonNullable);

    const expandedTrending = expandProductsForStorefront(
      diversifyProductOrder((trendingProducts || []).map(sanitizeProduct).filter(isNonNullable), {
        limit: 12,
      }),
    );
    const trendingIds = expandedTrending.map((p) => p.id);

    const expandedNewArrivals = expandProductsForStorefront(
      diversifyProductOrder((newArrivals || []).map(sanitizeProduct).filter(isNonNullable), {
        limit: 16,
        preferDistinctFromIds: trendingIds,
      }),
    );
    const seenIds = [...trendingIds, ...expandedNewArrivals.map((p) => p.id)];

    const diversifiedBestSellers = diversifyProductOrder(
      (bestSellers || []).map(sanitizeProduct).filter(isNonNullable),
      { limit: 6, preferDistinctFromIds: seenIds },
    );

    const exploreFirstPage = await queryMarketplaceExplorePage({
      page: 1,
      limit: 24,
      filter: 'all',
    }).catch(() => ({ items: [] as any[] }));

    return {
      featuredShops: sanitizedShops,
      recentShops: [],
      trendingProducts: expandedTrending,
      newArrivals: expandedNewArrivals,
      bestSellers: diversifiedBestSellers,
      exploreProducts: exploreFirstPage.items || [],
      categories: [],
      offers: [],
    };
  } catch (error) {
    console.error('❌ Failed to fetch marketplace home data:', error);
    return {
      featuredShops: [],
      recentShops: [],
      trendingProducts: [],
      newArrivals: [],
      bestSellers: [],
      exploreProducts: [],
      categories: [],
      offers: [],
    };
  }
};

export type ExploreFilterKey =
  'all' | 'under_499' | 'women' | 'men' | 'kids' | 'handbags' | 'footwear' | 'festive';

export function matchesExploreFilter(product: any, filter: string): boolean {
  const f = (filter || 'all').toLowerCase();
  if (f === 'all') return true;
  if (f === 'under_499') {
    const p = Number(product?.price || 0);
    return p > 0 && p <= 499;
  }
  const catSlug = String(product?.category?.slug || '').toLowerCase();
  const catName = String(product?.category?.name || '').toLowerCase();
  const name = String(product?.name || '').toLowerCase();
  const text = `${catName} ${catSlug} ${name}`;

  if (f === 'women') {
    return (
      (catSlug.startsWith('women') ||
        /\b(women|ladies|saree|lehenga|kurti|dupatta|blouse|palazzo|gown|top|dress|handbag|lingerie|bra|pantie)\b/i.test(
          text,
        )) &&
      !/\b(men|mens|boys|kids)\b/i.test(catSlug)
    );
  }
  if (f === 'men') {
    return (
      (catSlug.startsWith('men') ||
        /\b(men|mens|sherwani|nehru|chino|polo|boxers|briefs)\b/i.test(text)) &&
      !/\b(women|ladies|girls|kids)\b/i.test(catSlug)
    );
  }
  if (f === 'kids') {
    return (
      catSlug.startsWith('kids') ||
      catSlug.startsWith('boys') ||
      catSlug.startsWith('girls') ||
      catSlug.startsWith('baby') ||
      /\b(kids|boys|girls|baby|romper|infant|toddler)\b/i.test(text)
    );
  }
  if (f === 'handbags') {
    return /\b(handbag|handbags|purse|hobo|tote|sling|clutch|potli|satchel|bag|bags|wallet|backpack)\b/i.test(
      text,
    );
  }
  if (f === 'footwear') {
    return (
      catSlug.includes('footwear') ||
      catSlug.startsWith('fw') ||
      /\b(shoe|shoes|sneaker|heel|flat|jutti|mojari|sandal|loafer|boot|slipper|footwear)\b/i.test(
        text,
      )
    );
  }
  if (f === 'festive') {
    return /\b(saree|sari|lehenga|kurta|kurti|ethnic|sherwani|festive|wedding|bridal|dupatta|anarkali|banarasi|jhumka)\b/i.test(
      text,
    );
  }
  return true;
}

const fetchExplorePoolRaw = async () => {
  try {
    await ensureProductShowcaseSchema().catch(() => {});
    const allProducts = await prisma.product.findMany({
      where: {
        status: 'active',
        deletedAt: null,
        shop: { status: 'APPROVED', deletedAt: null },
      },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        name: true,
        slug: true,
        price: true,
        compareAtPrice: true,
        rating: true,
        reviewCount: true,
        stock: true,
        variantShowcaseMode: true,
        boostSplitCount: true,
        boostConfig: true,
        variants: {
          where: { deletedAt: null },
          select: {
            id: true,
            name: true,
            sku: true,
            size: true,
            color: true,
            price: true,
            compareAtPrice: true,
            stock: true,
            availableStock: true,
            imageUrl: true,
            showAsSeparateCard: true,
            showcaseTitle: true,
          },
          take: 15,
        },
        images: {
          select: { imageUrl: true },
          take: 6,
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
    });

    const sanitized = (allProducts || [])
      .map(sanitizeProduct)
      .filter((val): val is NonNullable<typeof val> => Boolean(val));
    const diversified = diversifyProductOrder(sanitized);
    return expandProductsForStorefront(diversified, { enableAutoDiscoveryExpansion: true });
  } catch (error) {
    console.error('❌ Failed to build explore product pool:', error);
    return [];
  }
};

const getCachedExplorePool = unstable_cache(fetchExplorePoolRaw, ['marketplace-explore-pool-v1'], {
  revalidate: 120,
  tags: ['marketplace-explore', 'products', 'shops'],
});

export async function queryMarketplaceExplorePage(params: {
  page?: number;
  limit?: number;
  filter?: string;
  customerState?: string;
}) {
  const page = Math.max(1, Number(params.page || 1));
  const limit = Math.min(48, Math.max(12, Number(params.limit || 24)));
  const filter = (params.filter || 'all').trim();
  const customerState = (params.customerState || '').trim();

  let pool: any[] = [];
  if (process.env.NODE_ENV === 'test') {
    pool = await fetchExplorePoolRaw();
  } else {
    try {
      pool = await getCachedExplorePool();
    } catch {
      pool = await fetchExplorePoolRaw();
    }
  }

  const filtered = pool.filter((p) => {
    if (customerState && p.shop && !canSellerDeliverToState(p.shop, customerState)) {
      return false;
    }
    return matchesExploreFilter(p, filter);
  });

  const skip = (page - 1) * limit;
  const items = filtered.slice(skip, skip + limit);
  const hasMore = skip + items.length < filtered.length;

  return {
    items,
    page,
    limit,
    hasMore,
    nextPage: hasMore ? page + 1 : null,
  };
}

const getCachedMarketplaceHomeData = unstable_cache(
  fetchMarketplaceHomeData,
  ['marketplace-home-data-v2'],
  {
    revalidate: 120, // 2 minutes
    tags: ['marketplace-home', 'products', 'shops'],
  },
);

export const getMarketplaceHomeData = safeCache(async () => {
  if (process.env.NODE_ENV === 'test') {
    return fetchMarketplaceHomeData();
  }
  try {
    return await getCachedMarketplaceHomeData();
  } catch {
    return fetchMarketplaceHomeData();
  }
});
