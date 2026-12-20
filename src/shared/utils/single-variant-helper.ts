export type ProductVariantMode = 'NONE' | 'SIZE_ONLY' | 'COLOR_ONLY' | 'SIZE_AND_COLOR';

export interface SingleVariantInput {
  id?: string | null;
  sku?: string | null;
  size?: string | null;
  color?: string | null;
  price?: number | null;
  compareAtPrice?: number | null;
  stock?: number | null;
  imageUrl?: string | null;
  images?: string[] | null;
}

export interface DerivedVariantState {
  mode: ProductVariantMode;
  singleSize: string;
  singleColor: string;
  selectedSizes: string[];
  selectedColors: string[];
}

/**
 * Infers the initial UI variant mode and prefilled size/color selections from persisted variants.
 * Zero or one variant stays in single-product mode ('NONE') while preserving size/color values.
 */
export function deriveVariantStateFromExisting(
  variants: SingleVariantInput[] = [],
  fallbackColor = '',
  fallbackSize = '',
): DerivedVariantState {
  const list = Array.isArray(variants) ? variants : [];
  const selectedColors = Array.from(
    new Set(list.map((v) => String(v?.color || '').trim()).filter(Boolean)),
  );
  const selectedSizes = Array.from(
    new Set(list.map((v) => String(v?.size || '').trim()).filter(Boolean)),
  );

  if (list.length <= 1) {
    const first = list[0];
    return {
      mode: 'NONE',
      singleSize: String(first?.size || fallbackSize || '').trim(),
      singleColor: String(first?.color || fallbackColor || '').trim(),
      selectedSizes,
      selectedColors,
    };
  }

  const hasSize = selectedSizes.length > 0;
  const hasColor = selectedColors.length > 0;
  let mode: ProductVariantMode = 'NONE';
  if (hasSize && hasColor) mode = 'SIZE_AND_COLOR';
  else if (hasSize) mode = 'SIZE_ONLY';
  else if (hasColor) mode = 'COLOR_ONLY';

  return {
    mode,
    singleSize: selectedSizes[0] || String(fallbackSize || '').trim(),
    singleColor: selectedColors[0] || String(fallbackColor || '').trim(),
    selectedSizes,
    selectedColors,
  };
}

/**
 * Builds the single persisted ProductVariant entry when seller lists a 1-size / 1-color product.
 * Returns an empty array only when both size and color are completely blank.
 */
export function buildSingleProductVariants(params: {
  existingVariant?: SingleVariantInput | null;
  singleSize: string;
  singleColor: string;
  price: number;
  compareAtPrice?: number;
  stock: number;
  galleryImageUrls: string[];
}) {
  const cleanSize = params.singleSize.trim();
  const cleanColor = params.singleColor.trim();
  if (!cleanSize && !cleanColor) {
    return [];
  }

  const cleanImages = Array.from(
    new Set((params.galleryImageUrls || []).map((u) => u.trim()).filter(Boolean)),
  );
  const existing = params.existingVariant;

  return [
    {
      ...(existing?.id ? { id: existing.id } : {}),
      ...(existing?.sku ? { sku: existing.sku } : {}),
      size: cleanSize || undefined,
      color: cleanColor || undefined,
      price: Number(params.price),
      compareAtPrice:
        params.compareAtPrice && Number(params.compareAtPrice) > 0
          ? Number(params.compareAtPrice)
          : undefined,
      stock: Math.max(0, Math.floor(Number(params.stock) || 0)),
      images: cleanImages,
      imageUrl: cleanImages[0] || '',
    },
  ];
}
