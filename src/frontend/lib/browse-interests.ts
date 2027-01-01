'use client';

import type { UserBrowseInterests } from '@/shared/utils/personalization-ranking';

const STORAGE_KEY = 'jiivaa_browse_interests';
const VISITOR_KEY = 'jiivaa_visitor_id';
export const INTERESTS_UPDATED_EVENT = 'jiivaa:interests-updated';
let hasSyncedSessionWithServer = false;

function hasLoggedInSessionHint(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (document.cookie.includes('jk_logged_in=1')) return true;
  try {
    const rawAuth = localStorage.getItem('auth-storage');
    if (rawAuth) {
      const parsed = JSON.parse(rawAuth);
      return Boolean(parsed?.state?.isAuthenticated || parsed?.state?.user?.id);
    }
  } catch {
    // Ignore invalid auth-storage JSON
  }
  return false;
}

function generateVisitorId(): string {
  return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateVisitorId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let vid = localStorage.getItem(VISITOR_KEY);
    if (!vid) {
      vid = generateVisitorId();
      localStorage.setItem(VISITOR_KEY, vid);
    }
    return vid;
  } catch {
    return '';
  }
}

export function getBrowseInterests(): UserBrowseInterests | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      visitorId: parsed.visitorId || getOrCreateVisitorId(),
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      recentProducts: Array.isArray(parsed.recentProducts) ? parsed.recentProducts : [],
    };
  } catch {
    return null;
  }
}

function saveBrowseInterests(next: UserBrowseInterests) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(INTERESTS_UPDATED_EVENT));
  } catch {
    // Non-fatal storage limit
  }
}

function syncInterestToServer(payload: Record<string, any>) {
  if (typeof window === 'undefined' || !hasLoggedInSessionHint()) return;
  fetch('/api/v1/user/interests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {});
}

export function recordSearchInterest(rawQuery: string, categorySlug?: string | null) {
  if (typeof window === 'undefined') return;
  const term = String(rawQuery || '')
    .trim()
    .slice(0, 60);
  if (term.length < 2 && (!categorySlug || categorySlug === 'all')) return;

  const visitorId = getOrCreateVisitorId();
  const now = new Date().toISOString();
  const current = getBrowseInterests() || {
    visitorId,
    keywords: [],
    categories: [],
    recentProducts: [],
  };

  if (term.length >= 2) {
    const lower = term.toLowerCase();
    const existing = current.keywords.find((k) => k.term.toLowerCase() === lower);
    if (existing) {
      existing.count += 1;
      existing.updatedAt = now;
    } else {
      current.keywords.unshift({ term, count: 1, updatedAt: now });
    }
    current.keywords.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
    current.keywords = current.keywords.slice(0, 12);
  }

  saveBrowseInterests(current);
  syncInterestToServer({
    type: 'SEARCH',
    visitorId,
    query: term,
    categorySlug: categorySlug && categorySlug !== 'all' ? categorySlug : undefined,
  });
}

export function recordProductInterest(params: {
  productId: string;
  name: string;
  categorySlug?: string | null;
  categoryName?: string | null;
}) {
  if (typeof window === 'undefined' || !params.productId) return;

  const visitorId = getOrCreateVisitorId();
  const now = new Date().toISOString();
  const current = getBrowseInterests() || {
    visitorId,
    keywords: [],
    categories: [],
    recentProducts: [],
  };

  // Deduplicate & push most recent product view
  current.recentProducts = [
    {
      productId: params.productId,
      name: params.name,
      categorySlug: params.categorySlug || undefined,
      viewedAt: now,
    },
    ...current.recentProducts.filter((p) => p.productId !== params.productId),
  ].slice(0, 15);

  if (params.categorySlug && params.categoryName) {
    const slugLower = params.categorySlug.toLowerCase();
    const existingCat = current.categories.find((c) => c.slug.toLowerCase() === slugLower);
    if (existingCat) {
      existingCat.count += 1;
      existingCat.updatedAt = now;
    } else {
      current.categories.unshift({
        slug: params.categorySlug,
        name: params.categoryName,
        count: 1,
        updatedAt: now,
      });
    }
    current.categories.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
    current.categories = current.categories.slice(0, 8);
  }

  // Extract strong anchor word from category or product name if keyword list is sparse
  const seedTerm = (params.categoryName || '').trim();
  if (seedTerm && !current.keywords.some((k) => k.term.toLowerCase() === seedTerm.toLowerCase())) {
    current.keywords.unshift({ term: seedTerm, count: 1, updatedAt: now });
    current.keywords = current.keywords.slice(0, 12);
  }

  saveBrowseInterests(current);
  syncInterestToServer({
    type: 'PRODUCT_VIEW',
    visitorId,
    productId: params.productId,
    productName: params.name,
    categorySlug: params.categorySlug || undefined,
    categoryName: params.categoryName || undefined,
  });
}

/**
 * Links any guest browse/search history to the logged-in userId in PostgreSQL
 * and pulls any older server-side interests back into localStorage.
 */
export function syncVisitorInterestsWithUser() {
  if (typeof window === 'undefined' || !hasLoggedInSessionHint() || hasSyncedSessionWithServer) {
    return;
  }
  const visitorId = getOrCreateVisitorId();
  if (!visitorId) return;
  hasSyncedSessionWithServer = true;

  const local = getBrowseInterests();
  const topKeyword = local?.keywords?.[0]?.term;
  const topCategory = local?.categories?.[0];
  const latestProduct = local?.recentProducts?.[0];

  fetch('/api/v1/user/interests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'SYNC',
      visitorId,
      query: topKeyword || undefined,
      categorySlug: topCategory?.slug || undefined,
      categoryName: topCategory?.name || undefined,
      productId: latestProduct?.productId || undefined,
      productName: latestProduct?.name || undefined,
    }),
  })
    .then(() => fetch(`/api/v1/user/interests?visitorId=${encodeURIComponent(visitorId)}`))
    .then((r) => r.json())
    .then((json) => {
      if (json?.success && json?.data) {
        const merged: UserBrowseInterests = {
          visitorId: json.data.visitorId || visitorId,
          keywords: Array.isArray(json.data.keywords) ? json.data.keywords : local?.keywords || [],
          categories: Array.isArray(json.data.categories)
            ? json.data.categories
            : local?.categories || [],
          recentProducts: Array.isArray(json.data.recentProducts)
            ? json.data.recentProducts
            : local?.recentProducts || [],
        };
        saveBrowseInterests(merged);
      }
    })
    .catch(() => {});
}
