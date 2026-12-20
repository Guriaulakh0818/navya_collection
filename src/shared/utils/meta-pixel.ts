import { isPortalSubdomain } from './domain-urls';

export const DEFAULT_META_PIXEL_ID = '1162893789777583';

const trackedPurchaseOrders = new Set<string>();

/**
 * Resolves a valid numeric Meta Pixel ID, falling back to JiivaaKart's configured Pixel ID.
 */
export function resolveMetaPixelId(pixelId?: string | null): string {
  const cleaned = String(pixelId || process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim();
  if (/^\d{8,20}$/.test(cleaned)) {
    return cleaned;
  }
  return DEFAULT_META_PIXEL_ID;
}

/**
 * Keeps Meta Pixel restricted to buyer storefront routes so admin/seller portals never pollute ad data.
 */
export function shouldTrackMetaPixel(hostname?: string | null, pathname?: string | null): boolean {
  if (isPortalSubdomain(hostname)) return false;
  const path = (pathname || '').toLowerCase();
  if (
    path === '/admin' ||
    path.startsWith('/admin/') ||
    path === '/seller' ||
    path.startsWith('/seller/')
  ) {
    return false;
  }
  return true;
}

function invokeFbq(command: string, eventName: string, params?: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  const fbqFn = (window as unknown as { fbq?: (...args: unknown[]) => void }).fbq;
  if (typeof fbqFn !== 'function') return;
  try {
    if (params) {
      fbqFn(command, eventName, params);
    } else {
      fbqFn(command, eventName);
    }
  } catch {
    // Non-blocking: ignore ad-blocker / third-party analytics failures
  }
}

export function trackMetaPageView() {
  invokeFbq('track', 'PageView');
}

export function trackMetaViewContent(params: {
  contentId: string;
  contentName: string;
  categoryName?: string | null;
  value: number;
  currency?: string;
}) {
  if (!params.contentId) return;
  invokeFbq('track', 'ViewContent', {
    content_ids: [params.contentId],
    content_name: params.contentName,
    content_category: params.categoryName || undefined,
    content_type: 'product',
    value: Number(params.value || 0),
    currency: params.currency || 'INR',
  });
}

export function trackMetaAddToCart(params: {
  contentId: string;
  contentName: string;
  value: number;
  quantity?: number;
  currency?: string;
}) {
  if (!params.contentId) return;
  const qty = Math.max(1, Math.floor(Number(params.quantity || 1)));
  invokeFbq('track', 'AddToCart', {
    content_ids: [params.contentId],
    content_name: params.contentName,
    content_type: 'product',
    value: Number(params.value || 0) * qty,
    num_items: qty,
    currency: params.currency || 'INR',
  });
}

export function trackMetaInitiateCheckout(params: {
  contentIds: string[];
  numItems: number;
  value: number;
  currency?: string;
}) {
  invokeFbq('track', 'InitiateCheckout', {
    content_ids: params.contentIds.filter(Boolean),
    content_type: 'product',
    num_items: Math.max(1, Math.floor(Number(params.numItems || 1))),
    value: Number(params.value || 0),
    currency: params.currency || 'INR',
  });
}

export function trackMetaPurchase(params: {
  orderNumber: string;
  contentIds: string[];
  numItems: number;
  value: number;
  currency?: string;
}) {
  const orderKey = String(params.orderNumber || '').trim();
  if (orderKey) {
    if (trackedPurchaseOrders.has(orderKey)) return;
    if (typeof window !== 'undefined') {
      try {
        const storageKey = `jk_meta_purchase_${orderKey}`;
        if (sessionStorage.getItem(storageKey)) return;
        sessionStorage.setItem(storageKey, '1');
      } catch {}
    }
    trackedPurchaseOrders.add(orderKey);
  }

  invokeFbq('track', 'Purchase', {
    content_ids: params.contentIds.filter(Boolean),
    content_type: 'product',
    num_items: Math.max(1, Math.floor(Number(params.numItems || 1))),
    value: Number(params.value || 0),
    currency: params.currency || 'INR',
    ...(orderKey ? { order_id: orderKey } : {}),
  });
}
