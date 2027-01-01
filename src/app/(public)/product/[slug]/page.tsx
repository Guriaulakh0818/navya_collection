import { cache } from 'react';
import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { notFound, permanentRedirect } from 'next/navigation';

import { generateProductJsonLdSchemas, generateProductMetadata, JsonLd } from '@/features/seo';
import { ProductDetailClient } from '@/frontend/features/products/components/ProductDetailClient';
import { ProductRepository } from '@/frontend/features/products/repositories/product.repository';
import { ProductService } from '@/frontend/features/products/services/product.service';
import { prisma } from '@/lib/prisma';
import { optimizeCloudinaryUrl } from '@/shared/utils/cloudinary-url';
import { getSellerDeliveryScope, isShopGstRegistered } from '@/shared/utils/gst-eligibility';
import { resolveAndEnrichProductDetails } from '@/shared/utils/product-metadata-enrichment';
import { normalizeVariantImages } from '@/shared/utils/variant-images';

export const revalidate = 7200; // Incremental Static Revalidation (ISR) every 2 hours (invalidated on mutation)
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const products = await prisma.product.findMany({
      where: { status: 'active', deletedAt: null },
      select: { slug: true },
      take: 500, // Pre-render all active catalog products instead of only 50
    });
    return products.filter((p) => Boolean(p.slug)).map((p) => ({ slug: p.slug }));
  } catch {
    return [];
  }
}

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

const getCachedProductBySlug = unstable_cache(
  async (slug: string) => {
    return await ProductService.getProductByIdOrSlug(slug);
  },
  ['product-detail-raw-v2'],
  { revalidate: 7200, tags: ['products'] },
);

const getFormattedProduct = cache(async (slug: string) => {
  try {
    const res = await getCachedProductBySlug(slug);
    if (res?.success && res?.data) {
      const dbProd = res.data;
      const reviews =
        dbProd.reviews && dbProd.reviews.length > 0
          ? dbProd.reviews.map((r: any) => ({
              id: r.id,
              userName: r.user?.name || r.userName || 'Verified Buyer',
              rating: r.rating ? Number(r.rating) : 0,
              comment: r.comment || '',
              createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
            }))
          : [];

      const rawDescription = dbProd.description || '';
      const shopBrand = dbProd.shop?.name?.trim();
      const firstVariantAttrs = (dbProd.variants || []).find(
        (v: any) => v.attributes && typeof v.attributes === 'object',
      )?.attributes as Record<string, unknown> | undefined;
      const variantColorList = (dbProd.variants || []).map(
        (v: any) =>
          v.color ||
          v.colorName ||
          (typeof v.attributes === 'object' && v.attributes !== null
            ? (v.attributes as any).color
            : null),
      );
      const variantSizeList = (dbProd.variants || []).map(
        (v: any) =>
          v.size ||
          v.sizeName ||
          (typeof v.attributes === 'object' && v.attributes !== null
            ? (v.attributes as any).size
            : null),
      );

      const enriched = resolveAndEnrichProductDetails({
        title: dbProd.name,
        description: rawDescription,
        category: dbProd.category?.name || null,
        brand: dbProd.brand || null,
        shopName: shopBrand || null,
        fabric: dbProd.fabric || null,
        pattern:
          typeof firstVariantAttrs?.pattern === 'string' ? firstVariantAttrs.pattern : undefined,
        color: dbProd.color || null,
        occasion: dbProd.occasion || null,
        variantColors: variantColorList,
        variantSizes: variantSizeList,
        attributes: firstVariantAttrs || null,
      });

      return {
        id: dbProd.id,
        name: dbProd.name,
        slug: dbProd.slug,
        sku: dbProd.sku,
        description: enriched.description,
        metaTitle: dbProd.metaTitle || null,
        metaDescription: dbProd.metaDescription || enriched.metaDescription || null,
        metaKeywords: dbProd.metaKeywords || null,
        canonicalUrl: dbProd.canonicalUrl || null,
        ogImage: dbProd.ogImage || null,
        robots: dbProd.robots || null,
        price: Number(dbProd.price || 0),
        compareAtPrice: dbProd.compareAtPrice ? Number(dbProd.compareAtPrice) : null,
        stock: dbProd.stock !== undefined && dbProd.stock !== null ? Number(dbProd.stock) : 0,
        lowStockThreshold: dbProd.lowStockThreshold ? Number(dbProd.lowStockThreshold) : 5,
        rating: dbProd.rating ? Number(dbProd.rating) : 0,
        reviewCount: reviews.length,
        brand: dbProd.brand || null,
        color: enriched.color || dbProd.color || null,
        fabric: enriched.material || dbProd.fabric || null,
        pattern: enriched.pattern || null,
        fit: dbProd.fit || null,
        occasion: dbProd.occasion || null,
        category: dbProd.category
          ? {
              id: dbProd.category.id,
              name: dbProd.category.name,
              slug: dbProd.category.slug,
            }
          : null,
        images: (() => {
          const combinedImages = (dbProd.images || []).map((img: any) => {
            const rawSrc =
              img.imageUrl || img.url || img.secureUrl || (typeof img === 'string' ? img : '');
            const src = optimizeCloudinaryUrl(rawSrc, 900) || rawSrc;
            return {
              id: img.id,
              url: src,
              imageUrl: src,
              alt: img.altText || dbProd.name,
              isPrimary: Boolean(img.isPrimary),
            };
          });

          if (combinedImages.length === 0 && dbProd.variants && dbProd.variants.length > 0) {
            dbProd.variants.forEach((v: any) => {
              normalizeVariantImages(v).forEach((vImg) => {
                const optVImg = optimizeCloudinaryUrl(vImg, 900) || vImg;
                if (optVImg && !combinedImages.some((img: any) => img.url === optVImg)) {
                  combinedImages.push({
                    id: `v-img-${v.id}-${combinedImages.length}`,
                    url: optVImg,
                    imageUrl: optVImg,
                    alt: `${dbProd.name} - ${v.color || 'Variant'}`,
                    isPrimary: combinedImages.length === 0,
                  });
                }
              });
            });
          }
          // Sort so primary image is strictly at index 0
          combinedImages.sort((a: any, b: any) => {
            if (a.isPrimary && !b.isPrimary) return -1;
            if (!a.isPrimary && b.isPrimary) return 1;
            return 0;
          });

          return combinedImages;
        })(),
        variants:
          dbProd.variants && dbProd.variants.length > 0
            ? dbProd.variants.map((v: any) => {
                const variantImages = normalizeVariantImages(v).map(
                  (vImg) => optimizeCloudinaryUrl(vImg, 900) || vImg,
                );
                const variantImg = variantImages[0] || null;

                const vColor =
                  v.color ||
                  v.colorName ||
                  (typeof v.attributes === 'object' && v.attributes !== null
                    ? (v.attributes as any).color
                    : null);

                const vSize =
                  v.size ||
                  v.sizeName ||
                  (typeof v.attributes === 'object' && v.attributes !== null
                    ? (v.attributes as any).size
                    : null);

                const vPrice =
                  v.price !== undefined && v.price !== null
                    ? Number(v.price)
                    : Number(dbProd.price || 0);

                const vCompareAtPrice =
                  v.compareAtPrice !== undefined && v.compareAtPrice !== null
                    ? Number(v.compareAtPrice)
                    : dbProd.compareAtPrice
                      ? Number(dbProd.compareAtPrice)
                      : null;

                return {
                  id: v.id,
                  sku: v.sku || `${dbProd.sku}-${v.id}`,
                  name: v.name || vColor || vSize || 'Standard',
                  color: vColor,
                  size: vSize,
                  price: vPrice,
                  compareAtPrice: vCompareAtPrice,
                  stock:
                    v.stock !== undefined && v.stock !== null
                      ? Number(v.stock)
                      : Number(dbProd.stock || 0),
                  imageUrl: variantImg,
                  images: variantImages,
                  image: variantImg,
                  attributes: v.attributes || null,
                };
              })
            : [],
        reviews,
        shop: dbProd.shop
          ? {
              id: dbProd.shop.id,
              name: dbProd.shop.name,
              slug: dbProd.shop.slug,
              state: dbProd.shop.state || null,
              hasGst: isShopGstRegistered(dbProd.shop),
              deliveryScope: getSellerDeliveryScope(dbProd.shop),
              isFoundingSeller: Boolean(dbProd.shop.isFoundingSeller),
              foundingSlotNumber: dbProd.shop.foundingSlotNumber || null,
            }
          : null,
      };
    }
  } catch (error) {
    console.error(`Error fetching product by slug (${slug}):`, error);
  }
  return null;
});

const getCachedProductDiscoveryRaw = unstable_cache(
  async (productId: string, categoryId?: string | null, shopId?: string | null) => {
    try {
      const baseInclude = {
        images: {
          where: { deletedAt: null },
          orderBy: [{ isPrimary: 'desc' as const }, { sortOrder: 'asc' as const }],
          take: 2, // only top 2 images needed for card display & hover
        },
        variants: {
          where: { deletedAt: null },
          take: 5, // only top 5 color variations needed
        },
        shop: {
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
          },
        },
        category: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      };

      const formatProduct = (p: any) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        price: Number(p.price || 0),
        compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
        rating: p.rating ? Number(p.rating) : null,
        reviewCount: p.reviewCount ? Number(p.reviewCount) : 0,
        stock: p.stock ?? 0,
        images: (p.images || []).slice(0, 2).map((img: any) => {
          const opt = optimizeCloudinaryUrl(img.imageUrl, 500) || img.imageUrl;
          return {
            id: img.id,
            imageUrl: opt,
            url: opt,
            alt: img.altText || p.name,
            isPrimary: Boolean(img.isPrimary),
          };
        }),
        variants: (p.variants || []).slice(0, 5).map((v: any) => ({
          id: v.id,
          color: v.color || (v.attributes as any)?.color || null,
          imageUrl: optimizeCloudinaryUrl(
            v.imageUrl || (v.attributes as any)?.imageUrl || null,
            500,
          ),
        })),
        shop: p.shop
          ? {
              id: p.shop.id,
              name: p.shop.name,
              slug: p.shop.slug,
              logo: p.shop.logo,
              verificationBadge: p.shop.verificationBadge || 'NONE',
              city: p.shop.city || null,
              state: p.shop.state || null,
              hasGst: isShopGstRegistered(p.shop),
              deliveryScope: getSellerDeliveryScope(p.shop),
            }
          : null,
        category: p.category
          ? {
              id: p.category.id,
              name: p.category.name,
              slug: p.category.slug,
            }
          : null,
      });

      // 1. Similar Category Products (Up to 8)
      const similarPromise = categoryId
        ? prisma.product
            .findMany({
              where: {
                id: { not: productId },
                categoryId,
                deletedAt: null,
                status: 'active',
              },
              take: 8,
              orderBy: { createdAt: 'desc' },
              include: baseInclude,
            })
            .catch(() => [])
        : Promise.resolve([]);

      // 2. Same Boutique Store Products (Up to 6)
      const shopPromise = shopId
        ? prisma.product
            .findMany({
              where: {
                id: { not: productId },
                shopId,
                deletedAt: null,
                status: 'active',
              },
              take: 6,
              orderBy: { createdAt: 'desc' },
              include: baseInclude,
            })
            .catch(() => [])
        : Promise.resolve([]);

      // 3. Trending across JiivaaKart (Up to 12)
      const trendingPromise = prisma.product
        .findMany({
          where: {
            id: { not: productId },
            deletedAt: null,
            status: 'active',
          },
          take: 12,
          orderBy: [{ rating: 'desc' }, { createdAt: 'desc' }],
          include: baseInclude,
        })
        .catch(() => []);

      const [similarRaw, shopRaw, trendingRaw] = await Promise.all([
        similarPromise,
        shopPromise,
        trendingPromise,
      ]);

      let similarProds = similarRaw.map(formatProduct);
      const shopProducts = shopRaw.map(formatProduct);
      const trendingProducts = trendingRaw.map(formatProduct);

      // If similar category products are fewer than 4, supplement from trending
      if (similarProds.length < 4) {
        const existingIds = new Set([productId, ...similarProds.map((p) => p.id)]);
        const backfill = trendingProducts.filter((p) => !existingIds.has(p.id));
        similarProds = [...similarProds, ...backfill.slice(0, 6 - similarProds.length)];
      }

      return {
        relatedProducts: similarProds,
        shopProducts,
        trendingProducts,
      };
    } catch (error) {
      console.error('Error fetching product discovery data:', error);
      return {
        relatedProducts: [],
        shopProducts: [],
        trendingProducts: [],
      };
    }
  },
  ['product-discovery-v2'],
  { revalidate: 3600, tags: ['products', 'marketplace-home'] },
);

const getProductDiscoveryData = cache(
  async (productId: string, categoryId?: string | null, shopId?: string | null) => {
    return await getCachedProductDiscoveryRaw(productId, categoryId, shopId);
  },
);

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getFormattedProduct(slug);

  if (!product) {
    return {
      title: 'Product Not Found | JiivaaKart',
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  return generateProductMetadata(product);
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await getFormattedProduct(slug);

  if (!product) {
    const redirectTarget = await ProductRepository.findFallbackRedirectTarget(slug);
    if (redirectTarget) {
      permanentRedirect(redirectTarget);
    }
    notFound();
  }

  const { relatedProducts, shopProducts, trendingProducts } = await getProductDiscoveryData(
    product.id,
    product.category?.id,
    product.shop?.id,
  );

  const jsonLdSchemas = generateProductJsonLdSchemas(product);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16 pt-4 font-sans">
      <JsonLd data={jsonLdSchemas} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ProductDetailClient
          key={product.id}
          product={product}
          relatedProducts={relatedProducts}
          shopProducts={shopProducts}
          trendingProducts={trendingProducts}
        />
      </div>
    </div>
  );
}
