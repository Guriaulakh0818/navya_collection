import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import middleware from '../../src/middleware';
import {
  DEFAULT_META_PIXEL_ID,
  resolveMetaPixelId,
  shouldTrackMetaPixel,
  trackMetaPurchase,
} from '../../src/shared/utils/meta-pixel';

describe('Meta Pixel Setup, Portal Exclusions & CSP Headers', () => {
  it('defaults to configured pixel ID 1162893789777583 and validates numeric overrides', () => {
    expect(resolveMetaPixelId()).toBe(DEFAULT_META_PIXEL_ID);
    expect(resolveMetaPixelId('1162893789777583')).toBe('1162893789777583');
    expect(resolveMetaPixelId('invalid-id')).toBe(DEFAULT_META_PIXEL_ID);
  });

  it('enables Meta Pixel on buyer storefront and excludes admin/seller portals', () => {
    expect(shouldTrackMetaPixel('jiivaakart.com', '/')).toBe(true);
    expect(shouldTrackMetaPixel('jiivaakart.com', '/product/kurti')).toBe(true);
    expect(shouldTrackMetaPixel('admin.jiivaakart.com', '/admin/dashboard')).toBe(false);
    expect(shouldTrackMetaPixel('seller.jiivaakart.com', '/dashboard')).toBe(false);
    expect(shouldTrackMetaPixel('localhost', '/admin/shops')).toBe(false);
    expect(shouldTrackMetaPixel('localhost', '/seller/products')).toBe(false);
  });

  it('deduplicates Purchase events by orderNumber', () => {
    const mockFbq = vi.fn();
    (globalThis as any).window = { fbq: mockFbq };

    trackMetaPurchase({
      orderNumber: 'JVK-ORDER-9991',
      contentIds: ['prod_1'],
      numItems: 2,
      value: 1499,
    });
    trackMetaPurchase({
      orderNumber: 'JVK-ORDER-9991',
      contentIds: ['prod_1'],
      numItems: 2,
      value: 1499,
    });

    expect(mockFbq).toHaveBeenCalledTimes(1);
    expect(mockFbq).toHaveBeenCalledWith(
      'track',
      'Purchase',
      expect.objectContaining({
        order_id: 'JVK-ORDER-9991',
        value: 1499,
        currency: 'INR',
      }),
    );

    delete (globalThis as any).window;
  });

  it('allows Facebook Pixel domains in middleware CSP headers', async () => {
    const req = new NextRequest('https://jiivaakart.com/', {
      headers: {
        host: 'jiivaakart.com',
        'x-forwarded-host': 'jiivaakart.com',
        'x-forwarded-proto': 'https',
      },
    });
    const res = await middleware(req);
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toContain('https://connect.facebook.net');
    expect(csp).toContain('https://www.facebook.com');
  });
});
