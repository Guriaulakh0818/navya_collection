'use client';

import { useAdminAuthStore } from '@/stores';

/**
 * Builds request headers for Admin portal mutations, forwarding the persisted
 * admin Bearer token alongside cookie credentials so both auth mechanisms work.
 */
export function getAdminAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const token = useAdminAuthStore.getState().token;
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}
