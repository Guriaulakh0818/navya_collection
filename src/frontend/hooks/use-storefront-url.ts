'use client';

import { useEffect, useState } from 'react';

import { resolveStorefrontHref } from '@/shared/utils/domain-urls';

/**
 * Returns the active browser hostname after hydration without causing SSR mismatches.
 */
export function useCurrentHostname(): string {
  const [hostname, setHostname] = useState('');

  useEffect(() => {
    setHostname(window.location.hostname);
  }, []);

  return hostname;
}

/**
 * Resolves a public storefront path to https://jiivaakart.com/... when on a subdomain.
 */
export function useStorefrontHref(path: string): string {
  const hostname = useCurrentHostname();
  return resolveStorefrontHref(path, hostname);
}
