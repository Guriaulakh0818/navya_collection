import { cache } from 'react';
import { unstable_cache } from 'next/cache';

import { ensureProductShowcaseSchema } from '@/backend/lib/product-showcase-schema-guard';
import { findCategoryBySlug } from '@/features/categories/constants/category.constants';
import { diversifyProductOrder } from '@/shared/utils/product-diversifier';
import { expandProductsForStorefront } from '@/shared/utils/product-showcase';

function optimizeCloudinaryUrl(url?: string | null, width: number = 500): string {
  if (!url) return '';
  if (
    url.includes('res.cloudinary.com/') &&
    url.includes('/image/upload/') &&
    !url.includes('/image/upload/f_auto')
  ) {
    return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width},c_limit/`);
  }
  return url;
}

const getCachedAllCategoryNodes = unstable_cache(
  async () => {
    const { prisma } = await import('@/lib/prisma');
    return prisma.category.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        parentId: true,
        status: true,
        description: true,
        image: true,
        metaTitle: true,
        metaDescription: true,
        metaKeywords: true,
        canonicalUrl: true,
      },
    });
  },
  ['all-category-nodes-v1'],
  { revalidate: 7200, tags: ['categories'] },
);

async function getDescendantCategoryIds(
  _prisma: any,
  rootCategoryIdOrSlug: string,
): Promise<string[]> {
  const matchingIds = new Set<string>([rootCategoryIdOrSlug]);

  try {
    const allNodes = await getCachedAllCategoryNodes();
    const rootNode = allNodes.find(
      (c) => c.id === rootCategoryIdOrSlug || c.slug === rootCategoryIdOrSlug,
    );
    const rootId = rootNode?.id || rootCategoryIdOrSlug;
    matchingIds.add(rootId);

    const childrenByParent = new Map<string, string[]>();
    for (const node of allNodes) {
      if (node.parentId) {
        const list = childrenByParent.get(node.parentId) || [];
        list.push(node.id);
        childrenByParent.set(node.parentId, list);
      }
    }

    const queue = [rootId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      const kids = childrenByParent.get(current) || [];
      for (const kid of kids) {
        if (!matchingIds.has(kid)) {
          matchingIds.add(kid);
          queue.push(kid);
        }
      }
    }
  } catch {
    // Fallback to original identifier
  }

  return Array.from(matchingIds);
}

async function buildCategoryConditions(
  prisma: any,
  cleanSlug: string,
  category: any,
): Promise<{ orConditions: any[]; andConditions: any[] }> {
  const isMen =
    cleanSlug === 'men' ||
    cleanSlug.startsWith('men-') ||
    cleanSlug === 'all-men-clothing' ||
    cleanSlug === 'men-clothing' ||
    category?.id === 'group_men' ||
    category?.parentId === 'group_men';

  const isWomen =
    cleanSlug === 'women' ||
    cleanSlug.startsWith('women-') ||
    cleanSlug === 'all-women-clothing' ||
    cleanSlug === 'women-clothing' ||
    category?.id === 'group_women' ||
    category?.parentId === 'group_women';

  const isKids =
    cleanSlug === 'kids' ||
    cleanSlug.startsWith('kids-') ||
    cleanSlug.startsWith('baby-') ||
    cleanSlug.startsWith('boys-') ||
    cleanSlug.startsWith('girls-') ||
    cleanSlug.startsWith('teen') ||
    cleanSlug === 'all-kids-fashion' ||
    category?.id === 'group_kids' ||
    category?.parentId === 'group_kids';

  const matchingIds = new Set<string>();
  if (category?.id) {
    const descendants = await getDescendantCategoryIds(prisma, category.id);
    descendants.forEach((id) => matchingIds.add(id));
  }

  // Cross-category intelligent mappings for seamless catalog browsing
  if (cleanSlug === 'all-kids-fashion' || cleanSlug === 'kids') {
    const kidsDescendants = await getDescendantCategoryIds(prisma, 'kids');
    kidsDescendants.forEach((id) => matchingIds.add(id));
    const kidsDescendantsStatic = await getDescendantCategoryIds(prisma, 'group_kids');
    kidsDescendantsStatic.forEach((id) => matchingIds.add(id));
  }
  if (cleanSlug === 'baby-fashion' || cleanSlug === 'baby-clothing' || cleanSlug === 'baby-wear') {
    matchingIds.add('cat_kids_baby');
    matchingIds.add('cat_baby_newborn');
    matchingIds.add('cat_baby_boys');
    matchingIds.add('cat_baby_girls');
    matchingIds.add('cat_baby_sets');
    matchingIds.add('cat_baby_rompers');
    const babyDescendants = await getDescendantCategoryIds(prisma, 'baby-fashion');
    babyDescendants.forEach((id) => matchingIds.add(id));
  }
  if (cleanSlug === 'boys-fashion' || cleanSlug === 'boys-clothing') {
    matchingIds.add('cat_kids_boys');
    matchingIds.add('cat_boys_tshirts');
    matchingIds.add('cat_boys_polos');
    matchingIds.add('cat_boys_shirts');
    matchingIds.add('cat_boys_jeans');
    matchingIds.add('cat_boys_trousers');
    matchingIds.add('cat_boys_shorts');
    matchingIds.add('cat_boys_ethnic');
    matchingIds.add('cat_boys_jackets');
    matchingIds.add('cat_baby_boys');
    const boysDescendants = await getDescendantCategoryIds(prisma, 'boys-fashion');
    boysDescendants.forEach((id) => matchingIds.add(id));
  }
  if (cleanSlug === 'girls-fashion' || cleanSlug === 'girls-clothing') {
    matchingIds.add('cat_kids_girls');
    matchingIds.add('cat_girls_tops_tees');
    matchingIds.add('cat_girls_dresses');
    matchingIds.add('cat_girls_jumpsuits');
    matchingIds.add('cat_girls_skirts');
    matchingIds.add('cat_girls_jeans_trousers');
    matchingIds.add('cat_girls_ethnic');
    matchingIds.add('cat_girls_jackets');
    matchingIds.add('cat_baby_girls');
    const girlsDescendants = await getDescendantCategoryIds(prisma, 'girls-fashion');
    girlsDescendants.forEach((id) => matchingIds.add(id));
  }
  if (cleanSlug === 'teens-fashion' || cleanSlug === 'teen-trends') {
    matchingIds.add('cat_kids_teens');
    matchingIds.add('cat_teens_boys');
    matchingIds.add('cat_teens_girls');
    const teensDescendants = await getDescendantCategoryIds(prisma, 'teens-fashion');
    teensDescendants.forEach((id) => matchingIds.add(id));
  }
  if (cleanSlug === 'kids-ethnic-wear' || cleanSlug === 'kids-ethnic-girls') {
    matchingIds.add('cat_boys_ethnic');
    matchingIds.add('cat_girls_ethnic');
    matchingIds.add('cat_kids_ethnic_wear');
    matchingIds.add('cat_kids_ethnic_girls');
  }
  if (cleanSlug === 'men-formal-shirts') {
    matchingIds.add('cat_men_formal_shirts');
    matchingIds.add('cat_men_shirts');
  }
  if (cleanSlug === 'men-kurtas' || cleanSlug === 'men-kurta-sets') {
    matchingIds.add('cat_men_kurtas');
    matchingIds.add('cat_men_kurta_sets');
  }
  if (cleanSlug === 'women-shirts') {
    matchingIds.add('cat_women_shirts');
    matchingIds.add('cat_women_tops_tees');
  }
  if (cleanSlug === 'men-casual-shoes') {
    matchingIds.add('cat_fw_men_casual');
    matchingIds.add('cat_fw_men_sneakers');
  }
  if (cleanSlug === 'kids-essentials') {
    matchingIds.add('cat_kids_essentials');
    matchingIds.add('cat_kids_innerwear');
    matchingIds.add('cat_kids_sleepwear');
    matchingIds.add('cat_kids_socks');
  }
  if (cleanSlug === 'all-men-clothing' || cleanSlug === 'men-clothing' || cleanSlug === 'men') {
    const menDescendants = await getDescendantCategoryIds(prisma, 'men');
    menDescendants.forEach((id) => matchingIds.add(id));
    const menDescendantsStatic = await getDescendantCategoryIds(prisma, 'group_men');
    menDescendantsStatic.forEach((id) => matchingIds.add(id));
  }
  if (
    cleanSlug === 'all-women-clothing' ||
    cleanSlug === 'women-clothing' ||
    cleanSlug === 'women'
  ) {
    const womenDescendants = await getDescendantCategoryIds(prisma, 'women');
    womenDescendants.forEach((id) => matchingIds.add(id));
    const womenDescendantsStatic = await getDescendantCategoryIds(prisma, 'group_women');
    womenDescendantsStatic.forEach((id) => matchingIds.add(id));
  }
  if (cleanSlug === 'women-kurtas' || cleanSlug === 'kurtis' || cleanSlug === 'kurtis-tunics') {
    matchingIds.add('cat_women_kurtas');
    matchingIds.add('cat_women_kurta_sets');
  }
  if (cleanSlug === 'women-bags' || cleanSlug === 'handbags') {
    matchingIds.add('cat_women_bags');
    matchingIds.add('cat_women_handbags');
    matchingIds.add('cat_women_clutches');
    matchingIds.add('cat_women_sling_bags');
    matchingIds.add('cat_women_shoulder_bags');
    matchingIds.add('cat_women_tote_bags');
  }

  // Footwear Group Resolution (Men's & Women's Footwear)
  const isFootwearHub =
    cleanSlug === 'footwear' ||
    cleanSlug === 'all-footwear' ||
    cleanSlug === 'footwear-new-arrivals' ||
    cleanSlug === 'footwear-under-999' ||
    cleanSlug === 'footwear-wedding' ||
    category?.id === 'group_footwear';

  if (isFootwearHub) {
    const fwIds = [
      'group_footwear',
      'cat_fw_men_casual',
      'cat_fw_men_sports',
      'cat_fw_men_formal',
      'cat_fw_men_loafers',
      'cat_fw_men_ethnic',
      'cat_fw_men_sandals',
      'cat_fw_men_slippers',
      'cat_fw_men_boots',
      'cat_fw_women_flats',
      'cat_fw_women_heels',
      'cat_fw_women_juttis',
      'cat_fw_women_sneakers',
      'cat_fw_women_sports',
      'cat_fw_women_sandals',
      'cat_fw_women_slippers',
      'cat_fw_women_boots',
      'cat_fw_new_arrivals',
      'cat_fw_under_999',
      'cat_fw_wedding',
      'cat_fw_all',
    ];
    fwIds.forEach((id) => matchingIds.add(id));
    const fwDesc = await getDescendantCategoryIds(prisma, 'footwear');
    fwDesc.forEach((id) => matchingIds.add(id));
    const fwDescStatic = await getDescendantCategoryIds(prisma, 'group_footwear');
    fwDescStatic.forEach((id) => matchingIds.add(id));
  }

  // Accessories Group Resolution (Women's & Men's Accessories)
  const isAccessoriesHub =
    cleanSlug === 'accessories' ||
    cleanSlug === 'all-accessories' ||
    cleanSlug === 'accessories-gift-sets' ||
    cleanSlug === 'accessories-under-499' ||
    category?.id === 'group_accessories';

  if (isAccessoriesHub) {
    const accIds = [
      'group_accessories',
      'cat_women_acc_new_arrivals',
      'cat_women_bags',
      'cat_women_handbags',
      'cat_women_sling_bags',
      'cat_women_shoulder_bags',
      'cat_women_tote_bags',
      'cat_women_clutches',
      'cat_women_jewellery',
      'cat_women_watches',
      'cat_women_sunglasses',
      'cat_women_scarves_stoles',
      'cat_women_wallets',
      'cat_women_hair_acc',
      'cat_women_belts',
      'cat_women_all_accessories',
      'cat_men_acc_new_arrivals',
      'cat_men_wallets',
      'cat_men_belts',
      'cat_men_watches',
      'cat_men_bags_backpacks',
      'cat_men_travel_bags',
      'cat_men_sunglasses',
      'cat_men_caps_hats',
      'cat_men_ties',
      'cat_men_jewellery',
      'cat_men_groom_acc',
      'cat_men_fashion_acc',
      'cat_men_all_accessories',
      'cat_acc_gift_sets',
      'cat_acc_under_499',
      'cat_acc_all',
    ];
    accIds.forEach((id) => matchingIds.add(id));
    const accDesc = await getDescendantCategoryIds(prisma, 'accessories');
    accDesc.forEach((id) => matchingIds.add(id));
    const accDescStatic = await getDescendantCategoryIds(prisma, 'group_accessories');
    accDescStatic.forEach((id) => matchingIds.add(id));
  }

  const orConditions: any[] = [];
  const andConditions: any[] = [];

  if (matchingIds.size > 0) {
    orConditions.push({ categoryId: { in: Array.from(matchingIds) } });
  }

  // Include direct slug & category relations as fallback
  if (category?.slug) {
    orConditions.push({ category: { slug: category.slug } });
  }
  if (cleanSlug && cleanSlug !== category?.slug) {
    orConditions.push({ category: { slug: cleanSlug } });
  }

  // Cross-category and department fallback in orConditions
  if (cleanSlug === 'all-kids-fashion' || cleanSlug === 'kids') {
    orConditions.push({ gender: { equals: 'kids', mode: 'insensitive' as const } });
    orConditions.push({ category: { slug: { startsWith: 'baby-' } } });
    orConditions.push({ category: { slug: { startsWith: 'boys-' } } });
    orConditions.push({ category: { slug: { startsWith: 'girls-' } } });
    orConditions.push({ category: { slug: { startsWith: 'kids-' } } });
  } else if (
    cleanSlug === 'all-men-clothing' ||
    cleanSlug === 'men-clothing' ||
    cleanSlug === 'men'
  ) {
    orConditions.push({ gender: { equals: 'men', mode: 'insensitive' as const } });
    orConditions.push({ category: { slug: { startsWith: 'men-' } } });
    orConditions.push({ category: { parentId: 'group_men' } });
    orConditions.push({ category: { parent: { parentId: 'group_men' } } });
    orConditions.push({ category: { parent: { slug: 'men' } } });
  } else if (
    cleanSlug === 'all-women-clothing' ||
    cleanSlug === 'women-clothing' ||
    cleanSlug === 'women'
  ) {
    orConditions.push({ gender: { equals: 'women', mode: 'insensitive' as const } });
    orConditions.push({ category: { slug: { startsWith: 'women-' } } });
    orConditions.push({ category: { parentId: 'group_women' } });
    orConditions.push({ category: { parent: { parentId: 'group_women' } } });
    orConditions.push({ category: { parent: { slug: 'women' } } });
  } else if (isFootwearHub) {
    const fwSlugs = [
      'men-casual-shoes',
      'men-sports-shoes',
      'men-formal-shoes',
      'men-loafers',
      'men-ethnic-footwear',
      'men-sandals',
      'men-flip-flops',
      'men-boots',
      'women-flats',
      'women-heels',
      'women-juttis-mojaris',
      'women-sneakers',
      'women-sports-shoes',
      'women-sandals',
      'women-flip-flops',
      'women-boots',
      'footwear',
    ];
    orConditions.push({ category: { slug: { in: fwSlugs } } });
    orConditions.push({ category: { parentId: 'group_footwear' } });
    orConditions.push({ category: { parent: { slug: 'footwear' } } });
    for (const kw of [
      'shoe',
      'sneaker',
      'heel',
      'jutti',
      'mojari',
      'loafer',
      'sandal',
      'slipper',
      'boot',
      'flat',
    ]) {
      orConditions.push({ name: { contains: kw, mode: 'insensitive' as const } });
    }
    if (cleanSlug === 'footwear-under-999') {
      andConditions.push({ price: { lte: 999 } });
    }
  } else if (isAccessoriesHub) {
    const accSlugs = [
      'women-bags',
      'women-handbags',
      'women-sling-bags',
      'women-shoulder-bags',
      'women-tote-bags',
      'women-clutches',
      'women-jewellery',
      'women-watches',
      'women-sunglasses',
      'women-scarves-stoles',
      'women-wallets',
      'women-hair-accessories',
      'women-belts',
      'men-wallets',
      'men-belts',
      'men-watches',
      'men-bags-backpacks',
      'men-travel-bags',
      'men-sunglasses',
      'men-caps-hats',
      'men-ties',
      'men-jewellery',
      'men-groom-accessories',
      'men-fashion-accessories',
      'accessories',
    ];
    orConditions.push({ category: { slug: { in: accSlugs } } });
    orConditions.push({ category: { parentId: 'group_accessories' } });
    orConditions.push({ category: { parent: { slug: 'accessories' } } });
    for (const kw of [
      'watch',
      'wallet',
      'belt',
      'sunglass',
      'handbag',
      'purse',
      'clutch',
      'potli',
      'sling bag',
      'tote',
      'duffel',
      'duffle',
      'tuffle',
      'jewellery',
      'earring',
      'jhumka',
      'necklace',
      'bangle',
      'scarf',
      'stole',
      'backpack',
    ]) {
      orConditions.push({ name: { contains: kw, mode: 'insensitive' as const } });
    }
    if (cleanSlug === 'accessories-under-499') {
      andConditions.push({ price: { lte: 499 } });
    }
  } else if (cleanSlug === 'baby-fashion') {
    orConditions.push({ category: { slug: { startsWith: 'baby-' } } });
    orConditions.push({ categoryId: 'cat_baby_boys' });
    orConditions.push({ categoryId: 'cat_baby_girls' });
    orConditions.push({ categoryId: 'cat_baby_newborn' });
    orConditions.push({ categoryId: 'cat_baby_sets' });
    orConditions.push({ categoryId: 'cat_baby_rompers' });
  } else if (cleanSlug === 'boys-fashion') {
    orConditions.push({ category: { slug: { startsWith: 'boys-' } } });
    orConditions.push({ category: { slug: 'baby-boys' } });
    orConditions.push({ categoryId: 'cat_baby_boys' });
  } else if (cleanSlug === 'girls-fashion') {
    orConditions.push({ category: { slug: { startsWith: 'girls-' } } });
    orConditions.push({ category: { slug: 'baby-girls' } });
    orConditions.push({ categoryId: 'cat_baby_girls' });
  }

  // Dynamic Price Deals & Curations Matching (Only for curated hubs)
  if (cleanSlug.includes('budget-finds') || cleanSlug.includes('under-999')) {
    orConditions.push({ price: { lte: 999 } });
  } else if (cleanSlug.includes('under-499')) {
    orConditions.push({ price: { lte: 499 } });
  }
  if (cleanSlug.includes('50-off') || cleanSlug.includes('50-percent-off')) {
    orConditions.push({ compareAtPrice: { gt: 0 } });
  }

  // Curations & Special Spotlight Pages
  const isFestivals =
    cleanSlug.includes('festivals-of-india') ||
    cleanSlug.includes('festive') ||
    cleanSlug.includes('wedding');

  const isTrendyStreet =
    cleanSlug.includes('trendy-street') ||
    cleanSlug.includes('gen-z-fashion') ||
    cleanSlug.includes('streetwear');

  const isKoreanStore =
    cleanSlug.includes('korean-store') ||
    cleanSlug.includes('aesthetic') ||
    cleanSlug.includes('minimal');

  const isSportsStore =
    cleanSlug.includes('sports-store') ||
    cleanSlug.includes('activewear') ||
    cleanSlug.includes('athleisure');

  const isGeneralSpotlight =
    cleanSlug.includes('trending') ||
    cleanSlug.includes('best-sellers') ||
    cleanSlug.includes('top-rated') ||
    cleanSlug.includes('featured') ||
    cleanSlug.includes('spotlight') ||
    cleanSlug.includes('new-season') ||
    cleanSlug.includes('new-arrivals') ||
    cleanSlug.includes('new-on-navya') ||
    cleanSlug.includes('new-on-jiivaa') ||
    cleanSlug.includes('shop-your-vibe') ||
    cleanSlug.includes('new-listings') ||
    cleanSlug === 'new';

  if (isFestivals) {
    orConditions.push(
      { metaKeywords: { contains: 'spot_festivals_india', mode: 'insensitive' as const } },
      { name: { contains: 'saree', mode: 'insensitive' as const } },
      { name: { contains: 'lehenga', mode: 'insensitive' as const } },
      { name: { contains: 'kurta', mode: 'insensitive' as const } },
      { name: { contains: 'kurti', mode: 'insensitive' as const } },
      { name: { contains: 'suit', mode: 'insensitive' as const } },
      { name: { contains: 'sherwani', mode: 'insensitive' as const } },
      { name: { contains: 'jewellery', mode: 'insensitive' as const } },
      { name: { contains: 'kundan', mode: 'insensitive' as const } },
    );
  } else if (isTrendyStreet) {
    orConditions.push(
      { metaKeywords: { contains: 'spot_trendy_street', mode: 'insensitive' as const } },
      { metaKeywords: { contains: 'spot_genz_fashion', mode: 'insensitive' as const } },
      { name: { contains: 't-shirt', mode: 'insensitive' as const } },
      { name: { contains: 'tshirt', mode: 'insensitive' as const } },
      { name: { contains: 'cargo', mode: 'insensitive' as const } },
      { name: { contains: 'graphic', mode: 'insensitive' as const } },
      { name: { contains: 'oversized', mode: 'insensitive' as const } },
      { name: { contains: 'hoodie', mode: 'insensitive' as const } },
      { name: { contains: 'denim', mode: 'insensitive' as const } },
      { name: { contains: 'jeans', mode: 'insensitive' as const } },
    );
  } else if (isKoreanStore) {
    orConditions.push(
      { metaKeywords: { contains: 'spot_korean_store', mode: 'insensitive' as const } },
      { name: { contains: 'shirt', mode: 'insensitive' as const } },
      { name: { contains: 'coord', mode: 'insensitive' as const } },
      { name: { contains: 'dress', mode: 'insensitive' as const } },
      { name: { contains: 'top', mode: 'insensitive' as const } },
      { name: { contains: 'oversized', mode: 'insensitive' as const } },
    );
  } else if (isSportsStore) {
    orConditions.push(
      { metaKeywords: { contains: 'spot_sports_store', mode: 'insensitive' as const } },
      { name: { contains: 'polo', mode: 'insensitive' as const } },
      { name: { contains: 'track', mode: 'insensitive' as const } },
      { name: { contains: 'jogger', mode: 'insensitive' as const } },
      { name: { contains: 'hoodie', mode: 'insensitive' as const } },
      { name: { contains: 't-shirt', mode: 'insensitive' as const } },
    );
  } else if (isGeneralSpotlight && !isMen && !isWomen && !isKids) {
    orConditions.push({ isNewArrival: true });
    orConditions.push({ isFeatured: true });
    orConditions.push({ status: 'active' });
  }

  // Strict Department Isolation Constraints
  if (isMen) {
    andConditions.push({
      category: {
        NOT: {
          OR: [
            { parentId: 'group_women' },
            { parent: { slug: 'women' } },
            { parent: { parentId: 'group_women' } },
            { slug: { startsWith: 'women-' } },
            { parentId: 'group_kids' },
            { parent: { slug: 'kids' } },
            { parent: { parentId: 'group_kids' } },
            { slug: { startsWith: 'kids-' } },
            { slug: { startsWith: 'boys-' } },
            { slug: { startsWith: 'girls-' } },
            { slug: { startsWith: 'baby-' } },
          ],
        },
      },
    });
    // Never allow women or kids products in Men department
    andConditions.push({
      NOT: {
        OR: [
          { gender: { equals: 'women', mode: 'insensitive' as const } },
          { gender: { equals: 'kids', mode: 'insensitive' as const } },
          { name: { startsWith: 'Women', mode: 'insensitive' as const } },
          { name: { startsWith: 'Baby', mode: 'insensitive' as const } },
          { name: { startsWith: 'Girls', mode: 'insensitive' as const } },
        ],
      },
    });
    andConditions.push({
      OR: [
        { gender: { equals: 'men', mode: 'insensitive' as const } },
        { gender: { equals: 'unisex', mode: 'insensitive' as const } },
        { name: { contains: 'Men', mode: 'insensitive' as const } },
        { category: { slug: { startsWith: 'men-' } } },
        { category: { parentId: 'group_men' } },
        { category: { parent: { parentId: 'group_men' } } },
      ],
    });
  } else if (isWomen) {
    andConditions.push({
      category: {
        NOT: {
          OR: [
            { parentId: 'group_men' },
            { parent: { slug: 'men' } },
            { parent: { parentId: 'group_men' } },
            { slug: { startsWith: 'men-' } },
            { parentId: 'group_kids' },
            { parent: { slug: 'kids' } },
            { parent: { parentId: 'group_kids' } },
            { slug: { startsWith: 'kids-' } },
            { slug: { startsWith: 'boys-' } },
            { slug: { startsWith: 'girls-' } },
            { slug: { startsWith: 'baby-' } },
          ],
        },
      },
    });
    // Never allow men or kids products in Women department
    andConditions.push({
      NOT: {
        OR: [
          { gender: { equals: 'men', mode: 'insensitive' as const } },
          { gender: { equals: 'kids', mode: 'insensitive' as const } },
          { name: { startsWith: 'Men’s', mode: 'insensitive' as const } },
          { name: { startsWith: "Men's", mode: 'insensitive' as const } },
          { name: { startsWith: 'Baby', mode: 'insensitive' as const } },
          { name: { startsWith: 'Boys', mode: 'insensitive' as const } },
        ],
      },
    });
    andConditions.push({
      OR: [
        { gender: { equals: 'women', mode: 'insensitive' as const } },
        { gender: { equals: 'unisex', mode: 'insensitive' as const } },
        { name: { contains: 'Women', mode: 'insensitive' as const } },
        { name: { contains: 'Saree', mode: 'insensitive' as const } },
        { name: { contains: 'Lehenga', mode: 'insensitive' as const } },
        { name: { contains: 'Kurti', mode: 'insensitive' as const } },
        { category: { slug: { startsWith: 'women-' } } },
        { category: { parentId: 'group_women' } },
        { category: { parent: { parentId: 'group_women' } } },
      ],
    });
  } else if (isKids) {
    andConditions.push({
      category: {
        NOT: {
          OR: [
            { parentId: 'group_men' },
            { parent: { slug: 'men' } },
            { parent: { parentId: 'group_men' } },
            { slug: { startsWith: 'men-' } },
            { parentId: 'group_women' },
            { parent: { slug: 'women' } },
            { parent: { parentId: 'group_women' } },
            { slug: { startsWith: 'women-' } },
          ],
        },
      },
    });
    // Never allow adult men or women products in Kids department
    andConditions.push({
      NOT: {
        OR: [
          { gender: { equals: 'men', mode: 'insensitive' as const } },
          { gender: { equals: 'women', mode: 'insensitive' as const } },
          { name: { startsWith: 'Men’s', mode: 'insensitive' as const } },
          { name: { startsWith: "Men's", mode: 'insensitive' as const } },
          { name: { startsWith: 'Women’s', mode: 'insensitive' as const } },
          { name: { startsWith: "Women's", mode: 'insensitive' as const } },
        ],
      },
    });
    andConditions.push({
      OR: [
        { gender: { equals: 'kids', mode: 'insensitive' as const } },
        { gender: { equals: 'unisex', mode: 'insensitive' as const } },
        { name: { contains: 'Baby', mode: 'insensitive' as const } },
        { name: { contains: 'Boy', mode: 'insensitive' as const } },
        { name: { contains: 'Girl', mode: 'insensitive' as const } },
        { name: { contains: 'Kid', mode: 'insensitive' as const } },
        { category: { slug: { startsWith: 'kids-' } } },
        { category: { slug: { startsWith: 'baby-' } } },
        { category: { slug: { startsWith: 'boys-' } } },
        { category: { slug: { startsWith: 'girls-' } } },
        { category: { parentId: 'group_kids' } },
        { category: { parent: { parentId: 'group_kids' } } },
      ],
    });
  }

  return { orConditions, andConditions };
}

const getCachedCategoryPageData = unstable_cache(
  async (cleanSlug: string) => {
    const { prisma } = await import('@/lib/prisma');
    const allNodes = await getCachedAllCategoryNodes();

    const foundNode = allNodes.find((c) => c.slug === cleanSlug || c.id === cleanSlug) || null;
    const dbCategory = foundNode
      ? {
          ...foundNode,
          parent: foundNode.parentId
            ? (() => {
                const p = allNodes.find((n) => n.id === foundNode.parentId);
                return p ? { id: p.id, name: p.name, slug: p.slug } : null;
              })()
            : null,
          children: allNodes
            .filter((n) => n.parentId === foundNode.id && n.status === 'active')
            .map((n) => ({ id: n.id, name: n.name, slug: n.slug })),
        }
      : null;

    if (dbCategory && dbCategory.status === 'inactive') {
      return { dbCategory, category: null, products: [] as any[] };
    }

    const constCategory = findCategoryBySlug(cleanSlug);
    const category = dbCategory
      ? {
          id: dbCategory.id,
          name: dbCategory.name,
          slug: dbCategory.slug,
          description: dbCategory.description || constCategory?.description || '',
          image: dbCategory.image || constCategory?.image || '',
          banner: dbCategory.image || constCategory?.banner || constCategory?.image || '',
          productCount: 0,
          accent: constCategory?.accent || 'from-navy to-[#234b8f]',
          parentId: dbCategory.parentId || constCategory?.parentId,
          parentName: dbCategory.parent?.name || constCategory?.parentName,
          parentSlug: dbCategory.parent?.slug || constCategory?.parentSlug,
          subCategories:
            dbCategory.children?.length > 0
              ? dbCategory.children
              : constCategory?.subCategories || [],
        }
      : constCategory;

    if (!category) {
      return { dbCategory, category: null, products: [] as any[] };
    }

    const { orConditions, andConditions } = await buildCategoryConditions(
      prisma,
      cleanSlug,
      category,
    );

    const categoryLower = category.name.toLowerCase();
    const isTShirt =
      cleanSlug.includes('t-shirt') ||
      cleanSlug.includes('tshirt') ||
      categoryLower.includes('t-shirt') ||
      categoryLower.includes('tshirt') ||
      cleanSlug.includes('polo') ||
      categoryLower.includes('polo');
    const isSweater =
      cleanSlug.includes('sweater') ||
      categoryLower.includes('sweater') ||
      cleanSlug.includes('cardigan') ||
      categoryLower.includes('cardigan');
    const isSweatshirt = cleanSlug.includes('sweatshirt') || categoryLower.includes('sweatshirt');
    const isShirt =
      !isTShirt &&
      !isSweater &&
      !isSweatshirt &&
      (cleanSlug.includes('shirt') || categoryLower.includes('shirt'));
    const isMen =
      cleanSlug === 'men' ||
      cleanSlug.startsWith('men-') ||
      cleanSlug === 'all-men-clothing' ||
      cleanSlug === 'men-clothing' ||
      category?.id === 'group_men' ||
      category?.parentId === 'group_men';
    const isWomen =
      cleanSlug === 'women' ||
      cleanSlug.startsWith('women-') ||
      cleanSlug === 'all-women-clothing' ||
      cleanSlug === 'women-clothing' ||
      category?.id === 'group_women' ||
      category?.parentId === 'group_women';
    const isKids =
      cleanSlug === 'kids' ||
      cleanSlug.startsWith('kids-') ||
      cleanSlug.startsWith('baby-') ||
      cleanSlug.startsWith('boys-') ||
      cleanSlug.startsWith('girls-') ||
      cleanSlug.startsWith('teen') ||
      cleanSlug === 'all-kids-fashion' ||
      category?.id === 'group_kids' ||
      category?.parentId === 'group_kids';

    await ensureProductShowcaseSchema().catch(() => {});

    const rawProducts = await prisma.product.findMany({
      where: {
        status: 'active',
        deletedAt: null,
        shop: {
          status: 'APPROVED',
          deletedAt: null,
        },
        ...(orConditions.length > 0 ? { OR: orConditions } : {}),
        ...(andConditions.length > 0 ? { AND: andConditions } : {}),
      },
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        brand: true,
        gender: true,
        ageGroup: true,
        fabric: true,
        occasion: true,
        color: true,
        fit: true,
        price: true,
        compareAtPrice: true,
        stock: true,
        lowStockThreshold: true,
        status: true,
        isFeatured: true,
        isNewArrival: true,
        categoryId: true,
        rating: true,
        reviewCount: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        shopId: true,
        variantShowcaseMode: true,
        boostSplitCount: true,
        boostConfig: true,
        images: {
          select: { id: true, imageUrl: true, isPrimary: true, altText: true },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          take: 6,
        },
        variants: {
          where: { deletedAt: null, status: 'active' },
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
          take: 15,
        },
        shop: { select: { id: true, name: true, slug: true } },
        category: { select: { id: true, name: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });

    const filteredProducts = rawProducts.filter((p: any) => {
      const pName = (p.name || '').toLowerCase();
      const pText = `${pName} ${p.fabric || ''} ${p.occasion || ''}`.toLowerCase();
      const pGender = (p.gender || '').toLowerCase();

      let effGender = pGender;
      if (
        pName.startsWith('baby') ||
        pName.startsWith('boy') ||
        pName.startsWith('girl') ||
        pName.startsWith('kid')
      ) {
        effGender = 'kids';
      } else if (pName.startsWith('men') || pName.startsWith('gent')) {
        effGender = 'men';
      } else if (pName.startsWith('women') || pName.startsWith('lad')) {
        effGender = 'women';
      }

      if (
        isMen &&
        (effGender === 'women' ||
          effGender === 'kids' ||
          pName.startsWith('women') ||
          pName.startsWith('baby') ||
          pName.startsWith('boys') ||
          pName.startsWith('girls') ||
          pName.startsWith('kids'))
      ) {
        return false;
      }
      if (
        isWomen &&
        (effGender === 'men' ||
          effGender === 'kids' ||
          pName.startsWith('men') ||
          pName.startsWith('baby') ||
          pName.startsWith('boys') ||
          pName.startsWith('girls') ||
          pName.startsWith('kids'))
      ) {
        return false;
      }
      if (
        isKids &&
        (effGender === 'men' ||
          effGender === 'women' ||
          pName.startsWith('men') ||
          pName.startsWith('women'))
      ) {
        return false;
      }

      if (isShirt) {
        const hasTeeOrSweat =
          /\b(t-?shirt|tshirts?|tees?|sweatshirts?|hoodies?|sweaters?|cardigans?)\b/i.test(pName);
        if (hasTeeOrSweat) return false;
      } else if (isTShirt && !cleanSlug.includes('polo')) {
        if (/\b(formal shirt|button down|dress shirt)\b/i.test(pName)) return false;
      } else if (isSweater) {
        if (
          /\b(t-?shirt|tshirt|tee|polo)\b/i.test(pName) &&
          !/\b(sweater|woolen|cardigan|knit)\b/i.test(pText)
        )
          return false;
      }
      return true;
    });

    const products = filteredProducts.map((p: any) => {
      const primary = p.images.find((img: any) => img.isPrimary) || p.images[0];
      return {
        id: String(p.id),
        name: String(p.name || ''),
        slug: String(p.slug || ''),
        sku: String(p.sku || ''),
        brand: p.brand ? String(p.brand) : null,
        gender: p.gender ? String(p.gender) : null,
        ageGroup: p.ageGroup ? String(p.ageGroup) : null,
        fabric: p.fabric ? String(p.fabric) : null,
        occasion: p.occasion ? String(p.occasion) : null,
        color: p.color ? String(p.color) : null,
        fit: p.fit ? String(p.fit) : null,
        description: '',
        price: Number(p.price || 0),
        compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
        costPrice: null,
        stock: Number(p.stock || 0),
        lowStockThreshold: p.lowStockThreshold ? Number(p.lowStockThreshold) : 5,
        status: String(p.status || 'active'),
        isFeatured: Boolean(p.isFeatured),
        isNewArrival: Boolean(p.isNewArrival),
        categoryId: String(p.categoryId || ''),
        rating: p.rating !== null && p.rating !== undefined ? Number(p.rating) : null,
        reviewCount: Number(p.reviewCount || 0),
        metaTitle: null,
        metaDescription: null,
        metaKeywords: null,
        canonicalUrl: null,
        ogImage: null,
        robots: null,
        schemaEnabled: true,
        focusKeyword: null,
        brandId: null,
        returnPolicyType: null,
        returnAllowed: true,
        returnWindowDays: 7,
        replacementAllowed: true,
        replacementWindowDays: 7,
        specialShippingMode: null,
        specialShippingRate: null,
        taxRate: null,
        hsnCode: null,
        createdAt:
          p.createdAt instanceof Date ? p.createdAt.toISOString() : String(p.createdAt || ''),
        updatedAt:
          p.updatedAt instanceof Date ? p.updatedAt.toISOString() : String(p.updatedAt || ''),
        deletedAt: p.deletedAt instanceof Date ? p.deletedAt.toISOString() : null,
        shopId: p.shopId || null,
        pickupLocationId: null,
        variantShowcaseMode: p.variantShowcaseMode || 'NONE',
        boostSplitCount: Number(p.boostSplitCount || 1),
        boostConfig: p.boostConfig || null,
        variants: Array.isArray(p.variants)
          ? p.variants.map((v: any) => ({
              id: String(v.id),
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
            }))
          : [],
        images: (p.images || []).map((img: any) => {
          const opt = optimizeCloudinaryUrl(img.imageUrl, 500);
          return {
            id: String(img.id),
            url: opt,
            imageUrl: opt,
            isPrimary: Boolean(img.isPrimary),
            alt: img.altText || p.name,
          };
        }),
        imageUrl: optimizeCloudinaryUrl(primary?.imageUrl, 500),
        shop: p.shop
          ? {
              id: String(p.shop.id),
              name: String(p.shop.name || ''),
              slug: String(p.shop.slug || ''),
              city: p.shop.city || null,
              verificationBadge: p.shop.verificationBadge || null,
            }
          : null,
        category: p.category
          ? {
              id: String(p.category.id),
              name: String(p.category.name || ''),
              slug: String(p.category.slug || ''),
            }
          : null,
      };
    });

    const diversifiedProducts = expandProductsForStorefront(diversifyProductOrder(products));
    return { dbCategory, category, products: diversifiedProducts };
  },
  ['category-page-data-v4'],
  { revalidate: 7200, tags: ['products', 'categories'] },
);

export const getCategoryResolvedData = cache(async (cleanSlug: string) => {
  return getCachedCategoryPageData(cleanSlug);
});

/**
 * Lightweight category existence probe used by sitemap.xml so checking 100+ slugs
 * does not transfer megabytes of product images, variants, or descriptions.
 */
export async function checkCategoryHasActiveProducts(cleanSlug: string): Promise<boolean> {
  const { prisma } = await import('@/lib/prisma');
  const allNodes = await getCachedAllCategoryNodes();
  const foundNode = allNodes.find((c) => c.slug === cleanSlug || c.id === cleanSlug) || null;
  if (foundNode && foundNode.status === 'inactive') return false;

  const constCategory = findCategoryBySlug(cleanSlug);
  const category = foundNode
    ? {
        id: foundNode.id,
        name: foundNode.name,
        slug: foundNode.slug,
        parentId: foundNode.parentId || constCategory?.parentId,
        subCategories: allNodes
          .filter((n) => n.parentId === foundNode.id && n.status === 'active')
          .map((n) => ({ id: n.id, name: n.name, slug: n.slug })),
      }
    : constCategory;

  if (!category) return false;
  const { orConditions, andConditions } = await buildCategoryConditions(
    prisma,
    cleanSlug,
    category,
  );

  const hit = await prisma.product.findFirst({
    where: {
      status: 'active',
      deletedAt: null,
      shop: { status: 'APPROVED', deletedAt: null },
      ...(orConditions.length > 0 ? { OR: orConditions } : {}),
      ...(andConditions.length > 0 ? { AND: andConditions } : {}),
    },
    select: { id: true },
  });

  return Boolean(hit);
}
