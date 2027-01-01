import { MetadataRoute } from 'next';

import { checkCategoryHasActiveProducts } from '@/backend/services/category-catalog.service';
import {
  CATEGORY_ALIAS_MAP,
  CATEGORY_TAXONOMY,
  getFlattenedCategoryOptions,
} from '@/config/categories.config';
import { CITY_SEO_THRESHOLDS, slugifyCity } from '@/features/seo';
import { CATEGORIES } from '@/frontend/features/categories/constants/category.constants';
import { prisma } from '@/lib/prisma';
import { BLOG_POSTS } from '@/shared/config/blog-posts';

/**
 * Dynamic Production XML Sitemap Generator for JiivaaKart Marketplace.
 * Emits canonical, indexable public URLs across:
 * - Core Hub & Marketplace Explorer Pages
 * - Public Content & Legal Policy Pages
 * - Public Category & Subcategory Hubs
 * - Approved Verified Boutique Storefronts (status === 'APPROVED', deletedAt: null)
 * - Active Public Marketplace Products (status === 'active', deletedAt: null)
 */
export const revalidate = 43200; // Cache sitemap for 12 hours (invalidated on catalog mutations) to prevent repeated crawler DB egress

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://jiivaakart.com').replace(/\/+$/, '');

  const now = new Date();

  // 1. Core Public Navigation & Content Pages
  const staticPages: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/shop`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/become-seller`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/blog`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    ...BLOG_POSTS.filter((p) => !p.externalUrl).map((p) => ({
      url: `${baseUrl}/blog/${p.slug}`,
      lastModified: now,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),
    {
      url: `${baseUrl}/faq`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/contact`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/privacy-policy`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/terms-and-conditions`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/return-policy`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/shipping-policy`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/cancellation-policy`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/seller-agreement`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
  ];

  // 2. Canonical Public Categories across marketplace taxonomy (only categories with active products)
  const categoryMap = new Map<string, Date>();
  const populatedCategorySlugs = new Set<string>();
  let dbCategories: Array<{
    id: string;
    slug: string;
    parentId: string | null;
    updatedAt: Date;
  }> = [];
  let dbShops: Array<{ slug: string; updatedAt: Date }> = [];
  let dbProducts: Array<{ slug: string; updatedAt: Date }> = [];

  const isDbAvailable = Boolean(
    process.env.DATABASE_URL &&
    !process.env.DATABASE_URL.includes('placeholder') &&
    process.env.DATABASE_URL.trim() !== '',
  );

  if (!isDbAvailable) {
    return staticPages;
  }

  try {
    // A. Query database categories & active public product counts per category
    const [cats, productCounts] = await Promise.all([
      prisma.category.findMany({
        where: {
          deletedAt: null,
          status: 'active',
        },
        select: { id: true, slug: true, parentId: true, updatedAt: true },
      }),
      prisma.product.groupBy({
        by: ['categoryId'],
        where: {
          status: 'active',
          deletedAt: null,
          OR: [{ shopId: null }, { shop: { status: 'APPROVED', deletedAt: null } }],
        },
        _count: { _all: true },
      }),
    ]);

    dbCategories = cats;
    const catById = new Map(cats.map((c) => [c.id, c]));

    for (const row of productCounts) {
      if ((row._count?._all || 0) <= 0 || !row.categoryId) continue;
      let curr = catById.get(row.categoryId);
      const visited = new Set<string>();
      while (curr && !visited.has(curr.id)) {
        visited.add(curr.id);
        if (curr.slug) {
          populatedCategorySlugs.add(curr.slug.toLowerCase().trim());
        }
        curr = curr.parentId ? catById.get(curr.parentId) : undefined;
      }
    }

    // Roll up department/group hubs whenever child categories have active products
    for (const slug of Array.from(populatedCategorySlugs)) {
      if (slug.startsWith('men-') || slug.includes('men-')) populatedCategorySlugs.add('men');
      if (slug.startsWith('women-') || slug.includes('women-')) populatedCategorySlugs.add('women');
      if (
        slug.startsWith('kids-') ||
        slug.startsWith('boys-') ||
        slug.startsWith('girls-') ||
        slug.startsWith('baby-')
      ) {
        populatedCategorySlugs.add('kids');
      }
      if (
        slug.includes('footwear') ||
        slug.includes('shoe') ||
        slug.includes('sneaker') ||
        slug.includes('loafers') ||
        slug.includes('flats') ||
        slug.includes('heels') ||
        slug.includes('sandal') ||
        slug.includes('boot')
      ) {
        populatedCategorySlugs.add('footwear');
      }
      if (
        slug.includes('accessories') ||
        slug.includes('bag') ||
        slug.includes('watch') ||
        slug.includes('belt') ||
        slug.includes('wallet') ||
        slug.includes('jewellery') ||
        slug.includes('sunglass') ||
        slug.includes('scarf') ||
        slug.includes('stole')
      ) {
        populatedCategorySlugs.add('accessories');
      }
    }

    // Also roll up curated CATEGORIES parent slugs whenever any of their subCategories are populated
    for (const cat of CATEGORIES) {
      if (
        cat.slug &&
        cat.subCategories?.some(
          (sub) => sub.slug && populatedCategorySlugs.has(sub.slug.toLowerCase().trim()),
        )
      ) {
        populatedCategorySlugs.add(cat.slug.toLowerCase().trim());
      }
    }

    for (const cat of dbCategories) {
      if (cat.slug && cat.slug !== 'all' && cat.slug !== 'shops') {
        categoryMap.set(cat.slug.toLowerCase().trim(), cat.updatedAt || now);
      }
    }

    // B. Include canonical taxonomy top-level groups
    for (const group of CATEGORY_TAXONOMY) {
      if (
        group.slug &&
        group.slug !== 'all' &&
        group.slug !== 'shops' &&
        !categoryMap.has(group.slug.toLowerCase().trim())
      ) {
        categoryMap.set(group.slug.toLowerCase().trim(), now);
      }
    }

    // C. Include all flattened canonical subcategories and leaf items
    const flattenedTaxonomy = getFlattenedCategoryOptions();
    for (const item of flattenedTaxonomy) {
      if (
        item.slug &&
        item.slug !== 'all' &&
        item.slug !== 'shops' &&
        !categoryMap.has(item.slug.toLowerCase().trim())
      ) {
        categoryMap.set(item.slug.toLowerCase().trim(), now);
      }
    }

    // D. Include curated taxonomy categories & subcategories from CATEGORIES constants
    for (const cat of CATEGORIES) {
      if (
        cat.slug &&
        cat.slug !== 'all' &&
        cat.slug !== 'shops' &&
        !categoryMap.has(cat.slug.toLowerCase().trim())
      ) {
        categoryMap.set(cat.slug.toLowerCase().trim(), now);
      }
      if (cat.subCategories) {
        for (const sub of cat.subCategories) {
          if (
            sub.slug &&
            sub.slug !== 'all' &&
            sub.slug !== 'shops' &&
            !categoryMap.has(sub.slug.toLowerCase().trim())
          ) {
            categoryMap.set(sub.slug.toLowerCase().trim(), now);
          }
        }
      }
    }

    // E. Strictly purge any alias/redirect slugs and empty 0-product categories from sitemap.xml
    for (const alias of Object.keys(CATEGORY_ALIAS_MAP)) {
      categoryMap.delete(alias.toLowerCase().trim());
    }
    categoryMap.delete('all');
    categoryMap.delete('shops');

    for (const slug of Array.from(categoryMap.keys())) {
      if (!populatedCategorySlugs.has(slug)) {
        categoryMap.delete(slug);
      }
    }

    // Verify resolved category page actually outputs >= 1 public product so zero noindex pages enter sitemap.xml
    const candidateSlugs = Array.from(categoryMap.keys());
    for (let i = 0; i < candidateSlugs.length; i += 8) {
      const batch = candidateSlugs.slice(i, i + 8);
      const resolvedBatch = await Promise.all(
        batch.map(async (slug) => {
          try {
            const hasProducts = await checkCategoryHasActiveProducts(slug);
            return { slug, hasProducts };
          } catch {
            return { slug, hasProducts: false };
          }
        }),
      );
      for (const item of resolvedBatch) {
        if (!item.hasProducts) {
          categoryMap.delete(item.slug);
        }
      }
    }
  } catch (error) {
    console.warn('[Sitemap] Database categories query fallback:', error);
  }

  const categoryUrls: MetadataRoute.Sitemap = Array.from(categoryMap.entries()).map(
    ([slug, lastMod]) => ({
      url: `${baseUrl}/category/${slug}`,
      lastModified: lastMod,
      changeFrequency: 'daily',
      priority: 0.8,
    }),
  );

  try {
    // 3. All Approved & Active Boutique Storefronts
    dbShops = await prisma.shop.findMany({
      where: {
        status: 'APPROVED',
        deletedAt: null,
      },
      select: { slug: true, updatedAt: true },
    });
  } catch (error) {
    console.warn('[Sitemap] Database shops query fallback:', error);
  }

  const shopUrls: MetadataRoute.Sitemap = dbShops.map((s) => ({
    url: `${baseUrl}/shop/${s.slug}`,
    lastModified: s.updatedAt || now,
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  try {
    // 4. Active Public Products ONLY (No 1000-take limit, filtered for public safety)
    dbProducts = await prisma.product.findMany({
      where: {
        status: 'active',
        deletedAt: null,
        OR: [
          { shopId: null },
          {
            shop: {
              status: 'APPROVED',
              deletedAt: null,
            },
          },
        ],
      },
      select: { slug: true, updatedAt: true },
    });
  } catch (error) {
    console.warn('[Sitemap] Database products query fallback:', error);
  }

  const productUrls: MetadataRoute.Sitemap = dbProducts.map((p) => ({
    url: `${baseUrl}/product/${p.slug}`,
    lastModified: p.updatedAt || now,
    changeFrequency: 'daily',
    priority: 0.9,
  }));

  // 5. Eligible City Marketplace Discovery Hubs ONLY
  // Strict Indexability Rule: approvedShopCount >= 2 && activeProductCount >= 10 && activeCategoryCount >= 2
  const cityMap = new Map<string, Date>();
  try {
    const allApprovedShops = await prisma.shop.findMany({
      where: {
        status: 'APPROVED',
        deletedAt: null,
        city: { not: '' },
      },
      select: {
        id: true,
        city: true,
        updatedAt: true,
      },
    });

    const shopsByCitySlug = new Map<string, Array<{ id: string; city: string; updatedAt: Date }>>();
    for (const shop of allApprovedShops) {
      if (shop.city && shop.city.trim().length > 0) {
        const cSlug = slugifyCity(shop.city);
        if (cSlug) {
          const list = shopsByCitySlug.get(cSlug) || [];
          list.push(shop);
          shopsByCitySlug.set(cSlug, list);
        }
      }
    }

    for (const [cSlug, cityShops] of shopsByCitySlug.entries()) {
      // 1. Minimum 2 approved shops
      if (cityShops.length >= CITY_SEO_THRESHOLDS.MIN_APPROVED_SHOPS) {
        const shopIds = cityShops.map((s) => s.id);

        // 2. Minimum 10 active products belonging to these approved shops
        const activeProducts = await prisma.product.findMany({
          where: {
            status: 'active',
            deletedAt: null,
            shopId: { in: shopIds },
            shop: {
              status: 'APPROVED',
              deletedAt: null,
            },
          },
          select: {
            id: true,
            updatedAt: true,
            category: {
              select: {
                id: true,
                slug: true,
                status: true,
                deletedAt: true,
              },
            },
          },
        });

        if (activeProducts.length >= CITY_SEO_THRESHOLDS.MIN_ACTIVE_PRODUCTS) {
          // 3. Minimum 2 distinct active categories represented
          const distinctCatSlugs = new Set<string>();
          let latestDate = now;

          for (const s of cityShops) {
            if (s.updatedAt && s.updatedAt > latestDate) {
              latestDate = s.updatedAt;
            }
          }

          for (const p of activeProducts) {
            if (
              p.category &&
              p.category.slug &&
              p.category.status === 'active' &&
              p.category.deletedAt === null
            ) {
              distinctCatSlugs.add(p.category.slug);
            }
            if (p.updatedAt && p.updatedAt > latestDate) {
              latestDate = p.updatedAt;
            }
          }

          if (distinctCatSlugs.size >= CITY_SEO_THRESHOLDS.MIN_ACTIVE_CATEGORIES) {
            cityMap.set(cSlug, latestDate);
          }
        }
      }
    }
  } catch (error) {
    console.warn('[Sitemap] Database city pages query fallback:', error);
  }

  const cityUrls: MetadataRoute.Sitemap = Array.from(cityMap.entries()).map(([slug, lastMod]) => ({
    url: `${baseUrl}/city/${slug}`,
    lastModified: lastMod,
    changeFrequency: 'weekly',
    priority: 0.7,
  }));

  return [...staticPages, ...categoryUrls, ...shopUrls, ...productUrls, ...cityUrls];
}
