'use client';

import {
  Award,
  Building2,
  Filter,
  Heart,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  X,
} from 'lucide-react';
import { Suspense, useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { Badge } from '@/components/ui/badge';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ShopAvatar } from '@/frontend/components/ui/default-profile-avatar';
import { AddToCartButton } from '@/frontend/features/products/components/AddToCartButton';
import { getBrowseInterests, INTERESTS_UPDATED_EVENT } from '@/frontend/lib/browse-interests';
import { canSellerDeliverToState } from '@/shared/utils/gst-eligibility';
import {
  rankProductsByInterests,
  type UserBrowseInterests,
} from '@/shared/utils/personalization-ranking';
import { diversifyProductOrder } from '@/shared/utils/product-diversifier';
import { useAuthStore, useLocationStore } from '@/stores';

const DELIVERY_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export interface MarketplaceCatalogInitialParams {
  q?: string;
  category?: string;
  view?: string;
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  filter?: string;
  gender?: string;
  occasion?: string;
  style?: string;
}

export interface MarketplaceCatalogContentProps {
  initialShops?: any[];
  initialProducts?: any[];
  initialCategories?: any[];
  initialParams?: MarketplaceCatalogInitialParams;
  serverNow?: number;
}

function resolveViewFromParam(view?: string): 'products' | 'shops' {
  const normalized = (view || '').toLowerCase();
  if (normalized === 'shops' || normalized === 'shops-grid' || normalized === 'shops_grid') {
    return 'shops';
  }
  return 'products';
}

function resolveSortFromParams(sort?: string, filter?: string): string {
  const normalizedSort = (sort || '').toLowerCase();
  if (normalizedSort) {
    return normalizedSort === 'rating' ? 'popular' : sort!;
  }
  const normalizedFilter = (filter || '').toLowerCase();
  if (
    normalizedFilter === 'offers' ||
    normalizedFilter === 'sale' ||
    normalizedFilter === 'discount'
  ) {
    return 'discount';
  }
  return 'featured';
}

function normalizeUrlParams(
  params?: MarketplaceCatalogInitialParams,
): MarketplaceCatalogInitialParams {
  return {
    q: params?.q || '',
    category: params?.category || 'all',
    view: params?.view || '',
    minPrice: params?.minPrice || '',
    maxPrice: params?.maxPrice || '',
    sort: params?.sort || '',
    filter: (params?.filter || '').toLowerCase(),
    gender: (params?.gender || '').toLowerCase(),
    occasion: (params?.occasion || '').toLowerCase(),
    style: (params?.style || '').toLowerCase(),
  };
}

function parseSearchParamsObject(sp: URLSearchParams): MarketplaceCatalogInitialParams {
  return normalizeUrlParams({
    q: sp.get('q') || sp.get('search') || '',
    category: sp.get('category') || 'all',
    view: sp.get('view') || sp.get('tab') || '',
    minPrice: sp.get('minPrice') || '',
    maxPrice: sp.get('maxPrice') || '',
    sort: sp.get('sort') || '',
    filter: sp.get('filter') || '',
    gender: sp.get('gender') || '',
    occasion: sp.get('occasion') || '',
    style: sp.get('style') || '',
  });
}

function parseBrowserSearchParams(): MarketplaceCatalogInitialParams {
  return parseSearchParamsObject(new URLSearchParams(window.location.search));
}

function CatalogUrlSync({ onSync }: { onSync: (next: MarketplaceCatalogInitialParams) => void }) {
  const searchParams = useSearchParams();
  const queryString = searchParams?.toString() ?? '';

  useEffect(() => {
    onSync(parseSearchParamsObject(new URLSearchParams(queryString)));
  }, [queryString, onSync]);

  return null;
}

export function MarketplaceCatalogContent({
  initialShops,
  initialProducts,
  initialCategories,
  initialParams,
  serverNow,
}: MarketplaceCatalogContentProps = {}) {
  const hasInitialData = Array.isArray(initialShops) && Array.isArray(initialProducts);
  const router = useRouter();
  const [referenceNow] = useState<number>(() => serverNow ?? Date.now());
  const [isMounted, setIsMounted] = useState<boolean>(false);
  const [browseInterests, setBrowseInterests] = useState<UserBrowseInterests | null>(null);
  const [urlParams, setUrlParams] = useState<MarketplaceCatalogInitialParams>(() =>
    normalizeUrlParams(initialParams),
  );

  const [activeView, setActiveView] = useState<'products' | 'shops'>(() =>
    resolveViewFromParam(initialParams?.view),
  );
  const [searchQuery, setSearchQuery] = useState(() => initialParams?.q || '');
  const [selectedCategory, setSelectedCategory] = useState<string>(
    () => initialParams?.category || 'all',
  );
  const [selectedShop, setSelectedShop] = useState<string>('all');
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const rawCustomerState = useLocationStore((s) => s.customerState);
  const customerState = isMounted ? rawCustomerState : '';
  const setLocation = useLocationStore((s) => s.setLocation);
  const clearLocation = useLocationStore((s) => s.clearLocation);
  const [minPrice, setMinPrice] = useState<string>(() => initialParams?.minPrice || '');
  const [maxPrice, setMaxPrice] = useState<string>(() => initialParams?.maxPrice || '');
  const [sortBy, setSortBy] = useState<string>(() =>
    resolveSortFromParams(initialParams?.sort, initialParams?.filter),
  );

  const [shops, setShops] = useState<any[]>(() => initialShops ?? []);
  const [followedShopIds, setFollowedShopIds] = useState<string[]>([]);
  const [products, setProducts] = useState<any[]>(() => initialProducts ?? []);
  const [categories, setCategories] = useState<any[]>(() => initialCategories ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(() => !hasInitialData);

  const applyParamsState = useCallback((next: MarketplaceCatalogInitialParams) => {
    setUrlParams(next);
    setSearchQuery(next.q || '');
    setSelectedCategory(next.category || 'all');
    setMaxPrice(next.maxPrice || '');
    setMinPrice(next.minPrice || '');
    setSortBy(resolveSortFromParams(next.sort, next.filter));
    setActiveView(resolveViewFromParam(next.view));
  }, []);

  const handleSwitchView = useCallback(
    (nextView: 'products' | 'shops') => {
      setActiveView(nextView);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('tab');
        if (nextView === 'shops') {
          url.searchParams.set('view', 'shops');
        } else {
          url.searchParams.delete('view');
        }
        const qs = url.searchParams.toString();
        router.replace(qs ? `${url.pathname}?${qs}` : url.pathname, { scroll: false });
      }
    },
    [router],
  );

  // 1. Confirm client mount for interactive store state (avoid SSR/client hydration mismatch)
  useEffect(() => {
    setIsMounted(true);
    setBrowseInterests(getBrowseInterests());
    const onUpdate = () => setBrowseInterests(getBrowseInterests());
    window.addEventListener(INTERESTS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(INTERESTS_UPDATED_EVENT, onUpdate);
  }, []);

  // 2. Sync search query & view state when server searchParams props change or browser history pops
  useEffect(() => {
    if (initialParams) {
      applyParamsState(normalizeUrlParams(initialParams));
    } else if (typeof window !== 'undefined') {
      applyParamsState(parseBrowserSearchParams());
    }
  }, [initialParams, applyParamsState]);

  useEffect(() => {
    const onPopState = () => {
      applyParamsState(parseBrowserSearchParams());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [applyParamsState]);

  // 3. Fetch Marketplace Catalog on client only when SSR data was not provided, plus followed shops for logged-in users
  useEffect(() => {
    if (!isMounted) return;

    if (!hasInitialData) {
      setIsLoading(true);
      fetch('/api/v1/marketplace/catalog?compact=1')
        .then((res) => res.json())
        .then((resData) => {
          if (resData.success && resData.data) {
            setShops(resData.data.shops || []);
            setProducts(resData.data.products || []);
            setCategories(resData.data.categories || []);
          }
        })
        .catch((err) => {
          console.error('Failed to load marketplace catalog data:', err);
        })
        .finally(() => {
          setIsLoading(false);
        });
    }

    if (useAuthStore.getState().user?.id) {
      fetch('/api/v1/user/followed-shops')
        .then((res) => res.json())
        .then((resData) => {
          if (resData.success && resData.data?.followedShopIds) {
            setFollowedShopIds(resData.data.followedShopIds);
          }
        })
        .catch(() => {});
    }
  }, [isMounted, hasInitialData]);

  if (!isMounted && !hasInitialData) {
    return (
      <div className="min-h-screen bg-slate-50 py-12 px-4 text-center">
        <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
          <div className="h-44 bg-slate-200 rounded-3xl" />
          <div className="h-64 bg-slate-200 rounded-3xl" />
        </div>
      </div>
    );
  }

  // Filter Products
  const filteredProducts = products.filter((prod) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      prod.name.toLowerCase().includes(q) ||
      (prod.description && prod.description.toLowerCase().includes(q)) ||
      (prod.shop?.name && prod.shop.name.toLowerCase().includes(q));

    const catSlug = prod.category?.slug || '';
    const parentCatSlug = prod.category?.parent?.slug || '';
    const grandParentCatSlug = prod.category?.parent?.parent?.slug || '';
    const parentId = prod.category?.parentId || '';
    const grandParentId = prod.category?.parent?.parentId || '';

    const pGender = (prod.gender || '').toLowerCase();
    const pName = (prod.name || '').toLowerCase();

    let isCategoryMatch = false;
    if (selectedCategory === 'all') {
      isCategoryMatch = true;
    } else if (selectedCategory === 'men') {
      isCategoryMatch =
        (pGender === 'men' ||
          catSlug.startsWith('men-') ||
          parentCatSlug === 'men' ||
          parentId === 'group_men' ||
          pName.includes('men')) &&
        pGender !== 'women' &&
        pGender !== 'kids' &&
        !pName.startsWith('women') &&
        !pName.startsWith('baby') &&
        !pName.startsWith('boys') &&
        !pName.startsWith('girls') &&
        !pName.startsWith('kids');
    } else if (selectedCategory === 'women') {
      isCategoryMatch =
        (pGender === 'women' ||
          catSlug.startsWith('women-') ||
          parentCatSlug === 'women' ||
          parentId === 'group_women' ||
          pName.includes('women') ||
          pName.includes('saree') ||
          pName.includes('lehenga') ||
          pName.includes('kurti')) &&
        pGender !== 'men' &&
        pGender !== 'kids' &&
        !pName.startsWith('men') &&
        !pName.startsWith('baby') &&
        !pName.startsWith('boys') &&
        !pName.startsWith('girls') &&
        !pName.startsWith('kids');
    } else if (selectedCategory === 'kids') {
      isCategoryMatch =
        (pGender === 'kids' ||
          catSlug.startsWith('kids-') ||
          catSlug.startsWith('baby-') ||
          catSlug.startsWith('boys-') ||
          catSlug.startsWith('girls-') ||
          parentCatSlug === 'kids' ||
          parentId === 'group_kids' ||
          pName.includes('baby') ||
          pName.includes('boy') ||
          pName.includes('girl') ||
          pName.includes('kid')) &&
        pGender !== 'men' &&
        pGender !== 'women' &&
        !pName.startsWith('men') &&
        !pName.startsWith('women');
    } else if (selectedCategory === 'men-kurtas' || selectedCategory === 'men-kurta-sets') {
      isCategoryMatch =
        (catSlug.includes('kurta') || pName.includes('kurta')) &&
        pGender !== 'women' &&
        !catSlug.startsWith('women-') &&
        !pName.includes('women');
    } else if (selectedCategory === 'women-kurtas' || selectedCategory === 'women-kurta-sets') {
      isCategoryMatch =
        (catSlug.includes('kurt') || pName.includes('kurt')) &&
        pGender !== 'men' &&
        !catSlug.startsWith('men-') &&
        !pName.includes('men');
    } else if (selectedCategory === 'baby-fashion') {
      isCategoryMatch =
        catSlug.startsWith('baby-') ||
        prod.categoryId === 'cat_baby_boys' ||
        prod.categoryId === 'cat_baby_girls' ||
        prod.categoryId === 'cat_baby_newborn' ||
        prod.categoryId === 'cat_baby_sets' ||
        prod.categoryId === 'cat_baby_rompers' ||
        parentCatSlug === 'baby-fashion' ||
        pName.includes('baby');
    } else if (selectedCategory === 'boys-fashion') {
      isCategoryMatch =
        catSlug.startsWith('boys-') ||
        catSlug === 'baby-boys' ||
        prod.categoryId === 'cat_baby_boys' ||
        parentCatSlug === 'boys-fashion' ||
        (pName.includes('boy') && (pGender === 'kids' || !pGender));
    } else if (selectedCategory === 'girls-fashion') {
      isCategoryMatch =
        catSlug.startsWith('girls-') ||
        catSlug === 'baby-girls' ||
        prod.categoryId === 'cat_baby_girls' ||
        parentCatSlug === 'girls-fashion' ||
        (pName.includes('girl') && (pGender === 'kids' || !pGender));
    } else if (selectedCategory === 'activewear') {
      isCategoryMatch =
        catSlug.includes('active') || catSlug.includes('track') || pName.includes('track');
    } else {
      isCategoryMatch =
        catSlug === selectedCategory ||
        prod.categoryId === selectedCategory ||
        parentCatSlug === selectedCategory ||
        parentId === selectedCategory ||
        grandParentCatSlug === selectedCategory ||
        grandParentId === selectedCategory;
    }
    const matchesCategory = isCategoryMatch;

    // Support URL search parameter filters (gender, occasion, style, filter)
    const genderParam = urlParams.gender || '';
    const occasionParam = urlParams.occasion || '';
    const styleParam = urlParams.style || '';
    const filterParam = urlParams.filter || '';

    let matchesGender = true;
    if (genderParam === 'men') {
      matchesGender =
        (pGender === 'men' ||
          pGender === 'unisex' ||
          catSlug.startsWith('men-') ||
          parentCatSlug === 'men' ||
          parentId === 'group_men' ||
          pName.includes('men')) &&
        pGender !== 'women' &&
        pGender !== 'kids' &&
        !pName.startsWith('women') &&
        !pName.startsWith('baby') &&
        !pName.startsWith('boys') &&
        !pName.startsWith('girls') &&
        !pName.startsWith('kids');
    } else if (genderParam === 'women') {
      matchesGender =
        (pGender === 'women' ||
          pGender === 'unisex' ||
          catSlug.startsWith('women-') ||
          parentCatSlug === 'women' ||
          parentId === 'group_women' ||
          pName.includes('women') ||
          pName.includes('saree') ||
          pName.includes('lehenga') ||
          pName.includes('kurti')) &&
        pGender !== 'men' &&
        pGender !== 'kids' &&
        !pName.startsWith('men') &&
        !pName.startsWith('baby') &&
        !pName.startsWith('boys') &&
        !pName.startsWith('girls') &&
        !pName.startsWith('kids');
    } else if (genderParam === 'kids') {
      matchesGender =
        (pGender === 'kids' ||
          pGender === 'unisex' ||
          catSlug.startsWith('kids-') ||
          catSlug.startsWith('baby-') ||
          catSlug.startsWith('boys-') ||
          catSlug.startsWith('girls-') ||
          pName.includes('baby') ||
          pName.includes('kid')) &&
        pGender !== 'men' &&
        pGender !== 'women' &&
        !pName.startsWith('men') &&
        !pName.startsWith('women');
    }

    let matchesCurated = true;
    if (occasionParam === 'festive' || occasionParam === 'wedding') {
      const pName = prod.name.toLowerCase();
      matchesCurated =
        pName.includes('saree') ||
        pName.includes('lehenga') ||
        pName.includes('kurta') ||
        pName.includes('kurti') ||
        pName.includes('suit') ||
        pName.includes('sherwani') ||
        catSlug.includes('ethnic') ||
        catSlug.includes('saree') ||
        catSlug.includes('lehenga');
    } else if (styleParam === 'streetwear' || styleParam === 'gen-z') {
      const pName = prod.name.toLowerCase();
      matchesCurated =
        pName.includes('t-shirt') ||
        pName.includes('oversized') ||
        pName.includes('jeans') ||
        pName.includes('cargo') ||
        pName.includes('hoodie') ||
        pName.includes('track') ||
        catSlug.includes('t-shirt') ||
        catSlug.includes('jeans');
    } else if (styleParam === 'korean') {
      const pName = prod.name.toLowerCase();
      matchesCurated =
        pName.includes('shirt') ||
        pName.includes('dress') ||
        pName.includes('top') ||
        pName.includes('denim');
    } else if (filterParam === 'new') {
      // 1. New Arrivals: Explicitly flagged as isNewArrival or added within recent 60 days
      const isRecent = prod.createdAt
        ? referenceNow - new Date(prod.createdAt).getTime() <= 60 * 24 * 60 * 60 * 1000
        : false;
      matchesCurated = Boolean(prod.isNewArrival || isRecent);
    } else if (filterParam === 'offers' || filterParam === 'sale' || filterParam === 'discount') {
      // 2. Offers & Deals: Products with active compareAtPrice discount
      const priceNum = Number(prod.price || 0);
      const comparePriceNum = Number(prod.compareAtPrice || 0);
      matchesCurated = comparePriceNum > priceNum && priceNum > 0;
    } else if (filterParam === 'trending') {
      matchesCurated = Boolean(
        prod.isFeatured || (prod.rating || 0) >= 4.2 || (prod.reviewCount || 0) > 2,
      );
    } else if (filterParam === 'best_seller') {
      matchesCurated = (prod.rating || 0) >= 4.0 || prod.isFeatured || (prod.reviewCount || 0) > 0;
    }

    const matchesShop =
      selectedShop === 'all' || prod.shopId === selectedShop || prod.shop?.slug === selectedShop;

    const matchesCity = selectedCity === 'all' || prod.shop?.city === selectedCity;
    const matchesDeliveryState =
      !customerState || !prod.shop || canSellerDeliverToState(prod.shop, customerState).allowed;

    const price = Number(prod.price || 0);
    const matchesMinPrice = !minPrice || price >= Number(minPrice);
    const matchesMaxPrice = !maxPrice || price <= Number(maxPrice);

    return (
      matchesSearch &&
      matchesCategory &&
      matchesGender &&
      matchesCurated &&
      matchesShop &&
      matchesCity &&
      matchesDeliveryState &&
      matchesMinPrice &&
      matchesMaxPrice
    );
  });

  // Sort Products (personalize top matches when using default Recommended order)
  const baseSortedProducts =
    sortBy === 'featured'
      ? diversifyProductOrder(filteredProducts)
      : [...filteredProducts].sort((a, b) => {
          if (sortBy === 'price_asc') return Number(a.price) - Number(b.price);
          if (sortBy === 'price_desc') return Number(b.price) - Number(a.price);
          if (sortBy === 'popular') return (Number(b.rating) || 0) - (Number(a.rating) || 0);
          if (sortBy === 'discount') {
            const getDiscPct = (item: any) => {
              const p = Number(item.price || 0);
              const cp = Number(item.compareAtPrice || 0);
              return cp > p && cp > 0 ? (cp - p) / cp : 0;
            };
            return getDiscPct(b) - getDiscPct(a);
          }
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        });

  const sortedProducts =
    isMounted && sortBy === 'featured' && browseInterests
      ? rankProductsByInterests(baseSortedProducts, browseInterests).rerankedProducts
      : baseSortedProducts;

  // Filter Shops
  const filteredShops = shops.filter((s) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      s.name.toLowerCase().includes(q) ||
      (s.city && s.city.toLowerCase().includes(q)) ||
      (s.state && s.state.toLowerCase().includes(q));

    const matchesCity = selectedCity === 'all' || s.city === selectedCity;
    const matchesDeliveryState =
      !customerState || canSellerDeliverToState(s, customerState).allowed;
    return matchesSearch && matchesCity && matchesDeliveryState;
  });

  // Sort Shops: Followed shops appear first!
  const sortedShops = [...filteredShops].sort((a, b) => {
    const aFollowed =
      followedShopIds.includes(a.id) || (a.slug && followedShopIds.includes(a.slug));
    const bFollowed =
      followedShopIds.includes(b.id) || (b.slug && followedShopIds.includes(b.slug));
    if (aFollowed && !bFollowed) return -1;
    if (!aFollowed && bFollowed) return 1;
    return 0;
  });

  const availableCities = Array.from(new Set(shops.map((s) => s.city).filter(Boolean)));

  // Dynamic header metadata based on active filter
  const activeFilter = urlParams.filter || '';

  const getPageHeaderInfo = () => {
    if (activeFilter === 'new') {
      return {
        title: 'Fresh & New Arrivals',
        icon: Sparkles,
        subtitle: 'Discover latest seasonal drops & freshly added boutique designs across India',
        breadcrumbLabel: 'New Arrivals',
        badgeLabel: 'New Arrivals Active',
      };
    }
    if (activeFilter === 'offers' || activeFilter === 'sale' || activeFilter === 'discount') {
      return {
        title: 'Exclusive Offers & Deals',
        icon: Sparkles,
        subtitle: 'Handpicked boutique styles on special discount & limited-time clearance deals',
        breadcrumbLabel: 'Offers & Discounts',
        badgeLabel: 'Offers & Deals Active',
      };
    }
    if (activeFilter === 'trending') {
      return {
        title: 'Trending Right Now',
        icon: Sparkles,
        subtitle: 'Most popular and high-demand boutique styles shoppers are loving right now',
        breadcrumbLabel: 'Trending',
        badgeLabel: 'Trending Active',
      };
    }
    if (activeFilter === 'best_seller') {
      return {
        title: 'Best Sellers & Top-Rated',
        icon: Star,
        subtitle: 'Highest rated styles from verified boutique partners across India',
        breadcrumbLabel: 'Best Sellers',
        badgeLabel: 'Best Sellers Active',
      };
    }
    if (maxPrice && !minPrice) {
      return {
        title: `Pocket Friendly (Under ₹${Number(maxPrice).toLocaleString('en-IN')})`,
        icon: Sparkles,
        subtitle: `Curated fashion tailored under ₹${Number(maxPrice).toLocaleString('en-IN')}`,
        breadcrumbLabel: `Under ₹${maxPrice}`,
        badgeLabel: `Under ₹${maxPrice}`,
      };
    }
    if (minPrice && !maxPrice) {
      return {
        title: `Premium Boutique Luxury (Above ₹${Number(minPrice).toLocaleString('en-IN')})`,
        icon: Sparkles,
        subtitle: `Exclusive luxury ethnic & designer couture above ₹${Number(minPrice).toLocaleString('en-IN')}`,
        breadcrumbLabel: `Above ₹${minPrice}`,
        badgeLabel: `Above ₹${minPrice}`,
      };
    }
    if (minPrice && maxPrice) {
      return {
        title: `Budget Tier: ₹${minPrice} – ₹${maxPrice}`,
        icon: Sparkles,
        subtitle: `Curated boutique collections between ₹${minPrice} and ₹${maxPrice}`,
        breadcrumbLabel: `₹${minPrice}–₹${maxPrice}`,
        badgeLabel: `₹${minPrice}–₹${maxPrice}`,
      };
    }
    return {
      title: 'Boutique Marketplace',
      icon: null,
      subtitle:
        'Shop exclusive designer fashion directly from trusted boutique storefronts across India',
      breadcrumbLabel: 'Marketplace Shops',
      badgeLabel: null,
    };
  };

  const headerInfo = getPageHeaderInfo();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 font-sans">
      <Suspense fallback={null}>
        <CatalogUrlSync onSync={applyParamsState} />
      </Suspense>
      {/* 1. BREADCRUMBS & COMPACT HEADER */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-1.5 sm:py-2.5">
          <Breadcrumb
            items={[
              { label: 'Home', href: '/' },
              ...(activeFilter || maxPrice || minPrice
                ? [{ label: 'Shop', href: '/shop' }, { label: headerInfo.breadcrumbLabel }]
                : [{ label: 'Marketplace Shops' }]),
            ]}
          />
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-2.5 sm:pt-4 pb-4 space-y-2.5 sm:space-y-4">
        {/* Clean, compact page title row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-2xl font-black text-navy tracking-tight flex items-center gap-1.5 sm:gap-2">
              {headerInfo.icon && (
                <headerInfo.icon className="w-4 h-4 sm:w-5 sm:h-5 text-orange shrink-0" />
              )}
              <span>{headerInfo.title}</span>
            </h1>
            {headerInfo.badgeLabel && (
              <Link
                href="/shop"
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-orange/10 hover:bg-orange/20 text-orange border border-orange/20 rounded-full text-[10px] sm:text-[11px] font-bold transition-colors cursor-pointer"
                title="Clear filter and view all products"
              >
                <span>{headerInfo.badgeLabel}</span>
                <X className="w-3 h-3" />
              </Link>
            )}
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-navy border border-slate-200 rounded-full text-[10px] sm:text-[11px] font-bold transition-colors cursor-pointer"
                title="Clear search filter"
              >
                <span>&ldquo;{searchQuery.trim()}&rdquo;</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500 hidden sm:block">{headerInfo.subtitle}</p>
        </div>

        {/* 2. COMPACT SINGLE-LINE VIEW SWITCHER & FILTER BAR (No Duplicate Search Input) */}
        <div className="bg-white border border-slate-200 rounded-xl p-2 sm:p-2.5 shadow-2xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
          {/* Row 1 (single-line toggle): All Products | Partner Shops */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => handleSwitchView('products')}
                className={`px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-md text-[11px] sm:text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                  activeView === 'products'
                    ? 'bg-white text-navy shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShoppingBag className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>All Products</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchView('shops')}
                className={`px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-md text-[11px] sm:text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                  activeView === 'shops'
                    ? 'bg-white text-navy shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Store className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>Partner Shops</span>
              </button>
            </div>
          </div>

          {/* Row 2 (strictly single-line horizontal strip on mobile, inline on desktop) */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none flex-nowrap pt-1.5 border-t border-slate-100 lg:border-t-0 lg:pt-0">
            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter by category"
              className="bg-slate-50 border border-slate-200 rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs text-slate-800 font-bold focus:border-navy focus:outline-none cursor-pointer shrink-0 max-w-[130px] sm:max-w-none"
            >
              <option value="all">Category: All</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            {/* Price / Budget Filter */}
            {activeView === 'products' && (
              <select
                value={
                  maxPrice === '499' && !minPrice
                    ? 'under_499'
                    : maxPrice === '999' && !minPrice
                      ? 'under_999'
                      : maxPrice === '1499' && !minPrice
                        ? 'under_1499'
                        : minPrice === '1500' && !maxPrice
                          ? 'above_1500'
                          : 'all'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'under_499') {
                    setMinPrice('');
                    setMaxPrice('499');
                  } else if (val === 'under_999') {
                    setMinPrice('');
                    setMaxPrice('999');
                  } else if (val === 'under_1499') {
                    setMinPrice('');
                    setMaxPrice('1499');
                  } else if (val === 'above_1500') {
                    setMinPrice('1500');
                    setMaxPrice('');
                  } else {
                    setMinPrice('');
                    setMaxPrice('');
                  }
                }}
                aria-label="Filter by budget"
                className="bg-slate-50 border border-slate-200 rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs text-slate-800 font-bold focus:border-navy focus:outline-none cursor-pointer shrink-0"
              >
                <option value="all">Budget: All</option>
                <option value="under_499">Under ₹499</option>
                <option value="under_999">Under ₹999</option>
                <option value="under_1499">Under ₹1,499</option>
                <option value="above_1500">Above ₹1,500</option>
              </select>
            )}

            {/* Customer Delivery State Filter */}
            <select
              value={customerState || 'all'}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'all') clearLocation();
                else setLocation({ state: val });
              }}
              aria-label="Delivering to state"
              className={`border rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold focus:border-navy focus:outline-none cursor-pointer shrink-0 max-w-[135px] sm:max-w-none ${
                customerState
                  ? 'bg-orange/10 border-orange/40 text-navy'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
              title="Filter products deliverable to your state"
            >
              <option value="all">State: All India</option>
              {DELIVERY_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            {/* City Filter */}
            {availableCities.length > 0 && (
              <select
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                aria-label="Filter by city"
                className="bg-slate-50 border border-slate-200 rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs text-slate-800 font-bold focus:border-navy focus:outline-none cursor-pointer shrink-0 max-w-[115px] sm:max-w-none"
              >
                <option value="all">City: All</option>
                {availableCities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            )}

            {/* Sort Filter (Products View Only) */}
            {activeView === 'products' && (
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort products"
                className="bg-slate-50 border border-slate-200 rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs text-slate-800 font-bold focus:border-navy focus:outline-none cursor-pointer shrink-0"
              >
                <option value="featured">Sort: Recommended</option>
                <option value="newest">Sort: Newest</option>
                <option value="discount">Sort: Top Discount</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="popular">Top Rated</option>
              </select>
            )}
          </div>
        </div>

        {/* 3. CATALOG CONTENT: PRODUCTS VIEW */}
        {activeView === 'products' && (
          <div className="space-y-6">
            {isLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                  <div
                    key={i}
                    className="h-80 bg-slate-200 rounded-3xl animate-pulse border border-slate-300/60"
                  />
                ))}
              </div>
            ) : sortedProducts.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                {sortedProducts.map((product) => {
                  const priceNum = Number(product.price || 0);
                  const comparePriceNum = Number(product.compareAtPrice || 0);
                  const hasDiscount = comparePriceNum > priceNum && priceNum > 0;
                  const discountPct = hasDiscount
                    ? Math.round(((comparePriceNum - priceNum) / comparePriceNum) * 100)
                    : 0;
                  const isRecent = product.createdAt
                    ? Date.now() - new Date(product.createdAt).getTime() <= 60 * 24 * 60 * 60 * 1000
                    : false;
                  const isNew = Boolean(product.isNewArrival || isRecent);

                  const productHref = (product as any).showcaseHref || `/product/${product.slug}`;

                  return (
                    <div
                      key={(product as any).showcaseKey || product.id}
                      className="group bg-white border border-slate-200 rounded-3xl overflow-hidden hover:border-navy hover:shadow-xl transition-all flex flex-col justify-between"
                    >
                      <Link
                        href={productHref}
                        className="aspect-[3/4] bg-white border-b border-slate-100 relative overflow-hidden select-none block"
                      >
                        {product.images?.[0]?.imageUrl ? (
                          <Image
                            src={product.images[0].imageUrl}
                            alt={product.name}
                            fill
                            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                            className="object-contain object-center p-2 group-hover:scale-105 transition-transform duration-500"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <Package className="w-12 h-12" />
                          </div>
                        )}

                        {product.category?.name && (
                          <div className="absolute top-3 left-3 px-2.5 py-1 bg-white/95 backdrop-blur-md rounded-full text-[10px] font-extrabold text-navy shadow-xs border border-slate-100">
                            {product.category.name}
                          </div>
                        )}

                        {/* Top-Right Badge: Discount % or Fresh NEW */}
                        {discountPct > 0 ? (
                          <div className="absolute top-3 right-3 px-2 py-0.5 bg-gradient-to-r from-red-600 to-orange text-white rounded-full text-[10px] font-black shadow-sm">
                            {discountPct}% OFF
                          </div>
                        ) : isNew ? (
                          <div className="absolute top-3 right-3 px-2 py-0.5 bg-navy text-white rounded-full text-[10px] font-extrabold shadow-sm flex items-center gap-1">
                            <Sparkles className="w-2.5 h-2.5 text-orange" />
                            NEW
                          </div>
                        ) : null}
                      </Link>

                      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between space-y-2">
                        <div>
                          <Link href={productHref}>
                            <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm line-clamp-1 group-hover:text-navy transition-colors">
                              {product.name}
                            </h3>
                          </Link>
                          {product.shop?.name && (
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {product.shop.name}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                          <div className="min-w-0 flex items-baseline gap-1 flex-wrap">
                            <span className="text-sm sm:text-base font-black text-navy font-mono">
                              ₹{priceNum.toLocaleString('en-IN')}
                            </span>
                            {hasDiscount && (
                              <span className="text-[10px] sm:text-[11px] text-slate-400 line-through font-mono">
                                ₹{comparePriceNum.toLocaleString('en-IN')}
                              </span>
                            )}
                          </div>
                          <div className="shrink-0">
                            <AddToCartButton product={product as any} compact />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center space-y-4">
                <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto" />
                <h3 className="text-base font-bold text-slate-800">
                  No products found matching your filters
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Try clearing your search filters or browse our complete boutique collection.
                </p>
                {activeFilter && (
                  <div>
                    <Link
                      href="/shop"
                      className="inline-flex items-center gap-2 mt-2 px-4 py-2 bg-navy text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors shadow-sm"
                    >
                      <span>Explore All Products</span>
                      <span>→</span>
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 4. CATALOG CONTENT: SHOPS VIEW */}
        {activeView === 'shops' && (
          <div className="space-y-6">
            {isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div
                    key={i}
                    className="h-64 bg-slate-200 rounded-3xl animate-pulse border border-slate-300/60"
                  />
                ))}
              </div>
            ) : sortedShops.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {sortedShops.map((shop, index) => {
                  const isFollowed =
                    followedShopIds.includes(shop.id) ||
                    (shop.slug && followedShopIds.includes(shop.slug));

                  const isNavya =
                    shop.slug === 'navya-collection' ||
                    shop.name?.toLowerCase().trim() === 'navya collection';
                  const shopLogo = isNavya
                    ? '/images/navya-logo.png'
                    : shop.logo === '/images/navya-logo.png'
                      ? null
                      : shop.logo;

                  return (
                    <Link
                      key={shop.id}
                      href={`/shop/${shop.slug}`}
                      className="group bg-white border border-slate-200 rounded-3xl overflow-hidden hover:border-orange hover:shadow-xl transition-all flex flex-col justify-between"
                    >
                      {/* Cover Banner - Permanently Style That Speaks */}
                      <div className="h-32 bg-slate-100 relative overflow-hidden">
                        <Image
                          src="/images/default-shop-banner.png"
                          alt="Style That Speaks - JiivaaKart"
                          fill
                          priority={index < 1}
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-white via-transparent to-transparent" />
                      </div>

                      {/* Profile Overlay & Info */}
                      <div className="p-6 -mt-10 relative z-10 space-y-4">
                        <div className="flex items-end justify-between gap-2 flex-wrap">
                          <ShopAvatar
                            logo={shop.logo}
                            shopName={shop.name}
                            isNavya={isNavya}
                            size={64}
                            className="w-16 h-16 rounded-2xl shadow-lg border-2 border-slate-200/90"
                          />

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isFollowed && (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1 shadow-2xs">
                                <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                                FOLLOWING
                              </span>
                            )}
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3 text-emerald-600" />
                              VERIFIED SHOP
                            </span>
                          </div>
                        </div>

                        <div>
                          <h3 className="font-extrabold text-navy text-base group-hover:text-orange transition-colors line-clamp-1">
                            {shop.name}
                          </h3>
                        </div>

                        <div className="flex items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-100">
                          {shop.rating &&
                          shop.rating > 0 &&
                          shop.reviewCount &&
                          shop.reviewCount > 0 ? (
                            <span className="flex items-center gap-1 font-semibold text-amber-600">
                              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                              {Number(shop.rating).toFixed(1)} ({shop.reviewCount})
                            </span>
                          ) : (
                            <span className="text-slate-400 font-medium">New Store</span>
                          )}

                          {shop.city || shop.state ? (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" />
                              {[shop.city, shop.state].filter(Boolean).join(', ')}
                            </span>
                          ) : null}

                          <span className="flex items-center gap-1 font-bold text-orange group-hover:translate-x-0.5 transition-transform">
                            <ShoppingBag className="w-3.5 h-3.5 text-orange" />
                            Visit Store →
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center space-y-4">
                <Store className="w-12 h-12 text-slate-300 mx-auto" />
                <h3 className="text-base font-bold text-slate-800">
                  No shops found matching your search
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Try searching for another store or city.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
