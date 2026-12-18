export const CANONICAL_STORE_ORIGIN = 'https://jiivaakart.com';
export const CANONICAL_SELLER_ORIGIN = 'https://seller.jiivaakart.com';
export const CANONICAL_ADMIN_ORIGIN = 'https://admin.jiivaakart.com';

export function isSellerHostname(hostname?: string | null): boolean {
  const host = (hostname || '').split(':')[0].trim().toLowerCase();
  return (
    host === 'seller.jiivaakart.com' ||
    host === 'seller.navyacollection.store' ||
    host.startsWith('seller.')
  );
}

export function isAdminHostname(hostname?: string | null): boolean {
  const host = (hostname || '').split(':')[0].trim().toLowerCase();
  return (
    host === 'admin.jiivaakart.com' ||
    host === 'admin.navyacollection.store' ||
    host.startsWith('admin.')
  );
}

export function isPortalSubdomain(hostname?: string | null): boolean {
  return isSellerHostname(hostname) || isAdminHostname(hostname);
}

/**
 * Resolves a public customer storefront path (e.g. '/', '/shop/slug', '/category').
 * When invoked on seller.* or admin.* subdomains, returns an absolute URL on
 * https://jiivaakart.com so clicking Home or storefront links exits the subdomain.
 */
export function resolveStorefrontHref(path: string, hostname?: string | null): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const currentHost = hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  if (isPortalSubdomain(currentHost)) {
    return `${CANONICAL_STORE_ORIGIN}${normalized}`;
  }
  return normalized;
}
