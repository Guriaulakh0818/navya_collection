import { ensureProductShowcaseSchema } from '@/backend/lib/product-showcase-schema-guard';
import { prisma } from '@/lib/prisma';
import { optimizeCloudinaryUrl } from '@/shared/utils/cloudinary-url';
import { getSellerDeliveryScope, isShopGstRegistered } from '@/shared/utils/gst-eligibility';
import { expandProductsForStorefront } from '@/shared/utils/product-showcase';

export interface MarketplaceSearchOptions {
  q?: string;
  type?: 'all' | 'products' | 'shops' | 'categories';
  category?: string;
  shopId?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  sort?: 'relevance' | 'price_asc' | 'price_desc' | 'rating' | 'newest';
  page?: number;
  limit?: number;
}

const STOP_WORDS = new Set(['for', 'and', 'the', 'with', 'in', 'of', 'to', 'on', 'by', 'wear']);

const INDIAN_FASHION_SYNONYMS: Record<string, string[]> = {
  shirt: ['shirt', 'shirts', 'button-down', 'overshirt'],
  tshirt: ['tshirt', 'tshirts', 't-shirt', 't-shirts', 'tee', 'tees'],
  kurti: ['kurti', 'kurty', 'kurtis', 'kurta', 'kurtas', 'anarkali'],
  lehenga: ['lehenga', 'lehengas', 'lehnga', 'lehanga', 'ghagra', 'chaniya'],
  saree: ['saree', 'sarees', 'sari', 'saris', 'saaree'],
  dupatta: ['dupatta', 'dupattas', 'dupata', 'chunni', 'chuni', 'stole', 'scarf', 'scarves'],
  churidar: ['churidar', 'chudidar', 'churidars'],
  anarkali: ['anarkali', 'anarkalis', 'anarkly', 'kurti'],
  sharara: ['sharara', 'shararas', 'gharara', 'sarara'],
  suit: ['suit', 'suits', 'soot', 'salwar', 'kurta set'],
  cardigan: ['cardigan', 'cardigans', 'kardigan', 'sweater', 'sweaters', 'pullover', 'knitted'],
  sweater: [
    'sweater',
    'sweaters',
    'pullover',
    'pullovers',
    'cardigan',
    'cardigans',
    'knitted',
    'woollen',
  ],
  hoodie: ['hoodie', 'hoodies', 'sweatshirt', 'sweatshirts', 'sweat shirt', 'fleece'],
  sweatshirt: [
    'sweatshirt',
    'sweatshirts',
    'sweat shirt',
    'hoodie',
    'hoodies',
    'pullover',
    'fleece',
  ],
  winter: ['winter', 'wintr', 'woolen', 'woollen', 'warm', 'thermal', 'fleece'],
  shoe: ['shoe', 'shoes', 'sneaker', 'sneakers', 'footwear', 'casual shoes', 'sports shoes'],
  heel: ['heel', 'heels', 'wedge', 'wedges', 'stiletto'],
  sandal: ['sandal', 'sandals', 'floater', 'floaters', 'flats', 'slipper', 'slippers'],
  boot: ['boot', 'boots'],
  loafer: ['loafer', 'loafers', 'moccasin'],
  jutti: ['jutti', 'juttis', 'mojari', 'mojaris'],
  bag: [
    'bag',
    'bags',
    'handbag',
    'handbags',
    'hobo',
    'tote',
    'totes',
    'sling',
    'purse',
    'purses',
    'clutch',
    'clutches',
    'potli',
    'satchel',
    'baguette',
    'shoulder bag',
    'bucket bag',
    'wristlet',
    'carryall',
    'duffel',
    'duffle',
    'tuffle',
  ],
  purse: [
    'purse',
    'purses',
    'handbag',
    'handbags',
    'hobo',
    'tote',
    'totes',
    'sling',
    'clutch',
    'clutches',
    'potli',
    'satchel',
    'wristlet',
    'wallet',
    'bag',
    'bags',
  ],
  wallet: ['wallet', 'wallets', 'cardholder', 'card holder', 'batua'],
  duffel: ['duffel', 'duffle', 'tuffle', 'travel bag', 'gym bag', 'weekender', 'bag', 'bags'],
  jean: ['jean', 'jeans', 'denim', 'jeggings'],
  trouser: ['trouser', 'trousers', 'pant', 'pants', 'chino', 'chinos', 'cargo', 'cargos'],
  trackpant: [
    'trackpant',
    'trackpants',
    'track pant',
    'track pants',
    'track lower',
    'lower',
    'lowers',
    'jogger',
    'joggers',
    'tracksuit',
  ],
  shorts: ['short', 'shorts', 'bermuda'],
  jacket: ['jacket', 'jackets', 'blazer', 'blazers', 'coat', 'shrug', 'windcheater'],
  dress: ['dress', 'dresses', 'gown', 'gowns', 'one piece', 'onepiece', 'frock'],
  top: ['top', 'tops', 'tunic', 'tunics', 'crop top', 'blouse'],
  coord: ['coord', 'co-ord', 'co ord', 'two piece', 'matching set'],
  palazzo: ['palazzo', 'palazzos', 'plazo', 'plazzo', 'plazos'],
  legging: ['legging', 'leggings', 'jegging', 'jeggings'],
  sherwani: ['sherwani', 'sherwanis', 'achkan', 'nehru jacket'],
  jewellery: [
    'jewellery',
    'jewelry',
    'necklace',
    'earring',
    'earrings',
    'jhumka',
    'jhumkas',
    'bangle',
    'bangles',
    'choker',
    'kundan',
    'payal',
    'anklet',
  ],
  sunglasses: ['sunglass', 'sunglasses', 'shades', 'eyewear', 'goggles'],
  watch: ['watch', 'watches', 'wristwatch'],
};

function expandSingleWord(word: string): string[] {
  const clean = word.trim().toLowerCase();
  if (!clean) return [];

  const variants = new Set<string>([clean]);

  for (const [key, synList] of Object.entries(INDIAN_FASHION_SYNONYMS)) {
    if (key === clean || synList.includes(clean)) {
      synList.forEach((v) => variants.add(v));
    }
  }

  // Generic English singular/plural normalization for apparel words
  if (clean.length >= 4 && clean.endsWith('es') && !clean.endsWith('ses')) {
    if (clean.endsWith('ches') || clean.endsWith('shes') || clean.endsWith('xes')) {
      variants.add(clean.slice(0, -2));
    } else if (!variants.has(clean.slice(0, -1))) {
      variants.add(clean.slice(0, -1));
    }
  } else if (clean.length >= 4 && clean.endsWith('s') && !clean.endsWith('ss')) {
    variants.add(clean.slice(0, -1));
  } else if (clean.length >= 3 && !clean.endsWith('s')) {
    variants.add(`${clean}s`);
  }

  return Array.from(variants);
}

export function getExpandedSearchTerms(query: string): string[] {
  const terms = new Set<string>();
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  terms.add(normalized);

  const words = normalized.split(/\s+/).filter(Boolean);
  for (const word of words) {
    if (word.length >= 2 && !STOP_WORDS.has(word)) {
      expandSingleWord(word).forEach((v) => terms.add(v));
    }
  }

  return Array.from(terms).slice(0, 36);
}

function getWordGroupsForQuery(query: string): string[][] {
  const words = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  if (words.length === 0) return [];
  return words.map((w) => expandSingleWord(w));
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFieldMatchCondition(term: string) {
  return [
    { name: { contains: term, mode: 'insensitive' as const } },
    { brand: { contains: term, mode: 'insensitive' as const } },
    { fabric: { contains: term, mode: 'insensitive' as const } },
    { color: { contains: term, mode: 'insensitive' as const } },
    { occasion: { contains: term, mode: 'insensitive' as const } },
    { sku: { contains: term, mode: 'insensitive' as const } },
    { description: { contains: term, mode: 'insensitive' as const } },
    { metaKeywords: { contains: term, mode: 'insensitive' as const } },
    { shop: { name: { contains: term, mode: 'insensitive' as const } } },
    { category: { name: { contains: term, mode: 'insensitive' as const } } },
    { category: { slug: { contains: term, mode: 'insensitive' as const } } },
    {
      variants: {
        some: {
          deletedAt: null,
          OR: [
            { name: { contains: term, mode: 'insensitive' as const } },
            { color: { contains: term, mode: 'insensitive' as const } },
            { showcaseTitle: { contains: term, mode: 'insensitive' as const } },
          ],
        },
      },
    },
  ];
}

export function scoreSearchProductRelevance(
  product: {
    name?: string | null;
    description?: string | null;
    brand?: string | null;
    fabric?: string | null;
    category?: { name?: string | null; slug?: string | null } | null;
    shop?: { name?: string | null } | null;
  },
  query: string,
): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;

  const name = (product.name || '').toLowerCase();
  const catName = (product.category?.name || '').toLowerCase();
  const catSlug = (product.category?.slug || '').toLowerCase();
  const brand = (product.brand || '').toLowerCase();
  const fabric = (product.fabric || '').toLowerCase();
  const shopName = (product.shop?.name || '').toLowerCase();
  const desc = (product.description || '').toLowerCase();

  let score = 0;
  if (name === q) score += 200;
  else if (name.includes(q)) score += 90;

  const wordGroups = getWordGroupsForQuery(q);
  let matchedWordGroupsInTitleOrCat = 0;

  for (const group of wordGroups) {
    let bestGroupScore = 0;
    const isShirtQuery = group.includes('shirt') || group.includes('shirts');

    for (const term of group) {
      const wordRegex = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i');

      if (wordRegex.test(name)) {
        // Prevent "t-shirt" or "sweatshirt" from outranking real shirts when searching "shirts"
        if (isShirtQuery && /\b(t-shirt|tshirt|sweatshirt)\b/i.test(name)) {
          bestGroupScore = Math.max(bestGroupScore, 22);
        } else {
          bestGroupScore = Math.max(bestGroupScore, 85);
        }
      } else if (name.includes(term)) {
        // Skip unrelated prefix false positives like "bag" matching "baggy jeans"
        const isBagFalsePositive = term === 'bag' && /\bbaggy\b/i.test(name);
        if (!isBagFalsePositive) {
          bestGroupScore = Math.max(bestGroupScore, isShirtQuery ? 20 : 45);
        }
      }

      if (wordRegex.test(catName) || catSlug.includes(term)) {
        if (isShirtQuery && (catSlug.includes('t-shirt') || catName.includes('t-shirt'))) {
          bestGroupScore = Math.max(bestGroupScore, 18);
        } else {
          bestGroupScore = Math.max(bestGroupScore, 70);
        }
      }

      if (brand.includes(term)) bestGroupScore = Math.max(bestGroupScore, 35);
      if (shopName.includes(term)) bestGroupScore = Math.max(bestGroupScore, 30);
      if (fabric.includes(term)) bestGroupScore = Math.max(bestGroupScore, 20);
      if (wordRegex.test(desc)) bestGroupScore = Math.max(bestGroupScore, 12);
      else if (desc.includes(term)) bestGroupScore = Math.max(bestGroupScore, 5);
    }

    if (bestGroupScore >= 40) matchedWordGroupsInTitleOrCat += 1;
    score += bestGroupScore;
  }

  if (wordGroups.length > 1 && matchedWordGroupsInTitleOrCat === wordGroups.length) {
    score += 60;
  }

  return score;
}

export class MarketplaceSearchService {
  /**
   * Primary entry point for multi-entity marketplace search.
   * Future-ready abstraction layer for Meilisearch / Algolia / Postgres ILIKE.
   */
  static async search(options: MarketplaceSearchOptions) {
    const driver = process.env.SEARCH_DRIVER || 'postgres';

    if (driver === 'meilisearch') {
      // Future Meilisearch Driver execution
      return this.searchWithMeilisearch(options);
    }

    return this.searchWithPostgres(options);
  }

  /**
   * Postgres Full-Text & Relational ILIKE Search Driver
   */
  private static async searchWithPostgres(options: MarketplaceSearchOptions) {
    const q = (options.q || '').trim().toLowerCase();
    const type = options.type || 'all';
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(250, Math.max(1, options.limit || 160));
    const skip = (page - 1) * limit;
    const minPrice = options.minPrice || 0;
    const maxPrice = options.maxPrice || 1000000;
    const minRating = options.minRating || 0;

    // 1. Build Product Search Where Condition
    const productWhere: any = {
      deletedAt: null,
      status: 'active',
      price: {
        gte: minPrice,
        lte: maxPrice,
      },
      shop: {
        status: 'APPROVED',
        deletedAt: null,
      },
    };

    if (minRating > 0) {
      productWhere.rating = { gte: minRating };
    }

    if (options.shopId) {
      productWhere.shopId = options.shopId;
    }

    if (options.category && options.category !== 'all') {
      productWhere.category = {
        OR: [
          { id: options.category },
          { slug: options.category },
          { parentId: options.category },
          { parent: { slug: options.category } },
          { parent: { parentId: options.category } },
        ],
      };
    }

    if (q) {
      const wordGroups = getWordGroupsForQuery(q);
      if (wordGroups.length > 1) {
        productWhere.AND = wordGroups.map((group) => ({
          OR: group.flatMap((term) => buildFieldMatchCondition(term)),
        }));
      } else {
        const searchTerms = getExpandedSearchTerms(q);
        productWhere.OR = searchTerms.flatMap((term) => buildFieldMatchCondition(term));
      }
    }

    // Sorting Order
    const isRelevanceSort = !options.sort || options.sort === 'relevance';
    let orderBy: any = { createdAt: 'desc' };
    if (options.sort === 'price_asc') orderBy = { price: 'asc' };
    if (options.sort === 'price_desc') orderBy = { price: 'desc' };
    if (options.sort === 'rating') orderBy = { rating: 'desc' };

    // 2. Build Shop Search Where Condition
    const shopWhere: any = {
      deletedAt: null,
      status: 'APPROVED',
    };

    if (q) {
      const shopTerms = getExpandedSearchTerms(q);
      shopWhere.OR = shopTerms.flatMap((term) => [
        { name: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { city: { contains: term, mode: 'insensitive' } },
      ]);
    }

    // 3. Build Category Search Where Condition
    const categoryWhere: any = {};
    if (q) {
      const catTerms = getExpandedSearchTerms(q);
      categoryWhere.OR = catTerms.flatMap((term) => [
        { name: { contains: term, mode: 'insensitive' } },
        { slug: { contains: term, mode: 'insensitive' } },
      ]);
    }

    const fetchProductCount = Boolean(q && isRelevanceSort);
    await ensureProductShowcaseSchema().catch(() => {});

    // Fetch all matching parent products (up to 500) so relevance scoring & 3x/variant card expansion
    // work accurately across every product before pagination slicing.
    const dbProductTake = q ? 500 : Math.min(500, Math.max(200, page * limit));

    // Execute Queries
    const [rawProducts, productCount, shops, categories] = await Promise.all([
      type === 'all' || type === 'products'
        ? prisma.product.findMany({
            where: productWhere,
            orderBy,
            skip: 0,
            take: dbProductTake,
            select: {
              id: true,
              name: true,
              slug: true,
              sku: true,
              brand: true,
              fabric: true,
              color: true,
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
                  attributes: true,
                },
                orderBy: { createdAt: 'asc' },
                take: 25,
              },
              shop: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  rating: true,
                  city: true,
                  state: true,
                  gstin: true,
                  sellerProfile: { select: { gstin: true } },
                },
              },
              category: { select: { id: true, name: true, slug: true } },
            },
          })
        : [],

      type === 'all' || type === 'products' ? prisma.product.count({ where: productWhere }) : 0,

      type === 'all' || type === 'shops'
        ? prisma.shop.findMany({
            where: shopWhere,
            take: 6,
            select: {
              id: true,
              name: true,
              slug: true,
              logo: true,
              banner: true,
              rating: true,
              reviewCount: true,
              verificationBadge: true,
              city: true,
              state: true,
              _count: { select: { products: { where: { deletedAt: null, status: 'active' } } } },
            },
          })
        : [],

      type === 'all' || type === 'categories'
        ? prisma.category.findMany({
            where: categoryWhere,
            take: 6,
            select: {
              id: true,
              name: true,
              slug: true,
              _count: { select: { products: { where: { deletedAt: null, status: 'active' } } } },
            },
          })
        : [],
    ]);

    let orderedRawProducts = rawProducts;
    if (fetchProductCount && rawProducts.length > 0) {
      orderedRawProducts = [...rawProducts]
        .filter((p) => {
          const isBagQuery = /\b(bag|bags|handbag|handbags|purse|purses)\b/i.test(q);
          if (
            isBagQuery &&
            /\bbaggy\b/i.test(p.name || '') &&
            !/\b(bag|bags|handbag|purse|tote|sling|clutch|potli|satchel|hobo)\b/i.test(p.name || '')
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => scoreSearchProductRelevance(b, q) - scoreSearchProductRelevance(a, q));
    }

    const sanitizedProducts = orderedRawProducts.map((p: any) => ({
      ...p,
      price: p.price != null ? Number(p.price) : 0,
      compareAtPrice: p.compareAtPrice != null ? Number(p.compareAtPrice) : null,
      stock: p.stock != null ? Number(p.stock) : 0,
      rating: p.rating != null ? Number(p.rating) : 0,
      variantShowcaseMode: p.variantShowcaseMode || 'NONE',
      boostSplitCount: Number(p.boostSplitCount || 1),
      boostConfig: p.boostConfig || null,
      images: (p.images || []).map((img: any) => {
        const opt = optimizeCloudinaryUrl(img.imageUrl, 500) || img.imageUrl;
        return {
          ...img,
          url: opt,
          imageUrl: opt,
        };
      }),
      variants: (p.variants || []).map((v: any) => ({
        ...v,
        price: v.price != null ? Number(v.price) : Number(p.price || 0),
        compareAtPrice: v.compareAtPrice != null ? Number(v.compareAtPrice) : null,
        stock: Number(v.availableStock ?? v.stock ?? 0),
        availableStock: Number(v.availableStock ?? v.stock ?? 0),
        imageUrl: optimizeCloudinaryUrl(v.imageUrl, 500),
      })),
      shop: p.shop
        ? {
            id: String(p.shop.id),
            name: String(p.shop.name || ''),
            slug: String(p.shop.slug || ''),
            rating: p.shop.rating != null ? Number(p.shop.rating) : null,
            city: p.shop.city || null,
            state: p.shop.state || null,
            hasGst: isShopGstRegistered(p.shop),
            deliveryScope: getSellerDeliveryScope(p.shop),
          }
        : null,
    }));

    const expandedProducts = expandProductsForStorefront(sanitizedProducts);
    const expandedTotal = Math.max(productCount, expandedProducts.length);
    const pagedProducts = expandedProducts.slice(skip, skip + limit);

    return {
      query: q,
      products: pagedProducts,
      shops: shops.map((s: any) => ({
        ...s,
        logo: optimizeCloudinaryUrl(s.logo, 200),
      })),
      categories: categories.map((c: any) => ({
        ...c,
        image: optimizeCloudinaryUrl(c.image, 300),
      })),
      pagination: {
        total: expandedTotal,
        baseTotal: productCount,
        page,
        limit,
        pages: Math.max(1, Math.ceil(expandedTotal / limit)),
      },
    };
  }

  /**
   * Fast Autocomplete & Suggestions Generator
   */
  static async getSuggestions(q: string) {
    const keyword = q.trim().toLowerCase();
    if (!keyword || keyword.length < 2) {
      return { products: [], shops: [], categories: [] };
    }

    const searchTerms = getExpandedSearchTerms(keyword);

    const [products, shops, categories] = await Promise.all([
      prisma.product.findMany({
        where: {
          deletedAt: null,
          status: 'active',
          OR: searchTerms.flatMap((term) => [
            { name: { contains: term, mode: 'insensitive' } },
            { category: { name: { contains: term, mode: 'insensitive' } } },
          ]),
          shop: {
            status: 'APPROVED',
            deletedAt: null,
          },
        },
        take: 60,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          brand: true,
          category: { select: { name: true, slug: true } },
          images: {
            select: { imageUrl: true },
            take: 1,
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          },
          shop: { select: { name: true } },
        },
      }),

      prisma.shop.findMany({
        where: {
          deletedAt: null,
          status: 'APPROVED',
          OR: searchTerms.map((term) => ({ name: { contains: term, mode: 'insensitive' } })),
        },
        take: 4,
        select: {
          id: true,
          name: true,
          slug: true,
          logo: true,
          city: true,
        },
      }),

      prisma.category.findMany({
        where: {
          OR: searchTerms.map((term) => ({ name: { contains: term, mode: 'insensitive' } })),
        },
        take: 5,
        select: {
          id: true,
          name: true,
          slug: true,
        },
      }),
    ]);

    const sortedProducts = [...products]
      .filter((p) => scoreSearchProductRelevance(p, keyword) >= 20)
      .sort(
        (a, b) => scoreSearchProductRelevance(b, keyword) - scoreSearchProductRelevance(a, keyword),
      )
      .slice(0, 6);

    return {
      products: sortedProducts.map((p: any) => ({
        ...p,
        images: (p.images || []).map((img: any) => ({
          ...img,
          imageUrl: optimizeCloudinaryUrl(img.imageUrl, 150) || img.imageUrl,
        })),
      })),
      shops: shops.map((s: any) => ({
        ...s,
        logo: optimizeCloudinaryUrl(s.logo, 150),
      })),
      categories,
    };
  }

  /**
   * Meilisearch Driver Placeholder
   */
  private static async searchWithMeilisearch(options: MarketplaceSearchOptions) {
    // Fallback to Postgres until Meilisearch URL env is configured
    return this.searchWithPostgres(options);
  }
}
