import type { Metadata } from 'next';

import { getMarketplaceCatalogData } from '@/backend/services/marketplace-catalog.service';
import { generateBreadcrumbSchema, JsonLd, SEO_CONSTANTS } from '@/features/seo';
import {
  MarketplaceCatalogContent,
  type MarketplaceCatalogInitialParams,
} from '@/frontend/features/shop/components/MarketplaceCatalogContent';

export const revalidate = 120;

export const metadata: Metadata = {
  metadataBase: new URL(SEO_CONSTANTS.SITE_URL),
  title: {
    absolute: 'Explore Boutique Shops & Designers | JiivaaKart',
  },
  description:
    'Discover verified boutique partner stores across India on JiivaaKart. Shop authentic designer fashion, luxury ethnic wear, and handcrafted garments.',
  keywords: [
    'boutique shops India',
    'verified fashion designers',
    'Indian ethnic wear boutiques',
    'artisan clothing stores',
    'JiivaaKart partner shops',
  ],
  alternates: {
    canonical: `${SEO_CONSTANTS.SITE_URL}/shop`,
  },
  robots: {
    index: true,
    follow: true,
    'max-image-preview': 'large',
    'max-snippet': -1,
    'max-video-preview': -1,
  },
  openGraph: {
    type: 'website',
    url: `${SEO_CONSTANTS.SITE_URL}/shop`,
    siteName: SEO_CONSTANTS.SITE_NAME,
    locale: 'en_IN',
    title: 'Explore Boutique Shops & Designers | JiivaaKart',
    description:
      'Discover verified boutique partner stores across India on JiivaaKart. Shop authentic designer fashion, luxury ethnic wear, and handcrafted garments.',
    images: [
      {
        url: SEO_CONSTANTS.DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'Boutique Shops - JiivaaKart',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Explore Boutique Shops & Designers | JiivaaKart',
    description:
      'Discover verified boutique partner stores across India on JiivaaKart. Shop authentic designer fashion, luxury ethnic wear, and handcrafted garments.',
    images: [SEO_CONSTANTS.DEFAULT_OG_IMAGE],
  },
};

function readParam(
  params: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const val = params[key];
  return Array.isArray(val) ? val[0] : val;
}

export default async function MarketplaceShopsCatalogPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = (await searchParams) ?? {};

  const initialParams: MarketplaceCatalogInitialParams = {
    q: readParam(resolved, 'q') || readParam(resolved, 'search') || '',
    category: readParam(resolved, 'category') || 'all',
    view: readParam(resolved, 'view') || readParam(resolved, 'tab') || '',
    minPrice: readParam(resolved, 'minPrice') || '',
    maxPrice: readParam(resolved, 'maxPrice') || '',
    sort: readParam(resolved, 'sort') || '',
    filter: readParam(resolved, 'filter') || '',
    gender: readParam(resolved, 'gender') || '',
    occasion: readParam(resolved, 'occasion') || '',
    style: readParam(resolved, 'style') || '',
  };

  const [catalog, serverNow] = await Promise.all([
    getMarketplaceCatalogData(),
    Promise.resolve(Date.now()),
  ]);

  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Marketplace Shops', url: '/shop' },
  ]);

  return (
    <>
      <JsonLd data={[breadcrumbSchema]} />
      <MarketplaceCatalogContent
        initialShops={catalog.shops}
        initialProducts={catalog.products}
        initialCategories={catalog.categories}
        initialParams={initialParams}
        serverNow={serverNow}
      />
    </>
  );
}
