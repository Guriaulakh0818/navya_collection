import { CATEGORY_TAXONOMY, getFlattenedCategoryOptions } from '@/config/categories.config';

export interface RankedCategoryCandidate {
  categoryId: string;
  name: string;
  breadcrumb: string;
  score: number;
  matchPercentage: number;
  suggestedProductType: string;
  departmentGroup:
    | 'group_men'
    | 'group_women'
    | 'group_kids'
    | 'group_footwear'
    | 'group_accessories'
    | 'group_spotlight'
    | 'group_shops';
  deptId: 'dept_women' | 'dept_men' | 'dept_kids';
  subId: string;
  reasons: string[];
}

export interface SpotlightCurationItem {
  id: string;
  name: string;
  badge?: string;
  reason: string;
  tier: 'style' | 'deals' | 'lifecycle';
}

export interface ExtractedAttributes {
  fabric?: string;
  pattern?: string;
  sleeve?: string;
  neck?: string;
  fit?: string;
  occasion?: string;
  suggestedGstRate?: number;
  suggestedHsnCode?: string;
}

export interface AutoCategorizeResult {
  primaryCategoryId: string;
  categoryIds: string[];
  matchedLabels: string[];
  matchedRules: string[];
  suggestedProductType?: string;
  departmentGroup?:
    | 'group_men'
    | 'group_women'
    | 'group_kids'
    | 'group_footwear'
    | 'group_accessories'
    | 'group_spotlight'
    | 'group_shops';
  topCandidates: RankedCategoryCandidate[];
  spotlightCurations: SpotlightCurationItem[];
  extractedAttributes: ExtractedAttributes;
}

export interface ProductInputForCategorization {
  name: string;
  description?: string;
  price?: number;
  compareAtPrice?: number;
  gender?: string;
  fabric?: string;
  color?: string;
  occasion?: string;
}

// -----------------------------------------------------------------------------
// 1. TYPO-TOLERANCE & HINGLISH SYNONYM NORMALIZATION
// -----------------------------------------------------------------------------
const SYNONYM_DICTIONARY: [RegExp, string][] = [
  // Plazo / Palazzo
  [/\b(plazo|plazzo|palazo|pallazo|palazzos)\b/gi, 'palazzo'],
  // Lehenga / Lehnga
  [/\b(lehnga|lahenga|lahnga|lehengas|ghagra|chaniya\s*choli)\b/gi, 'lehenga'],
  // Pajama / Pyjama
  [/\b(payjama|pyjama|pajamas|pyjamas|payjamas)\b/gi, 'pajama'],
  // T-Shirt / Tee
  [/\b(t-?shrt|tshrt|t-?shir|teeshirt|teeshirts)\b/gi, 't-shirt'],
  // Chunni / Dupatta
  [/\b(chunni|dupata|chuni|odhni|duppatta|dupatas)\b/gi, 'dupatta'],
  // Jeggings / Denim
  [/\b(jeggins|jeggings|jeen|jeens)\b/gi, 'jeans'],
  // Chudidar / Churidar
  [/\b(chudidar|churidaar|chudidaar)\b/gi, 'churidar'],
  // Kurta / Kurti
  [/\b(kurtee|kurties|kurtis)\b/gi, 'kurti'],
  // Coord / Co-ord
  [/\b(co\s*ord|two\s*piece\s*set|matching\s*set|2\s*piece\s*set)\b/gi, 'coord'],
  // Anarkali
  [/\b(anarkly|anarkali\s*suit|anarkali\s*set)\b/gi, 'anarkali set'],
  // Nighty
  [/\b(nighty|nightie|nightsuit|night\s*suit)\b/gi, 'nightwear'],
  // Footwear Hinglish Synonyms
  [/\b(jooti|jootis|juti|jutis|juttis|punjabi\s*jutti)\b/gi, 'jutti'],
  [/\b(mojari|mojaris|mojri|mojris|nagra|nagras)\b/gi, 'mojari'],
  [/\b(chappal|chappals|chapal|slipers|slippers|flipflops|flip\s*flops)\b/gi, 'slipper'],
  [/\b(joota|joote|juta|jute|sneekers|sneakers)\b/gi, 'sneaker'],
  // Accessories Hinglish Synonyms
  [/\b(chashma|goggles|shades|sunglass|sunglasses)\b/gi, 'sunglasses'],
  [/\b(ghadi|wristwatch|wrist\s*watch)\b/gi, 'watch'],
  [/\b(batua|purse|card\s*holder)\b/gi, 'wallet'],
  [/\b(jhumka|jhumkas|bali|balis|kan\s*ki\s*bali)\b/gi, 'earring'],
];

function normalizeText(input: string): string {
  let text = ` ${input.toLowerCase()} `;
  for (const [regex, replacement] of SYNONYM_DICTIONARY) {
    text = text.replace(regex, replacement);
  }
  return text.trim();
}

function hasWord(text: string, pattern: string | RegExp): boolean {
  if (typeof pattern === 'string') {
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-zA-Z0-9])${escaped}([^a-zA-Z0-9]|$)`, 'i').test(text);
  }
  return pattern.test(text);
}

// -----------------------------------------------------------------------------
// 2. CANDIDATE DEFINITIONS FOR MULTI-FACTOR WEIGHTED SCORING
// -----------------------------------------------------------------------------
interface CategoryRuleDef {
  categoryId: string;
  name: string;
  department: 'women' | 'men' | 'kids';
  deptId: 'dept_women' | 'dept_men' | 'dept_kids';
  subId: string;
  productType: string;
  departmentGroup:
    'group_women' | 'group_men' | 'group_kids' | 'group_footwear' | 'group_accessories';
  parentCategoryIds: string[];
  primaryTerms: { term: string | RegExp; weight: number; reason: string }[];
  contextTerms?: { term: string | RegExp; weight: number; reason: string }[];
  negativeTerms?: (string | RegExp)[];
}

const CATEGORY_RULES: CategoryRuleDef[] = [
  // ===========================================================================
  // FOOTWEAR RULES (MEN & WOMEN)
  // ===========================================================================
  {
    categoryId: 'cat_fw_men_casual',
    name: "Men's Casual Shoes & Sneakers",
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_footwear_men',
    productType: 'men_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      { term: /\bsneaker\b/i, weight: 90, reason: 'Matched Sneaker' },
      { term: /\bcasual\s*shoes?\b/i, weight: 90, reason: 'Matched Casual Shoes' },
    ],
    contextTerms: [
      {
        term: /\b(men|mens|boys|lace|canvas|leather|white)\b/i,
        weight: 25,
        reason: 'Men Sneaker Context',
      },
    ],
    negativeTerms: [/\b(women|ladies|girls|heel|stiletto|ballerina)\b/i],
  },
  {
    categoryId: 'cat_fw_men_sports',
    name: "Men's Sports & Running Shoes",
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_footwear_men',
    productType: 'men_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(running|sports?|gym|training|jogging)\s*shoes?\b/i,
        weight: 95,
        reason: 'Matched Sports Shoes',
      },
    ],
    contextTerms: [
      {
        term: /\b(mesh|eva|cushion|lightweight|men)\b/i,
        weight: 25,
        reason: 'Sports Shoe Context',
      },
    ],
    negativeTerms: [/\b(women|ladies|girls)\b/i],
  },
  {
    categoryId: 'cat_fw_men_formal',
    name: "Men's Formal Shoes",
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_footwear_men',
    productType: 'men_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(formal\s*shoes?|oxford|derby|brogue|monk\s*strap)\b/i,
        weight: 95,
        reason: 'Matched Formal Shoes',
      },
    ],
    contextTerms: [
      {
        term: /\b(leather|office|black|brown|tan|men)\b/i,
        weight: 25,
        reason: 'Formal Shoe Context',
      },
    ],
  },
  {
    categoryId: 'cat_fw_men_loafers',
    name: "Men's Loafers & Moccasins",
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_footwear_men',
    productType: 'men_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(loafer|loafers|moccasin|moccasins|driving\s*shoe)\b/i,
        weight: 95,
        reason: 'Matched Loafers',
      },
    ],
    contextTerms: [
      { term: /\b(suede|slip-?on|leather|men)\b/i, weight: 20, reason: 'Loafer Context' },
    ],
  },
  {
    categoryId: 'cat_fw_men_ethnic',
    name: "Men's Ethnic Juttis & Mojaris",
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_footwear_men',
    productType: 'men_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(mojari|mojris?|juttis?|nagra|sherwani\s*shoes?|groom\s*juttis?|kolhapuri)\b/i,
        weight: 95,
        reason: 'Matched Men Ethnic Footwear',
      },
    ],
    contextTerms: [
      {
        term: /\b(groom|sherwani|embroidered\s*jutti|ethnic\s*footwear)\b/i,
        weight: 20,
        reason: 'Men Ethnic Footwear Context',
      },
    ],
    negativeTerms: [/\b(women|bridal|ladies|heel|wallet|belt)\b/i],
  },
  {
    categoryId: 'cat_fw_men_sandals',
    name: "Men's Sandals & Floaters",
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_footwear_men',
    productType: 'men_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(sandals?|floaters?|gladiator\s*sandals?)\b/i,
        weight: 95,
        reason: 'Matched Men Sandals',
      },
    ],
    contextTerms: [
      { term: /\b(men|strap|buckle|outdoor)\b/i, weight: 20, reason: 'Sandal Context' },
    ],
    negativeTerms: [/\b(women|ladies|heels?|wedges?)\b/i],
  },
  {
    categoryId: 'cat_fw_men_slippers',
    name: "Men's Slippers & Flip-Flops",
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_footwear_men',
    productType: 'men_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(flip[\s-]*flops?|slippers?|slides?|chappals?)\b/i,
        weight: 95,
        reason: 'Matched Men Flip-Flops & Slippers',
      },
    ],
    contextTerms: [
      { term: /\b(men|eva|rubber|daily|comfort)\b/i, weight: 20, reason: 'Slipper Context' },
    ],
    negativeTerms: [/\b(women|ladies|heels?)\b/i],
  },
  {
    categoryId: 'cat_fw_men_boots',
    name: "Men's Boots",
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_footwear_men',
    productType: 'men_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(boots?|chelsea\s*boots?|ankle\s*boots?|leather\s*boots?)\b/i,
        weight: 95,
        reason: 'Matched Men Boots',
      },
    ],
    contextTerms: [
      { term: /\b(men|leather|suede|winter|high\s*top)\b/i, weight: 20, reason: 'Boot Context' },
    ],
    negativeTerms: [/\b(women|ladies|heels?)\b/i],
  },
  {
    categoryId: 'cat_fw_women_heels',
    name: "Women's Heels & Wedges",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_footwear_women',
    productType: 'women_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(heels?|wedges?|stiletto|block\s*heel|kitten\s*heel|platform\s*heel)\b/i,
        weight: 95,
        reason: 'Matched Women Heels',
      },
    ],
    contextTerms: [
      {
        term: /\b(women|party|bridal|gold|metallic|strap)\b/i,
        weight: 25,
        reason: 'Heels Context',
      },
    ],
    negativeTerms: [/\b(men|mens|groom|handbag|clutch)\b/i],
  },
  {
    categoryId: 'cat_fw_women_flats',
    name: "Women's Flats & Ballerinas",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_footwear_women',
    productType: 'women_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(ballerina|belly|bellies|mule|mules|women.?s?\s*flats?|kolhapuri\s*flat)\b/i,
        weight: 92,
        reason: 'Matched Women Flats',
      },
    ],
    contextTerms: [
      {
        term: /\b(women|ladies|flat|daily|comfort|sandal)\b/i,
        weight: 25,
        reason: 'Flats Context',
      },
    ],
    negativeTerms: [/\b(men|mens|groom)\b/i],
  },
  {
    categoryId: 'cat_fw_women_juttis',
    name: "Women's Ethnic Juttis & Mojaris",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_footwear_women',
    productType: 'women_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(jutti|bridal\s*jutti|phulkari\s*jutti|embroidered\s*jutti)\b/i,
        weight: 95,
        reason: 'Matched Women Ethnic Juttis',
      },
    ],
    contextTerms: [
      {
        term: /\b(women|bridal|mirror|zari|handcrafted|punjabi|ethnic|festive)\b/i,
        weight: 25,
        reason: 'Women Jutti Context',
      },
    ],
    negativeTerms: [/\b(men|mens|groom|sherwani)\b/i],
  },
  {
    categoryId: 'cat_fw_women_sneakers',
    name: "Women's Sneakers & Casual Shoes",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_footwear_women',
    productType: 'women_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(women.?s?\s*sneaker|girls?\s*sneaker|women.?s?\s*casual\s*shoe)\b/i,
        weight: 95,
        reason: 'Matched Women Sneakers',
      },
    ],
    contextTerms: [
      {
        term: /\b(women|ladies|pink|white|chunky|sneaker)\b/i,
        weight: 25,
        reason: 'Women Sneaker Context',
      },
    ],
    negativeTerms: [/\b(men|mens|boys)\b/i],
  },
  {
    categoryId: 'cat_fw_women_sports',
    name: "Women's Sports & Walking Shoes",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_footwear_women',
    productType: 'women_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(women.?s?\s*sports\s*shoes?|women.?s?\s*running\s*shoes?|women.?s?\s*walking\s*shoes?)\b/i,
        weight: 95,
        reason: 'Matched Women Sports Shoes',
      },
    ],
    contextTerms: [
      {
        term: /\b(women|gym|running|walking|lightweight|athletic)\b/i,
        weight: 25,
        reason: 'Sports Shoe Context',
      },
    ],
    negativeTerms: [/\b(men|mens|boys)\b/i],
  },
  {
    categoryId: 'cat_fw_women_sandals',
    name: "Women's Sandals",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_footwear_women',
    productType: 'women_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(women.?s?\s*sandals?|ladies\s*sandals?|strappy\s*sandals?)\b/i,
        weight: 95,
        reason: 'Matched Women Sandals',
      },
    ],
    contextTerms: [
      { term: /\b(women|strap|buckle|open\s*toe)\b/i, weight: 20, reason: 'Sandal Context' },
    ],
    negativeTerms: [/\b(men|mens|boys)\b/i],
  },
  {
    categoryId: 'cat_fw_women_slippers',
    name: "Women's Slippers & Flip-Flops",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_footwear_women',
    productType: 'women_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(women.?s?\s*flip[\s-]*flops?|women.?s?\s*slippers?|women.?s?\s*slides?)\b/i,
        weight: 95,
        reason: 'Matched Women Flip-Flops & Slippers',
      },
    ],
    contextTerms: [
      { term: /\b(women|eva|daily|soft|comfort)\b/i, weight: 20, reason: 'Slipper Context' },
    ],
    negativeTerms: [/\b(men|mens|boys)\b/i],
  },
  {
    categoryId: 'cat_fw_women_boots',
    name: "Women's Boots",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_footwear_women',
    productType: 'women_footwear_general',
    departmentGroup: 'group_footwear',
    parentCategoryIds: ['group_footwear'],
    primaryTerms: [
      {
        term: /\b(women.?s?\s*boots?|ladies\s*boots?|heeled\s*boots?|knee\s*high\s*boots?)\b/i,
        weight: 95,
        reason: 'Matched Women Boots',
      },
    ],
    contextTerms: [
      { term: /\b(women|leather|suede|winter)\b/i, weight: 20, reason: 'Boot Context' },
    ],
    negativeTerms: [/\b(men|mens|boys)\b/i],
  },

  // ===========================================================================
  // ACCESSORIES RULES (WOMEN & MEN)
  // ===========================================================================
  {
    categoryId: 'cat_women_handbags',
    name: 'Handbags',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_women_accessories',
    productType: 'women_handbags',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories', 'cat_women_bags'],
    primaryTerms: [
      {
        term: /\b(handbag|handbags|purse|purses|hand\s*purse|wristlet|tote\s*bag|satchel|shoulder\s*bag)\b/i,
        weight: 95,
        reason: 'Matched Handbag / Purse',
      },
    ],
    contextTerms: [
      {
        term: /\b(women|ladies|leather|zipper|compartment|duffel|duffle|tuffle)\b/i,
        weight: 20,
        reason: 'Handbag / Purse Context',
      },
    ],
    negativeTerms: [/\b(men|mens|boys)\b/i],
  },
  {
    categoryId: 'cat_women_sling_bags',
    name: 'Sling Bags',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_women_accessories',
    productType: 'women_handbags',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories', 'cat_women_bags'],
    primaryTerms: [
      {
        term: /\b(sling\s*bag|crossbody|cross-body)\b/i,
        weight: 95,
        reason: 'Matched Sling Bag',
      },
    ],
    contextTerms: [
      { term: /\b(women|chain|strap|stylish)\b/i, weight: 20, reason: 'Sling Bag Context' },
    ],
    negativeTerms: [/\b(men|mens|boys)\b/i],
  },
  {
    categoryId: 'cat_women_clutches',
    name: 'Clutches & Potlis',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_women_accessories',
    productType: 'women_handbags',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories', 'cat_women_bags'],
    primaryTerms: [
      {
        term: /\b(clutch|clutches|potli|potlis|evening\s*purse|party\s*purse)\b/i,
        weight: 95,
        reason: 'Matched Clutch or Potli',
      },
    ],
    contextTerms: [
      {
        term: /\b(bridal|wedding|embroidered|sequin|ethnic|silk)\b/i,
        weight: 20,
        reason: 'Clutch Context',
      },
    ],
  },
  {
    categoryId: 'cat_women_jewellery',
    name: 'Fashion & Ethnic Jewellery',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_women_accessories',
    productType: 'women_jewellery',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(jewellery|jewelry|necklace|jhumka|jhumkas|earring|earrings|bangle|bangles|maang\s*tikka|choker|kundan|polki|anklet|payal|bali|balis|pendant|jewellery\s*set)\b/i,
        weight: 95,
        reason: 'Matched Jewellery',
      },
    ],
    contextTerms: [
      {
        term: /\b(gold\s*plated|silver|bridal|festive|traditional|kundan|cz)\b/i,
        weight: 20,
        reason: 'Jewellery Context',
      },
    ],
  },
  {
    categoryId: 'cat_women_watches',
    name: 'Watches',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_women_accessories',
    productType: 'women_accessories_general',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(watch|watches|wristwatch|wrist\s*watch)\b/i,
        weight: 95,
        reason: 'Matched Women Watch',
      },
    ],
    contextTerms: [
      {
        term: /\b(analog|rosegold|rose\s*gold|watch|dial|strap)\b/i,
        weight: 20,
        reason: 'Women Watch Context',
      },
    ],
    negativeTerms: [/\b(men|mens|gents)\b/i],
  },
  {
    categoryId: 'cat_women_sunglasses',
    name: 'Sunglasses & Eyewear',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_women_accessories',
    productType: 'women_accessories_general',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(sunglass|sunglasses|shades|goggles|cat\s*eye|oversized\s*glasses)\b/i,
        weight: 95,
        reason: 'Matched Women Sunglasses',
      },
    ],
    contextTerms: [
      {
        term: /\b(sunglasses|shades|uv\s*protection|oversized)\b/i,
        weight: 20,
        reason: 'Sunglasses Context',
      },
    ],
    negativeTerms: [/\b(men|mens|gents)\b/i],
  },
  {
    categoryId: 'cat_women_wallets',
    name: 'Wallets & Cardholders',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_women_accessories',
    productType: 'men_wallets',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(wallet|wallets|cardholder|card\s*holder|purse)\b/i,
        weight: 95,
        reason: 'Matched Women Wallet',
      },
    ],
    negativeTerms: [/\b(men|mens|gents)\b/i],
  },
  {
    categoryId: 'cat_women_belts',
    name: 'Belts & Kamarbandh',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_women_accessories',
    productType: 'women_belts',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(belt|belts|kamarbandh|waist\s*belt|saree\s*belt)\b/i,
        weight: 95,
        reason: 'Matched Women Belt & Kamarbandh',
      },
    ],
    negativeTerms: [/\b(men|mens|gents)\b/i],
  },
  {
    categoryId: 'cat_women_hair_acc',
    name: 'Hair Accessories',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sec_women_accessories',
    productType: 'women_accessories_general',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(hair\s*band|scrunchies?|scrunchy|hair\s*clip|hair\s*pin|hair\s*accessories)\b/i,
        weight: 95,
        reason: 'Matched Hair Accessories',
      },
    ],
  },
  {
    categoryId: 'cat_men_wallets',
    name: 'Wallets & Cardholders',
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_men_accessories',
    productType: 'men_wallets',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(wallet|wallets|cardholder|card\s*holder|bifold|leather\s*wallet)\b/i,
        weight: 95,
        reason: 'Matched Men Wallet',
      },
    ],
    contextTerms: [
      { term: /\b(men|mens|leather|rfid|pocket)\b/i, weight: 20, reason: 'Wallet Context' },
    ],
    negativeTerms: [/\b(women|ladies|girls)\b/i],
  },
  {
    categoryId: 'cat_men_belts',
    name: 'Belts',
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_men_accessories',
    productType: 'men_belts',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(belt|belts|leather\s*belt|formal\s*belt)\b/i,
        weight: 95,
        reason: 'Matched Men Belt',
      },
    ],
    contextTerms: [
      { term: /\b(men|mens|buckle|reversible|leather)\b/i, weight: 20, reason: 'Belt Context' },
    ],
    negativeTerms: [/\b(women|ladies|girls|kamarbandh)\b/i],
  },
  {
    categoryId: 'cat_men_watches',
    name: 'Watches',
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_men_accessories',
    productType: 'men_accessories_general',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(watch|watches|wristwatch|wrist\s*watch|chronograph|analog\s*watch)\b/i,
        weight: 95,
        reason: 'Matched Men Watch',
      },
    ],
    contextTerms: [
      {
        term: /\b(men|mens|quartz|dial|stainless\s*steel)\b/i,
        weight: 20,
        reason: 'Watch Context',
      },
    ],
    negativeTerms: [/\b(women|ladies|girls)\b/i],
  },
  {
    categoryId: 'cat_men_sunglasses',
    name: 'Sunglasses & Eyewear',
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_men_accessories',
    productType: 'men_accessories_general',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(sunglass|sunglasses|shades|goggles|aviator|wayfarer)\b/i,
        weight: 95,
        reason: 'Matched Men Sunglasses',
      },
    ],
    contextTerms: [
      { term: /\b(men|mens|polarized|uv)\b/i, weight: 20, reason: 'Sunglasses Context' },
    ],
    negativeTerms: [/\b(women|ladies|girls)\b/i],
  },
  {
    categoryId: 'cat_men_bags_backpacks',
    name: 'Backpacks & Laptop Bags',
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_men_accessories',
    productType: 'men_bags_backpacks',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(backpack|backpacks|laptop\s*bag|rucksack)\b/i,
        weight: 95,
        reason: 'Matched Backpack',
      },
    ],
    contextTerms: [
      { term: /\b(men|laptop|office|waterproof)\b/i, weight: 20, reason: 'Backpack Context' },
    ],
    negativeTerms: [/\b(women|ladies|girls)\b/i],
  },
  {
    categoryId: 'cat_men_travel_bags',
    name: 'Travel & Duffle Bags',
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_men_accessories',
    productType: 'men_bags_backpacks',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(travel\s*bag|duffle|duffel|tuffle|gym\s*bag|weekender)\b/i,
        weight: 95,
        reason: 'Matched Travel Bag',
      },
    ],
    negativeTerms: [/\b(women|ladies|girls)\b/i],
  },
  {
    categoryId: 'cat_men_caps_hats',
    name: 'Caps & Hats',
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_men_accessories',
    productType: 'men_accessories_general',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(cap|caps|hat|hats|baseball\s*cap|beanie)\b/i,
        weight: 95,
        reason: 'Matched Cap / Hat',
      },
    ],
  },
  {
    categoryId: 'cat_men_ties',
    name: 'Ties, Bow Ties & Cufflinks',
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_men_accessories',
    productType: 'men_accessories_general',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(tie|ties|necktie|bow\s*tie|cufflinks|pocket\s*square)\b/i,
        weight: 95,
        reason: 'Matched Tie / Cufflinks',
      },
    ],
  },
  {
    categoryId: 'cat_men_jewellery',
    name: "Men's Jewellery",
    department: 'men',
    deptId: 'dept_men',
    subId: 'sec_men_accessories',
    productType: 'women_jewellery',
    departmentGroup: 'group_accessories',
    parentCategoryIds: ['group_accessories'],
    primaryTerms: [
      {
        term: /\b(men.?s?\s*chain|men.?s?\s*bracelet|men.?s?\s*ring|men.?s?\s*kada|kada)\b/i,
        weight: 95,
        reason: 'Matched Men Jewellery',
      },
    ],
    negativeTerms: [/\b(women|bridal|mangalsutra|payal|bangles)\b/i],
  },
  // ===========================================================================
  // WOMEN CATEGORIES
  // ===========================================================================
  {
    categoryId: 'cat_women_sarees',
    name: 'Sarees',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_indian',
    productType: 'women_sarees',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_indian_wear'],
    primaryTerms: [{ term: /\b(saree|sari|saris|sarees)\b/i, weight: 60, reason: 'Saree keyword' }],
    contextTerms: [
      {
        term: /\b(banarasi|kanjeevaram|kanjivaram|paithani|bandhani|patola|chanderi|zari|pallu|blouse\s+piece)\b/i,
        weight: 25,
        reason: 'Traditional saree weave / feature',
      },
      {
        term: /\b(organza|georgette|chiffon|silk|tussar|linen|cotton\s+silk)\b/i,
        weight: 15,
        reason: 'Saree fabric',
      },
    ],
    negativeTerms: [/\b(saree\s+shapewear|saree\s+blouse\s+only|petticoat)\b/i],
  },
  {
    categoryId: 'cat_women_kurta_sets',
    name: 'Kurta Sets & Suits',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_indian',
    productType: 'women_kurta_sets',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_indian_wear'],
    primaryTerms: [
      {
        term: /\b(kurta\s+set|kurti\s+set|suit\s+set|salwar\s+suit|anarkali\s+set|sharara\s+set|gharara\s+set|palazzo\s+suit|pant\s+set|kurta\s+with\s+pant|kurti\s+with\s+palazzo|suit\s+with\s+dupatta|unstitched\s+suit|dress\s+material)\b/i,
        weight: 65,
        reason: 'Multi-piece Indian suit/set',
      },
      { term: /\b(sharara|gharara|salwar)\b/i, weight: 40, reason: 'Ethnic suit bottom' },
    ],
    contextTerms: [
      {
        term: /\b(with\s+dupatta|with\s+palazzo|with\s+pant|with\s+trousers|3\s*piece|set\s+of\s+2|set\s+of\s+3)\b/i,
        weight: 25,
        reason: 'Compound set indicator',
      },
      {
        term: /\b(chanderi|chikankari|gotapatti|bandhani|angrakha|anarkali)\b/i,
        weight: 15,
        reason: 'Ethnic work/style',
      },
    ],
  },
  {
    categoryId: 'cat_women_kurtas',
    name: 'Kurtas & Kurtis',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_indian',
    productType: 'women_kurtas',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_indian_wear'],
    primaryTerms: [
      {
        term: /\b(kurti|kurta|kurtis|kurtas|tunic\s+kurti)\b/i,
        weight: 50,
        reason: 'Single Kurta/Kurti',
      },
      {
        term: /\b(anarkali|chikankari|angrakha|straight\s+kurti|a-line\s+kurti|short\s+kurti|flared\s+kurti)\b/i,
        weight: 35,
        reason: 'Kurti style',
      },
    ],
    contextTerms: [
      {
        term: /\b(daily\s+wear|office\s+wear|calf\s+length|knee\s+length|round\s+neck|v\s*neck)\b/i,
        weight: 15,
        reason: 'Kurti styling',
      },
    ],
    negativeTerms: [
      /\b(kurta\s+set|kurti\s+set|suit\s+set|with\s+pant|with\s+palazzo|with\s+dupatta)\b/i,
    ],
  },
  {
    categoryId: 'cat_women_lehengas',
    name: 'Lehengas',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_indian',
    productType: 'women_lehengas',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_indian_wear'],
    primaryTerms: [
      {
        term: /\b(lehenga|choli|ghagra|chaniya\s+choli|bridal\s+lehenga|semi\s+stitched\s+lehenga)\b/i,
        weight: 65,
        reason: 'Lehenga garment',
      },
    ],
    contextTerms: [
      {
        term: /\b(flair|can\s*can|zari\s+embroidered|bridal|wedding|sangeet|mehendi)\b/i,
        weight: 20,
        reason: 'Festive bridal attributes',
      },
    ],
  },
  {
    categoryId: 'cat_women_gowns',
    name: 'Gowns & Ethnic Dresses',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_indian',
    productType: 'women_gowns',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_indian_wear'],
    primaryTerms: [
      {
        term: /\b(ethnic\s+dress|ethnic\s+gown|anarkali\s+gown|party\s+gown|wedding\s+gown|gown)\b/i,
        weight: 60,
        reason: 'Ethnic gown/dress',
      },
    ],
    contextTerms: [
      {
        term: /\b(maxi|flared|embellished|floor\s+length|bridal)\b/i,
        weight: 20,
        reason: 'Gown length/styling',
      },
    ],
  },
  {
    categoryId: 'cat_women_blouses',
    name: 'Saree Blouses',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_indian',
    productType: 'women_blouses',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_indian_wear'],
    primaryTerms: [
      {
        term: /\b(saree\s+blouse|designer\s+blouse|padded\s+blouse|readymade\s+blouse|stretchable\s+blouse|blouse\s+piece)\b/i,
        weight: 70,
        reason: 'Saree blouse',
      },
    ],
    contextTerms: [
      {
        term: /\b(brocade|velvet|bridal|dori|backless|saree)\b/i,
        weight: 20,
        reason: 'Blouse styling',
      },
    ],
  },
  {
    categoryId: 'cat_women_dupattas',
    name: 'Dupattas & Stoles',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_indian',
    productType: 'women_dupattas',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_indian_wear'],
    primaryTerms: [
      {
        term: /\b(dupattas?|phulkari|bandhani\s+dupatta|bridal\s+dupatta|chunni|chunri)\b/i,
        weight: 70,
        reason: 'Dupatta / Stole',
      },
    ],
    contextTerms: [
      {
        term: /\b(gota\s*patti|zari|banarasi|organza|net|embroidered)\b/i,
        weight: 20,
        reason: 'Dupatta work',
      },
    ],
  },
  {
    categoryId: 'cat_women_tops_tees',
    name: 'Tops & Tees',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_tops_tees',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(crop\s+top|tank\s+top|peplum|peplum\s+top|corset|camisole|halter\s+top|tunic\s+top|ruffle\s+top|tees?|t-?shirts?)\b/i,
        weight: 55,
        reason: 'Western top/tee',
      },
      { term: /\b(top|tops|blouse)\b/i, weight: 35, reason: 'General top' },
    ],
    contextTerms: [
      {
        term: /\b(ribbed|knit|casual|graphic|crewneck|v\s*neck)\b/i,
        weight: 15,
        reason: 'Topwear attribute',
      },
    ],
    negativeTerms: [/\b(saree\s+blouse|suit|kurti|dress|lehenga)\b/i],
  },
  {
    categoryId: 'cat_women_shirts',
    name: "Women's Shirts",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_shirts',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(shirts?|formal\s+shirt|casual\s+shirt|oxford\s+shirt|linen\s+shirt|button\s+down\s+shirt|satin\s+shirt|denim\s+shirt|boyfriend\s+shirt|crop\s+shirt)\b/i,
        weight: 55,
        reason: 'Women shirt',
      },
    ],
    contextTerms: [
      {
        term: /\b(collared|full\s+sleeve|cuff|spread\s+collar|oversized)\b/i,
        weight: 20,
        reason: 'Shirt styling',
      },
    ],
    negativeTerms: [/\b(t-?shirt|tee|polo|sweatshirt|shirt\s+dress)\b/i],
  },
  {
    categoryId: 'cat_women_one_piece',
    name: "Women's One Piece",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_one_piece',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(one\s*piece|1\s*piece|onepiece|one-piece\s+dress|party\s+one\s*piece)\b/i,
        weight: 70,
        reason: 'One piece dress',
      },
    ],
    contextTerms: [
      {
        term: /\b(bodycon|midi|mini|maxi|party|western|floral|fit\s*&\s*flare)\b/i,
        weight: 20,
        reason: 'One piece styling',
      },
    ],
    negativeTerms: [/\b(swimsuit|bath\s*suit|monokini)\b/i],
  },
  {
    categoryId: 'cat_women_dresses',
    name: 'Dresses & Gowns',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_dresses',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(dresses?|maxi\s+dress|midi\s+dress|mini\s+dress|bodycon|wrap\s+dress|shirt\s+dress|a-line\s+dress|skater\s+dress)\b/i,
        weight: 60,
        reason: 'Western dress',
      },
    ],
    contextTerms: [
      {
        term: /\b(party|evening|cocktail|floral\s+dress|sleeveless\s+dress)\b/i,
        weight: 20,
        reason: 'Dress occasion',
      },
    ],
    negativeTerms: [/\b(dressing\s+gown|dress\s+material|unstitched|one\s*piece)\b/i],
  },
  {
    categoryId: 'cat_women_coord_sets',
    name: 'Co-ord Sets',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_coords',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(coord|co-ord|coord\s+set|co-ord\s+set|two\s+piece\s+set|matching\s+set|blazer\s+set|skirt\s+set)\b/i,
        weight: 65,
        reason: 'Co-ord set',
      },
    ],
    contextTerms: [
      {
        term: /\b(korean|linen\s+coord|top\s+and\s+pant\s+set)\b/i,
        weight: 20,
        reason: 'Coord styling',
      },
    ],
  },
  {
    categoryId: 'cat_women_jeans',
    name: "Women's Jeans",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_jeans',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(jeans|denim\s+pants|skinny\s+jeans|mom\s+jeans|flared\s+jeans|wide\s+leg\s+jeans|boyfriend\s+jeans|high\s+waist\s+jeans)\b/i,
        weight: 65,
        reason: 'Jeans bottomwear',
      },
    ],
    contextTerms: [
      {
        term: /\b(denim|stretchable|washed|distressed|ripped|ankle\s+length)\b/i,
        weight: 20,
        reason: 'Denim attributes',
      },
    ],
    negativeTerms: [/\b(denim\s+jacket|denim\s+shirt)\b/i],
  },
  {
    categoryId: 'cat_women_trousers',
    name: "Women's Trousers",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_trousers',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(trousers?|korean\s+trousers?|wide\s+leg\s+trousers?|culottes|pleated\s+trousers?)\b/i,
        weight: 60,
        reason: 'Women trousers',
      },
    ],
    contextTerms: [
      {
        term: /\b(formal|office|pleated|high\s+rise|wide\s+leg)\b/i,
        weight: 20,
        reason: 'Trouser styling',
      },
    ],
    negativeTerms: [/\b(kurta\s+set|suit\s+set|with\s+palazzo)\b/i],
  },
  {
    categoryId: 'cat_women_pants',
    name: "Women's Pants & Formal Pants",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_pants',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(pants?|formal\s+pants?|cargo\s+pants?|cigarette\s+pants?|cotton\s+pants?|chinos?|korean\s+pants?)\b/i,
        weight: 55,
        reason: 'Women pants',
      },
    ],
    contextTerms: [
      {
        term: /\b(office|high\s+waist|cargo|straight|ankle)\b/i,
        weight: 20,
        reason: 'Pant styling',
      },
    ],
    negativeTerms: [/\b(jeans|denim|track\s*pant|kurta\s+set|palazzo)\b/i],
  },
  {
    categoryId: 'cat_women_palazzos',
    name: 'Palazzos & Salwars',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_palazzos',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(palazzo|salwar|patiala\s+salwar|dhoti\s+salwar|afghani\s+salwar|sharara|gharara)\b/i,
        weight: 65,
        reason: 'Palazzo / Salwar bottomwear',
      },
    ],
    negativeTerms: [/\b(kurta\s+set|kurti\s+set|suit\s+set|with\s+kurta|with\s+kurti)\b/i],
  },
  {
    categoryId: 'cat_women_leggings',
    name: 'Leggings & Jeggings',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_leggings',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(leggings?|churidar\s+leggings?|ankle\s+leggings?|jeggings?|fleece\s+leggings?)\b/i,
        weight: 65,
        reason: 'Leggings / Jeggings',
      },
    ],
    negativeTerms: [/\b(gym|workout|yoga|maternity)\b/i],
  },
  {
    categoryId: 'cat_women_track_pants',
    name: "Women's Track Pants & Joggers",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_track_pants',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(track\s*pants?|joggers?|sweatpants?|lower|lowers)\b/i,
        weight: 65,
        reason: 'Track pants / Joggers',
      },
    ],
  },
  {
    categoryId: 'cat_women_shorts',
    name: "Women's Shorts & Capris",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_shorts',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(shorts?|denim\s+shorts?|hot\s+shorts?|biker\s+shorts?|capris?)\b/i,
        weight: 60,
        reason: 'Shorts / Capris',
      },
    ],
  },
  {
    categoryId: 'cat_women_jumpsuits',
    name: 'Jumpsuits & Playsuits',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_jumpsuits',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(jumpsuits?|rompers?|playsuits?|dungarees?)\b/i,
        weight: 65,
        reason: 'Jumpsuit garment',
      },
    ],
    contextTerms: [
      { term: /\b(belted|sleeveless|flared\s+leg)\b/i, weight: 20, reason: 'Jumpsuit style' },
    ],
  },
  {
    categoryId: 'cat_women_skirts',
    name: 'Skirts',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_western',
    productType: 'women_skirts',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_western_wear'],
    primaryTerms: [
      {
        term: /\b(skirts?|pleated\s+skirt|denim\s+skirt|mini\s+skirt|maxi\s+skirt|pencil\s+skirt|flared\s+skirt)\b/i,
        weight: 60,
        reason: 'Skirt garment',
      },
    ],
    contextTerms: [
      { term: /\b(high\s+waist|a-line|button\s+front)\b/i, weight: 20, reason: 'Skirt attribute' },
    ],
  },
  {
    categoryId: 'cat_women_sweaters',
    name: "Women's Sweaters & Cardigans",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_winter',
    productType: 'women_sweaters',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_winter_outerwear'],
    primaryTerms: [
      {
        term: /\b(sweaters?|cardigans?|pullover|knitwear|woolen\s+sweater|turtleneck\s+sweater)\b/i,
        weight: 60,
        reason: 'Sweater/Knitwear',
      },
    ],
    contextTerms: [
      {
        term: /\b(warm|wool|cashmere|cable\s+knit|winter)\b/i,
        weight: 25,
        reason: 'Winter attributes',
      },
    ],
  },
  {
    categoryId: 'cat_women_sweatshirts',
    name: "Women's Sweatshirts",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_winter',
    productType: 'women_sweatshirts',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_winter_outerwear'],
    primaryTerms: [
      {
        term: /\b(sweatshirts?|fleece\s+pullover|crewneck\s+sweatshirt|oversized\s+sweatshirt)\b/i,
        weight: 68,
        reason: 'Sweatshirt',
      },
    ],
    contextTerms: [
      {
        term: /\b(oversized|fleece|winter|graphic)\b/i,
        weight: 20,
        reason: 'Sweatshirt attribute',
      },
    ],
  },
  {
    categoryId: 'cat_women_hoodies',
    name: "Women's Hoodies",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_winter',
    productType: 'women_hoodies',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_winter_outerwear'],
    primaryTerms: [
      {
        term: /\b(hoodies?|zip[\s-]*up\s+hoodie|cropped\s+hoodie|oversized\s+hoodie)\b/i,
        weight: 70,
        reason: 'Women hoodie',
      },
    ],
    contextTerms: [
      {
        term: /\b(kangaroo\s+pocket|oversized|fleece|hooded|winter)\b/i,
        weight: 20,
        reason: 'Hoodie attribute',
      },
    ],
  },
  {
    categoryId: 'cat_women_jackets',
    name: "Women's Jackets",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_winter',
    productType: 'women_jackets',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_winter_outerwear'],
    primaryTerms: [
      {
        term: /\b(jackets?|bomber\s+jacket|denim\s+jacket|leather\s+jacket|puffer\s+jacket|biker\s+jacket|varsity\s+jacket|crop\s+jacket|winter\s+jacket)\b/i,
        weight: 65,
        reason: 'Women jacket',
      },
    ],
    contextTerms: [
      {
        term: /\b(outerwear|winter|zip\s+up|puffer|quilted)\b/i,
        weight: 20,
        reason: 'Outerwear style',
      },
    ],
  },
  {
    categoryId: 'cat_women_blazers_coats',
    name: "Women's Blazers & Coats",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_winter',
    productType: 'women_blazers_coats',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_winter_outerwear'],
    primaryTerms: [
      {
        term: /\b(blazers?|trench\s+coats?|overcoats?|peacoats?|long\s+coats?|woollen\s+coats?)\b/i,
        weight: 68,
        reason: 'Blazer / Coat',
      },
    ],
  },
  {
    categoryId: 'cat_women_shrugs',
    name: 'Shrugs & Capes',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_winter',
    productType: 'women_shrugs',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_winter_outerwear'],
    primaryTerms: [
      {
        term: /\b(shrugs?|bolero|capes?|long\s+shrug|ethnic\s+shrug)\b/i,
        weight: 70,
        reason: 'Shrug / Cape',
      },
    ],
  },
  {
    categoryId: 'cat_women_shawls',
    name: 'Shawls & Ponchos',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_winter',
    productType: 'women_shawls',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_winter_outerwear'],
    primaryTerms: [
      {
        term: /\b(shawls?|ponchos?|pashmina|kashmiri\s+shawl|woollen\s+shawl)\b/i,
        weight: 70,
        reason: 'Shawl / Poncho',
      },
    ],
  },
  {
    categoryId: 'cat_women_panties',
    name: "Women's Panties",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_innerwear',
    productType: 'women_panties',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_innerwear'],
    primaryTerms: [
      {
        term: /\b(panties?|panty|briefs?|boyshorts?|hipster|thongs?|bikini\s+panty)\b/i,
        weight: 75,
        reason: 'Women panties',
      },
    ],
    contextTerms: [
      {
        term: /\b(seamless|cotton|pack\s+of|innerwear|stretch)\b/i,
        weight: 20,
        reason: 'Panties attributes',
      },
    ],
  },
  {
    categoryId: 'cat_women_bras',
    name: "Women's Bras",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_innerwear',
    productType: 'women_bras',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_innerwear'],
    primaryTerms: [
      {
        term: /\b(bras?|sports\s+bra|padded\s+bra|t-?shirt\s+bra|push\s+up\s+bra|bralette)\b/i,
        weight: 75,
        reason: 'Women bra',
      },
    ],
    contextTerms: [
      {
        term: /\b(seamless|padded|wirefree|underwire|cotton)\b/i,
        weight: 20,
        reason: 'Bra styling',
      },
    ],
  },
  {
    categoryId: 'cat_women_lingerie',
    name: "Women's Lingerie",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_innerwear',
    productType: 'women_lingerie',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_innerwear'],
    primaryTerms: [
      {
        term: /\b(lingerie|babydoll|nightdress|chemise|teddy|corset)\b/i,
        weight: 75,
        reason: 'Women lingerie',
      },
    ],
    contextTerms: [
      { term: /\b(lace|satin|sheer|sexy|bridal)\b/i, weight: 20, reason: 'Lingerie features' },
    ],
  },
  {
    categoryId: 'cat_women_camisoles',
    name: "Women's Camisoles",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_innerwear',
    productType: 'women_camisoles',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_innerwear'],
    primaryTerms: [
      {
        term: /\b(camisoles?|tank\s+slip|slip|spaghetti\s+top)\b/i,
        weight: 75,
        reason: 'Women camisole',
      },
    ],
    contextTerms: [
      {
        term: /\b(cotton|pure\s+cotton|tank|innerwear)\b/i,
        weight: 20,
        reason: 'Camisole attributes',
      },
    ],
  },
  {
    categoryId: 'cat_women_shapewear',
    name: "Women's Shapewear",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_shapewear',
    productType: 'women_shapewear',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_shapewear_sec'],
    primaryTerms: [
      {
        term: /\b(shapewear|body\s+shaper|tummy\s+tucker|waist\s+cincher|saree\s+shapewear)\b/i,
        weight: 75,
        reason: 'Women shapewear',
      },
    ],
    contextTerms: [
      {
        term: /\b(compression|high\s+waist|slimming|seamless)\b/i,
        weight: 20,
        reason: 'Shapewear features',
      },
    ],
  },
  {
    categoryId: 'cat_women_thermals',
    name: "Women's Thermals",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_winter_essentials',
    productType: 'women_thermals',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_winter_essentials'],
    primaryTerms: [
      {
        term: /\b(thermals?|thermal\s+set|winter\s+thermal|thermal\s+top|thermal\s+bottom)\b/i,
        weight: 75,
        reason: 'Women thermals',
      },
    ],
    contextTerms: [
      {
        term: /\b(winter|warm|fleece|innerwear|body\s+warmer)\b/i,
        weight: 20,
        reason: 'Thermal features',
      },
    ],
  },
  {
    categoryId: 'cat_women_lounge_sets',
    name: "Women's Lounge Sets",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_loungewear',
    productType: 'women_sleepwear',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_comfort_wear'],
    primaryTerms: [
      {
        term: /\b(loungewear|lounge\s+set|comfort\s+wear)\b/i,
        weight: 75,
        reason: 'Women loungewear',
      },
    ],
    contextTerms: [
      {
        term: /\b(cotton|relax|sleep|comfort|set)\b/i,
        weight: 20,
        reason: 'Loungewear attributes',
      },
    ],
  },
  {
    categoryId: 'cat_women_night_suits',
    name: "Women's Night Suits",
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_sleepwear',
    productType: 'women_sleepwear',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_sleepwear'],
    primaryTerms: [
      {
        term: /\b(night\s+suit|nightwear|sleepwear|pyjama\s+set)\b/i,
        weight: 75,
        reason: 'Women night suit',
      },
    ],
    contextTerms: [
      { term: /\b(print|floral|cotton|soft|sleep)\b/i, weight: 20, reason: 'Night suit features' },
    ],
  },
  {
    categoryId: 'cat_women_night_dresses',
    name: 'Nighties & Night Dresses',
    department: 'women',
    deptId: 'dept_women',
    subId: 'sub_women_sleepwear',
    productType: 'women_night_dresses',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_sleepwear'],
    primaryTerms: [
      {
        term: /\b(nighty|nightie|night\s*dress|sleepshirt|maxi\s+nighty)\b/i,
        weight: 78,
        reason: 'Women night dress / nighty',
      },
    ],
  },
  {
    categoryId: 'cat_women_sports_bras',
    name: 'Sports Bras',
    department: 'women',
    deptId: 'dept_women',
    subId: 'women_activewear',
    productType: 'women_sports_bras',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_activewear'],
    primaryTerms: [
      {
        term: /\b(sports?\s+bra|gym\s+bra|yoga\s+bra|padded\s+sports\s+bra)\b/i,
        weight: 85,
        reason: 'Women sports bra',
      },
    ],
  },
  {
    categoryId: 'cat_women_gym_leggings',
    name: 'Gym Leggings & Tights',
    department: 'women',
    deptId: 'dept_women',
    subId: 'women_activewear',
    productType: 'women_gym_leggings',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_activewear'],
    primaryTerms: [
      {
        term: /\b(gym\s+leggings?|workout\s+leggings?|yoga\s+pants?|compression\s+tights?|sports?\s+leggings?)\b/i,
        weight: 80,
        reason: 'Women activewear leggings',
      },
    ],
  },
  {
    categoryId: 'cat_women_feeding_kurtas',
    name: 'Feeding Kurtas & Maternity Wear',
    department: 'women',
    deptId: 'dept_women',
    subId: 'women_maternity',
    productType: 'women_feeding_kurtas',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_maternity'],
    primaryTerms: [
      {
        term: /\b(feeding\s+kurta|feeding\s+kurti|maternity\s+kurta|nursing\s+kurta|maternity\s+wear)\b/i,
        weight: 82,
        reason: 'Maternity feeding kurta',
      },
    ],
  },
  {
    categoryId: 'cat_women_maternity_dresses',
    name: 'Maternity & Nursing Dresses',
    department: 'women',
    deptId: 'dept_women',
    subId: 'women_maternity',
    productType: 'women_maternity_dresses',
    departmentGroup: 'group_women',
    parentCategoryIds: ['cat_women_maternity'],
    primaryTerms: [
      {
        term: /\b(maternity\s+dress|nursing\s+dress|maternity\s+gown|maternity\s+maxi|pregnancy\s+dress)\b/i,
        weight: 82,
        reason: 'Maternity dress',
      },
    ],
  },
  {
    categoryId: 'cat_men_thermals',
    name: "Men's Thermals",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_essentials',
    productType: 'men_thermals',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_winter_essentials'],
    primaryTerms: [
      {
        term: /\b(thermals?|thermal\s+innerwear|body\s+warmer|thermal\s+set)\b/i,
        weight: 75,
        reason: 'Men thermals',
      },
    ],
    contextTerms: [
      { term: /\b(winter|warm|fleece|innerwear)\b/i, weight: 20, reason: 'Thermal features' },
    ],
  },

  // ===========================================================================
  // MEN CATEGORIES
  // ===========================================================================
  {
    categoryId: 'cat_men_tshirts',
    name: "Men's T-Shirts",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_topwear',
    productType: 'men_tshirts',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_topwear'],
    primaryTerms: [
      {
        term: /\b(t-?shirt|tshirts?|tees?|graphic\s+tee|round\s+neck\s+tee|v-?neck\s+tee|crewneck\s+tee|oversized\s+t-?shirt)\b/i,
        weight: 60,
        reason: 'T-shirt keyword',
      },
    ],
    contextTerms: [
      {
        term: /\b(combed\s+cotton|half\s+sleeve|graphic|printed|solid\s+tee|bio\s*wash)\b/i,
        weight: 20,
        reason: 'T-shirt attributes',
      },
    ],
    negativeTerms: [/\b(polo|collared|shirt\s+formal)\b/i],
  },
  {
    categoryId: 'cat_men_polos',
    name: "Men's Polos",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_topwear',
    productType: 'men_polos',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_topwear'],
    primaryTerms: [
      {
        term: /\b(polo|polos|polo\s+t-?shirt|collared\s+t-?shirt|pique\s+polo)\b/i,
        weight: 65,
        reason: 'Polo shirt',
      },
    ],
    contextTerms: [
      {
        term: /\b(ribbed\s+collar|matty|pique|button\s+placket)\b/i,
        weight: 20,
        reason: 'Polo features',
      },
    ],
  },
  {
    categoryId: 'cat_men_shirts',
    name: "Men's Shirts",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_topwear',
    productType: 'men_shirts',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_topwear'],
    primaryTerms: [
      {
        term: /\b(shirts?|casual\s+shirt|printed\s+shirt|linen\s+shirt|checked\s+shirt|striped\s+shirt|denim\s+shirt|cuban\s+collar|mandarin\s+collar)\b/i,
        weight: 55,
        reason: 'Men shirt',
      },
    ],
    contextTerms: [
      {
        term: /\b(button\s+down|full\s+sleeve|half\s+sleeve|cotton\s+shirt|slim\s+fit\s+shirt)\b/i,
        weight: 20,
        reason: 'Shirt styling',
      },
    ],
    negativeTerms: [/\b(t-?shirt|tee|polo|sweatshirt)\b/i],
  },
  {
    categoryId: 'cat_men_formal_shirts',
    name: "Men's Formal Shirts",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_topwear',
    productType: 'men_shirts',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_topwear', 'cat_men_formal'],
    primaryTerms: [
      {
        term: /\b(formal\s+shirt|office\s+shirt|oxford\s+shirt|business\s+shirt|dress\s+shirt)\b/i,
        weight: 65,
        reason: 'Formal shirt',
      },
    ],
    contextTerms: [
      {
        term: /\b(crisp|solid|formal|office|executive|spread\s+collar)\b/i,
        weight: 25,
        reason: 'Formal work attributes',
      },
    ],
  },
  {
    categoryId: 'cat_men_jeans',
    name: "Men's Jeans",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_bottomwear',
    productType: 'men_jeans',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_bottomwear'],
    primaryTerms: [
      {
        term: /\b(jeans|denim\s+pants|skinny\s+jeans|slim\s+fit\s+jeans|tapered\s+jeans|straight\s+fit\s+jeans|bootcut\s+jeans)\b/i,
        weight: 65,
        reason: 'Men jeans',
      },
    ],
    contextTerms: [
      {
        term: /\b(denim|washed|distressed|mid\s+rise|stretchable)\b/i,
        weight: 20,
        reason: 'Denim wash/fit',
      },
    ],
  },
  {
    categoryId: 'cat_men_trousers',
    name: "Men's Trousers",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_bottomwear',
    productType: 'men_trousers',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_bottomwear'],
    primaryTerms: [
      {
        term: /\b(trousers?|formal\s+trousers?|formal\s+pants?|pleated\s+trousers?|office\s+pants?)\b/i,
        weight: 60,
        reason: 'Men trousers',
      },
    ],
    contextTerms: [
      {
        term: /\b(formal|office|creased|flat\s+front|slim\s+trouser)\b/i,
        weight: 20,
        reason: 'Trouser fit',
      },
    ],
  },
  {
    categoryId: 'cat_men_chinos',
    name: "Men's Chinos",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_bottomwear',
    productType: 'men_chinos',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_bottomwear'],
    primaryTerms: [
      {
        term: /\b(chinos?|cotton\s+trousers?|casual\s+trousers?|khakis?)\b/i,
        weight: 60,
        reason: 'Men chinos',
      },
    ],
    contextTerms: [
      {
        term: /\b(stretch\s+cotton|slim\s+fit|casual\s+smart)\b/i,
        weight: 20,
        reason: 'Chino features',
      },
    ],
  },
  {
    categoryId: 'cat_men_cargos',
    name: "Men's Cargo Pants",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_bottomwear',
    productType: 'men_cargos',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_bottomwear'],
    primaryTerms: [
      {
        term: /\b(cargos?|cargo\s+pants?|cargo\s+trousers?|tactical\s+pants?|combat\s+pants?)\b/i,
        weight: 65,
        reason: 'Cargo pants',
      },
    ],
    contextTerms: [
      {
        term: /\b(multi\s+pocket|streetwear|baggy|drawstring)\b/i,
        weight: 20,
        reason: 'Cargo styling',
      },
    ],
  },
  {
    categoryId: 'cat_men_kurtas',
    name: "Men's Kurtas",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_ethnic',
    productType: 'men_kurtas',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_ethnic'],
    primaryTerms: [
      {
        term: /\b(kurta|kurtas|short\s+kurta|pathani\s+kurta|mandarin\s+kurta)\b/i,
        weight: 55,
        reason: 'Men kurta',
      },
    ],
    contextTerms: [
      {
        term: /\b(cotton\s+kurta|festive|chikankari|ethnic)\b/i,
        weight: 20,
        reason: 'Kurta attributes',
      },
    ],
    negativeTerms: [/\b(kurta\s+pajama|kurta\s+set|suit)\b/i],
  },
  {
    categoryId: 'cat_men_kurta_sets',
    name: "Men's Kurta Sets & Pajama",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_ethnic',
    productType: 'men_kurta_sets',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_ethnic'],
    primaryTerms: [
      {
        term: /\b(kurta\s+pajama|kurta\s+set|dhoti\s+kurta|sherwani\s+set|kurta\s+with\s+churidar)\b/i,
        weight: 65,
        reason: 'Men ethnic set',
      },
    ],
    contextTerms: [
      {
        term: /\b(with\s+pajama|with\s+dhoti|festive\s+set|wedding)\b/i,
        weight: 25,
        reason: 'Set components',
      },
    ],
  },
  {
    categoryId: 'cat_men_hoodies',
    name: "Men's Hoodies",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_topwear',
    productType: 'men_hoodies',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_topwear'],
    primaryTerms: [
      {
        term: /\b(hoodies?|hooded\s+sweatshirt|pullover\s+hoodie|zipper\s+hoodie)\b/i,
        weight: 65,
        reason: 'Hoodie',
      },
    ],
    contextTerms: [
      {
        term: /\b(kangaroo\s+pocket|drawstring|fleece|winter)\b/i,
        weight: 20,
        reason: 'Hoodie attributes',
      },
    ],
  },
  {
    categoryId: 'cat_men_sweatshirts',
    name: "Men's Sweatshirts",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_topwear',
    productType: 'men_sweatshirts',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_topwear'],
    primaryTerms: [
      {
        term: /\b(sweatshirts?|crewneck\s+sweatshirt|fleece\s+pullover)\b/i,
        weight: 65,
        reason: 'Sweatshirt',
      },
    ],
    contextTerms: [
      {
        term: /\b(ribbed\s+cuff|crew\s+neck|warm|winter)\b/i,
        weight: 20,
        reason: 'Sweatshirt features',
      },
    ],
  },
  {
    categoryId: 'cat_men_trackpants',
    name: "Men's Track Pants",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_bottomwear',
    productType: 'men_trackpants',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_bottomwear'],
    primaryTerms: [
      {
        term: /\b(track\s*pants?|track\s*lowers?|lowers?|joggers?|sweatpants?|gym\s+pants?|active\s+pants?)\b/i,
        weight: 65,
        reason: 'Track pants / lower',
      },
    ],
    contextTerms: [
      {
        term: /\b(fleece|drawstring|relaxed\s+fit|camo|sporty|active|cotton\s+blend)\b/i,
        weight: 20,
        reason: 'Lower / tracksuit styling',
      },
    ],
  },
  {
    categoryId: 'cat_men_jackets',
    name: "Men's Jackets",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_topwear',
    productType: 'men_jackets',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_topwear'],
    primaryTerms: [
      {
        term: /\b(jackets?|winter\s+jacket|bomber\s+jacket|puffer\s+jacket|windcheater|leather\s+jacket)\b/i,
        weight: 65,
        reason: 'Men jacket',
      },
    ],
    contextTerms: [
      {
        term: /\b(zipper|winter|warm|padded|quilted|hooded)\b/i,
        weight: 20,
        reason: 'Jacket features',
      },
    ],
  },
  {
    categoryId: 'cat_men_blazers',
    name: "Men's Blazers & Suits",
    department: 'men',
    deptId: 'dept_men',
    subId: 'men_formal',
    productType: 'men_blazers',
    departmentGroup: 'group_men',
    parentCategoryIds: ['cat_men_formal'],
    primaryTerms: [
      {
        term: /\b(blazers?|suits?|tuxedo|formal\s+coat|waistcoat)\b/i,
        weight: 65,
        reason: 'Blazer/Suit',
      },
    ],
    contextTerms: [
      {
        term: /\b(single\s+breasted|double\s+breasted|slim\s+fit|wedding|formal)\b/i,
        weight: 20,
        reason: 'Suit style',
      },
    ],
  },

  // ===========================================================================
  // KIDS CATEGORIES
  // ===========================================================================
  // Boys Shirts
  {
    categoryId: 'cat_boys_shirts',
    name: "Boys' Shirts",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_boys',
    productType: 'kids_boys_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_boys', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(boys?\s+shirts?|boys?\s+casual\s+shirt|boys?\s+printed\s+shirt|boys?\s+checked\s+shirt|boys?\s+striped\s+shirt|boys?\s+full\s+sleeve\s+shirt)\b/i,
        weight: 75,
        reason: 'Boys shirt',
      },
      {
        term: /\b(printed\s+shirt|checked\s+shirt|casual\s+shirt|full\s+sleeve\s+shirt)\b/i,
        weight: 50,
        reason: 'Shirt garment',
      },
    ],
    contextTerms: [
      {
        term: /\b(button|collar|cotton|printed|checked|full\s+sleeve)\b/i,
        weight: 20,
        reason: 'Shirt styling',
      },
    ],
    negativeTerms: [/\b(t-?shirt|tee|polo|kurta|sweater|cardigan)\b/i],
  },
  // Boys T-Shirts
  {
    categoryId: 'cat_boys_tshirts',
    name: "Boys' T-Shirts",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_boys',
    productType: 'kids_boys_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_boys', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(boys?\s+t-?shirts?|boys?\s+tees?|graphic\s+tee\s+for\s+boys?|boys?\s+textured\s+full\s+sleeve\s+t-?shirt)\b/i,
        weight: 75,
        reason: 'Boy t-shirt',
      },
      { term: /\b(t-?shirts?|tees?)\b/i, weight: 50, reason: 'T-shirt garment' },
    ],
    contextTerms: [
      {
        term: /\b(cartoon|printed|half\s+sleeve|cotton|textured)\b/i,
        weight: 20,
        reason: 'Kids graphics',
      },
    ],
    negativeTerms: [/\b(polo|collared|shirt\s+formal)\b/i],
  },
  // Boys Polos
  {
    categoryId: 'cat_boys_polos',
    name: "Boys' Polos",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_boys',
    productType: 'kids_boys_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_boys', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(boys?\s+polos?|boys?\s+polo\s+t-?shirt|collared\s+t-?shirt\s+for\s+boys?)\b/i,
        weight: 75,
        reason: 'Boy polo',
      },
      { term: /\b(polos?|polo\s+t-?shirt)\b/i, weight: 55, reason: 'Polo garment' },
    ],
    contextTerms: [{ term: /\b(collar|matty|pique)\b/i, weight: 20, reason: 'Polo feature' }],
  },
  // Boys Sweaters & Jackets
  {
    categoryId: 'cat_boys_jackets',
    name: "Boys' Jackets & Sweaters",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_boys',
    productType: 'kids_boys_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_boys', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(boys?\s+sweaters?|boys?\s+knitted\s+winter\s+sweater|boys?\s+cardigans?|boys?\s+jackets?|boys?\s+hoodies?)\b/i,
        weight: 80,
        reason: 'Boy winterwear / sweater',
      },
      {
        term: /\b(knitted\s+winter\s+sweater|winter\s+sweater|cardigans?|jackets?|hoodies?)\b/i,
        weight: 55,
        reason: 'Winter garment',
      },
    ],
    contextTerms: [
      {
        term: /\b(knitted|woolen|warm|winter|pullover|full\s+sleeve)\b/i,
        weight: 20,
        reason: 'Winter styling',
      },
    ],
    negativeTerms: [/\b(girls?|baby\s+girls?)\b/i],
  },
  // Boys Ethnic Wear
  {
    categoryId: 'cat_boys_ethnic',
    name: "Boys' Ethnic Wear & Party Suits",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_boys',
    productType: 'kids_ethnic_wear',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_boys', 'cat_kids_ethnic', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(boys?\s+kurta|boys?\s+kurta\s+set|boys?\s+kurta\s+pajama|boys?\s+sherwani|kids?\s+party\s+wear\s+suit|party\s+wear\s+suit|dhoti\s+kurta\s+for\s+boys?|boys?\s+ethnic)\b/i,
        weight: 75,
        reason: 'Boys ethnic / suit',
      },
      {
        term: /\b(kurta\s+set|kurta\s+pajama|sherwani|embroidered\s+kurta)\b/i,
        weight: 55,
        reason: 'Ethnic set',
      },
    ],
    contextTerms: [
      {
        term: /\b(embroidered|festive|wedding|party\s+wear|traditional)\b/i,
        weight: 20,
        reason: 'Ethnic festive',
      },
    ],
  },
  // Boys Jeans
  {
    categoryId: 'cat_boys_jeans',
    name: "Boys' Jeans",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_boys',
    productType: 'kids_boys_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_boys', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(boys?\s+jeans|boys?\s+denims?)\b/i,
        weight: 75,
        reason: 'Boys jeans',
      },
      { term: /\b(jeans|denims?)\b/i, weight: 50, reason: 'Denim' },
    ],
    contextTerms: [
      { term: /\b(washed|elastic\s+waist|denim)\b/i, weight: 20, reason: 'Denim fit' },
    ],
  },
  // Boys Trousers
  {
    categoryId: 'cat_boys_trousers',
    name: "Boys' Trousers & Pants",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_boys',
    productType: 'kids_boys_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_boys', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(boys?\s+trousers?|boys?\s+pants?|boys?\s+chinos?)\b/i,
        weight: 75,
        reason: 'Boys trousers',
      },
      { term: /\b(trousers?|chinos?)\b/i, weight: 50, reason: 'Trousers' },
    ],
    contextTerms: [
      { term: /\b(cotton|drawstring|regular\s+fit)\b/i, weight: 20, reason: 'Trouser attributes' },
    ],
  },
  // Boys General Fashion / Tracksuits
  {
    categoryId: 'cat_kids_boys',
    name: "Boys' Fashion & Sets",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_boys',
    productType: 'kids_boys_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(boys?\s+tracksuit|kids?\s+tracksuit|fleece\s+tracksuit|winter\s+tracksuit\s+set|boys?\s+clothing|boys?\s+fashion)\b/i,
        weight: 70,
        reason: 'Boys clothing set / tracksuit',
      },
    ],
    contextTerms: [
      {
        term: /\b(tracksuit|fleece|track\s+set|matching\s+set)\b/i,
        weight: 25,
        reason: 'Tracksuit feature',
      },
    ],
    negativeTerms: [/\b(girls?)\b/i],
  },
  // Girls Tops & Tees
  {
    categoryId: 'cat_girls_tops_tees',
    name: "Girls' Tops & Tees",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_girls',
    productType: 'kids_girls_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_girls', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(girls?\s+tops?|girls?\s+tees?|girls?\s+t-?shirts?|girls?\s+textured\s+top)\b/i,
        weight: 75,
        reason: 'Girls top/tee',
      },
      { term: /\b(textured\s+top|crop\s+top|tops?|tees?)\b/i, weight: 50, reason: 'Top garment' },
    ],
    contextTerms: [
      { term: /\b(ruffle|printed|ribbed|cotton|cute)\b/i, weight: 20, reason: 'Top styling' },
    ],
  },
  // Girls Dresses & Gowns
  {
    categoryId: 'cat_girls_dresses',
    name: "Girls' Dresses & Gowns",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_girls',
    productType: 'kids_girls_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_girls', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(girls?\s+dresses?|frocks?|girls?\s+frock|girls?\s+party\s+wear\s+gown|party\s+wear\s+gown|girls?\s+gowns?|party\s+dress\s+for\s+girls?)\b/i,
        weight: 75,
        reason: 'Girls dress/gown',
      },
      { term: /\b(gowns?|dresses?|frocks?)\b/i, weight: 50, reason: 'Dress garment' },
    ],
    contextTerms: [
      {
        term: /\b(ruffle|princess|birthday|cute|tulle|flared|party\s+wear)\b/i,
        weight: 25,
        reason: 'Frock/gown styling',
      },
    ],
  },
  // Girls Jackets & Cardigans
  {
    categoryId: 'cat_girls_jackets',
    name: "Girls' Jackets & Cardigans",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_girls',
    productType: 'kids_girls_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_girls', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(girls?\s+cardigans?|girls?\s+knitted\s+winter\s+cardigan|girls?\s+sweaters?|girls?\s+jackets?|girls?\s+hoodies?)\b/i,
        weight: 80,
        reason: 'Girls cardigan / jacket',
      },
      {
        term: /\b(knitted\s+winter\s+cardigan|cardigans?|winter\s+cardigan)\b/i,
        weight: 55,
        reason: 'Cardigan garment',
      },
    ],
    contextTerms: [
      {
        term: /\b(knitted|warm|winter|button|soft|cozy)\b/i,
        weight: 20,
        reason: 'Cardigan feature',
      },
    ],
    negativeTerms: [/\b(boys?)\b/i],
  },
  // Girls Ethnic Wear
  {
    categoryId: 'cat_girls_ethnic',
    name: "Girls' Ethnic Wear",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_girls',
    productType: 'kids_ethnic_wear',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_girls', 'cat_kids_ethnic', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(girls?\s+printed\s+kurti|girls?\s+kurtis?|girls?\s+lehenga|girls?\s+anarkali|girls?\s+ethnic)\b/i,
        weight: 75,
        reason: 'Girls ethnic wear',
      },
      { term: /\b(kurtis?|lehenga\s+choli|ethnic\s+set)\b/i, weight: 50, reason: 'Ethnic garment' },
    ],
    contextTerms: [
      {
        term: /\b(festive|diwali|wedding|traditional|printed)\b/i,
        weight: 20,
        reason: 'Ethnic festive',
      },
    ],
  },
  // Girls General Fashion & Fleece
  {
    categoryId: 'cat_kids_girls',
    name: "Girls' Fashion & Sets",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_girls',
    productType: 'kids_girls_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(girls?\s+fleece|girls?\s+tracksuit|girls?\s+clothing|girls?\s+fashion)\b/i,
        weight: 70,
        reason: 'Girls clothing / fleece set',
      },
    ],
    contextTerms: [
      {
        term: /\b(fleece|tracksuit|matching\s+set|pink)\b/i,
        weight: 25,
        reason: 'Fleece tracksuit',
      },
    ],
  },
  // Baby Boys
  {
    categoryId: 'cat_baby_boys',
    name: 'Baby Boys Outfits & Sets',
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_baby',
    productType: 'kids_baby_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_baby', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(baby\s+boys?|baby\s+boys?\s+sweater|baby\s+boys?\s+printed\s+t-?shirt|baby\s+boys?\s+woolen\s+sweater|round\s+neck\s+sweater\s+&\s+pant\s+set|woolen\s+sweater\s+&\s+pant\s+set)\b/i,
        weight: 80,
        reason: 'Baby boy outfit set',
      },
    ],
    contextTerms: [
      {
        term: /\b(infant|toddler|sweater\s+&\s+pant|t-?shirt\s+&\s+shorts|baby)\b/i,
        weight: 25,
        reason: 'Baby boy outfit',
      },
    ],
  },
  // Baby Girls
  {
    categoryId: 'cat_baby_girls',
    name: 'Baby Girls Outfits & Frocks',
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_baby',
    productType: 'kids_baby_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_baby', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(baby\s+girls?|baby\s+girls?\s+frock|baby\s+girls?\s+dress|baby\s+girls?\s+set)\b/i,
        weight: 80,
        reason: 'Baby girl outfit',
      },
    ],
    contextTerms: [
      { term: /\b(infant|newborn|baby|cute|pink)\b/i, weight: 25, reason: 'Baby girl attributes' },
    ],
  },
  // Baby Sets
  {
    categoryId: 'cat_baby_sets',
    name: 'Baby Sets & Combos',
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_baby',
    productType: 'kids_baby_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_baby', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(baby\s+sets?|infant\s+sets?|sweater\s+&\s+pant\s+set|t-?shirt\s+&\s+shorts\s+set|2\s*piece\s+baby\s+set)\b/i,
        weight: 75,
        reason: 'Baby set',
      },
    ],
    contextTerms: [
      {
        term: /\b(soft\s+cotton|snap\s+button|baby|infant)\b/i,
        weight: 20,
        reason: 'Baby set features',
      },
    ],
  },
  // Baby Rompers
  {
    categoryId: 'cat_baby_rompers',
    name: 'Baby Rompers & Sleepsuits',
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_baby',
    productType: 'kids_baby_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: ['cat_kids_baby', 'cat_kids_all_fashion'],
    primaryTerms: [
      {
        term: /\b(rompers?|onesies?|baby\s+suit|infant\s+wear|newborn\s+clothing|bodysuit)\b/i,
        weight: 75,
        reason: 'Baby romper',
      },
    ],
    contextTerms: [
      {
        term: /\b(snap\s+button|soft\s+cotton|infant|toddler|newborn)\b/i,
        weight: 25,
        reason: 'Infant wear features',
      },
    ],
  },
  // All Kids Fashion Fallback
  {
    categoryId: 'cat_kids_all_fashion',
    name: "All Kids' Fashion",
    department: 'kids',
    deptId: 'dept_kids',
    subId: 'kids_all',
    productType: 'kids_boys_clothing',
    departmentGroup: 'group_kids',
    parentCategoryIds: [],
    primaryTerms: [
      {
        term: /\b(kids?\s+fashion|kids?\s+wear|kids?\s+clothing|children\s+wear)\b/i,
        weight: 50,
        reason: 'Kids umbrella category',
      },
    ],
    contextTerms: [{ term: /\b(child|kids|toddler)\b/i, weight: 20, reason: 'Kids context' }],
  },
];

// -----------------------------------------------------------------------------
// 3. ATTRIBUTE EXTRACTION ENGINE (Title -> Attributes)
// -----------------------------------------------------------------------------
const FABRIC_PATTERNS: { name: string; regex: RegExp }[] = [
  { name: 'Banarasi Silk', regex: /\b(banarasi\s+silk|banarasi)\b/i },
  { name: 'Kanjeevaram Silk', regex: /\b(kanjeevaram|kanjivaram)\b/i },
  { name: 'Pure Cotton', regex: /\b(pure\s+cotton|100%\s+cotton|combed\s+cotton)\b/i },
  { name: 'Cotton Silk', regex: /\b(cotton\s+silk)\b/i },
  { name: 'Georgette', regex: /\b(georgette|pure\s+georgette)\b/i },
  { name: 'Chiffon', regex: /\b(chiffon|pure\s+chiffon)\b/i },
  { name: 'Chanderi', regex: /\b(chanderi|chanderi\s+silk|chanderi\s+cotton)\b/i },
  { name: 'Organza', regex: /\b(organza|pure\s+organza)\b/i },
  { name: 'Rayon', regex: /\b(rayon|viscose\s+rayon)\b/i },
  { name: 'Linen', regex: /\b(linen|pure\s+linen)\b/i },
  { name: 'Denim', regex: /\b(denim|cotton\s+denim)\b/i },
  { name: 'Velvet', regex: /\b(velvet)\b/i },
  { name: 'Satin', regex: /\b(satin|silk\s+satin)\b/i },
  { name: 'Cotton', regex: /\b(cotton)\b/i },
  { name: 'Silk', regex: /\b(silk)\b/i },
];

const PATTERN_PATTERNS: { name: string; regex: RegExp }[] = [
  { name: 'Floral Printed', regex: /\b(floral|flower\s+print|floral\s+printed)\b/i },
  { name: 'Zari Work', regex: /\b(zari|zari\s+border|gold\s+zari|silver\s+zari)\b/i },
  { name: 'Chikankari', regex: /\b(chikankari|chikan\s+work|lucknowi)\b/i },
  { name: 'Embroidered', regex: /\b(embroidered|embroidery|thread\s+work)\b/i },
  { name: 'Bandhani', regex: /\b(bandhani|tie\s*(&|and)?\s*dye|bandhej)\b/i },
  { name: 'Block Printed', regex: /\b(block\s+print|hand\s*block|kalamkari)\b/i },
  { name: 'Striped', regex: /\b(striped|stripes)\b/i },
  { name: 'Checked', regex: /\b(checked|checks|plaid)\b/i },
  { name: 'Graphic', regex: /\b(graphic|printed\s+graphic|typography)\b/i },
  { name: 'Solid', regex: /\b(solid|plain)\b/i },
  { name: 'Printed', regex: /\b(printed|print)\b/i },
];

const SLEEVE_PATTERNS: { name: string; regex: RegExp }[] = [
  { name: 'Sleeveless', regex: /\b(sleeveless|without\s+sleeves?)\b/i },
  { name: 'Full Sleeve', regex: /\b(full\s+sleeves?|long\s+sleeves?)\b/i },
  { name: '3/4th Sleeve', regex: /\b(3\/4th?\s+sleeves?|three\s+quarter\s+sleeves?)\b/i },
  { name: 'Half Sleeve', regex: /\b(half\s+sleeves?|short\s+sleeves?)\b/i },
];

function extractAttributesFromText(text: string, price: number): ExtractedAttributes {
  const result: ExtractedAttributes = {};

  for (const item of FABRIC_PATTERNS) {
    if (item.regex.test(text)) {
      result.fabric = item.name;
      break;
    }
  }

  for (const item of PATTERN_PATTERNS) {
    if (item.regex.test(text)) {
      result.pattern = item.name;
      break;
    }
  }

  for (const item of SLEEVE_PATTERNS) {
    if (item.regex.test(text)) {
      result.sleeve = item.name;
      break;
    }
  }

  // Suggest GST Rate & HSN Code
  if (price > 0) {
    result.suggestedGstRate = price <= 1000 ? 5 : 12;
  }

  // Suggest HSN & GST
  if (
    /\b(shoe|shoes|sneaker|sneakers|heel|heels|flat|flats|jutti|juttis|mojari|mojaris|loafer|loafers|sandal|sandals|slipper|slippers|boot|boots|footwear)\b/i.test(
      text,
    )
  ) {
    result.suggestedHsnCode = '6404'; // Footwear
    result.suggestedGstRate = price <= 1000 ? 5 : 12;
  } else if (
    /\b(bag|bags|handbag|handbags|tote|sling|backpack|backpacks|wallet|wallets|purse|purses|duffel|duffle|tuffle|cardholder)\b/i.test(
      text,
    )
  ) {
    result.suggestedHsnCode = '4202'; // Travel goods, handbags, wallets
    result.suggestedGstRate = 18;
  } else if (/\b(belt|belts|kamarbandh)\b/i.test(text)) {
    result.suggestedHsnCode = '4203'; // Belts & accessories
    result.suggestedGstRate = 18;
  } else if (/\b(watch|watches|wristwatch)\b/i.test(text)) {
    result.suggestedHsnCode = '9102'; // Wristwatches
    result.suggestedGstRate = 18;
  } else if (/\b(sunglass|sunglasses|shades|goggles|eyewear)\b/i.test(text)) {
    result.suggestedHsnCode = '9004'; // Sunglasses & eyewear
    result.suggestedGstRate = 18;
  } else if (
    /\b(jewel|jewellery|jewelry|necklace|earring|earrings|jhumka|jhumkas|bangle|bangles|bracelet|ring|rings|pendant|choker|anklet|payal)\b/i.test(
      text,
    )
  ) {
    result.suggestedHsnCode = '7117'; // Imitation Jewellery
    result.suggestedGstRate = 3;
  } else if (/\b(saree|sari|kurta|kurti|lehenga|suit)\b/i.test(text)) {
    result.suggestedHsnCode = '6204'; // Women Suits, Ensembles, Dresses
    result.suggestedGstRate = price <= 1000 ? 5 : 12;
  } else if (/\b(t-?shirt|tee|polo)\b/i.test(text)) {
    result.suggestedHsnCode = '6109'; // T-Shirts, singlets, knitted
    result.suggestedGstRate = price <= 1000 ? 5 : 12;
  } else if (/\b(shirt|trousers|jeans|blazer)\b/i.test(text)) {
    result.suggestedHsnCode = '6203'; // Men Suits, Ensembles, Trousers, Shirts
    result.suggestedGstRate = price <= 1000 ? 5 : 12;
  }

  return result;
}

// -----------------------------------------------------------------------------
// 4. MAIN AUTO-CATEGORIZATION & SHORTLISTING FUNCTION
// -----------------------------------------------------------------------------
export function autoCategorizeProduct(
  product: ProductInputForCategorization,
): AutoCategorizeResult {
  const rawTitle = product.name || '';
  const rawDesc = product.description || '';
  const rawFabric = product.fabric || '';
  const rawOccasion = product.occasion || '';

  const normalizedTitle = normalizeText(rawTitle);
  const normalizedDesc = normalizeText(rawDesc);
  const normalizedFabric = normalizeText(rawFabric);
  const normalizedOccasion = normalizeText(rawOccasion);

  const fullText =
    `${normalizedTitle} ${normalizedDesc} ${normalizedFabric} ${normalizedOccasion}`.toLowerCase();
  const allFlattened = getFlattenedCategoryOptions();
  const assignedCategoryIds = new Set<string>();
  const matchedRules: string[] = [];

  // Determine explicit or inferred gender
  let gender = (product.gender || '').toLowerCase().trim();
  let hasStrictGender = false;
  if (
    gender.includes('baby') ||
    gender.includes('boy') ||
    gender.includes('girl') ||
    gender.includes('kid')
  ) {
    gender = 'kids';
    hasStrictGender = true;
  } else if (gender.includes('women') || gender.includes('lad')) {
    gender = 'women';
    hasStrictGender = true;
  } else if (gender.includes('men') || gender.includes('gent')) {
    gender = 'men';
    hasStrictGender = true;
  } else {
    // 1. First, check title (product.name) directly for explicit gender indicators
    // This prevents boilerplate descriptions (e.g. copied saree text) from hijacking men's or kids items!
    const title = product.name || '';
    if (
      hasWord(
        title,
        /\b(kids?|baby|babies|infant|infants|toddler|toddlers|newborn|newborns|child|children|boys?|girls?)\b/i,
      )
    ) {
      gender = 'kids';
      hasStrictGender = true;
    } else if (
      hasWord(
        title,
        /\b(women|woman|womens|women's|women’s|ladies|female|mrs|miss|saree|sari|saris|sarees|lehenga|lehengas|kurti|kurtis|anarkali|choli|ghagra|dupatta|dupattas|one\s*piece|1\s*piece|onepiece|palazzos?|leggings?|jeggings?|shrugs?|salwar|sharara|gharara|sports?\s*bras?|nighty|nighties|night\s*dress|feeding\s*kurtas?|maternity|bra|bras|pantie|panties|lingerie|camisole|petticoat|frock|shapewear|body\s*shaper|tummy\s*tucker|jewellery|jewelry|necklace|jhumka|earring|earrings|bangle|bangles|maang\s*tikka|choker|mangalsutra|payal|anklet|handbag|handbags|clutch|clutches|potli|potlis|heels?|wedges?|stiletto)\b/i,
      )
    ) {
      gender = 'women';
      hasStrictGender = true;
    } else if (
      hasWord(
        title,
        /\b(men|man|mens|men's|men’s|gents|male|mr|sherwani|dhoti|kurta\s+pajama|nehru\s+jacket|bandhgala|boxers?|briefs?)\b/i,
      )
    ) {
      gender = 'men';
      hasStrictGender = true;
    } else {
      // 2. If title does not have explicit gender indicator, check fullText (title + description)
      if (
        hasWord(
          fullText,
          /\b(kids?|baby|babies|infant|infants|toddler|toddlers|newborn|newborns|child|children|boys?|girls?)\b/i,
        )
      ) {
        gender = 'kids';
        hasStrictGender = true;
      } else if (
        hasWord(
          fullText,
          /\b(women|woman|womens|women's|women’s|ladies|female|mrs|miss|saree|sari|saris|sarees|lehenga|lehengas|kurti|kurtis|anarkali|choli|ghagra|dupatta|dupattas|one\s*piece|1\s*piece|onepiece|palazzos?|leggings?|jeggings?|shrugs?|salwar|sharara|gharara|sports?\s*bras?|nighty|nighties|night\s*dress|feeding\s*kurtas?|maternity|bra|bras|pantie|panties|lingerie|camisole|petticoat|frock|shapewear|body\s*shaper|tummy\s*tucker|jewellery|jewelry|necklace|jhumka|earring|earrings|bangle|bangles|maang\s*tikka|choker|mangalsutra|payal|anklet|handbag|handbags|clutch|clutches|potli|potlis|heels?|wedges?|stiletto)\b/i,
        )
      ) {
        gender = 'women';
        hasStrictGender = true;
      } else if (
        hasWord(
          fullText,
          /\b(men|man|mens|men's|men’s|gents|male|mr|sherwani|dhoti|kurta\s+pajama|nehru\s+jacket|bandhgala|boxers?|briefs?)\b/i,
        )
      ) {
        gender = 'men';
        hasStrictGender = true;
      } else {
        gender = 'men';
        hasStrictGender = false;
      }
    }
  }

  // Score each Category Candidate using Multi-Factor Weights
  const candidateScores: {
    rule: CategoryRuleDef;
    score: number;
    reasons: string[];
  }[] = [];

  for (const rule of CATEGORY_RULES) {
    // Only strictly isolate departments when an explicit gender/department indicator was provided or detected
    if (hasStrictGender) {
      if (gender === 'kids' && rule.department !== 'kids') continue;
      if (gender === 'men' && rule.department !== 'men') continue;
      if (gender === 'women' && rule.department !== 'women') continue;
    }

    let score = 0;
    let hasPrimaryMatch = false;
    const reasons: string[] = [];

    // Gender boost
    if (rule.department === gender) {
      const boost = hasStrictGender ? 20 : 5;
      score += boost;
      reasons.push(`Matches target gender (${gender})`);
    } else if (hasStrictGender) {
      score -= 40; // Mismatched gender gets heavy penalty
    }

    // Check negative terms
    if (rule.negativeTerms) {
      const isDisqualified = rule.negativeTerms.some((neg) => hasWord(fullText, neg));
      if (isDisqualified) {
        continue; // Skip this category if negative keyword matched
      }
    }

    // Check primary terms (High weight 50-95)
    for (const pt of rule.primaryTerms) {
      if (hasWord(normalizedTitle, pt.term)) {
        score += pt.weight;
        reasons.push(`${pt.reason} in title (+${pt.weight})`);
        hasPrimaryMatch = true;
      } else if (hasWord(fullText, pt.term)) {
        score += Math.round(pt.weight * 0.7);
        reasons.push(`${pt.reason} in description (+${Math.round(pt.weight * 0.7)})`);
        hasPrimaryMatch = true;
      }
    }

    // Check context / secondary terms (Weight 15-25)
    for (const ct of rule.contextTerms || []) {
      if (hasWord(fullText, ct.term)) {
        score += ct.weight;
        reasons.push(`${ct.reason} matched (+${ct.weight})`);
      }
    }

    // Candidate MUST have matched at least one primary product keyword to qualify
    if (hasPrimaryMatch && score >= 40) {
      candidateScores.push({ rule, score, reasons });
    }
  }

  // Sort candidates by highest score
  candidateScores.sort((a, b) => b.score - a.score);

  // Compute Top Candidates with breadcrumbs and match percentages
  const maxScore = candidateScores.length > 0 ? Math.max(candidateScores[0].score, 80) : 80;
  const topCandidates: RankedCategoryCandidate[] = candidateScores.slice(0, 4).map((c) => {
    const flatCat = allFlattened.find((f: any) => f.id === c.rule.categoryId);
    const breadcrumb = flatCat?.breadcrumb || `${c.rule.department.toUpperCase()} > ${c.rule.name}`;
    const pct = Math.min(99, Math.max(55, Math.round((c.score / maxScore) * 98)));

    return {
      categoryId: c.rule.categoryId,
      name: c.rule.name,
      breadcrumb,
      score: c.score,
      matchPercentage: pct,
      suggestedProductType: c.rule.productType,
      departmentGroup: c.rule.departmentGroup,
      deptId: c.rule.deptId,
      subId: c.rule.subId,
      reasons: c.reasons,
    };
  });

  // Assign Top Candidate categories to output
  let primaryCategoryId =
    gender === 'kids'
      ? 'cat_kids_all_fashion'
      : gender === 'men'
        ? 'cat_men_shirts'
        : 'cat_women_sarees';
  let suggestedProductType =
    gender === 'kids' ? 'kids_boys_clothing' : gender === 'men' ? 'men_shirts' : 'women_sarees';
  let departmentGroup:
    | 'group_men'
    | 'group_women'
    | 'group_kids'
    | 'group_footwear'
    | 'group_accessories'
    | 'group_spotlight'
    | 'group_shops' =
    gender === 'men' ? 'group_men' : gender === 'kids' ? 'group_kids' : 'group_women';

  if (topCandidates.length > 0) {
    const winner = topCandidates[0];
    primaryCategoryId = winner.categoryId;
    suggestedProductType = winner.suggestedProductType;
    departmentGroup = winner.departmentGroup;
    assignedCategoryIds.add(winner.categoryId);

    const winningRule = CATEGORY_RULES.find((r) => r.categoryId === winner.categoryId);
    if (winningRule) {
      winningRule.parentCategoryIds.forEach((pid) => assignedCategoryIds.add(pid));
      matchedRules.push(winner.name);
    }
  } else {
    // Default fallback if no match found
    if (gender === 'men') {
      primaryCategoryId = 'cat_men_shirts';
      suggestedProductType = 'men_shirts';
      departmentGroup = 'group_men';
      assignedCategoryIds.add('cat_men_shirts');
      assignedCategoryIds.add('cat_men_topwear');
    } else if (gender === 'kids') {
      primaryCategoryId = 'cat_kids_all_fashion';
      suggestedProductType = 'kids_boys_clothing';
      departmentGroup = 'group_kids';
      assignedCategoryIds.add('cat_kids_all_fashion');
    } else {
      primaryCategoryId = 'cat_women_sarees';
      suggestedProductType = 'women_sarees';
      departmentGroup = 'group_women';
      assignedCategoryIds.add('cat_women_sarees');
      assignedCategoryIds.add('cat_women_indian_wear');
    }
  }

  // ---------------------------------------------------------------------------
  // 5. 4-TIER SPOTLIGHT & EXTRA CURATIONS GENERATOR
  // ---------------------------------------------------------------------------
  const spotlightCurations: SpotlightCurationItem[] = [];
  const price = Number(product.price || 0);
  const compareAtPrice = Number(product.compareAtPrice || 0);

  // TIER 1: Style & Aesthetic Vibes
  // Festivals of India
  if (
    hasWord(
      fullText,
      /\b(saree|sari|lehenga|choli|kurta|kurti|salwar|anarkali|sherwani|bandhgala|dupatta|kundan|ethnic|festive|wedding|bridal|banarasi|zari|chanderi|diwali|puja)\b/i,
    ) ||
    primaryCategoryId.includes('indian_wear') ||
    primaryCategoryId.includes('saree') ||
    primaryCategoryId.includes('lehenga') ||
    primaryCategoryId.includes('kurta')
  ) {
    assignedCategoryIds.add('spot_festivals_india');
    spotlightCurations.push({
      id: 'spot_festivals_india',
      name: 'Festivals of India',
      badge: 'Festive Vibe',
      reason: 'Ethnic, Traditional, or Festive Garment',
      tier: 'style',
    });
    matchedRules.push('Festivals of India');
  }

  // Trendy Street & Gen Z Fashion
  if (
    hasWord(
      fullText,
      /\b(graphic|oversized|cargo|cargos|hoodie|hoodies|sweatshirt|streetwear|baggy|crop\s+top|denim|ripped|flared\s+jeans|parachute)\b/i,
    )
  ) {
    assignedCategoryIds.add('spot_trendy_street');
    assignedCategoryIds.add('spot_genz_fashion');
    spotlightCurations.push({
      id: 'spot_trendy_street',
      name: 'Trendy Street',
      badge: 'Streetwear',
      reason: 'Oversized, Graphic, Cargo, or Streetwear Style',
      tier: 'style',
    });
    spotlightCurations.push({
      id: 'spot_genz_fashion',
      name: 'Gen Z Fashion',
      badge: 'Trending',
      reason: 'Youth Fashion & Modern Aesthetic',
      tier: 'style',
    });
    matchedRules.push('Trendy Street & Gen Z');
  }

  // Korean Aesthetic Store
  if (
    hasWord(
      fullText,
      /\b(coord|co-ord|oversized|korean|aesthetic|pleated|minimal|crop\s+top|pastel|wrap\s+dress|shirt\s+dress|chic|clean\s+girl)\b/i,
    )
  ) {
    assignedCategoryIds.add('spot_korean_store');
    spotlightCurations.push({
      id: 'spot_korean_store',
      name: 'Korean Store',
      badge: 'K-Aesthetic',
      reason: 'Korean Minimalist, Pastel, or Co-ord Vibe',
      tier: 'style',
    });
    matchedRules.push('Korean Aesthetic Store');
  }

  // Sports & Activewear
  if (
    hasWord(
      fullText,
      /\b(polo|track\s*pants?|joggers?|activewear|sports?|gym|running|athletic|dri-fit|workout)\b/i,
    )
  ) {
    assignedCategoryIds.add('spot_sports_store');
    spotlightCurations.push({
      id: 'spot_sports_store',
      name: 'Sports Store',
      badge: 'Activewear',
      reason: 'Gym, Athletic, Joggers, or Sports Apparel',
      tier: 'style',
    });
    matchedRules.push('Sports & Activewear');
  }

  // Shop Your Vibe (Occasion based)
  if (hasWord(fullText, /\b(formal|office|executive|blazer|formal\s+shirt|formal\s+trousers)\b/i)) {
    assignedCategoryIds.add('spot_shop_your_vibe');
    spotlightCurations.push({
      id: 'spot_shop_your_vibe',
      name: 'Work / Office Vibe',
      badge: 'Office Style',
      reason: 'Formal & Professional Workwear',
      tier: 'style',
    });
  } else if (hasWord(fullText, /\b(party|evening|cocktail|bodycon|sequin|satin)\b/i)) {
    assignedCategoryIds.add('spot_shop_your_vibe');
    spotlightCurations.push({
      id: 'spot_shop_your_vibe',
      name: 'Party & Evening Vibe',
      badge: 'Party Look',
      reason: 'Glamorous Party & Night-Out Wear',
      tier: 'style',
    });
  }

  // TIER 2: Price & Deals Math Engine
  if (price > 0 && price <= 499) {
    assignedCategoryIds.add('spot_budget_finds');
    if (departmentGroup === 'group_women') assignedCategoryIds.add('cat_women_deals_under_499');
    if (departmentGroup === 'group_men') assignedCategoryIds.add('cat_men_deals_under_499');
    spotlightCurations.push({
      id: 'spot_budget_finds',
      name: 'Budget Finds (Under ₹499)',
      badge: 'Under ₹499',
      reason: `Affordable price: ₹${price}`,
      tier: 'deals',
    });
  } else if (price > 0 && price <= 999) {
    assignedCategoryIds.add('spot_budget_finds');
    if (departmentGroup === 'group_women') assignedCategoryIds.add('cat_women_deals_under_999');
    if (departmentGroup === 'group_men') assignedCategoryIds.add('cat_men_deals_under_999');
    spotlightCurations.push({
      id: 'spot_budget_finds',
      name: 'Budget Finds (Under ₹999)',
      badge: 'Under ₹999',
      reason: `Great budget find: ₹${price}`,
      tier: 'deals',
    });
  }

  if (compareAtPrice > price && price > 0) {
    const discountPct = Math.round(((compareAtPrice - price) / compareAtPrice) * 100);
    if (discountPct >= 50) {
      if (departmentGroup === 'group_women') assignedCategoryIds.add('cat_women_deals_50_off');
      if (departmentGroup === 'group_men') assignedCategoryIds.add('cat_men_deals_50_off');
      spotlightCurations.push({
        id: 'spot_trending_now',
        name: '50%+ Off Mega Sale',
        badge: `${discountPct}% OFF`,
        reason: `Huge discount: ${discountPct}% off MRP`,
        tier: 'deals',
      });
      matchedRules.push(`${discountPct}% Off Sale`);
    }
  }

  // TIER 3: Lifecycle & Status
  assignedCategoryIds.add('spot_new_season');
  assignedCategoryIds.add('spot_new_on_navya');
  spotlightCurations.push({
    id: 'spot_new_on_navya',
    name: 'New on JiivaaKart',
    badge: 'Fresh Arrival',
    reason: 'Newly listed collection',
    tier: 'lifecycle',
  });

  if (departmentGroup === 'group_women') assignedCategoryIds.add('cat_women_new_arrivals');
  if (departmentGroup === 'group_men') assignedCategoryIds.add('cat_men_new_arrivals');
  if (departmentGroup === 'group_kids') assignedCategoryIds.add('cat_kids_new_arrivals');

  // Filter against canonical taxonomy to guarantee 100% database / schema compatibility
  const validIdsSet = new Set(allFlattened.map((f: any) => f.id));
  const categoryIds = Array.from(assignedCategoryIds).filter((id) => validIdsSet.has(id));

  // Determine matched user-friendly labels
  const matchedLabels = categoryIds
    .map((id) => {
      const found = allFlattened.find((c: any) => c.id === id);
      return found?.name || id;
    })
    .filter(Boolean);

  // Extract attributes
  const extractedAttributes = extractAttributesFromText(fullText, price);

  return {
    primaryCategoryId,
    categoryIds,
    matchedLabels,
    matchedRules: Array.from(new Set(matchedRules.filter(Boolean))),
    suggestedProductType,
    departmentGroup,
    topCandidates,
    spotlightCurations,
    extractedAttributes,
  };
}
