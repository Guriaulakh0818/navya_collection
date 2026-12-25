export interface InterestKeywordEntry {
  term: string;
  count: number;
  updatedAt: string;
}

export interface InterestCategoryEntry {
  slug: string;
  name: string;
  count: number;
  updatedAt: string;
}

export interface InterestProductEntry {
  productId: string;
  name: string;
  categorySlug?: string;
  viewedAt: string;
}

export interface UserBrowseInterests {
  visitorId: string;
  keywords: InterestKeywordEntry[];
  categories: InterestCategoryEntry[];
  recentProducts: InterestProductEntry[];
}

const SYNONYM_GROUPS: string[][] = [
  ['purse', 'handbag', 'handbags', 'tote', 'sling', 'clutch', 'potli', 'wallet', 'bag', 'bags'],
  [
    'shoe',
    'shoes',
    'footwear',
    'sneaker',
    'sneakers',
    'loafer',
    'loafers',
    'boot',
    'boots',
    'heel',
    'heels',
    'sandal',
    'sandals',
    'jutti',
    'mojari',
    'flats',
  ],
  ['kurti', 'kurtis', 'kurta', 'kurtas', 'anarkali', 'sharara', 'salwar', 'suit', 'ethnic'],
  ['saree', 'sarees', 'sari', 'saris', 'blouse'],
  ['lehenga', 'lehengas', 'lehnga', 'choli', 'ghagra', 'bridal'],
  ['shirt', 'shirts', 'tshirt', 't-shirt', 'tshirts', 't-shirts', 'polo', 'top', 'tops'],
  ['jeans', 'denim', 'trouser', 'trousers', 'pant', 'pants', 'cargo', 'chino', 'chinos', 'palazzo'],
  ['jacket', 'jackets', 'hoodie', 'hoodies', 'sweatshirt', 'sweater', 'cardigan', 'blazer'],
  ['watch', 'watches', 'smartwatch'],
  [
    'jewellery',
    'jewelry',
    'necklace',
    'earring',
    'earrings',
    'jhumka',
    'bangle',
    'bangles',
    'bracelet',
  ],
  ['kids', 'baby', 'boys', 'girls', 'frock', 'romper', 'onesie'],
];

const IGNORE_TOKENS = new Set([
  'for',
  'with',
  'and',
  'the',
  'new',
  'latest',
  'trending',
  'women',
  'womens',
  'men',
  'mens',
  'girls',
  'boys',
  'all',
  'wear',
  'style',
  'fashion',
  'best',
  'shop',
  'store',
]);

/**
 * Expands a search/browse keyword into domain fashion synonyms so searching "purse"
 * boosts handbags, clutches, totes, sling bags, etc.
 */
export function expandInterestTokens(rawTerm: string): string[] {
  const words = String(rawTerm || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !IGNORE_TOKENS.has(w));

  const expanded = new Set<string>(words);
  for (const word of words) {
    for (const group of SYNONYM_GROUPS) {
      if (group.includes(word) || group.some((g) => word.includes(g) || g.includes(word))) {
        group.forEach((g) => expanded.add(g));
      }
    }
  }
  return Array.from(expanded);
}

/**
 * Scores a product against the user's browse/search history. Higher = stronger relevance.
 */
export function scoreProductForInterests(
  product: any,
  interests?: Partial<UserBrowseInterests> | null,
): number {
  if (!product || !interests) return 0;

  const keywords = Array.isArray(interests.keywords) ? interests.keywords : [];
  const categories = Array.isArray(interests.categories) ? interests.categories : [];
  const recentProducts = Array.isArray(interests.recentProducts) ? interests.recentProducts : [];

  if (keywords.length === 0 && categories.length === 0 && recentProducts.length === 0) {
    return 0;
  }

  const nameLower = String(product.name || '').toLowerCase();
  const catSlugLower = String(product.category?.slug || '').toLowerCase();
  const catNameLower = String(product.category?.name || '').toLowerCase();
  const haystack = `${nameLower} ${catNameLower} ${catSlugLower} ${String(product.brand || '').toLowerCase()}`;

  let score = 0;

  // 1. Keyword match with recency weight (latest searches count strongest)
  keywords.slice(0, 8).forEach((kw, idx) => {
    const recencyFactor = Math.max(0.4, 1 - idx * 0.1);
    const weight = Math.min(5, Number(kw.count || 1)) * 12 * recencyFactor;
    const rawTerm = String(kw.term || '')
      .toLowerCase()
      .trim();
    if (rawTerm && haystack.includes(rawTerm)) {
      score += weight * 1.6;
    } else {
      const tokens = expandInterestTokens(rawTerm);
      let tokenHits = 0;
      for (const tok of tokens) {
        if (haystack.includes(tok)) tokenHits += 1;
      }
      if (tokenHits > 0) {
        score += weight * Math.min(1.4, 0.8 + tokenHits * 0.2);
      }
    }
  });

  // 2. Category match
  categories.slice(0, 6).forEach((cat, idx) => {
    const recencyFactor = Math.max(0.4, 1 - idx * 0.12);
    const slug = String(cat.slug || '').toLowerCase();
    const catName = String(cat.name || '').toLowerCase();
    if (slug && catSlugLower && (catSlugLower === slug || catSlugLower.includes(slug))) {
      score += 22 * recencyFactor;
    } else if (catName && haystack.includes(catName)) {
      score += 14 * recencyFactor;
    }
  });

  // 3. Viewed product similarity (small nudge to same category, tiny nudge to exact viewed item)
  for (const vp of recentProducts.slice(0, 6)) {
    if (vp.productId === product.id) {
      score += 5;
    } else if (vp.categorySlug && catSlugLower === vp.categorySlug.toLowerCase()) {
      score += 8;
    }
  }

  return Math.round(score);
}

/**
 * Computes the user's top human-friendly interest label (e.g. "Purse", "Handbags", "Shoes")
 * and promotes matching products to the top of catalog feeds while preserving order of others.
 */
export function rankProductsByInterests<T extends Record<string, any>>(
  products: T[],
  interests?: Partial<UserBrowseInterests> | null,
): {
  rerankedProducts: T[];
  personalizedMatches: T[];
  primaryTopicLabel: string | null;
} {
  if (!Array.isArray(products) || products.length === 0 || !interests) {
    return {
      rerankedProducts: Array.isArray(products) ? products : [],
      personalizedMatches: [],
      primaryTopicLabel: null,
    };
  }

  const topKeyword = interests.keywords?.[0]?.term?.trim();
  const topCatName = interests.categories?.[0]?.name?.trim();
  const primaryTopicLabel = topKeyword
    ? topKeyword.replace(/\b\w/g, (c) => c.toUpperCase())
    : topCatName || null;

  const scored = products.map((product, index) => ({
    product,
    index,
    score: scoreProductForInterests(product, interests),
  }));

  const matches = scored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  if (matches.length === 0) {
    return {
      rerankedProducts: products,
      personalizedMatches: [],
      primaryTopicLabel,
    };
  }

  const matchSet = new Set(matches.map((m) => m.index));
  const rest = scored.filter((entry) => !matchSet.has(entry.index)).map((e) => e.product);

  // Deduplicate personalizedMatches by backend product id for the dedicated carousel row
  const seenIds = new Set<string>();
  const uniqueMatches: T[] = [];
  for (const m of matches) {
    const pid = String(m.product.id || '');
    if (!pid || seenIds.has(pid)) continue;
    seenIds.add(pid);
    uniqueMatches.push(m.product);
  }

  return {
    rerankedProducts: [...matches.map((m) => m.product), ...rest],
    personalizedMatches: uniqueMatches,
    primaryTopicLabel,
  };
}
