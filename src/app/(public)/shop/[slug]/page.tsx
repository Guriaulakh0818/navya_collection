import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { Founding50Service } from '@/backend/services/founding-50.service';
import { generateShopJsonLdSchemas, generateShopMetadata, JsonLd } from '@/features/seo';
import { ShopProfileStorefront } from '@/frontend/features/shop/components/ShopProfileStorefront';
import { prisma } from '@/lib/prisma';
import { getSellerDeliveryScope, isShopGstRegistered } from '@/shared/utils/gst-eligibility';
import { diversifyProductOrder } from '@/shared/utils/product-diversifier';

export const revalidate = 300; // Incremental Static Revalidation (ISR) every 5 minutes
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    await Founding50Service.ensureSchema();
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
  const cleanSlug = slug.toLowerCase().trim();

  try {
    await Founding50Service.ensureSchema();
    const shop = await prisma.shop.findFirst({
      where: {
        OR: [{ slug: cleanSlug }, { id: cleanSlug }],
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
        images: {
          select: {
            imageUrl: true,
            altText: true,
          },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          take: 2,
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
        gstin: undefined,
        sellerProfile: undefined,
        hasGst: isShopGstRegistered(shop),
        deliveryScope: getSellerDeliveryScope(shop),
      },
      products: diversifyProductOrder(
        products.map((p) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          sku: p.sku,
          price: Number(p.price || 0),
          compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
          stock: p.stock || 0,
          rating: p.rating || 0,
          reviewCount: p.reviewCount || 0,
          images: p.images,
          category: p.category,
        })),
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
