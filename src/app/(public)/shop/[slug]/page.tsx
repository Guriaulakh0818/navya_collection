import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ensureProductShowcaseSchema } from '@/backend/lib/product-showcase-schema-guard';
import { generateShopJsonLdSchemas, generateShopMetadata, JsonLd } from '@/features/seo';
import { ShopProfileStorefront } from '@/frontend/features/shop/components/ShopProfileStorefront';
import { prisma } from '@/lib/prisma';
import { optimizeCloudinaryUrl } from '@/shared/utils/cloudinary-url';
import { getSellerDeliveryScope, isShopGstRegistered } from '@/shared/utils/gst-eligibility';
import { diversifyProductOrder } from '@/shared/utils/product-diversifier';
import { expandProductsForStorefront } from '@/shared/utils/product-showcase';

export const revalidate = 7200; // Incremental Static Revalidation (ISR) every 2 hours (invalidated on mutation)
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const shops = await prisma.shop.findMany({
      where: { status: 'APPROVED', deletedAt: null },
      select: { slug: true },
      take: 20,
    });
    return shops.filter((s) => Boolean(s.slug)).map((s) => ({ slug: s.slug }));
  } catch {
    return [];
  }
}

interface ShopPageProps {
  params: Promise<{ slug: string }>;
}

const getApprovedShopBySlug = cache(async (slug: string) => {
  if (!slug) return null;
  let decodedSlug = slug;
  try {
    decodedSlug = decodeURIComponent(slug);
  } catch {
    decodedSlug = slug;
  }
  const cleanSlug = decodedSlug.trim();
  if (!cleanSlug) return null;

  try {
    await ensureProductShowcaseSchema().catch(() => {});
    const shop = await prisma.shop.findFirst({
      where: {
        OR: [{ slug: { equals: cleanSlug, mode: 'insensitive' } }, { id: cleanSlug }],
        status: 'APPROVED',
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        logo: true,
        banner: true,
        description: true,
        city: true,
        state: true,
        gstin: true,
        sellerProfile: { select: { gstin: true } },
        pincode: true,
        fullAddress: true,
        phone: true,
        email: true,
        rating: true,
        reviewCount: true,
        verificationBadge: true,
        isFoundingSeller: true,
        foundingSlotNumber: true,
        foundingStatus: true,
        shippingPolicy: true,
        returnPolicy: true,
        metaTitle: true,
        metaDescription: true,
        isClosed: true,
        vacationMessage: true,
      },
    });

    if (!shop) return null;

    // Fetch Products strictly isolated to this shop
    const products = await prisma.product.findMany({
      where: {
        shopId: shop.id,
        status: 'active',
        deletedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        price: true,
        compareAtPrice: true,
        stock: true,
        rating: true,
        reviewCount: true,
        variantShowcaseMode: true,
        boostSplitCount: true,
        boostConfig: true,
        images: {
          select: {
            imageUrl: true,
            altText: true,
          },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          take: 6,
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
          take: 12,
        },
        category: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });

    // Fetch Distinct Categories with active products in this shop
    const categories = await prisma.category.findMany({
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
    });

    return {
      shop: {
        ...shop,
        logo: optimizeCloudinaryUrl(shop.logo || null, 200),
        gstin: undefined,
        sellerProfile: undefined,
        hasGst: isShopGstRegistered(shop),
        deliveryScope: getSellerDeliveryScope(shop),
      },
      products: expandProductsForStorefront(
        diversifyProductOrder(
          products.map((p: any) => ({
            id: p.id,
            name: p.name,
            slug: p.slug,
            sku: p.sku,
            price: Number(p.price || 0),
            compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
            stock: p.stock || 0,
            variantShowcaseMode: p.variantShowcaseMode || 'NONE',
            boostSplitCount: Number(p.boostSplitCount || 1),
            boostConfig: p.boostConfig || null,
            variants: (p.variants || []).map((v: any) => ({
              id: v.id,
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
            })),
            rating: p.rating || 0,
            reviewCount: p.reviewCount || 0,
            images: (p.images || []).map((img: any) => ({
              ...img,
              imageUrl: optimizeCloudinaryUrl(img.imageUrl, 500) || img.imageUrl,
            })),
            category: p.category,
          })),
        ),
      ),
      categories,
    };
  } catch (error) {
    console.error(`Error fetching shop by slug (${slug}):`, error);
    return null;
  }
});

export async function generateMetadata({ params }: ShopPageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await getApprovedShopBySlug(slug);

  if (!data || !data.shop) {
    return {
      title: {
        absolute: 'Shop Not Found | JiivaaKart',
      },
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const hasProducts = data.products.length > 0;
  return generateShopMetadata(
    {
      ...data.shop,
      productCount: data.products.length,
    },
    { hasProducts },
  );
}

export default async function BoutiqueShopPage({ params }: ShopPageProps) {
  const { slug } = await params;
  const data = await getApprovedShopBySlug(slug);

  if (!data || !data.shop) {
    notFound();
  }

  const { shop, products, categories } = data;
  const shopJsonLd = generateShopJsonLdSchemas(shop);

  return (
    <>
      <JsonLd data={shopJsonLd} />
      <ShopProfileStorefront
        shop={shop}
        products={products}
        categories={categories}
        relatedProducts={[]}
      />
    </>
  );
}
