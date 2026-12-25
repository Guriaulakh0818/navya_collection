'use client';

import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

import { ProductCard } from '@/frontend/features/products/components/ProductCard';
import { getBrowseInterests, INTERESTS_UPDATED_EVENT } from '@/frontend/lib/browse-interests';
import {
  rankProductsByInterests,
  type UserBrowseInterests,
} from '@/shared/utils/personalization-ranking';

interface PersonalizedRecommendationsSectionProps {
  products: any[];
}

export function PersonalizedRecommendationsSection({
  products,
}: PersonalizedRecommendationsSectionProps) {
  const [interests, setInterests] = useState<UserBrowseInterests | null>(null);
  const [fetchedMatches, setFetchedMatches] = useState<any[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refresh = () => {
      setInterests(getBrowseInterests());
    };
    refresh();
    window.addEventListener(INTERESTS_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(INTERESTS_UPDATED_EVENT, refresh);
  }, []);

  const { personalizedMatches, primaryTopicLabel } = useMemo(
    () => rankProductsByInterests(products, interests),
    [products, interests],
  );

  // If user searched/viewed a niche category (e.g., "Purse") that has < 4 items in homepage highlights,
  // lazily pull live catalog matches so the personalized row is always rich and relevant.
  useEffect(() => {
    const topTerm = interests?.keywords?.[0]?.term?.trim();
    if (!topTerm || personalizedMatches.length >= 6) {
      setFetchedMatches([]);
      return;
    }

    let cancelled = false;
    fetch(`/api/v1/search?q=${encodeURIComponent(topTerm)}&type=products&limit=10`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json?.success && Array.isArray(json?.data?.products)) {
          setFetchedMatches(json.data.products);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [interests, personalizedMatches.length]);

  const combinedMatches = useMemo(() => {
    const merged: any[] = [];
    const seen = new Set<string>();
    for (const item of [...personalizedMatches, ...fetchedMatches]) {
      const pid = String(item?.id || '');
      if (!pid || seen.has(pid)) continue;
      seen.add(pid);
      merged.push(item);
      if (merged.length >= 12) break;
    }
    return merged;
  }, [personalizedMatches, fetchedMatches]);

  if (!interests || combinedMatches.length === 0 || !primaryTopicLabel) {
    return null;
  }

  const exploreHref = `/shop?q=${encodeURIComponent(
    interests.keywords?.[0]?.term || primaryTopicLabel,
  )}`;

  const handleScroll = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({
      left: direction === 'left' ? -300 : 300,
      behavior: 'smooth',
    });
  };

  return (
    <section className="space-y-4 my-6 sm:my-8 bg-gradient-to-r from-orange/5 via-white to-navy/5 border border-orange/20 rounded-3xl p-4 sm:p-6 shadow-2xs">
      <div className="flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <div className="p-1.5 sm:p-2 rounded-xl bg-orange/15 text-orange shrink-0">
            <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs min-[380px]:text-[13px] sm:text-base md:text-lg font-black text-navy-900 tracking-tight truncate">
              Picked for You: {primaryTopicLabel}
            </h2>
            <p className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              Recommended based on your recent searches &amp; views
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Link
            href={exploreHref}
            className="text-[10px] sm:text-xs md:text-sm font-extrabold text-orange hover:text-orange-600 transition-colors flex items-center gap-0.5 sm:gap-1 whitespace-nowrap"
          >
            <span>See All</span>
            <span>→</span>
          </Link>

          <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-slate-200">
            <button
              type="button"
              onClick={() => handleScroll('left')}
              className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 transition-colors shadow-2xs cursor-pointer"
              aria-label="Scroll left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleScroll('right')}
              className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 transition-colors shadow-2xs cursor-pointer"
              aria-label="Scroll right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto scrollbar-none pb-2 pt-1 snap-x snap-mandatory"
      >
        {combinedMatches.map((product) => (
          <div
            key={`rec-${(product as any).showcaseKey || product.id}`}
            className="w-[175px] xs:w-[195px] sm:w-[225px] shrink-0 snap-start"
          >
            <ProductCard product={product} />
          </div>
        ))}
      </div>
    </section>
  );
}
