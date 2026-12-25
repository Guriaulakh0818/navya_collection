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

export interface MarketplaceCatalogPayload {
  shops: any[];
  products: any[];
  categories: any[];
}

function normalizeProductRecord(p: any) {
  const pName = (p.name || '').trim().toLowerCase();
  const catSlug = p.category?.slug || '';
  const parentSlug = p.category?.parent?.slug || '';
  const grandParentSlug = p.category?.parent?.parent?.slug || '';

  // 1. High-accuracy gender determination
  let g: 'kids' | 'men' | 'women' = 'men';
  if (
    pName.startsWith('baby') ||
    pName.startsWith('boy') ||
    pName.startsWith('girl') ||
    pName.startsWith('kid') ||
    /\b(baby|babies|infant|infants|toddler|toddlers|newborn|child|children|kids?|boys?|girls?)\b/i.test(
      pName,
    ) ||
    catSlug.startsWith('kids-') ||
    catSlug.startsWith('baby-') ||
    catSlug.startsWith('boys-') ||
    catSlug.startsWith('girls-') ||
    parentSlug === 'kids' ||
    grandParentSlug === 'kids' ||
    p.category?.parentId === 'group_kids'
  ) {
    g = 'kids';
  } else if (
    pName.startsWith('women') ||
    pName.startsWith('lad') ||
    /\b(women|woman|womens|women's|women’s|ladies|female|saree|sari|lehenga|kurti|anarkali|choli|ghagra|dupatta|bra|panty|lingerie)\b/i.test(
      pName,
    ) ||
    catSlug.startsWith('women-') ||
    parentSlug === 'women' ||
    grandParentSlug === 'women' ||
    p.category?.parentId === 'group_women'
  ) {
    g = 'women';
  } else if (
    pName.startsWith('men') ||
    pName.startsWith('gent') ||
    /\b(men|man|mens|men's|men’s|gents|male|sherwani|nehru)\b/i.test(pName) ||
    catSlug.startsWith('men-') ||
    parentSlug === 'men' ||
    grandParentSlug === 'men' ||
    p.category?.parentId === 'group_men'
  ) {
    g = 'men';
  } else if (p.gender === 'kids' || p.gender === 'women' || p.gender === 'men') {
    g = p.gender;
  }

  // 2. Resilient Category Hierarchy Normalization
  let resolvedCategory = p.category;
  if (g === 'kids' && (catSlug.startsWith('women-') || catSlug.startsWith('men-') || !catSlug)) {
    if (pName.includes('shirt') && !pName.includes('t-shirt') && !pName.includes('tshirt')) {
      resolvedCategory = {
        id: 'cat_boys_shirts',
        name: 'Shirts',
        slug: 'boys-shirts',
        parentId: 'cat_kids_boys',
        parent: {
          id: 'cat_kids_boys',
          name: 'Boys',
          slug: 'boys-fashion',
          parentId: 'group_kids',
          parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
        },
      };
    } else if (pName.includes('t-shirt') || pName.includes('tshirt')) {
      resolvedCategory = {
        id: 'cat_boys_tshirts',
        name: 'T-Shirts',
        slug: 'boys-t-shirts',
        parentId: 'cat_kids_boys',
        parent: {
          id: 'cat_kids_boys',
          name: 'Boys',
          slug: 'boys-fashion',
          parentId: 'group_kids',
          parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
        },
      };
    } else if (
      pName.includes('cardigan') ||
      pName.includes('sweater') ||
      pName.includes('hoodie')
    ) {
      if (pName.includes('girl')) {
        resolvedCategory = {
          id: 'cat_girls_jackets',
          name: 'Jackets',
          slug: 'girls-jackets',
          parentId: 'cat_kids_girls',
          parent: {
            id: 'cat_kids_girls',
            name: 'Girls',
            slug: 'girls-fashion',
            parentId: 'group_kids',
            parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
          },
        };
      } else if (pName.includes('baby')) {
        resolvedCategory = {
          id: 'cat_baby_boys',
          name: 'Baby Boys',
          slug: 'baby-boys',
          parentId: 'cat_kids_baby',
          parent: {
            id: 'cat_kids_baby',
            name: 'Baby',
            slug: 'baby-fashion',
            parentId: 'group_kids',
            parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
          },
        };
      } else {
        resolvedCategory = {
          id: 'cat_boys_jackets',
          name: 'Jackets',
          slug: 'boys-jackets',
          parentId: 'cat_kids_boys',
          parent: {
            id: 'cat_kids_boys',
            name: 'Boys',
            slug: 'boys-fashion',
            parentId: 'group_kids',
            parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
          },
        };
      }
    } else if (pName.includes('top') || pName.includes('tee')) {
      resolvedCategory = {
        id: 'cat_girls_tops_tees',
        name: 'Tops & Tees',
        slug: 'girls-tops-tees',
        parentId: 'cat_kids_girls',
        parent: {
          id: 'cat_kids_girls',
          name: 'Girls',
          slug: 'girls-fashion',
          parentId: 'group_kids',
          parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
        },
      };
    } else if (
      pName.includes('kurti') ||
      pName.includes('ethnic') ||
      pName.includes('kurta') ||
      pName.includes('suit')
    ) {
      if (pName.includes('girl')) {
        resolvedCategory = {
          id: 'cat_girls_ethnic',
          name: 'Ethnic Wear',
          slug: 'girls-ethnic-wear',
          parentId: 'cat_kids_girls',
          parent: {
            id: 'cat_kids_girls',
            name: 'Girls',
            slug: 'girls-fashion',
            parentId: 'group_kids',
            parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
          },
        };
      } else {
        resolvedCategory = {
          id: 'cat_boys_ethnic',
          name: 'Ethnic Wear',
          slug: 'boys-ethnic-wear',
          parentId: 'cat_kids_boys',
          parent: {
            id: 'cat_kids_boys',
            name: 'Boys',
            slug: 'boys-fashion',
            parentId: 'group_kids',
            parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
          },
        };
      }
    } else if (pName.includes('gown') || pName.includes('dress') || pName.includes('frock')) {
      resolvedCategory = {
        id: 'cat_girls_dresses',
        name: 'Dresses',
        slug: 'girls-dresses',
        parentId: 'cat_kids_girls',
        parent: {
          id: 'cat_kids_girls',
          name: 'Girls',
          slug: 'girls-fashion',
          parentId: 'group_kids',
          parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
        },
      };
    } else if (pName.includes('tracksuit') || pName.includes('fleece')) {
      resolvedCategory = {
        id: 'cat_kids_boys',
        name: 'Boys',
        slug: 'boys-fashion',
        parentId: 'group_kids',
        parent: { id: 'group_kids', name: 'Kids', slug: 'kids' },
      };
    }
  } else if (g === 'men' && (catSlug === 'women-sarees' || catSlug.startsWith('women-'))) {
    if (pName.includes('pant') || pName.includes('trouser')) {
      resolvedCategory = {
        id: 'cat_men_trousers',
        name: 'Trousers',
        slug: 'men-trousers',
        parentId: 'cat_men_bottomwear',
        parent: {
          id: 'cat_men_bottomwear',
          name: 'Bottomwear',
          slug: 'men-bottomwear',
          parentId: 'group_men',
          parent: { id: 'group_men', name: 'Men', slug: 'men' },
        },
      };
    } else {
      resolvedCategory = {
        id: 'cat_men_shirts',
        name: 'Shirts',
        slug: 'men-shirts',
        parentId: 'cat_men_topwear',
        parent: {
          id: 'cat_men_topwear',
          name: 'Topwear',
          slug: 'men-topwear',
          parentId: 'group_men',
          parent: { id: 'group_men', name: 'Men', slug: 'men' },
        },
      };
    }
  } else if (
    g === 'men' &&
    (pName.includes('track lower') || pName.includes('track pant')) &&
    catSlug === 'men-t-shirts'
  ) {
    resolvedCategory = {
      id: 'cat_men_trackpants',
      name: 'Track Pants',
      slug: 'men-track-pants',
      parentId: 'cat_men_bottomwear',
      parent: {
        id: 'cat_men_bottomwear',
        name: 'Bottomwear',
        slug: 'men-bottomwear',
        parentId: 'group_men',
        parent: { id: 'group_men', name: 'Men', slug: 'men' },
      },
    };
  }

  return {
    ...p,
    price: p.price != null ? Number(p.price) : 0,
    compareAtPrice: p.compareAtPrice != null ? Number(p.compareAtPrice) : null,
    stock: p.stock != null ? Number(p.stock) : 0,
    rating: p.rating != null ? Number(p.rating) : 0,
    variants: Array.isArray(p.variants)
      ? p.variants.map((v: any) => ({
          id: String(v.id),
          name: v.name || null,
          sku: v.sku || '',
          size: v.size || null,
          color: v.color || null,
          price: v.price != null ? Number(v.price) : Number(p.price || 0),
          compareAtPrice: v.compareAtPrice != null ? Number(v.compareAtPrice) : null,
          stock: Number(v.availableStock ?? v.stock ?? 0),
          availableStock: Number(v.availableStock ?? v.stock ?? 0),
          imageUrl: optimizeCloudinaryUrl(v.imageUrl || null, 500),
          showAsSeparateCard: Boolean(v.showAsSeparateCard),
          showcaseTitle: v.showcaseTitle || null,
        }))
      : [],
    variantShowcaseMode: p.variantShowcaseMode || 'NONE',
    boostSplitCount: Number(p.boostSplitCount || 1),
    boostConfig: p.boostConfig || null,
    createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
    gender: g,
    category: resolvedCategory,
    categoryId: resolvedCategory?.id || p.categoryId,
    images: (p.images || []).map((img: any) => {
      const rawSrc =
        img.imageUrl || img.url || img.secureUrl || (typeof img === 'string' ? img : '');
      const optSrc = optimizeCloudinaryUrl(rawSrc, 500) || rawSrc;
      return {
        ...img,
        url: optSrc,
        imageUrl: optSrc,
      };
    }),
  };
}

const getCachedRawCatalog = unstable_cache(
  async () => {
    let dbShops: any[] = [];
    let dbProducts: any[] = [];
    let dbCategories: any[] = [];

    try {
      await ensureProductShowcaseSchema().catch(() => {});
      [dbShops, dbProducts, dbCategories] = await Promise.all([
        // 1. Fetch ALL APPROVED non-deleted shops across the entire marketplace
        prisma.shop.findMany({
          where: {
            status: 'APPROVED',
            deletedAt: null,
          },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            name: true,
            slug: true,
            logo: true,
            banner: true,
            rating: true,
            reviewCount: true,
            verificationBadge: true,
            isFoundingSeller: true,
            foundingSlotNumber: true,
            city: true,
            state: true,
            gstin: true,
            sellerProfile: { select: { gstin: true } },
            status: true,
            createdAt: true,
            _count: {
              select: { products: { where: { deletedAt: null, status: 'active' } } },
            },
          },
        }),

        // 2. Fetch ALL active products belonging ONLY to APPROVED shops
        prisma.product.findMany({
          where: {
            status: 'active',
            deletedAt: null,
            shop: {
              status: 'APPROVED',
              deletedAt: null,
            },
          },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            name: true,
            slug: true,
            sku: true,
            brand: true,
            gender: true,
            fabric: true,
            color: true,
            occasion: true,
            fit: true,
            price: true,
            compareAtPrice: true,
            stock: true,
            rating: true,
            reviewCount: true,
            isNewArrival: true,
            isFeatured: true,
            variantShowcaseMode: true,
            boostSplitCount: true,
            boostConfig: true,
            shopId: true,
            categoryId: true,
            createdAt: true,
            images: {
              select: { imageUrl: true },
              take: 6,
              orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
            },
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
              orderBy: { createdAt: 'asc' },
              take: 10,
            },
            shop: {
              select: {
                id: true,
                name: true,
                slug: true,
                city: true,
                state: true,
                gstin: true,
                sellerProfile: { select: { gstin: true } },
                verificationBadge: true,
                isFoundingSeller: true,
                foundingSlotNumber: true,
              },
            },
            category: {
              select: {
                id: true,
                name: true,
                slug: true,
                parentId: true,
                parent: {
                  select: {
                    id: true,
                    name: true,
                    slug: true,
                    parentId: true,
                    parent: {
                      select: {
                        id: true,
                        name: true,
                        slug: true,
                      },
                    },
                  },
                },
              },
            },
          },
        }),

        // 3. Fetch ALL Active Categories
        prisma.category.findMany({
          where: { deletedAt: null, status: 'active' },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            slug: true,
            parentId: true,
          },
        }),
      ]);
    } catch (dbErr) {
      console.warn('⚠️ DB query error in marketplace catalog service:', dbErr);
    }

    const serializedShops = dbShops.map((s) => ({
      ...s,
      logo: optimizeCloudinaryUrl(s.logo || null, 200),
      rating: s.rating != null ? Number(s.rating) : 0,
      createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : null,
    }));

    const normalizedProducts = dbProducts.map(normalizeProductRecord);

    // Ensure 100% plain JSON-serializable payloads for Server -> Client props
    return JSON.parse(
      JSON.stringify({
        shops: serializedShops,
        products: normalizedProducts,
        categories: dbCategories,
      }),
    ) as { shops: any[]; products: any[]; categories: any[] };
  },
  ['marketplace-catalog-raw-v5'],
  {
    revalidate: 120,
    tags: ['marketplace-catalog'],
  },
);

export async function fetchPublicStoreCatalog(
  customerState = '',
): Promise<MarketplaceCatalogPayload> {
  const normalizedState = customerState.trim();
  const raw = await getCachedRawCatalog();

  const eligibleShops = (raw.shops || [])
    .filter((s: any) => !normalizedState || canSellerDeliverToState(s, normalizedState).allowed)
    .map((s: any) => ({
      ...s,
      gstin: undefined,
      sellerProfile: undefined,
      hasGst: isShopGstRegistered(s),
      deliveryScope: getSellerDeliveryScope(s),
    }));

  const eligibleProducts = (raw.products || [])
    .filter(
      (p: any) =>
        !normalizedState || !p.shop || canSellerDeliverToState(p.shop, normalizedState).allowed,
    )
    .map((p: any) => ({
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
    }));

  const diversifiedProducts = expandProductsForStorefront(diversifyProductOrder(eligibleProducts));

  return {
    shops: eligibleShops,
    products: diversifiedProducts,
    categories: raw.categories || [],
  };
}
