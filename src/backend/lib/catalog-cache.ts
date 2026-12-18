/**
 * Invalidates Next.js public storefront caches after admin or seller catalog mutations.
 */
export async function revalidateMarketplaceCatalog(shopSlug?: string | null) {
  try {
    const { revalidatePath, revalidateTag } = await import('next/cache');
    revalidateTag('marketplace-catalog');
    revalidateTag('marketplace-home');
    revalidateTag('products');
    revalidatePath('/');
    revalidatePath('/shop');
    if (shopSlug) {
      revalidatePath(`/shop/${shopSlug}`);
    }
  } catch {
    // Non-fatal cache revalidation fallback outside Next.js request context
  }
}
