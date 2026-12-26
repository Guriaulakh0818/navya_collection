/**
 * Shared Product Metadata Extraction & Description Enrichment Utilities
 *
 * Used across:
 * - AI Product Description Generator (`/api/v1/seller/ai/generate-description`)
 * - Product Page Schema.org JSON-LD & SSR Metadata (`product-seo-engine.ts`)
 * - Google Merchant Center XML Feed (`/merchant-feed.xml`)
 * - Existing catalog backfill / cleanup scripts
 */

export interface ProductEnrichmentInput {
  title: string;
  description?: string | null;
  category?: string | null;
  department?: string | null;
  brand?: string | null;
  shopName?: string | null;
  fabric?: string | null;
  pattern?: string | null;
  color?: string | null;
  occasion?: string | null;
  variantColors?: Array<string | null | undefined>;
  variantSizes?: Array<string | null | undefined>;
  attributes?: Record<string, unknown> | null;
}

export interface ResolvedProductDetails {
  color?: string;
  material?: string;
  pattern?: string;
  occasion?: string;
  brand: string;
  description: string;
  metaDescription: string;
}

const PLACEHOLDER_COLOR_RE =
  /^(classic\s+tone|regal\s+hue|royal|n\/a|na|none|default|standard|assorted)$/i;
const PLACEHOLDER_FABRIC_RE =
  /^(premium\s+quality\s+blend|pure\s+quality\s+blend|quality\s+blend|fabric\s+blend|n\/a|na|none|default|assorted)$/i;
const PLACEHOLDER_PATTERN_RE =
  /^(solid\s+clean\s+finish|solid\s+classic\s+tailored\s+finish|clean\s+finish|kid-friendly\s+soft\s+texture|n\/a|na|none|default)$/i;

const SINGLE_COLOR_WORDS = [
  'off-white',
  'off white',
  'sky blue',
  'navy blue',
  'royal blue',
  'powder blue',
  'ice blue',
  'light blue',
  'dark blue',
  'baby pink',
  'light pink',
  'hot pink',
  'dusty pink',
  'rani pink',
  'mint green',
  'olive green',
  'bottle green',
  'sea green',
  'sage green',
  'dark green',
  'light green',
  'forest green',
  'maroon green',
  'dark brown',
  'light brown',
  'coffee brown',
  'rust brown',
  'charcoal black',
  'jet black',
  'slate grey',
  'slate gray',
  'charcoal',
  'mauve',
  'navy',
  'teal',
  'turquoise',
  'lavender',
  'burgundy',
  'wine',
  'magenta',
  'mustard',
  'beige',
  'cream',
  'ivory',
  'khaki',
  'rust',
  'peach',
  'coral',
  'maroon',
  'purple',
  'yellow',
  'orange',
  'green',
  'blue',
  'pink',
  'brown',
  'black',
  'white',
  'grey',
  'gray',
  'red',
  'gold',
  'golden',
  'silver',
  'multicolor',
  'multi-color',
];

const COLOR_PHRASE_BODY = SINGLE_COLOR_WORDS.map((c) => c.replace(/[-\s]+/g, '[\\s-]+')).join('|');
const COMPOUND_COLOR_RE = new RegExp(
  `\\b(?:${COLOR_PHRASE_BODY})(?:(?:\\s*,\\s*|\\s*&\\s*|\\s+and\\s+|\\s+)(?:${COLOR_PHRASE_BODY}))*\\b`,
  'i',
);

const MATERIAL_RULES: Array<{ label: string; regex: RegExp }> = [
  {
    label: '100% Pure Cotton',
    regex: /\b(100%\s*pure\s+cotton|100%\s+combed(?:\s+breathable)?\s+cotton|100%\s+cotton)\b/i,
  },
  { label: 'Corduroy', regex: /\bcorduroy\b/i },
  { label: 'Cotton Fleece', regex: /\b(cotton\s+fleece)\b/i },
  { label: 'Fleece', regex: /\bfleece\b/i },
  { label: 'Waffle Knit Cotton', regex: /\bwaffle\s*knit\b/i },
  { label: 'Knitted Cotton', regex: /\b(knitted|knitwear|knit)\b/i },
  { label: 'Cotton Denim', regex: /\b(denim|jeans?)\b/i },
  { label: 'Banarasi Silk', regex: /\b(banarasi\s+silk|banarasi)\b/i },
  { label: 'Kanjeevaram Silk', regex: /\b(kanjeevaram|kanjivaram)\b/i },
  { label: 'Cotton Silk', regex: /\b(cotton\s+silk)\b/i },
  { label: 'Pure Silk', regex: /\bpure\s+silk\b/i },
  { label: 'Silk Blend', regex: /\bsilk\s+blend\b/i },
  { label: 'Silk', regex: /\bsilk\b/i },
  { label: 'Poly-Viscose Blend', regex: /\b(poly[\s-]*viscose|viscose)\b/i },
  { label: 'Pure Linen', regex: /\bpure\s+linen\b/i },
  { label: 'Linen', regex: /\blinen\b/i },
  { label: 'Rayon', regex: /\brayon\b/i },
  { label: 'Georgette', regex: /\bgeorgette\b/i },
  { label: 'Chiffon', regex: /\bchiffon\b/i },
  { label: 'Chanderi', regex: /\bchanderi\b/i },
  { label: 'Organza', regex: /\borganza\b/i },
  { label: 'Velvet', regex: /\bvelvet\b/i },
  { label: 'Satin', regex: /\bsatin\b/i },
  { label: 'Crepe', regex: /\bcrepe\b/i },
  { label: 'Wool Blend', regex: /\b(wool|woollen|woolen|cashmere|acrylic)\b/i },
  { label: 'Genuine Leather', regex: /\bgenuine\s+leather\b/i },
  {
    label: 'PU Leather',
    regex: /\b(pu\s*leather|vegan\s*leather|faux\s*leather|leatherette|leather)\b/i,
  },
  { label: 'Canvas', regex: /\bcanvas\b/i },
  { label: 'Breathable Mesh', regex: /\b(air\s*mesh|mesh)\b/i },
  { label: 'Polyester', regex: /\bpolyester\b/i },
  { label: '100% Cotton', regex: /\bcotton\b/i },
];

const PATTERN_RULES: Array<{ label: string; regex: RegExp }> = [
  { label: 'Gingham Checked', regex: /\bgingham(?:\s+check(?:ed)?)?\b/i },
  { label: 'Plaid Checked', regex: /\bplaid(?:\s+check(?:ed)?)?\b/i },
  { label: 'Zigzag Printed', regex: /\bzigzag(?:\s+printed)?\b/i },
  { label: 'Geometric Printed', regex: /\bgeometric(?:\s+print(?:ed)?)?\b/i },
  { label: 'Graphic Printed', regex: /\bgraphic(?:\s+print(?:ed)?)?\b/i },
  { label: 'Floral Printed', regex: /\bfloral(?:\s+print(?:ed)?)?\b/i },
  { label: 'Block Printed', regex: /\b(block\s+print(?:ed)?|kalamkari)\b/i },
  { label: 'Bandhani', regex: /\b(bandhani|bandhej|tie[\s-]*dye)\b/i },
  { label: 'Chikankari Embroidered', regex: /\b(chikankari|lucknowi)\b/i },
  { label: 'Zari Woven', regex: /\b(zari|jacquard)\b/i },
  { label: 'Checked', regex: /\b(checked|checks|checkered|tartan)\b/i },
  { label: 'Striped', regex: /\b(striped|stripes|pinstripe)\b/i },
  { label: 'Polka Dot', regex: /\bpolka\s*dots?\b/i },
  { label: 'Embroidered', regex: /\b(embroidered|embroidery|resham)\b/i },
  { label: 'Textured', regex: /\b(textured|waffle\s*knit|ribbed|corduroy|knitted)\b/i },
  { label: 'Printed', regex: /\b(printed|print)\b/i },
  { label: 'Solid', regex: /\b(solid|plain)\b/i },
];

function toTitleCase(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (word === '&' || word.toLowerCase() === 'and') return '&';
      return word
        .split('-')
        .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part))
        .join('-');
    })
    .join(' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s*&\s*/g, ' & ')
    .trim();
}

export function isPlaceholderColor(val?: string | null): boolean {
  if (!val || !val.trim()) return true;
  return PLACEHOLDER_COLOR_RE.test(val.trim());
}

export function isPlaceholderMaterial(val?: string | null): boolean {
  if (!val || !val.trim()) return true;
  return PLACEHOLDER_FABRIC_RE.test(val.trim());
}

export function isPlaceholderPattern(val?: string | null): boolean {
  if (!val || !val.trim()) return true;
  return PLACEHOLDER_PATTERN_RE.test(val.trim());
}

function stripBoilerplatePlaceholders(text: string): string {
  return text
    .replace(/•?\s*(?:Primary\s+|Dominant\s+)?Color\s*:\s*(?:Classic\s+Tone|Regal\s+Hue)\b/gi, '')
    .replace(/•?\s*(?:Fabric|Material)\s*:\s*Premium\s+Quality\s+Blend\b/gi, '')
    .replace(
      /•?\s*(?:Pattern(?:\s*\/\s*(?:Work|Finish|Weave))?|Detailing)\s*:\s*(?:Solid\s+Clean\s+Finish|Solid\s+Classic\s+Tailored\s+Finish|Kid-Friendly\s+Soft\s+Texture)\b/gi,
      '',
    );
}

/**
 * Extracts clean human-readable color(s) from DB field, product title, variant colors, or description.
 */
export function extractRealColor(input: ProductEnrichmentInput): string | undefined {
  const attrColor =
    typeof input.attributes?.color === 'string' ? input.attributes.color : undefined;
  const candidateDbColor = [input.color, attrColor].find((c) => !isPlaceholderColor(c));
  if (candidateDbColor) {
    return toTitleCase(candidateDbColor);
  }

  // Prioritize color mentioned directly in title (often exact e.g. "Charcoal & White")
  const titleMatch = (input.title || '').match(COMPOUND_COLOR_RE);
  if (titleMatch?.[0]) {
    return toTitleCase(titleMatch[0]);
  }

  // Next use distinct non-placeholder variant colors
  const cleanVariants = Array.from(
    new Set(
      (input.variantColors || [])
        .map((c) => (c || '').trim())
        .filter((c) => c.length > 0 && !isPlaceholderColor(c) && !/free\s*size/i.test(c)),
    ),
  );
  if (cleanVariants.length > 0) {
    return cleanVariants.slice(0, 3).map(toTitleCase).join(', ');
  }

  // Finally check stripped description
  const cleanDesc = stripBoilerplatePlaceholders(input.description || '');
  const descMatch = cleanDesc.match(COMPOUND_COLOR_RE);
  if (descMatch?.[0]) {
    return toTitleCase(descMatch[0]);
  }

  return undefined;
}

/**
 * Extracts real fabric / material from title, DB fields, clean description, or sensible garment fallback.
 */
export function extractRealMaterial(input: ProductEnrichmentInput): string | undefined {
  const title = input.title || '';
  const cleanDesc = stripBoilerplatePlaceholders(input.description || '');
  const combinedSource = `${title} ${input.category || ''} ${cleanDesc}`;

  // 1. Check explicit specific fabric in title first so e.g. "Corduroy Shirt" beats generic fallback
  for (const rule of MATERIAL_RULES) {
    if (rule.regex.test(title)) {
      return rule.label;
    }
  }

  // 2. Check DB fabric / attributes if valid (non-placeholder)
  const attrFabric =
    typeof input.attributes?.fabric === 'string'
      ? input.attributes.fabric
      : typeof input.attributes?.fabric_type === 'string'
        ? input.attributes.fabric_type
        : typeof input.attributes?.material === 'string'
          ? input.attributes.material
          : undefined;

  const candidateDbFabric = [input.fabric, attrFabric].find((f) => !isPlaceholderMaterial(f));
  if (candidateDbFabric) {
    return candidateDbFabric.trim();
  }

  // 3. Scan cleaned description (skipping mismatched Saree boilerplate)
  if (!isMismatchedCategoryBoilerplate(title, input.description)) {
    for (const rule of MATERIAL_RULES) {
      if (rule.regex.test(cleanDesc)) {
        return rule.label;
      }
    }
  }

  // 4. Category/garment fallback when no material was explicitly stated anywhere
  const lower = combinedSource.toLowerCase();
  if (/\b(jeans|denim)\b/.test(lower)) return 'Cotton Denim';
  if (/\b(hoodie|sweatshirt|sweat\s*shirt|fleece)\b/.test(lower)) return 'Cotton Fleece';
  if (/\b(sweater|cardigan|pullover|knit)\b/.test(lower)) return 'Knitted Cotton Blend';
  if (/\b(shirt|t-?shirt|tshirt|tee|polo|kurti|kurta|top|tops|blouse)\b/.test(lower)) {
    return 'Cotton Blend';
  }
  if (/\b(handbag|purse|hobo|tote|satchel|wallet|belt)\b/.test(lower)) return 'Vegan Leather / PU';
  if (/\b(shoe|shoes|sneaker|loafer|sandal|boot)\b/.test(lower)) {
    return 'Breathable Mesh & Synthetic';
  }
  if (/\b(saree|lehenga|sherwani)\b/.test(lower)) return 'Silk Blend';

  return undefined;
}

/**
 * Extracts real pattern from title, DB fields, or clean description.
 */
export function extractRealPattern(input: ProductEnrichmentInput): string | undefined {
  const title = input.title || '';
  const cleanDesc = stripBoilerplatePlaceholders(input.description || '');

  // 1. Check title first so "Checked Shirt" or "Striped Sweater" isn't overridden by stale "Solid Clean Finish"
  for (const rule of PATTERN_RULES) {
    if (rule.regex.test(title)) {
      return rule.label;
    }
  }

  // 2. Check DB / attribute pattern if non-placeholder
  const attrPattern =
    typeof input.attributes?.pattern === 'string'
      ? input.attributes.pattern
      : typeof input.attributes?.work_type === 'string'
        ? input.attributes.work_type
        : undefined;
  const candidateDbPattern = [input.pattern, attrPattern].find((p) => !isPlaceholderPattern(p));
  if (candidateDbPattern) {
    return candidateDbPattern.trim();
  }

  // 3. Scan cleaned description (skipping mismatched Saree boilerplate)
  if (!isMismatchedCategoryBoilerplate(title, input.description)) {
    for (const rule of PATTERN_RULES) {
      if (rule.regex.test(cleanDesc)) {
        return rule.label;
      }
    }
  }

  // 4. Default Apparel Pattern when garment is solid everyday wear
  const lower = `${title} ${input.category || ''}`.toLowerCase();
  if (
    /\b(shirt|sweatshirt|sweat\s*shirt|hoodie|sweater|jeans|trouser|pant|top|t-?shirt|kurti|kurta|dress)\b/.test(
      lower,
    )
  ) {
    return 'Solid';
  }

  return undefined;
}

/**
 * Detects when a product has corrupted template text from another garment (e.g. Saree template on a Kurti).
 */
export function isMismatchedCategoryBoilerplate(
  title: string,
  description?: string | null,
): boolean {
  if (!description || !description.trim()) return false;
  const lowerTitle = (title || '').toLowerCase();
  const lowerDesc = description.toLowerCase();

  const looksLikeSareeTemplate =
    lowerDesc.includes('traditional indian saree') ||
    lowerDesc.includes('this saree brings a touch of royal splendor') ||
    lowerDesc.includes('saree length: 5.5 metres');
  if (looksLikeSareeTemplate && !/\b(saree|sari)\b/i.test(lowerTitle)) {
    return true;
  }

  const looksLikeLehengaTemplate = lowerDesc.includes('designer ethnic lehenga choli set');
  if (looksLikeLehengaTemplate && !/\b(lehenga|choli|ghagra)\b/i.test(lowerTitle)) {
    return true;
  }

  return false;
}

/**
 * Generates clean, GMC-compliant product description containing explicit Color, Pattern, and Material.
 */
export function buildStructuredProductDescription(params: {
  title: string;
  brand: string;
  category?: string | null;
  department?: string | null;
  fabric?: string;
  pattern?: string;
  color?: string;
  occasion?: string;
  tone?: 'royal' | 'bullet' | 'seo';
}): string {
  const title = (params.title || 'Fashion Product').trim();
  const brand = (params.brand || 'JiivaaKart').trim();
  const category = (params.category || '').trim();
  const tone = params.tone || 'royal';

  const color = params.color || 'Multicolor';
  const fabric = params.fabric || 'Cotton Blend';
  const pattern = params.pattern || 'Solid';

  const lowerTitle = title.toLowerCase();
  const lowerCat = category.toLowerCase();
  const lowerDept = (params.department || '').toLowerCase();

  const isSaree =
    /\b(saree|sari)\b/.test(lowerTitle) ||
    (lowerCat.includes('saree') &&
      !/\b(kurti|kurta|shirt|top|hoodie|sweater|jeans)\b/.test(lowerTitle));
  const isLehenga =
    (/\b(lehenga|ghagra)\b/.test(lowerTitle) || lowerCat.includes('lehenga')) &&
    !/\b(saree|kurti|shirt|jeans)\b/.test(lowerTitle);
  const isWomensEthnicKurta =
    /\b(kurti|kurtis|anarkali)\b/.test(lowerTitle) ||
    ((lowerCat.includes('kurta') || lowerCat.includes('kurti') || lowerCat.includes('salwar')) &&
      !lowerDept.includes('men') &&
      !/\bmen'?s?\b/.test(lowerTitle));
  const isFormalWear =
    /\b(formal|trouser|chino|blazer)\b/.test(lowerTitle) ||
    lowerCat.includes('formal') ||
    lowerCat.includes('trouser') ||
    lowerCat.includes('chino');
  const isKids =
    lowerDept.includes('kids') ||
    lowerCat.includes('kids') ||
    lowerCat.includes('baby') ||
    /\b(kids?|boys?|girls?|baby|infant|toddler)\b/.test(lowerTitle);
  const isShirtOrTop =
    /\b(shirt|t-?shirt|tshirt|tee|polo|top|blouse|hoodie|sweatshirt|sweat\s*shirt|sweater|cardigan|pullover|vest)\b/.test(
      lowerTitle,
    ) || /\b(shirt|top|sweater|hoodie|sweatshirt)\b/.test(lowerCat);
  const isCasualOrDenim =
    /\b(jeans|denim|cargo|shorts?|baggy|jogger|track)\b/.test(lowerTitle) ||
    /\b(jeans|cargo|shorts?)\b/.test(lowerCat);
  const isMensEthnic =
    /\b(sherwani|nehru|kurta\s+pajama)\b/.test(lowerTitle) ||
    ((lowerCat.includes('sherwani') || lowerCat.includes('kurta') || lowerCat.includes('nehru')) &&
      (lowerDept.includes('men') || /\bmen'?s?\b/.test(lowerTitle)));
  const isFootwear =
    /\b(shoe|shoes|sneaker|loafer|sandal|flat|heel|jutti|boot|slipper)\b/.test(lowerTitle) ||
    /\b(shoe|footwear|sneaker|loafer|sandal|flat|heel|jutti|boot)\b/.test(lowerCat);
  const isAccessoryBag =
    /\b(handbag|purse|hobo|tote|satchel|sling|clutch|potli|wallet|belt|bag)\b/.test(lowerTitle) ||
    /\b(handbag|purse|bag|wallet|belt)\b/.test(lowerCat);

  let occasion = (params.occasion || '').trim();
  let storyHook = '';
  let fabricSection = '';
  let specSection = '';
  let stylingSection = '';
  let careSection = '';

  if (isSaree) {
    occasion = occasion || 'Weddings, Festivals & Celebrations';
    storyHook = `Embrace timeless grace and heritage charm with this ${title} by ${brand}. Handpicked for festive celebrations and special gatherings.`;
    fabricSection = `Crafted in ${fabric} featuring ${pattern} in ${color}, delivering an effortless, graceful fall and comfortable drape.`;
    specSection = `• Garment: Traditional Indian Saree\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Saree Length: 5.5 Metres\n• Blouse Piece: 0.8 Metres unstitched matching/contrast fabric included`;
    stylingSection = `Pair with traditional jhumkas, a sleek clutch, and ethnic mojaris for a refined festive look.`;
    careSection = `Dry clean recommended to preserve the sheen, color vibrancy, and delicate weave.`;
  } else if (isLehenga) {
    occasion = occasion || 'Weddings, Sangeet & Festive Celebrations';
    storyHook = `Make a statement at every celebration with this ${title} by ${brand}. Designed with flattering flare and traditional craftsmanship.`;
    fabricSection = `Tailored from ${fabric} in ${color} with ${pattern} detailing for a grand silhouette.`;
    specSection = `• Garment: Ethnic Lehenga Choli Set\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Set Includes: Lehenga, Choli & Dupatta\n• Occasion: ${occasion}`;
    stylingSection = `Style with a statement choker necklace, bangles, and embellished heels.`;
    careSection = `Dry clean only to protect embroidery and fabric finish.`;
  } else if (isWomensEthnicKurta) {
    occasion = occasion || 'Festive Wear, Casual Outings & Everyday Ethnic Style';
    storyHook = `Discover everyday comfort and ethnic elegance with this ${title} from ${brand}. Tailored for breathable all-day wear and easy styling.`;
    fabricSection = `Made from breathable ${fabric} in a ${color} shade featuring ${pattern} detailing for a crisp, flattering drape.`;
    specSection = `• Product Type: Ethnic Kurti / Kurta Wear\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Occasion: ${occasion}\n• Fit: Comfort Regular Fit`;
    stylingSection = `Pair with matching leggings, palazzos, or straight pants and ethnic flats for an effortless look.`;
    careSection = `Gentle hand wash or mild machine wash cold. Dry in shade.`;
  } else if (isMensEthnic) {
    occasion = occasion || 'Weddings, Festivals & Family Celebrations';
    storyHook = `Stand out with classic heritage poise in this ${title} by ${brand}. Tailored for comfortable elegance through long celebrations.`;
    fabricSection = `Crafted from ${fabric} in ${color} with ${pattern} craftsmanship and a structured silhouette.`;
    specSection = `• Garment: Men's Ethnic Wear\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Occasion: ${occasion}`;
    stylingSection = `Pair with tailored churidar or trousers and traditional juttis.`;
    careSection = `Dry clean or gentle cold wash recommended.`;
  } else if (isKids && isShirtOrTop) {
    occasion = occasion || 'Casual Wear, Outings & Parties';
    storyHook = `Keep your little one comfortable and stylish all day with this ${title} from ${brand}. Designed for soft skin and active everyday play.`;
    fabricSection = `Crafted from soft, breathable ${fabric} in ${color} with a ${pattern} design that stays fresh and gentle throughout the day.`;
    specSection = `• Apparel Type: Kids Shirts & Tops\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Occasion: ${occasion}\n• Fit: Comfort Kids Fit`;
    stylingSection = `Pair easily with denim jeans, chino shorts, or casual sneakers for outings and parties.`;
    careSection = `Machine wash cold with mild detergent. Easy care and gentle on skin.`;
  } else if (isFormalWear) {
    occasion = occasion || 'Office, Formal Meetings & Semi-Formal Outings';
    storyHook = `Project sharp, clean confidence with this ${title} by ${brand}. Tailored for all-day office comfort and polished styling.`;
    fabricSection = `Tailored from ${fabric} in ${color} with a ${pattern} pattern for a neat, structured drape.`;
    specSection = `• Apparel Type: Formal & Smart-Casual Wear\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Occasion: ${occasion}\n• Fit: Tailored Regular Fit`;
    stylingSection = `Pair with formal trousers, leather oxfords or loafers, and a classic belt.`;
    careSection = `Machine wash cold on gentle cycle. Warm iron if needed.`;
  } else if (isShirtOrTop || isCasualOrDenim) {
    occasion = occasion || 'Daily Casual Wear, Travel & Weekend Outings';
    storyHook = `Upgrade your everyday wardrobe with this ${title} from ${brand}. Built for breathable comfort, durable stitching, and versatile daily styling.`;
    fabricSection = `Made from ${fabric} in ${color} featuring a ${pattern} pattern for a soft feel and crisp everyday look.`;
    specSection = `• Apparel Type: ${isCasualOrDenim ? 'Casual Bottomwear' : 'Shirts, Tops & Winterwear'}\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Occasion: ${occasion}\n• Fit: Modern Comfort Fit`;
    stylingSection = `Pair with casual denim jeans, chinos, or clean sneakers for effortless everyday style.`;
    careSection = `Machine wash cold with like colors. Do not bleach. Dry in shade.`;
  } else if (isKids) {
    occasion = occasion || 'Festivals, Parties & Everyday Play';
    storyHook = `Designed for comfort and cheerful everyday style, this ${title} by ${brand} keeps kids cozy and active.`;
    fabricSection = `Crafted from soft ${fabric} in ${color} with a ${pattern} finish.`;
    specSection = `• Apparel Type: Kids Fashion Apparel\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Occasion: ${occasion}`;
    stylingSection = `Pair with casual sneakers or ethnic juttis for outings and family events.`;
    careSection = `Machine wash cold with mild detergent.`;
  } else if (isFootwear) {
    occasion = occasion || 'Walking, Sports & Everyday Wear';
    storyHook = `Step into cushioned comfort and reliable traction with this ${title} from ${brand}.`;
    fabricSection = `Built using ${fabric} in ${color} with a ${pattern} textured finish for durability and grip.`;
    specSection = `• Footwear Type: ${category || 'Footwear'}\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Occasion: ${occasion}`;
    stylingSection = `Pair with jeans, joggers, or casual trousers.`;
    careSection = `Wipe clean with a damp cloth and air dry away from direct sunlight.`;
  } else if (isAccessoryBag) {
    occasion = occasion || 'Daily Commute, Work & Casual Outings';
    storyHook = `Carry your essentials in organized style with this ${title} from ${brand}.`;
    fabricSection = `Crafted in ${fabric} featuring a ${pattern} finish in ${color} with practical compartments and sturdy hardware.`;
    specSection = `• Category: ${category || 'Bags & Accessories'}\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Occasion: ${occasion}`;
    stylingSection = `Complements casual, ethnic, and office outfits alike.`;
    careSection = `Wipe gently with a soft dry cloth and store away from moisture.`;
  } else {
    occasion = occasion || 'Daily & Festive Wear';
    storyHook = `Refresh your wardrobe with this ${title} from ${brand}. Crafted for reliable comfort and versatile everyday styling.`;
    fabricSection = `Made from ${fabric} in ${color} with a ${pattern} finish.`;
    specSection = `• Category: ${category || 'Fashion Apparel'}\n• Color: ${color}\n• Material: ${fabric}\n• Pattern: ${pattern}\n• Occasion: ${occasion}`;
    stylingSection = `Style effortlessly with complementary footwear and everyday accessories.`;
    careSection = `Gentle cold wash recommended to preserve fabric finish and color.`;
  }

  if (tone === 'bullet') {
    return `${storyHook}\n\nKey Highlights & Features:\n${specSection}\n\nMaterial & Craftsmanship:\n${fabricSection}\n\nStyling Tips:\n${stylingSection}\n\nWash Care:\n${careSection}`;
  }
  if (tone === 'seo') {
    return `${title} | Collection by ${brand}\n\n${storyHook}\n\nProduct Details:\n${specSection}\n\nMaterial & Craftsmanship:\n${fabricSection}\n\nHow to Style:\n${stylingSection}\n\nCare Instructions:\n${careSection}`;
  }
  return `${storyHook}\n\nDesign & Material:\n${fabricSection}\n\nProduct Specifications:\n${specSection}\n\nStyling Guide:\n${stylingSection}\n\nCare & Maintenance:\n${careSection}`;
}

/**
 * Resolves clean Color, Material, Pattern, Brand, and enriched Description for any product.
 * Fixes placeholder terms ("Classic Tone", "Premium Quality Blend", "Solid Clean Finish", "Navya Collection")
 * and regenerates mismatched category templates (e.g. Saree boilerplate on a Kurti).
 */
export function resolveAndEnrichProductDetails(
  input: ProductEnrichmentInput,
): ResolvedProductDetails {
  const title = (input.title || 'Fashion Product').trim();
  const brand =
    input.shopName && input.shopName.trim().length > 0
      ? input.shopName.trim()
      : input.brand && !/navya\s+collection/i.test(input.brand)
        ? input.brand.trim()
        : 'JiivaaKart';

  const color = extractRealColor(input);
  const material = extractRealMaterial(input);
  const pattern = extractRealPattern(input);
  const occasion = (input.occasion || '').trim() || undefined;

  const rawDesc = (input.description || '').trim();
  let enrichedDesc = rawDesc;

  // Replace stale brand references when another shop owns the listing
  if (brand.toLowerCase() !== 'navya collection') {
    enrichedDesc = enrichedDesc.replace(/\b(by|from)\s+Navya Collection\b/gi, `$1 ${brand}`);
  }

  // Regenerate from scratch if empty or corrupted with wrong garment template (e.g., Saree text on a Kurti)
  if (!enrichedDesc || isMismatchedCategoryBoilerplate(title, enrichedDesc)) {
    enrichedDesc = buildStructuredProductDescription({
      title,
      brand,
      category: input.category,
      department: input.department,
      fabric: material,
      pattern,
      color,
      occasion,
    });
  } else {
    // Clean any placeholder labels inline
    if (color) {
      enrichedDesc = enrichedDesc
        .replace(
          /(•?\s*(?:Primary\s+|Dominant\s+)?Color\s*:\s*)(?:Classic\s+Tone|Regal\s+Hue)\b/gi,
          `$1${color}`,
        )
        .replace(/\b(?:Classic\s+Tone|Regal\s+Hue)\b/gi, color);
    }
    if (material) {
      enrichedDesc = enrichedDesc
        .replace(/(•?\s*(?:Fabric|Material)\s*:\s*)Premium\s+Quality\s+Blend\b/gi, `$1${material}`)
        .replace(/\bPremium\s+Quality\s+Blend\b/gi, material);
    }
    if (pattern) {
      enrichedDesc = enrichedDesc
        .replace(
          /(•?\s*(?:Pattern(?:\s*\/\s*(?:Work|Finish|Weave))?|Detailing)\s*:\s*)(?:Solid\s+Clean\s+Finish|Solid\s+Classic\s+Tailored\s+Finish|Kid-Friendly\s+Soft\s+Texture)\b/gi,
          `$1${pattern}`,
        )
        .replace(/\b(?:Solid\s+Clean\s+Finish|Solid\s+Classic\s+Tailored\s+Finish)\b/gi, pattern);
    }

    // Ensure key customer/GMC details (Color, Pattern, Material) are explicitly present in description text
    const lowerDesc = enrichedDesc.toLowerCase();
    const missingDetails: string[] = [];

    if (
      color &&
      (!/\bcolor\b/i.test(lowerDesc) ||
        !lowerDesc.includes(color.split(/[,&]/)[0].trim().toLowerCase()))
    ) {
      missingDetails.push(`Color: ${color}`);
    }
    if (
      material &&
      !(
        /\b(material|fabric)\b/i.test(lowerDesc) &&
        lowerDesc.includes(material.split(/\s+/)[0].toLowerCase())
      )
    ) {
      missingDetails.push(`Material: ${material}`);
    }
    if (
      pattern &&
      !(/\bpattern\b/i.test(lowerDesc) && lowerDesc.includes(pattern.split(/\s+/)[0].toLowerCase()))
    ) {
      missingDetails.push(`Pattern: ${pattern}`);
    }

    if (missingDetails.length > 0) {
      enrichedDesc = `${enrichedDesc.trim()}\n\nProduct Details: ${missingDetails.join(' | ')}.`;
    }
  }

  const summaryBits = [
    color ? `${color} color` : null,
    material ? `${material} material` : null,
    pattern ? `${pattern} pattern` : null,
  ].filter(Boolean);

  const metaDescription = `${title} by ${brand}${
    summaryBits.length > 0 ? ` featuring ${summaryBits.join(', ')}` : ''
  }. Shop authentic boutique fashion on JiivaaKart with Pan-India shipping.`
    .slice(0, 160)
    .trim();

  return {
    color,
    material,
    pattern,
    occasion,
    brand,
    description: enrichedDesc,
    metaDescription,
  };
}
