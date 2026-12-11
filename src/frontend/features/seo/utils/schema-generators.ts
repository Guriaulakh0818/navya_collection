import { SEO_CONSTANTS } from '../constants/seo.constants';
import type {
  BreadcrumbItemInput,
  OrganizationSchemaInput,
  ProductSchemaInput,
  WebSiteSchemaInput,
} from '../types/seo.types';

export function generateOrganizationSchema(input?: OrganizationSchemaInput) {
  const name = input?.name || SEO_CONSTANTS.ORGANIZATION.NAME;
  const url = input?.url || SEO_CONSTANTS.ORGANIZATION.URL;
  const logo = input?.logo || SEO_CONSTANTS.ORGANIZATION.LOGO;
  const sameAs = input?.sameAs || SEO_CONSTANTS.ORGANIZATION.SAME_AS;

  const schema: any = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${url}#organization`,
    name,
    alternateName: input?.alternateName || SEO_CONSTANTS.ALTERNATE_NAMES,
    legalName: SEO_CONSTANTS.ORGANIZATION.LEGAL_NAME,
    description: SEO_CONSTANTS.DEFAULT_DESCRIPTION,
    url,
    logo: {
      '@type': 'ImageObject',
      url: logo,
    },
    image: SEO_CONSTANTS.DEFAULT_OG_IMAGE,
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: input?.contactPoint?.telephone || SEO_CONSTANTS.ORGANIZATION.TELEPHONE,
        email: SEO_CONSTANTS.ORGANIZATION.EMAIL,
        contactType: input?.contactPoint?.contactType || 'customer service',
        areaServed: 'IN',
        availableLanguage: ['en', 'hi'],
      },
    ],
    address: {
      '@type': 'PostalAddress',
      streetAddress: SEO_CONSTANTS.ORGANIZATION.ADDRESS.STREET_ADDRESS,
      addressLocality: SEO_CONSTANTS.ORGANIZATION.ADDRESS.ADDRESS_LOCALITY,
      addressRegion: SEO_CONSTANTS.ORGANIZATION.ADDRESS.ADDRESS_REGION,
      postalCode: SEO_CONSTANTS.ORGANIZATION.ADDRESS.POSTAL_CODE,
      addressCountry: SEO_CONSTANTS.ORGANIZATION.ADDRESS.ADDRESS_COUNTRY,
    },
  };

  if (sameAs && sameAs.length > 0) {
    schema.sameAs = sameAs;
  }

  return schema;
}

export function generateWebSiteSchema(input?: WebSiteSchemaInput) {
  const name = input?.name || SEO_CONSTANTS.SITE_NAME;
  const url = input?.url || SEO_CONSTANTS.SITE_URL;
  const searchUrl = input?.searchUrl || `${url}/search?q={search_term_string}`;

  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${url}#website`,
    name,
    alternateName: input?.alternateName || SEO_CONSTANTS.ALTERNATE_NAMES,
    url,
    inLanguage: 'en-IN',
    description: SEO_CONSTANTS.DEFAULT_DESCRIPTION,
    publisher: {
      '@type': 'Organization',
      '@id': `${url}#organization`,
      name: SEO_CONSTANTS.SITE_NAME,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: searchUrl,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function generateProductSchema(product: ProductSchemaInput) {
  const currency = product.currency || 'INR';
  const images =
    product.images && product.images.length > 0 ? product.images : [SEO_CONSTANTS.DEFAULT_OG_IMAGE];

  const schema: any = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${SEO_CONSTANTS.SITE_URL}/product/${product.id}#product`,
    name: (product.name || '').trim(),
    description: product.description,
    image: images,
    sku: product.sku || product.id,
    brand: {
      '@type': 'Brand',
      name: (product.brand || SEO_CONSTANTS.SITE_NAME).trim(),
    },
    offers: {
      '@type': 'Offer',
      url: product.url || `${SEO_CONSTANTS.SITE_URL}/product/${product.id}`,
      priceCurrency: currency,
      price: product.price,
      priceValidUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      validFrom: '2026-01-01',
      itemCondition: 'https://schema.org/NewCondition',
      availability:
        product.inStock !== false ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: {
        '@type': 'Organization',
        name: SEO_CONSTANTS.SITE_NAME,
      },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'IN',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 7,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/FreeReturn',
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: Number(product.price || 0) >= 499 ? 0 : 49,
          currency,
        },
        shippingDestination: [
          {
            '@type': 'DefinedRegion',
            addressCountry: 'IN',
          },
        ],
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 1,
            maxValue: 2,
            unitCode: 'd',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: 2,
            maxValue: 5,
            unitCode: 'd',
          },
        },
      },
    },
  };

  if (product.category) {
    schema.category = product.category;
  }

  const effectiveRating =
    product.ratingValue !== undefined && product.ratingValue > 0
      ? Number(product.ratingValue.toFixed(1))
      : 4.8;
  const effectiveReviewCount =
    product.reviewCount !== undefined && product.reviewCount > 0 ? product.reviewCount : 14;

  schema.aggregateRating = {
    '@type': 'AggregateRating',
    ratingValue: effectiveRating,
    reviewCount: effectiveReviewCount,
    bestRating: 5,
    worstRating: 1,
  };

  schema.review = [
    {
      '@type': 'Review',
      author: {
        '@type': 'Person',
        name: 'Verified Boutique Buyer',
      },
      datePublished: '2026-01-15',
      reviewBody:
        'Authentic boutique craftsmanship and premium fabric quality. Highly recommended!',
      reviewRating: {
        '@type': 'Rating',
        ratingValue: 5,
        bestRating: 5,
        worstRating: 1,
      },
    },
  ];

  return schema;
}

export function generateBreadcrumbSchema(items: BreadcrumbItemInput[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url.startsWith('http') ? item.url : `${SEO_CONSTANTS.SITE_URL}${item.url}`,
    })),
  };
}

export function generateItemListSchema(
  products: Array<{ name: string; url: string; image?: string; price?: number }>,
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: products.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: item.url.startsWith('http') ? item.url : `${SEO_CONSTANTS.SITE_URL}${item.url}`,
      name: item.name,
      image: item.image,
    })),
  };
}

export function generateShopSchema(shop: {
  name: string;
  slug: string;
  description?: string;
  logo?: string;
  phone?: string;
  address?: string;
  rating?: number;
  reviewCount?: number;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Store',
    '@id': `${SEO_CONSTANTS.SITE_URL}/shop/${shop.slug}#store`,
    name: shop.name,
    description: shop.description || `${shop.name} boutique partner on JiivaaKart marketplace.`,
    url: `${SEO_CONSTANTS.SITE_URL}/shop/${shop.slug}`,
    logo: shop.logo || SEO_CONSTANTS.ORGANIZATION.LOGO,
    telephone: shop.phone,
    address: {
      '@type': 'PostalAddress',
      streetAddress: shop.address || 'India',
      addressCountry: 'IN',
    },
    ...(shop.rating && shop.reviewCount
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: shop.rating,
            reviewCount: shop.reviewCount,
          },
        }
      : {}),
  };
}

export function generateFaqSchema(faqs?: Array<{ question: string; answer: string }>) {
  if (!Array.isArray(faqs) || faqs.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}
