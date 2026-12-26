import { Metadata } from 'next';

import { BlogHighlightSection } from '@/frontend/features/blog/components/BlogHighlightSection';
import { EndlessMarketplaceFeedSection } from '@/frontend/features/marketplace/components/EndlessMarketplaceFeedSection';
import { FeaturedBoutiquesSection } from '@/frontend/features/marketplace/components/FeaturedBoutiquesSection';
import { FreshArrivalsSection } from '@/frontend/features/marketplace/components/FreshArrivalsSection';
import { HowNavyaWorksSection } from '@/frontend/features/marketplace/components/HowNavyaWorksSection';
import { MarketplaceHero } from '@/frontend/features/marketplace/components/MarketplaceHero';
import { PersonalizedRecommendationsSection } from '@/frontend/features/marketplace/components/PersonalizedRecommendationsSection';
import { SellerStorySection } from '@/frontend/features/marketplace/components/SellerStorySection';
import { ShopByBudgetSection } from '@/frontend/features/marketplace/components/ShopByBudgetSection';
import { ShopByCategorySection } from '@/frontend/features/marketplace/components/ShopByCategorySection';
import { TrendingProductsSection } from '@/frontend/features/marketplace/components/TrendingProductsSection';
import { WhyShopNavyaSection } from '@/frontend/features/marketplace/components/WhyShopNavyaSection';
import { HOMEPAGE_FAQS } from '@/frontend/features/marketplace/constants/homepage-faqs';
import { getMarketplaceHomeData } from '@/frontend/features/marketplace/services/marketplace-data';
import { generateFaqSchema, JsonLd, SEO_CONSTANTS } from '@/frontend/features/seo';

export const revalidate = 1800; // Incremental Static Revalidation (ISR) every 30 minutes (invalidated on mutation)

export const metadata: Metadata = {
  title: SEO_CONSTANTS.DEFAULT_TITLE,
  description: SEO_CONSTANTS.DEFAULT_DESCRIPTION,
  alternates: {
    canonical: SEO_CONSTANTS.SITE_URL,
  },
  openGraph: {
    title: SEO_CONSTANTS.DEFAULT_TITLE,
    description: SEO_CONSTANTS.DEFAULT_DESCRIPTION,
    url: SEO_CONSTANTS.SITE_URL,
    siteName: SEO_CONSTANTS.SITE_NAME,
    locale: SEO_CONSTANTS.DEFAULT_LOCALE,
    type: 'website',
    images: [
      {
        url: SEO_CONSTANTS.DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: SEO_CONSTANTS.SITE_NAME,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SEO_CONSTANTS.DEFAULT_TITLE,
    description: SEO_CONSTANTS.DEFAULT_DESCRIPTION,
    images: [SEO_CONSTANTS.DEFAULT_OG_IMAGE],
  },
};

export default async function MultiVendorMarketplaceHomePage() {
  let featuredShops: any[] = [];
  let trendingProducts: any[] = [];
  let newArrivals: any[] = [];
  let exploreProducts: any[] = [];

  try {
    const data = await getMarketplaceHomeData();
    featuredShops = data?.featuredShops || [];
    trendingProducts = data?.trendingProducts || [];
    newArrivals = data?.newArrivals || [];
    exploreProducts = data?.exploreProducts || [];
  } catch (err) {
    console.error('❌ Failed to load marketplace home data:', err);
  }

  // Schema.org FAQPage structured data matching visible FAQ content
  const faqSchema = generateFaqSchema(HOMEPAGE_FAQS);

  const marketplaceStoreSchema = {
    '@context': 'https://schema.org',
    '@type': 'ClothingStore',
    name: SEO_CONSTANTS.SITE_NAME,
    url: SEO_CONSTANTS.SITE_URL,
    description: SEO_CONSTANTS.DEFAULT_DESCRIPTION,
    logo: SEO_CONSTANTS.ORGANIZATION.LOGO,
    image: SEO_CONSTANTS.DEFAULT_OG_IMAGE,
    currenciesAccepted: 'INR',
    paymentAccepted: 'UPI, Credit Card, Debit Card, Net Banking, Cash on Delivery',
    priceRange: '₹₹',
    areaServed: {
      '@type': 'Country',
      name: 'India',
    },
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-12 font-sans">
      {/* Homepage Structured Data for Search Engines & AI Crawlers */}
      <JsonLd data={[faqSchema, marketplaceStoreSchema]} />

      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 space-y-6 sm:space-y-10">
        {/* 1. PREMIUM HERO SECTION (Contains Exactly ONE H1) */}
        <MarketplaceHero />

        {/* 2. SHOP BY CATEGORY (Circular Grid with Hot Badges & Clean Canonical Links) */}
        <ShopByCategorySection />

        {/* 3. SHOP BY BUDGET (Under ₹499, ₹999, ₹1499, Premium Picks) */}
        <ShopByBudgetSection />

        {/* 3b. PERSONALIZED FOR USER'S RECENT BROWSING / SEARCHES */}
        <PersonalizedRecommendationsSection products={[...trendingProducts, ...newArrivals]} />

        {/* 4. TRENDING MARKETPLACE ITEMS (Real Database Products) */}
        <TrendingProductsSection products={trendingProducts} />

        {/* 5. FRESH ARRIVALS (Real Database New Listings) */}
        <FreshArrivalsSection products={newArrivals} />

        {/* 6. BECOME A SELLER / LOCAL STORE STORY (Seller Value & Onboarding CTA) */}
        <SellerStorySection />

        {/* 7. HOW JIIVAAKART WORKS (4-Step Marketplace Flow) */}
        <HowNavyaWorksSection />

        {/* 8. WHY SHOP ON JIIVAAKART? (Customer Value Trust Cards) */}
        <WhyShopNavyaSection />

        {/* 9. JIIVAAKART STYLE JOURNAL & BLOG SECTION */}
        <BlogHighlightSection />

        {/* 10. FEATURED LOCAL BOUTIQUES (With Real Approved Shops) */}
        <FeaturedBoutiquesSection shops={featuredShops} />

        {/* 11. ENDLESS BOUTIQUE DISCOVERY FEED (Bottom Infinite Scroll Catalog) */}
        <EndlessMarketplaceFeedSection initialProducts={exploreProducts} />
      </div>
    </div>
  );
}
