/**
 * Shared utilities for managing multiple images per product variant or color.
 * Keeps `imageUrl` (cover image) synchronized with `images[0]` while remaining
 * backward compatible with legacy single-image variant records.
 */

export interface VariantImageLike {
  imageUrl?: string | null;
  image?: string | null;
  images?: unknown;
  attributes?: Record<string, any> | null;
}

function toCleanUrlList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

/**
 * Extracts a deduplicated ordered array of image URLs from a variant object.
 * Respects `variant.images` (or `variant.attributes.images`) when present, and
 * falls back to `imageUrl` / `image` / `attributes.imageUrl`.
 */
export function normalizeVariantImages(variant?: VariantImageLike | null): string[] {
  if (!variant) return [];

  const explicitList = toCleanUrlList(variant.images);
  const attrList = toCleanUrlList(variant.attributes?.images);
  const combined = explicitList.length > 0 ? explicitList : attrList;

  const fallbackSingle = [variant.imageUrl, variant.image, variant.attributes?.imageUrl]
    .find((val): val is string => typeof val === 'string' && val.trim().length > 0)
    ?.trim();

  if (combined.length === 0) {
    return fallbackSingle ? [fallbackSingle] : [];
  }

  // Only prepend fallbackSingle when explicitList was absent (legacy mismatch),
  // otherwise keep explicit user order untouched.
  if (explicitList.length === 0 && fallbackSingle && !combined.includes(fallbackSingle)) {
    return [fallbackSingle, ...combined];
  }

  return combined;
}

/**
 * Returns a deduplicated list combining existing variant images with newly added ones.
 */
export function mergeUniqueVariantImages(existing: string[], incoming: string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of [...existing, ...incoming]) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

/**
 * Moves the selected image URL to index 0 so it becomes the variant's main cover image.
 */
export function reorderPrimaryVariantImage(images: string[], primaryUrl: string): string[] {
  const cleanTarget = primaryUrl.trim();
  if (!cleanTarget) return images;
  const cleanList = toCleanUrlList(images);
  const rest = cleanList.filter((url) => url !== cleanTarget);
  return [cleanTarget, ...rest];
}

/**
 * Removes a single image URL from a variant's image list.
 */
export function removeVariantImageAt(images: string[], targetUrl: string): string[] {
  const cleanTarget = targetUrl.trim();
  return toCleanUrlList(images).filter((url) => url !== cleanTarget);
}
