'use client';

import { Award, Gift, ShoppingBag, Star, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

interface SocialToastItem {
  icon: typeof ShoppingBag;
  iconColor: string;
  bgColor: string;
  title: string;
  desc: string;
  link: string;
  time: string;
}

const DISMISS_STORAGE_KEY = 'jiivaa_social_toast_dismissed';
const SOCIAL_TOAST_CACHE_KEY = 'jiivaa_social_toast_cache_v1';
const SOCIAL_TOAST_CACHE_TTL_MS = 10 * 60 * 1000;

interface CachedSocialEntry {
  kind: 'arrival' | 'shop' | 'trending';
  title: string;
  desc: string;
  link: string;
  time: string;
}

function hydrateSocialEntries(entries: CachedSocialEntry[]): SocialToastItem[] {
  return entries.map((e) => {
    if (e.kind === 'shop') {
      return {
        icon: Award,
        iconColor: 'text-amber-600',
        bgColor: 'bg-amber-50',
        title: e.title,
        desc: e.desc,
        link: e.link,
        time: e.time,
      };
    }
    if (e.kind === 'trending') {
      return {
        icon: Star,
        iconColor: 'text-purple-600',
        bgColor: 'bg-purple-50',
        title: e.title,
        desc: e.desc,
        link: e.link,
        time: e.time,
      };
    }
    return {
      icon: ShoppingBag,
      iconColor: 'text-orange',
      bgColor: 'bg-orange-50',
      title: e.title,
      desc: e.desc,
      link: e.link,
      time: e.time,
    };
  });
}

const FALLBACK_ACTIVITIES: SocialToastItem[] = [
  {
    icon: ShoppingBag,
    iconColor: 'text-orange',
    bgColor: 'bg-orange-50',
    title: 'New Boutique Collection',
    desc: 'Verified local boutiques just listed fresh festive styles!',
    link: '/shop?filter=new',
    time: 'Recently',
  },
  {
    icon: Gift,
    iconColor: 'text-emerald-600',
    bgColor: 'bg-emerald-50',
    title: 'Refer & Earn Reward',
    desc: 'Share your invite link and earn wallet rewards on first order!',
    link: '/referral',
    time: 'Active Offer',
  },
];

export function FloatingSocialProofToast() {
  const [activities, setActivities] = useState<SocialToastItem[]>(FALLBACK_ACTIVITIES);
  const [currentToastIndex, setCurrentToastIndex] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const [isDismissedPermanently, setIsDismissedPermanently] = useState(true);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const dismissed = localStorage.getItem(DISMISS_STORAGE_KEY) === 'true';
    setIsDismissedPermanently(dismissed);
    if (dismissed) return;

    try {
      const cachedRaw = sessionStorage.getItem(SOCIAL_TOAST_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (
          parsed &&
          typeof parsed.ts === 'number' &&
          Date.now() - parsed.ts < SOCIAL_TOAST_CACHE_TTL_MS &&
          Array.isArray(parsed.entries) &&
          parsed.entries.length > 0
        ) {
          setActivities(hydrateSocialEntries(parsed.entries));
          return;
        }
      }
    } catch {}

    // Defer background social-proof fetch until after initial render & LCP settle
    const fetchTimer = setTimeout(() => {
      fetch('/api/v1/marketplace/home')
        .then((res) => res.json())
        .then((json) => {
          if (!json?.success || !json?.data) return;
          const entries: CachedSocialEntry[] = [];
          const newArrivals: any[] = Array.isArray(json.data.newArrivals)
            ? json.data.newArrivals
            : [];
          const featuredShops: any[] = Array.isArray(json.data.featuredShops)
            ? json.data.featuredShops
            : [];

          if (newArrivals[0]?.name) {
            const item = newArrivals[0];
            const shopLabel = item.shop?.name ? `${item.shop.name}` : 'Partner Boutique';
            entries.push({
              kind: 'arrival',
              title: 'Fresh Arrival Live',
              desc: `${shopLabel} listed ${item.name}`,
              link: item.slug ? `/product/${item.slug}` : '/shop',
              time: 'New Drop',
            });
          }

          if (featuredShops[0]?.name) {
            const shop = featuredShops[0];
            entries.push({
              kind: 'shop',
              title: 'Verified Boutique Partner',
              desc: `${shop.name}${shop.city ? ` (${shop.city})` : ''} is open for orders`,
              link: shop.slug ? `/shop/${shop.slug}` : '/shop',
              time: 'Verified',
            });
          }

          if (newArrivals[1]?.name) {
            const item = newArrivals[1];
            entries.push({
              kind: 'trending',
              title: 'Trending Now',
              desc: `${item.name}${item.price ? ` • ₹${Number(item.price)}` : ''}`,
              link: item.slug ? `/product/${item.slug}` : '/shop',
              time: 'Popular',
            });
          }

          if (entries.length > 0) {
            setActivities(hydrateSocialEntries(entries));
            try {
              sessionStorage.setItem(
                SOCIAL_TOAST_CACHE_KEY,
                JSON.stringify({ ts: Date.now(), entries }),
              );
            } catch {}
          }
        })
        .catch(() => {});
    }, 2500);

    return () => clearTimeout(fetchTimer);
  }, []);

  useEffect(() => {
    if (isDismissedPermanently) return;

    const scheduleAutoHide = () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(() => {
        setIsVisible(false);
      }, 6000);
    };

    // Show first toast at 10s AND auto-hide after 6s (fixes sticky first toast)
    const initialTimer = setTimeout(() => {
      setIsVisible(true);
      scheduleAutoHide();
    }, 10000);

    // Cycle quietly every 35s (6s visible, 29s hidden)
    const interval = setInterval(() => {
      setCurrentToastIndex((prev) => (prev + 1) % Math.max(1, activities.length));
      setIsVisible(true);
      scheduleAutoHide();
    }, 35000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [isDismissedPermanently, activities.length]);

  if (!isVisible || isDismissedPermanently) return null;

  const current = activities[currentToastIndex % activities.length] || FALLBACK_ACTIVITIES[0];
  const IconComponent = current.icon;

  return (
    <div className="fixed bottom-16 left-3 sm:bottom-16 sm:left-5 z-30 max-w-xs w-[calc(100%-2rem)] sm:w-80 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-xl p-3 animate-in slide-in-from-bottom-5 duration-300">
      <div className="flex items-start gap-2.5">
        <div
          className={`w-9 h-9 rounded-xl ${current.bgColor} flex items-center justify-center shrink-0 shadow-2xs`}
        >
          <IconComponent className={`w-4 h-4 ${current.iconColor}`} />
        </div>

        <div className="flex-1 pr-1 overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">
              {current.title}
            </span>
            <span className="text-[9px] font-semibold text-slate-400 font-mono shrink-0">
              {current.time}
            </span>
          </div>

          <Link
            href={current.link}
            className="block text-xs font-bold text-slate-800 hover:text-navy transition-colors mt-0.5 leading-snug truncate"
          >
            {current.desc}
          </Link>
        </div>

        <button
          type="button"
          onClick={() => {
            if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
            setIsVisible(false);
            setIsDismissedPermanently(true);
            if (typeof window !== 'undefined') {
              localStorage.setItem(DISMISS_STORAGE_KEY, 'true');
            }
          }}
          aria-label="Dismiss notification"
          className="text-slate-400 hover:text-slate-700 p-0.5 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
