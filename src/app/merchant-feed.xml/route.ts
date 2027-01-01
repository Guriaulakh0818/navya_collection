import { unstable_cache } from 'next/cache';
import { NextResponse } from 'next/server';

import { prisma } from '@/lib/prisma';
import { resolveAndEnrichProductDetails } from '@/shared/utils/product-metadata-enrichment';
import { normalizeVariantImages } from '@/shared/utils/variant-images';

export const revalidate = 7200;
export const maxDuration = 30;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function inferGoogleProductCategory(categoryName: string, title: string): string {
  const combined = `${categoryName} ${title}`.toLowerCase();
  if (
    /\b(shoe|shoes|sneaker|loafer|sandal|flat|heel|jutti|mojari|slipper|boot|footwear)\b/.test(
      combined,
    )
  ) {
    return 'Apparel & Accessories > Shoes';
  }
  if (/\b(handbag|purse|hobo|tote|satchel|sling|clutch|potli|backpack|wallet)\b/.test(combined)) {
    return 'Apparel & Accessories > Handbags, Wallets & Cases';
  }
  if (
    /\b(jewellery|jewelry|necklace|earring|jhumka|bangle|bracelet|choker|ring)\b/.test(combined)
  ) {
    return 'Apparel & Accessories > Jewelry';
  }
  if (
    /\b(shirt|t-?shirt|tshirt|polo|top|kurti|kurta|blouse|hoodie|sweatshirt|sweater|cardigan)\b/.test(
      combined,
    )
  ) {
    return 'Apparel & Accessories > Clothing > Shirts & Tops';
  }
  if (/\b(jeans|trouser|pant|chino|cargo|shorts|palazzo|legging|track)\b/.test(combined)) {
    return 'Apparel & Accessories > Clothing > Pants';
  }
  if (/\b(saree|sari|lehenga|gown|dress|one\s*piece|jumpsuit|skirt)\b/.test(combined)) {
    return 'Apparel & Accessories > Clothing > Dresses';
  }
  return 'Apparel & Accessories > Clothing';
}

function inferGmcGender(
  gender?: string | null,
  category?: string | null,
  title?: string,
): 'male' | 'female' | 'unisex' {
  const g = (gender || '').toLowerCase();
  const c = `${category || ''} ${title || ''}`.toLowerCase();
  if (
    g === 'women' ||
    g === 'female' ||
    /\b(women|woman|womens|ladies|girls?|saree|lehenga|kurti|handbag|bra|pantie|heels|jutti)\b/.test(
      c,
    )
  ) {
    return 'female';
  }
  if (g === 'men' || g === 'male' || /\b(men|man|mens|boys?|sherwani|nehru)\b/.test(c)) {
    return 'male';
  }
  return 'unisex';
}

function inferGmcAgeGroup(
  ageGroup?: string | null,
  gender?: string | null,
  category?: string | null,
  title?: string,
): 'adult' | 'kids' | 'toddler' | 'infant' {
  const a = (ageGroup || '').toLowerCase();
  const c = `${gender || ''} ${category || ''} ${title || ''}`.toLowerCase();
  if (a.includes('infant') || /\b(infant|newborn|0-3\s*month|3-6\s*month)\b/.test(c))
    return 'infant';
  if (a.includes('toddler') || /\btoddler\b/.test(c)) return 'toddler';
  if (
    a.includes('kid') ||
    (/\b(kids?|boys?|girls?|junior)\b/.test(c) && !/\b(women|ladies|handbag|saree|heels)\b/.test(c))
  ) {
    return 'kids';
  }
  return 'adult';
}

const getCachedMerchantFeedXml = unstable_cache(
  async (): Promise<string> => {
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://jiivaakart.com').replace(
      /\/+$/,
      '',
    );

    const products = await prisma.product.findMany({
      where: {
        status: 'active',
        deletedAt: null,
        shop: {
          status: 'APPROVED',
          deletedAt: null,
        },
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        category: { select: { name: true, slug: true } },
        shop: { select: { name: true, slug: true } },
        images: {
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          take: 5,
        },
        variants: {
          take: 30,
        },
      },
    });

    const itemsXml = products
      .map((p) => {
        const variantColors = p.variants.map(
          (v) =>
            v.color || ((v.attributes as Record<string, unknown> | null)?.color as string) || null,
        );
        const variantSizes = Array.from(
          new Set(
            p.variants
              .map((v) => (v.size || '').trim())
              .filter((s) => s.length > 0 && s.toLowerCase() !== 'default'),
          ),
        );

        const attrObj = p.variants.find((v) => v.attributes && typeof v.attributes === 'object')
          ?.attributes as Record<string, unknown> | null;

        const enriched = resolveAndEnrichProductDetails({
          title: p.name,
          description: p.description,
          category: p.category?.name,
          brand: p.brand,
          shopName: p.shop?.name,
          fabric: p.fabric,
          pattern: typeof attrObj?.pattern === 'string' ? attrObj.pattern : undefined,
          color: p.color,
          occasion: p.occasion,
          variantColors,
          variantSizes,
          attributes: attrObj,
        });

        const imageUrls = Array.from(
          new Set(
            [
              ...(p.images || []).map((img) => img.imageUrl),
              ...(p.variants || []).flatMap((v) =>
                normalizeVariantImages({
                  imageUrl: v.imageUrl,
                  attributes: (v.attributes &&
                  typeof v.attributes === 'object' &&
                  !Array.isArray(v.attributes)
                    ? v.attributes
                    : null) as Record<string, any> | null,
                }),
              ),
            ].filter((url): url is string => Boolean(url && url.startsWith('http'))),
          ),
        );

        const primaryImage = imageUrls[0];
        if (!primaryImage) return '';

        const totalVariantStock =
          p.variants.length > 0
            ? p.variants.reduce((sum, v) => sum + Number(v.stock || 0), 0)
            : Number(p.stock || 0);
        const inStock = totalVariantStock > 0;

        const sellingPrice = Number(p.price || 0);
        const mrpPrice = p.compareAtPrice ? Number(p.compareAtPrice) : 0;
        const hasDiscount = mrpPrice > sellingPrice && sellingPrice > 0;
        const gmcShipping = sellingPrice >= 499 ? '0.00 INR' : '49.00 INR';

        const gmcColor = enriched.color
          ? enriched.color
              .replace(/\s*,\s*/g, '/')
              .replace(/\s*&\s*/g, '/')
              .slice(0, 95)
          : undefined;

        const gmcGender = inferGmcGender(p.gender, p.category?.name, p.name);
        const gmcAgeGroup = inferGmcAgeGroup(p.ageGroup, p.gender, p.category?.name, p.name);
        const googleCat = inferGoogleProductCategory(p.category?.name || '', p.name);

        const lines = [
          `    <item>`,
          `      <g:id>${escapeXml(p.sku || p.id)}</g:id>`,
          `      <g:item_group_id>${escapeXml(p.id)}</g:item_group_id>`,
          `      <g:title>${escapeXml(p.name.trim().slice(0, 150))}</g:title>`,
          `      <g:description>${escapeXml(enriched.description.slice(0, 4900))}</g:description>`,
          `      <g:link>${escapeXml(`${baseUrl}/product/${p.slug}`)}</g:link>`,
          `      <g:image_link>${escapeXml(primaryImage)}</g:image_link>`,
          ...imageUrls
            .slice(1, 5)
            .map(
              (url) => `      <g:additional_image_link>${escapeXml(url)}</g:additional_image_link>`,
            ),
          `      <g:availability>${inStock ? 'in_stock' : 'out_of_stock'}</g:availability>`,
          `      <g:condition>new</g:condition>`,
          ...(hasDiscount
            ? [
                `      <g:price>${mrpPrice.toFixed(2)} INR</g:price>`,
                `      <g:sale_price>${sellingPrice.toFixed(2)} INR</g:sale_price>`,
              ]
            : [`      <g:price>${sellingPrice.toFixed(2)} INR</g:price>`]),
          `      <g:brand>${escapeXml(enriched.brand.slice(0, 70))}</g:brand>`,
          `      <g:identifier_exists>no</g:identifier_exists>`,
          `      <g:google_product_category>${escapeXml(googleCat)}</g:google_product_category>`,
          ...(p.category?.name
            ? [`      <g:product_type>${escapeXml(p.category.name)}</g:product_type>`]
            : []),
          ...(gmcColor ? [`      <g:color>${escapeXml(gmcColor)}</g:color>`] : []),
          ...(enriched.material
            ? [`      <g:material>${escapeXml(enriched.material.slice(0, 100))}</g:material>`]
            : []),
          ...(enriched.pattern
            ? [`      <g:pattern>${escapeXml(enriched.pattern.slice(0, 100))}</g:pattern>`]
            : []),
          ...(variantSizes.length > 0
            ? [`      <g:size>${escapeXml(variantSizes.slice(0, 8).join('/'))}</g:size>`]
            : []),
          `      <g:gender>${gmcGender}</g:gender>`,
          `      <g:age_group>${gmcAgeGroup}</g:age_group>`,
          `      <g:shipping>`,
          `        <g:country>IN</g:country>`,
          `        <g:service>Standard</g:service>`,
          `        <g:price>${gmcShipping}</g:price>`,
          `      </g:shipping>`,
          `    </item>`,
        ];

        return lines.join('\n');
      })
      .filter(Boolean)
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>JiivaaKart Product Catalog Feed</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>Verified boutique fashion &amp; apparel products on JiivaaKart</description>
${itemsXml}
  </channel>
</rss>`;

    return xml;
  },
  ['google-merchant-feed-xml-v1'],
  {
    revalidate: 7200,
    tags: ['marketplace-catalog', 'products', 'shops'],
  },
);

export async function GET() {
  try {
    const xml = await getCachedMerchantFeedXml();

    return new NextResponse(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=7200, stale-while-revalidate=14400',
      },
    });
  } catch (error) {
    console.error('Google Merchant Feed error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to generate merchant feed' },
      { status: 500 },
    );
  }
}
