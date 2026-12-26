'use client';

import { ArrowUp, Loader2, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ProductCard } from '@/frontend/features/products/components/ProductCard';
import { getBrowseInterests, INTERESTS_UPDATED_EVENT } from '@/frontend/lib/browse-interests';
import { canSellerDeliverToState } from '@/shared/utils/gst-eligibility';
import { rankProductsByInterests } from '@/shared/utils/personalization-ranking';
import { useLocationStore } from '@/stores';

interface EndlessMarketplaceFeedSectionProps {
  initialProducts: any[];
}

const EXPLORE_FILTER_TABS = [
  { key: 'all', label: 'All Styles' },
  { key: 'under_499', label: 'Under ₹499' },
  { key: 'women', label: "Women's Wear" },
  { key: 'men', label: "Men's Wear" },
  { key: 'kids', label: 'Kids' },
  { key: 'handbags', label: 'Handbags & Bags' },
  { key: 'footwear', label: 'Footwear' },
  { key: 'festive', label: 'Festive & Ethnic' },
] as const;

export function EndlessMarketplaceFeedSection({
  initialProducts,
}: EndlessMarketplaceFeedSectionProps) {
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);
  const rawCustomerState = useLocationStore((s) => s.customerState);
  const customerState = isMounted ? rawCustomerState || '' : '';

  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [items, setItems] = useState<any[]>(initialProducts || []);
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [interests, setInterests] = useState<ReturnType<typeof getBrowseInterests>>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef<boolean>(false);

  useEffect(() => {
    const syncInterests = () => setInterests(getBrowseInterests());
    syncInterests();
    window.addEventListener(INTERESTS_UPDATED_EVENT, syncInterests);
    return () => window.removeEventListener(INTERESTS_UPDATED_EVENT, syncInterests);
  }, []);

  const fetchBatch = useCallback(
    async (targetPage: number, filterKey: string, replace = false) => {
      if (loadingRef.current && !replace) return;
      loadingRef.current = true;
      setIsLoading(true);
      try {
        const qs = new URLSearchParams({
          page: String(targetPage),
          limit: '24',
          filter: filterKey,
        });
        if (customerState) qs.set('customerState', customerState);

        const res = await fetch(`/api/v1/marketplace/explore?${qs.toString()}`);
        const json = await res.json();

        if (json?.success && json?.data) {
          const incoming: any[] = Array.isArray(json.data.items) ? json.data.items : [];
          setItems((prev) => {
            if (replace) return incoming;
            const seen = new Set(prev.map((p) => String((p as any).showcaseKey || p.id)));
            const merged = [...prev];
            for (const item of incoming) {
              const key = String((item as any).showcaseKey || item.id);
              if (!seen.has(key)) {
                seen.add(key);
                merged.push(item);
              }
            }
            return merged;
          });
          setPage(targetPage);
          setHasMore(Boolean(json.data.hasMore));
        }
      } catch (err) {
        console.error('Failed to load explore feed batch:', err);
      } finally {
        loadingRef.current = false;
        setIsLoading(false);
      }
    },
    [customerState],
  );

  // Refetch clean batch 1 when user switches filter pill or customer delivery state changes
  const isFirstRenderRef = useRef(true);
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      if (!customerState && activeFilter === 'all') return;
    }
    setHasMore(true);
    fetchBatch(1, activeFilter, true);
  }, [activeFilter, customerState, fetchBatch]);

  // Continuous infinite scroll via IntersectionObserver
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loadingRef.current) {
          fetchBatch(page + 1, activeFilter, false);
        }
      },
      { rootMargin: '450px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, page, activeFilter, fetchBatch]);

  // Softly boost interest-matching styles in the top batch without dropping other variety
  const visibleItems = useMemo(() => {
    const deliverable = customerState
      ? items.filter((p) => !p.shop || canSellerDeliverToState(p.shop, customerState))
      : items;

    if (!interests || activeFilter !== 'all' || deliverable.length === 0) {
      return deliverable;
    }

    const head = deliverable.slice(0, 24);
    const tail = deliverable.slice(24);
    const { personalizedMatches } = rankProductsByInterests(head, interests);
    if (personalizedMatches.length === 0) return deliverable;

    const matchKeys = new Set(personalizedMatches.map((m: any) => String(m.showcaseKey || m.id)));
    const remainderHead = head.filter(
      (p) => !matchKeys.has(String((p as any).showcaseKey || p.id)),
    );
    return [
      ...personalizedMatches.slice(0, 8),
      ...remainderHead,
      ...personalizedMatches.slice(8),
      ...tail,
    ];
  }, [items, customerState, interests, activeFilter]);

  if (initialProducts.length === 0 && visibleItems.length === 0 && !isLoading) {
    return null;
  }

  return (
    <section
      id="explore-more-styles"
      className="pt-4 sm:pt-6 border-t border-slate-200/80 space-y-5"
    >
      {/* Header + Quick Filter Pills */}
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-orange">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Endless Boutique Discovery</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-navy tracking-tight">
            Explore More Styles
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Handpicked looks, fresh colors, and multi-angle boutique finds across India
          </p>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {EXPLORE_FILTER_TABS.map((tab) => {
            const isActive = activeFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveFilter(tab.key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all border cursor-pointer ${
                  isActive
                    ? 'bg-navy text-white border-navy shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-navy hover:text-navy'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive 2/3/4-Column Product Discovery Grid */}
      {visibleItems.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
          {visibleItems.map((product) => (
            <ProductCard
              key={String((product as any).showcaseKey || product.id)}
              product={product}
            />
          ))}
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[4/5] rounded-2xl bg-slate-200/70 animate-pulse border border-slate-200"
            />
          ))}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-bold text-slate-700">
            No matching styles found under this filter.
          </p>
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className="px-4 py-2 rounded-full bg-navy text-white text-xs font-extrabold cursor-pointer"
          >
            Show All Styles
          </button>
        </div>
      )}

      {/* Infinite Scroll Sentinel & Load More / End States */}
      <div ref={sentinelRef} className="pt-4 pb-2 flex flex-col items-center justify-center gap-3">
        {isLoading && (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-slate-200 shadow-xs text-xs font-bold text-navy">
            <Loader2 className="w-4 h-4 animate-spin text-orange" />
            <span>Loading more styles...</span>
          </div>
        )}

        {!isLoading && hasMore && (
          <button
            type="button"
            onClick={() => fetchBatch(page + 1, activeFilter, false)}
            className="px-6 py-2.5 rounded-full bg-white hover:bg-navy text-navy hover:text-white border border-slate-300 hover:border-navy text-xs sm:text-sm font-extrabold transition-all shadow-xs cursor-pointer"
          >
            Load More Styles
          </button>
        )}

        {!isLoading && !hasMore && visibleItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <span className="text-xs font-semibold text-slate-400">
              You&apos;ve explored all styles in this collection
            </span>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-navy text-xs font-bold transition-colors cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" /> Back to Top
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
