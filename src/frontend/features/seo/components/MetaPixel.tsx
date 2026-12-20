'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

import { shouldTrackMetaPixel, trackMetaPageView } from '@/shared/utils/meta-pixel';

/**
 * Tracks client-side App Router page transitions with Meta Pixel.
 * Base Meta Pixel initialization & initial PageView script live in RootLayout <head>.
 */
export function MetaPixel() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const hasTrackedInitialLoad = useRef(false);

  const routeKey = `${pathname || ''}?${searchParams?.toString() || ''}`;

  useEffect(() => {
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
    if (!shouldTrackMetaPixel(currentHost, pathname)) return;

    if (!hasTrackedInitialLoad.current) {
      hasTrackedInitialLoad.current = true;
      return;
    }
    trackMetaPageView();
  }, [pathname, routeKey]);

  return null;
}
