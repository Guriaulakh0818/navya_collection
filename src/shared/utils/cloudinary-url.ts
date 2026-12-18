/**
 * Injects Cloudinary automatic format/quality/width transformations on upload URLs
 * so product cards and thumbnails never download multi-megabyte originals.
 */
export function optimizeCloudinaryUrl(url?: string | null, width: number = 500): string | null {
  if (!url) return null;
  if (
    url.includes('res.cloudinary.com/') &&
    url.includes('/image/upload/') &&
    !url.includes('/image/upload/f_auto')
  ) {
    return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width},c_limit/`);
  }
  return url;
}
