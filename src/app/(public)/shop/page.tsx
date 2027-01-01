import type { Metadata } from 'next';

import { fetchPublicStoreCatalog } from '@/backend/services/marketplace-catalog.service';
import { generateBreadcrumbSchema, JsonLd, SEO_CONSTANTS } from '@/features/seo';
import { MarketplaceCatalogContent } from '@/frontend/features/shop/components/MarketplaceCatalogContent';

export const revalidate = 7200;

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

export default async function MarketplaceShopsCatalogPage() {
  const [catalog, serverNow] = await Promise.all([
    fetchPublicStoreCatalog('', { compactCards: true }),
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
        serverNow={serverNow}
      />
    </>
  );
}
