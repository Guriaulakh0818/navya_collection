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

  for (const product of products) {
    if (!product || !product.id) continue;

    const mode = String(product.variantShowcaseMode || 'NONE').toUpperCase();
    const variants = Array.isArray(product.variants) ? product.variants : [];
    const baseImage = getPrimaryProductImage(product);
    const galleryUrls = collectGalleryUrls(product);
    const effectiveStock = getEffectiveProductStock(product);

    let generatedCards: T[] = [];

    // 1. Existing Variant Split — BY_COLOR
    if (mode === 'BY_COLOR' && variants.length > 0) {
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

      for (const [colorKey, group] of Array.from(colorGroups.entries())) {
        const repVariant =
          group.variants.find((v) => Boolean(v.imageUrl || v.image)) || group.variants[0];
        const cardImg = repVariant?.imageUrl || repVariant?.image || baseImage;
        const colorStock = group.variants.reduce((sum, v) => sum + getVariantStock(v), 0);
        const query = `variant=${encodeURIComponent(repVariant.id)}&color=${encodeURIComponent(group.label)}`;

        generatedCards.push({
          ...product,
          name: `${product.name} - ${group.label}`,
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
    }

    // 2. Existing Variant Split — CUSTOM (manually ticked variants)
    if (mode === 'CUSTOM' && variants.length > 0) {
      const selectedVariants = variants.filter(
        (v: any) => Boolean(v?.showAsSeparateCard) && getVariantStock(v) > 0,
      );

      for (const v of selectedVariants) {
        const vImg = v.imageUrl || v.image || v.attributes?.imageUrl || baseImage;
        const label = formatVariantLabel(v);
        const color = getVariantColor(v);
        const customTitle = String(v.showcaseTitle || '').trim() || `${product.name} (${label})`;
        const query = `variant=${encodeURIComponent(v.id)}${color ? `&color=${encodeURIComponent(color)}` : ''}`;

        generatedCards.push({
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

    // 3. High-Stock Boost (2x / 3x Cards from shared backend stock pool)
    const boostCount = Math.min(3, Math.max(1, Number(product.boostSplitCount || 1)));
    const boostConfig: ProductBoostConfig =
      product.boostConfig && typeof product.boostConfig === 'object' ? product.boostConfig : {};
    const minThreshold = Math.max(1, Number(boostConfig.minStockThreshold ?? 5));

    if (generatedCards.length === 0 && boostCount > 1 && effectiveStock >= minThreshold) {
      const slots = Array.isArray(boostConfig.slots) ? boostConfig.slots : [];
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

  // Weave extra rounds evenly after primaryCards so boosted/split cards are well-spaced
  const merged: T[] = [...primaryCards];
  for (const roundCards of extraRounds) {
    if (!roundCards || roundCards.length === 0) continue;
    merged.push(...roundCards);
  }

  if (options?.limit && options.limit > 0) {
    return merged.slice(0, options.limit);
  }

  return merged;
}
