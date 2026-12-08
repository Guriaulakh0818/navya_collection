export interface DiversifiableProduct {
  id?: string | number | null;
  name?: string | null;
  shopId?: string | number | null;
  categoryId?: string | number | null;
  shop?: { id?: string | number | null; name?: string | null; slug?: string | null } | null;
  category?: { id?: string | number | null; name?: string | null; slug?: string | null } | null;
}

export interface DiversifyProductOptions {
  /** Maximum number of items to return (returns all items when omitted). */
  limit?: number;
  /** Weight applied to original index so higher-ranked / newer items stay near the top. */
  recencyWeight?: number;
  /** Product IDs already displayed in earlier sections; softly deprioritized to avoid repeats. */
  preferDistinctFromIds?: Iterable<string>;
}

const PRODUCT_FAMILY_PATTERNS: Array<{ key: string; pattern: RegExp }> = [
  { key: 'lehenga', pattern: /\b(lehenga|lehnga|lehanga|chaniya|ghagra)\b/i },
  { key: 'saree', pattern: /\b(saree|sari|saris|sarees)\b/i },
  { key: 'kurti', pattern: /\b(kurti|kurtis|kurty)\b/i },
  { key: 'kurta', pattern: /\b(kurta|kurtas|kurta set|sherwani|pathani)\b/i },
  { key: 'salwar-suit', pattern: /\b(anarkali|sharara|gharara|salwar|churidar|suit set)\b/i },
  { key: 'dupatta', pattern: /\b(dupatta|dupattas|stole|scarf|scarves|shawl|chunni)\b/i },
  { key: 'blouse', pattern: /\b(blouse|choli)\b/i },
  { key: 'gown', pattern: /\b(gown|maxi|anarkali gown)\b/i },
  { key: 'dress', pattern: /\b(dress|dresses|frock|one piece|jumpsuit)\b/i },
  { key: 'tshirt', pattern: /\b(t-?shirt|tshirts?|tees?|polo)\b/i },
  { key: 'shirt', pattern: /\b(shirt|shirts)\b/i },
  { key: 'top', pattern: /\b(top|tops|tunic|tunics|blouse)\b/i },
  { key: 'jeans', pattern: /\b(jeans|denim)\b/i },
  {
    key: 'trouser',
    pattern: /\b(trouser|trousers|pant|pants|chino|chinos|palazzo|legging|jogger|track)\b/i,
  },
  { key: 'jacket', pattern: /\b(jacket|jackets|blazer|blazers|coat|shrug|nehru)\b/i },
  { key: 'sweater', pattern: /\b(sweater|cardigan|hoodie|sweatshirt|pullover|knit)\b/i },
  { key: 'skirt', pattern: /\b(skirt|skirts)\b/i },
  { key: 'shorts', pattern: /\b(shorts|capri)\b/i },
  { key: 'jutti', pattern: /\b(jutti|juttis|mojari|mojaris|kolhapuri)\b/i },
  { key: 'heel', pattern: /\b(heel|heels|wedge|wedges|stiletto|stilettos)\b/i },
  { key: 'flat', pattern: /\b(flat|flats|ballerina|ballerinas|belly|bellies)\b/i },
  { key: 'sneaker', pattern: /\b(sneaker|sneakers|running|sports shoe|trainer|casual shoe)\b/i },
  { key: 'loafer', pattern: /\b(loafer|loafers|moccasin|oxford|derby|formal shoe)\b/i },
  { key: 'sandal', pattern: /\b(sandal|sandals|slipper|slippers|slider|sliders|flip-?flop)\b/i },
  { key: 'boot', pattern: /\b(boot|boots)\b/i },
  { key: 'bag', pattern: /\b(handbag|tote|sling|bag|bags|backpack|purse)\b/i },
  { key: 'clutch', pattern: /\b(clutch|clutches|potli|potlis)\b/i },
  { key: 'watch', pattern: /\b(watch|watches)\b/i },
  { key: 'wallet', pattern: /\b(wallet|wallets)\b/i },
  { key: 'belt', pattern: /\b(belt|belts|kamarbandh)\b/i },
  {
    key: 'jewellery',
    pattern: /\b(jewellery|jewelry|necklace|earring|jhumka|bangle|bracelet|choker|ring)\b/i,
  },
  { key: 'sunglass', pattern: /\b(sunglass|sunglasses|eyewear|goggle)\b/i },
  { key: 'nightwear', pattern: /\b(nightwear|nighty|pajama|pyjama|night suit|loungewear)\b/i },
  { key: 'kids-set', pattern: /\b(romper|onesie|dungaree|baby set|co-?ord)\b/i },
];

const STOP_AND_VARIANT_WORDS = new Set([
  'for',
  'with',
  'and',
  'the',
  'in',
  'of',
  'on',
  'by',
  'men',
  'mens',
  'women',
  'womens',
  'ladies',
  'girls',
  'boys',
  'kids',
  'baby',
  'unisex',
  'new',
  'latest',
  'trending',
  'stylish',
  'designer',
  'premium',
  'luxury',
  'classic',
  'regular',
  'slim',
  'fit',
  'combo',
  'pack',
  'set',
  'xs',
  's',
  'm',
  'l',
  'xl',
  'xxl',
  'xxxl',
  'free',
  'size',
  'red',
  'blue',
  'navy',
  'black',
  'white',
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
  'peach',
  'teal',
  'olive',
  'mustard',
  'wine',
  'magenta',
  'lavender',
  'coral',
  'sky',
  'multicolor',
  'multi',
]);

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length > 1 && !STOP_AND_VARIANT_WORDS.has(t) && !/^\d+$/.test(t));
}

function extractSignature(item: DiversifiableProduct, index: number) {
  const rawName = String(item.name || '').trim();
  const catSlug = String(item.category?.slug || '')
    .trim()
    .toLowerCase();
  const catName = String(item.category?.name || '')
    .trim()
    .toLowerCase();
  const shopKey = String(item.shop?.id || item.shopId || `shop-${index}`);
  const categoryKey = String(catSlug || item.category?.id || item.categoryId || 'uncategorized');

  const combinedText = `${rawName} ${catName} ${catSlug.replace(/-/g, ' ')}`;
  let typeKey = '';
  for (const entry of PRODUCT_FAMILY_PATTERNS) {
    if (entry.pattern.test(combinedText)) {
      typeKey = entry.key;
      break;
    }
  }

  const tokens = normalizeTokens(rawName);
  if (!typeKey) {
    typeKey = tokens.slice(0, 2).join('-') || categoryKey;
  }

  const nameRoot = tokens.slice(0, 4).join(' ') || rawName.toLowerCase() || `item-${index}`;

  return {
    id: item.id !== undefined && item.id !== null ? String(item.id) : '',
    shopKey,
    categoryKey,
    typeKey,
    nameRoot,
  };
}

/**
 * Deterministically reorders products so consecutive items vary across product family/type,
 * normalized product name, category, and seller shop while respecting original rank.
 */
export function diversifyProductOrder<T extends DiversifiableProduct>(
  items: T[],
  options: DiversifyProductOptions = {},
): T[] {
  if (!Array.isArray(items) || items.length <= 1) {
    return Array.isArray(items) ? [...items] : [];
  }

  const limit =
    options.limit && options.limit > 0 ? Math.min(options.limit, items.length) : items.length;
  const recencyWeight = options.recencyWeight ?? 1.25;
  const distinctPenaltyIds = new Set(options.preferDistinctFromIds || []);

  const pool = items.map((item, idx) => ({
    item,
    idx,
    sig: extractSignature(item, idx),
  }));

  const selected: typeof pool = [];
  const used = new Array<boolean>(pool.length).fill(false);

  const countMap = (fn: (entry: (typeof pool)[number]) => string) => {
    const m = new Map<string, number>();
    for (const entry of pool) {
      const k = fn(entry);
      m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
  };

  const remNameRoot = countMap((e) => e.sig.nameRoot);
  const remType = countMap((e) => e.sig.typeKey);
  const remShop = countMap((e) => e.sig.shopKey);
  const remCat = countMap((e) => e.sig.categoryKey);

  const lookbackWeights = [1.0, 0.55, 0.3, 0.15];

  while (selected.length < limit) {
    let bestPoolIdx = -1;
    let bestScore = Number.POSITIVE_INFINITY;

    const remainingTotal = pool.length - selected.length;
    const prevImmediate = selected.length > 0 ? selected[selected.length - 1] : null;
    const recentStart = Math.max(0, selected.length - lookbackWeights.length);

    for (let i = 0; i < pool.length; i++) {
      if (used[i]) continue;
      const cand = pool[i];

      let penalty = cand.idx * recencyWeight;

      if (cand.sig.id && distinctPenaltyIds.has(cand.sig.id)) {
        penalty += 180;
      }

      // Anti-stranding pacing: if a bucket has > half the remaining slots (or close to it)
      // and isn't the immediately preceding item, place it now instead of stranding duplicates at the tail.
      if (prevImmediate) {
        const halfRemaining = Math.floor(remainingTotal / 2);
        if (
          cand.sig.nameRoot !== prevImmediate.sig.nameRoot &&
          (remNameRoot.get(cand.sig.nameRoot) || 0) > halfRemaining
        ) {
          penalty -= 2500;
        } else if (
          cand.sig.typeKey !== prevImmediate.sig.typeKey &&
          (remType.get(cand.sig.typeKey) || 0) > halfRemaining
        ) {
          penalty -= 900;
        } else if (
          cand.sig.shopKey !== prevImmediate.sig.shopKey &&
          (remShop.get(cand.sig.shopKey) || 0) > halfRemaining
        ) {
          penalty -= 700;
        } else if (
          cand.sig.categoryKey !== prevImmediate.sig.categoryKey &&
          (remCat.get(cand.sig.categoryKey) || 0) > halfRemaining
        ) {
          penalty -= 500;
        }
      }

      for (let r = selected.length - 1, dist = 0; r >= recentStart; r--, dist++) {
        const prev = selected[r];
        const w = lookbackWeights[dist];

        if (cand.sig.nameRoot === prev.sig.nameRoot) {
          penalty += 1200 * w;
        }
        if (cand.sig.typeKey === prev.sig.typeKey) {
          penalty += 420 * w;
        }
        if (cand.sig.shopKey === prev.sig.shopKey) {
          penalty += 320 * w;
        }
        if (cand.sig.categoryKey === prev.sig.categoryKey) {
          penalty += 220 * w;
        }
      }

      if (penalty < bestScore) {
        bestScore = penalty;
        bestPoolIdx = i;
      }
    }

    if (bestPoolIdx === -1) break;
    used[bestPoolIdx] = true;
    const chosen = pool[bestPoolIdx];
    selected.push(chosen);
    remNameRoot.set(chosen.sig.nameRoot, (remNameRoot.get(chosen.sig.nameRoot) || 1) - 1);
    remType.set(chosen.sig.typeKey, (remType.get(chosen.sig.typeKey) || 1) - 1);
    remShop.set(chosen.sig.shopKey, (remShop.get(chosen.sig.shopKey) || 1) - 1);
    remCat.set(chosen.sig.categoryKey, (remCat.get(chosen.sig.categoryKey) || 1) - 1);
  }

  return selected.map((entry) => entry.item);
}
