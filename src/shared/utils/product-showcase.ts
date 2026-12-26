import { generateColorCardTitle, generateVariantCardTitle } from './showcase-title-generator';

export interface BoostSlotConfig {
  title?: string;
  imageUrl?: string;
  variantId?: string;
}

export interface ProductBoostConfig {
  minStockThreshold?: number;
  slots?: BoostSlotConfig[];
}

export interface ExpandStorefrontOptions {
  limit?: number;
  /**
   * When true, automatically splits products that have 2+ distinct in-stock variant
   * colors with photos (even if admin left variantShowcaseMode === 'NONE') or 3+
   * distinct gallery angles into extra discovery cards.
   */
  enableAutoDiscoveryExpansion?: boolean;
}

function getVariantStock(variant: any): number {
  if (!variant) return 0;
  const raw = variant.availableStock ?? variant.stock ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

function getVariantColor(variant: any): string {
  if (!variant) return '';
  const raw = variant.color ?? variant.colorName ?? variant.attributes?.color ?? '';
  return String(raw || '').trim();
}

function getVariantSize(variant: any): string {
  if (!variant) return '';
  const raw = variant.size ?? variant.sizeName ?? variant.attributes?.size ?? '';
  return String(raw || '').trim();
}

function getPrimaryProductImage(product: any): string | undefined {
  const images = Array.isArray(product?.images) ? product.images : [];
  const primary = images.find((img: any) => img?.isPrimary) || images[0];
  return (
    primary?.imageUrl ||
    primary?.url ||
    primary?.secureUrl ||
    (typeof primary === 'string' ? primary : undefined) ||
    product?.imageUrl ||
    product?.image
  );
}

function collectGalleryUrls(product: any): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const pushUrl = (raw?: string | null) => {
    const clean = String(raw || '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    urls.push(clean);
  };

  for (const img of Array.isArray(product?.images) ? product.images : []) {
    pushUrl(img?.imageUrl || img?.url || img?.secureUrl || (typeof img === 'string' ? img : ''));
  }
  for (const v of Array.isArray(product?.variants) ? product.variants : []) {
    pushUrl(v?.imageUrl || v?.image || v?.attributes?.imageUrl);
  }
  return urls;
}

function buildDisplayImages(preferredUrl: string | undefined, product: any) {
  const baseImages = Array.isArray(product?.images) ? product.images : [];
  if (!preferredUrl) return baseImages;
  const filtered = baseImages.filter(
    (img: any) => (img?.imageUrl || img?.url || img?.secureUrl) !== preferredUrl,
  );
  return [
    { id: `showcase-${preferredUrl}`, imageUrl: preferredUrl, url: preferredUrl, isPrimary: true },
    ...filtered,
  ];
}

function formatVariantLabel(variant: any): string {
  const color = getVariantColor(variant);
  const size = getVariantSize(variant);
  if (color && size) return `${color} • ${size}`;
  if (color) return color;
  if (size) return size;
  return String(variant?.name || variant?.sku || 'Edition').trim();
}

export function getEffectiveProductStock(product: any): number {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const parentStock = Math.max(0, Number(product?.stock || 0));
  if (variants.length === 0) return parentStock;
  const variantTotal = variants.reduce((sum: number, v: any) => sum + getVariantStock(v), 0);
  return Math.max(parentStock, variantTotal);
}

function buildColorShowcaseCards<T extends Record<string, any>>(
  product: T,
  variants: any[],
  baseImage: string | undefined,
  requireDistinctPhotos = false,
): T[] {
  const colorGroups = new Map<string, { label: string; variants: any[] }>();
  for (const v of variants) {
    if (getVariantStock(v) <= 0) continue;
    const clr = getVariantColor(v);
    if (!clr) continue;
    const key = clr.toLowerCase();
    if (!colorGroups.has(key)) {
      colorGroups.set(key, { label: clr, variants: [] });
    }
    colorGroups.get(key)!.variants.push(v);
  }

  if (requireDistinctPhotos) {
    if (colorGroups.size < 2) return [];
    const distinctPhotoUrls = new Set<string>();
    for (const group of colorGroups.values()) {
      const repVariant =
        group.variants.find((v) => Boolean(v.imageUrl || v.image || v.attributes?.imageUrl)) ||
        group.variants[0];
      const img =
        repVariant?.imageUrl || repVariant?.image || repVariant?.attributes?.imageUrl || '';
      if (img) distinctPhotoUrls.add(String(img));
    }
    if (distinctPhotoUrls.size < 2) return [];
  }

  const cards: T[] = [];
  let colorIdx = 0;
  for (const [colorKey, group] of Array.from(colorGroups.entries())) {
    const repVariant =
      group.variants.find((v) => Boolean(v.imageUrl || v.image || v.attributes?.imageUrl)) ||
      group.variants[0];
    const cardImg =
      repVariant?.imageUrl || repVariant?.image || repVariant?.attributes?.imageUrl || baseImage;
    const colorStock = group.variants.reduce((sum, v) => sum + getVariantStock(v), 0);
    const query = `variant=${encodeURIComponent(repVariant.id)}&color=${encodeURIComponent(group.label)}`;
    const explicitColorTitle = group.variants
      .map((v) => String(v?.showcaseTitle || '').trim())
      .find(Boolean);
    const resolvedColorTitle =
      explicitColorTitle || generateColorCardTitle(product, group.label, colorIdx);
    colorIdx += 1;

    cards.push({
      ...product,
      name: resolvedColorTitle,
      price:
        repVariant?.price !== undefined && repVariant?.price !== null
          ? Number(repVariant.price)
          : product.price,
      compareAtPrice:
        repVariant?.compareAtPrice !== undefined && repVariant?.compareAtPrice !== null
          ? Number(repVariant.compareAtPrice)
          : product.compareAtPrice,
      stock: colorStock,
      images: buildDisplayImages(cardImg, product),
      showcaseKey: `${product.id}::clr::${colorKey}`,
      showcaseHref: `/product/${product.slug}?${query}`,
      showcaseBadge: group.label,
      preselectedVariantId: repVariant.id,
      preselectedColor: group.label,
      preselectedImageUrl: cardImg,
    } as T);
  }
  return cards;
}

/**
 * Expands products configured in Admin Variant Showcase / High-Stock Boost into distinct
 * storefront cards while preserving the single backend `id` and shared stock pool.
 * Extra cards are woven evenly into the feed so identical product cards do not clump together.
 */
export function expandProductsForStorefront<T extends Record<string, any>>(
  products: T[],
  options?: ExpandStorefrontOptions,
): T[] {
  if (!Array.isArray(products) || products.length === 0) return [];

  const primaryCards: T[] = [];
  const extraRounds: T[][] = [];
  const autoDiscovery = Boolean(options?.enableAutoDiscoveryExpansion);

  for (const product of products) {
    if (!product || !product.id) continue;

    const mode = String(product.variantShowcaseMode || 'NONE').toUpperCase();
    const variants = Array.isArray(product.variants) ? product.variants : [];
    const baseImage = getPrimaryProductImage(product);
    const galleryUrls = collectGalleryUrls(product);
    const effectiveStock = getEffectiveProductStock(product);

    let generatedCards: T[] = [];
    let baseVariantCards: T[] = [];

    // 1. Existing Variant Split — BY_COLOR (or Auto Multi-Color in Explore Feed)
    if (mode === 'BY_COLOR' && variants.length > 0) {
      baseVariantCards = buildColorShowcaseCards(product, variants, baseImage, false);
    } else if (
      autoDiscovery &&
      mode === 'NONE' &&
      Number(product.boostSplitCount || 1) <= 1 &&
      variants.length > 1
    ) {
      baseVariantCards = buildColorShowcaseCards(product, variants, baseImage, true);
    }

    // 2. Existing Variant Split — CUSTOM (manually ticked variants)
    if (mode === 'CUSTOM' && variants.length > 0) {
      const selectedVariants = variants.filter(
        (v: any) => Boolean(v?.showAsSeparateCard) && getVariantStock(v) > 0,
      );

      let varIdx = 0;
      for (const v of selectedVariants) {
        const vImg = v.imageUrl || v.image || v.attributes?.imageUrl || baseImage;
        const label = formatVariantLabel(v);
        const color = getVariantColor(v);
        const customTitle =
          String(v.showcaseTitle || '').trim() || generateVariantCardTitle(product, v, varIdx);
        varIdx += 1;
        const query = `variant=${encodeURIComponent(v.id)}${color ? `&color=${encodeURIComponent(color)}` : ''}`;

        baseVariantCards.push({
          ...product,
          name: customTitle,
          price: v.price !== undefined && v.price !== null ? Number(v.price) : product.price,
          compareAtPrice:
            v.compareAtPrice !== undefined && v.compareAtPrice !== null
              ? Number(v.compareAtPrice)
              : product.compareAtPrice,
          stock: getVariantStock(v),
          images: buildDisplayImages(vImg, product),
          showcaseKey: `${product.id}::var::${v.id}`,
          showcaseHref: `/product/${product.slug}?${query}`,
          showcaseBadge: label,
          preselectedVariantId: v.id,
          preselectedColor: color || undefined,
          preselectedImageUrl: vImg,
        } as T);
      }
    }

    // 3. High-Stock Boost + Smart Multi-Angle (2x for 3+ photo items in auto-discovery mode)
    const configuredBoost = Math.min(3, Math.max(1, Number(product.boostSplitCount || 1)));
    const boostCount =
      configuredBoost > 1
        ? configuredBoost
        : autoDiscovery && baseVariantCards.length === 0 && galleryUrls.length >= 3
          ? 2
          : 1;
    const boostConfig: ProductBoostConfig =
      product.boostConfig && typeof product.boostConfig === 'object' ? product.boostConfig : {};
    const minThreshold = Math.max(1, Number(boostConfig.minStockThreshold ?? 5));
    const slots = Array.isArray(boostConfig.slots) ? boostConfig.slots : [];

    if (baseVariantCards.length === 0 && boostCount > 1 && effectiveStock >= minThreshold) {
      for (let idx = 0; idx < boostCount; idx++) {
        const slotCfg = slots[idx] || {};
        const slotImage =
          slotCfg.imageUrl?.trim() ||
          galleryUrls[idx % Math.max(1, galleryUrls.length)] ||
          baseImage;
        const slotVariant = slotCfg.variantId
          ? variants.find((v: any) => v.id === slotCfg.variantId)
          : undefined;
        const slotTitle = idx === 0 ? product.name : slotCfg.title?.trim() || product.name;
        const queryParts: string[] = [];
        if (slotVariant?.id) queryParts.push(`variant=${encodeURIComponent(slotVariant.id)}`);
        if (slotImage && idx > 0) queryParts.push(`img=${encodeURIComponent(slotImage)}`);
        const href =
          queryParts.length > 0
            ? `/product/${product.slug}?${queryParts.join('&')}`
            : `/product/${product.slug}`;

        generatedCards.push({
          ...product,
          name: slotTitle,
          images: buildDisplayImages(slotImage, product),
          showcaseKey: idx === 0 ? String(product.id) : `${product.id}::boost::${idx}`,
          showcaseHref: href,
          preselectedVariantId: slotVariant?.id || undefined,
          preselectedImageUrl: slotImage,
        } as T);
      }
    } else if (baseVariantCards.length > 0) {
      generatedCards = [...baseVariantCards];

      // Combined "Both" Mode: expand high-stock variant/color cards across distinct gallery angles
      if (boostCount > 1 && effectiveStock >= minThreshold && galleryUrls.length > 1) {
        const maxCombinedCards = 6;
        let round = 1;
        while (round < boostCount && generatedCards.length < maxCombinedCards) {
          for (let cIdx = 0; cIdx < baseVariantCards.length; cIdx++) {
            if (generatedCards.length >= maxCombinedCards) break;
            const parentCard = baseVariantCards[cIdx] as any;
            if (Number(parentCard.stock || 0) < minThreshold) continue;

            const altCandidates = galleryUrls.filter((u) => u !== parentCard.preselectedImageUrl);
            if (altCandidates.length === 0) continue;
            const altImg = altCandidates[(cIdx + round - 1) % altCandidates.length];
            const slotCfg = slots[round] || {};
            const colorTag = parentCard.preselectedColor ? ` (${parentCard.preselectedColor})` : '';
            const extraTitle = slotCfg.title?.trim()
              ? `${slotCfg.title.trim()}${colorTag}`
              : `${parentCard.name} • Look ${round + 1}`;
            const sep = String(parentCard.showcaseHref || '').includes('?') ? '&' : '?';

            generatedCards.push({
              ...parentCard,
              name: extraTitle,
              images: buildDisplayImages(altImg, product),
              showcaseKey: `${parentCard.showcaseKey}::b${round}`,
              showcaseHref: `${parentCard.showcaseHref}${sep}img=${encodeURIComponent(altImg)}`,
              preselectedImageUrl: altImg,
            } as T);
          }
          round += 1;
        }
      }
    }

    // Fallback: single original card
    if (generatedCards.length === 0) {
      primaryCards.push({
        ...product,
        showcaseKey: String(product.id),
        showcaseHref: `/product/${product.slug}`,
      } as T);
      continue;
    }

    primaryCards.push(generatedCards[0]);
    for (let r = 1; r < generatedCards.length; r++) {
      const roundIdx = r - 1;
      if (!extraRounds[roundIdx]) extraRounds[roundIdx] = [];
      extraRounds[roundIdx].push(generatedCards[r]);
    }
  }

  // Distribute extra split/boost cards evenly across the catalog with minimum gap
  // from any card sharing the same backend `id` so duplicate angles/colors never clump.
  const allExtras: T[] = [];
  for (const roundCards of extraRounds) {
    if (!roundCards || roundCards.length === 0) continue;
    allExtras.push(...roundCards);
  }

  let merged: T[];
  if (primaryCards.length <= 4 || allExtras.length === 0) {
    merged = [...primaryCards, ...allExtras];
  } else {
    merged = [...primaryCards];
    const minSameIdGap = Math.min(8, Math.max(4, Math.floor(primaryCards.length / 4)));
    const startOffset = Math.min(
      6,
      Math.max(2, Math.floor(primaryCards.length / (allExtras.length + 2))),
    );
    const stride = Math.max(
      minSameIdGap + 1,
      Math.floor((merged.length - startOffset) / (allExtras.length + 1)),
    );

    let cursor = startOffset;
    for (const extraCard of allExtras) {
      const targetId = String(extraCard.id || '');
      let insertAt = Math.min(merged.length, cursor);

      // Advance forward if a nearby card within `minSameIdGap` has the same product id
      let attempts = 0;
      while (insertAt < merged.length && attempts < merged.length) {
        const windowStart = Math.max(0, insertAt - minSameIdGap);
        const windowEnd = Math.min(merged.length, insertAt + minSameIdGap);
        let conflict = false;
        for (let k = windowStart; k < windowEnd; k++) {
          if (String(merged[k]?.id || '') === targetId) {
            conflict = true;
            break;
          }
        }
        if (!conflict) break;
        insertAt += 1;
        attempts += 1;
      }

      merged.splice(insertAt, 0, extraCard);
      cursor = insertAt + stride;
      if (cursor > merged.length) {
        cursor = Math.min(merged.length, minSameIdGap + (cursor % Math.max(1, merged.length)));
      }
    }
  }

  if (options?.limit && options.limit > 0) {
    return merged.slice(0, options.limit);
  }

  return merged;
}
