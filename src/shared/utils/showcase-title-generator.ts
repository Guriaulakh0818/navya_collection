function cleanBaseTitle(rawName?: string | null): string {
  const clean = String(rawName || 'Fashion Product')
    .replace(/\s+/g, ' ')
    .replace(/\s*[-–|]\s*$/, '')
    .trim();
  if (!clean) return 'Fashion Product';
  // If overly long pipe-separated title, keep the strong leading phrase
  const pipeParts = clean
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);
  if (pipeParts.length > 1 && clean.length > 52) {
    return pipeParts[0];
  }
  return clean;
}

function resolveCategoryHooks(product: any): [string, string] {
  const hay =
    `${product?.name || ''} ${product?.category?.name || ''} ${product?.category?.slug || ''}`.toLowerCase();

  if (/(handbag|purse|clutch|potli|tote|sling|bag|wallet)/.test(hay)) {
    return ['Everyday Shoulder & Carry Edition', 'Party & Outing Classic Look'];
  }
  if (/(shoe|sneaker|loafer|boot|heel|sandal|jutti|mojari|footwear|slipper|flat)/.test(hay)) {
    return ['All-Day Comfort Walk Edition', 'Smart Casual & Daily Style'];
  }
  if (/(saree|lehenga|kurti|kurta|anarkali|salwar|sherwani|ethnic|dupatta)/.test(hay)) {
    return ['Festive & Celebration Signature', 'Handpicked Boutique Look'];
  }
  if (/(jeans|trouser|pant|cargo|chino|palazzo|denim)/.test(hay)) {
    return ['Relaxed Everyday Tailoring', 'Streetwear & Comfort Fit'];
  }
  if (/(jacket|hoodie|sweatshirt|sweater|cardigan|blazer)/.test(hay)) {
    return ['Winter & Layering Style Pick', 'Trendy Casual Street Look'];
  }
  if (/(shirt|t-?shirt|polo|top|dress|gown)/.test(hay)) {
    return ['Modern Fit Daily Edition', 'Smart Casual Wardrobe Pick'];
  }
  if (/(watch|jewellery|jewelry|earring|necklace|bangle|sunglass)/.test(hay)) {
    return ['Signature Statement Accessory', 'Elegant Festive & Daily Finish'];
  }
  return ['Trending Boutique Edition', 'Customer Favorite Style Pick'];
}

const COLOR_SWATCH_TOKENS = new RegExp(
  `\\b(${[
    'royal blue',
    'sky blue',
    'navy blue',
    'dark brown',
    'light blue',
    'olive green',
    'mint green',
    'bottle green',
    'hot pink',
    'baby pink',
    'rose gold',
    'off white',
    'black',
    'white',
    'red',
    'blue',
    'green',
    'yellow',
    'pink',
    'maroon',
    'purple',
    'orange',
    'grey',
    'gray',
    'brown',
    'beige',
    'cream',
    'gold',
    'golden',
    'silver',
    'navy',
    'olive',
    'peach',
    'teal',
    'wine',
    'mustard',
    'magenta',
    'lavender',
    'tan',
    'charcoal',
    'mehndi',
    'rust',
    'khaki',
  ].join('|')})\\b`,
  'gi',
);

const ROTATING_COLOR_HOOKS = [
  'Signature Edition',
  'Smart Everyday Look',
  'Trending Style Pick',
  'Classic Boutique Finish',
  'Fresh Season Edit',
  'Wardrobe Essential',
];

function stripParentColorWords(baseName: string): string {
  return baseName
    .replace(COLOR_SWATCH_TOKENS, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*[-–|,&]+\s*$/g, '')
    .replace(/^\s*[-–|,&]+\s*/g, '')
    .trim();
}

/**
 * Generates a unique, color-first storefront card title for BY_COLOR splits
 * so every color card looks distinct right from the start of its headline.
 */
export function generateColorCardTitle(product: any, colorLabel: string, colorIndex = 0): string {
  const rawBase = cleanBaseTitle(product?.name);
  const colorClean = String(colorLabel || '').trim();
  const neutralBase = stripParentColorWords(rawBase) || rawBase;
  const shortenedBase = neutralBase.length > 44 ? neutralBase.slice(0, 44).trim() : neutralBase;

  const [catHook1, catHook2] = resolveCategoryHooks(product);
  const hookPool = [catHook1, catHook2, ...ROTATING_COLOR_HOOKS];
  const hook = hookPool[colorIndex % hookPool.length];

  if (!colorClean) {
    return `${shortenedBase} – ${hook}`;
  }

  // Rotate sentence framing across colors so cards don't share identical prefixes
  const pattern = colorIndex % 3;
  if (pattern === 0) {
    return `${colorClean} ${shortenedBase} – ${hook}`;
  }
  if (pattern === 1) {
    return `Stylish ${colorClean} ${shortenedBase} | ${hook}`;
  }
  return `${shortenedBase} in ${colorClean} – ${hook}`;
}

/**
 * Generates distinct storefront titles for Boost Card slots #1..#3
 * without modifying the backend Product name or injecting foreign shop names.
 */
export function generateBoostCardTitles(product: any, count = 3, colorOverride?: string): string[] {
  const baseName = cleanBaseTitle(product?.name);
  const [hook1, hook2] = resolveCategoryHooks(product);
  const fabric = String(product?.fabric || '').trim();
  const occasion = String(product?.occasion || '').trim();
  const colorSuffix = colorOverride ? ` (${colorOverride})` : '';

  const slot0 = `${baseName}${colorSuffix}`;
  const detail2 =
    fabric && !baseName.toLowerCase().includes(fabric.toLowerCase())
      ? `${fabric} • ${hook1}`
      : hook1;
  const detail3 =
    occasion && !baseName.toLowerCase().includes(occasion.toLowerCase())
      ? `${occasion} Wear • ${hook2}`
      : hook2;

  const trimmedBase = baseName.length > 48 ? `${baseName.slice(0, 48).trim()}` : baseName;
  const slot1 = `${trimmedBase}${colorSuffix} – ${detail2}`;
  const slot2 = `${trimmedBase}${colorSuffix} | ${detail3}`;

  return [slot0, slot1, slot2].slice(0, Math.max(1, count));
}

/**
 * Generates a clean storefront title for an individual variant card.
 */
export function generateVariantCardTitle(product: any, variant: any, index = 0): string {
  const color = String(variant?.color || variant?.colorName || '').trim();
  const size = String(variant?.size || variant?.sizeName || '').trim();
  if (color) {
    const colorTitle = generateColorCardTitle(product, color, index);
    return size ? `${colorTitle} (${size})` : colorTitle;
  }

  const baseName = cleanBaseTitle(product?.name);
  const [hook1] = resolveCategoryHooks(product);
  const label = size || String(variant?.name || '').trim();
  if (!label) {
    return `${baseName} – ${hook1}`;
  }

  const trimmedBase = baseName.length > 52 ? baseName.slice(0, 52).trim() : baseName;
  return `${trimmedBase} (${label})`;
}
