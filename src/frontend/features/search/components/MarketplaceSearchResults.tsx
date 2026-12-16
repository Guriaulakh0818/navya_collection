'use client';

import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Home,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tag,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

const DEFAULT_MAX_PRICE = 50000;

export function MarketplaceSearchResults({
  initialQuery = '',
  initialCategory = 'all',
}: {
  initialQuery?: string;
  initialCategory?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams?.get('q') ?? initialQuery;
  const urlCategory = searchParams?.get('category') || initialCategory || 'all';

  const [inputQuery, setInputQuery] = useState(urlQuery);
  const [activeQuery, setActiveQuery] = useState(urlQuery);
  const [activeType, setActiveType] = useState<'all' | 'products' | 'shops'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>(urlCategory);
  const [minPrice, setMinPrice] = useState<number>(0);
  const [maxPrice, setMaxPrice] = useState<number>(DEFAULT_MAX_PRICE);
  const [draftMinPrice, setDraftMinPrice] = useState<string>('');
  const [draftMaxPrice, setDraftMaxPrice] = useState<string>('');
  const [minRating, setMinRating] = useState<number>(0);
  const [sortOption, setSortOption] = useState<string>('relevance');
  const [page, setPage] = useState<number>(1);
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(false);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [products, setProducts] = useState<any[]>([]);
  const [shops, setShops] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 24, total: 0, pages: 1 });

  // Sync component state when URL search params change (e.g. searching from top HeaderSearch)
  useEffect(() => {
    setInputQuery(urlQuery);
    setActiveQuery(urlQuery);
    setSelectedCategory(urlCategory);
    setPage(1);
  }, [urlQuery, urlCategory]);

  const executeSearch = useCallback(async () => {
    setIsLoading(true);
    try {
      const url = new URL('/api/v1/search', window.location.origin);
      if (activeQuery.trim()) url.searchParams.set('q', activeQuery.trim());
      url.searchParams.set('type', activeType);
      if (selectedCategory && selectedCategory !== 'all') {
        url.searchParams.set('category', selectedCategory);
      }
      if (minPrice > 0) url.searchParams.set('minPrice', String(minPrice));
      if (maxPrice < DEFAULT_MAX_PRICE) url.searchParams.set('maxPrice', String(maxPrice));
      if (minRating > 0) url.searchParams.set('minRating', String(minRating));
      if (sortOption) url.searchParams.set('sort', sortOption);
      url.searchParams.set('page', String(page));
      url.searchParams.set('limit', '24');

      const res = await fetch(url.toString());
      const json = await res.json();

      if (json.success && json.data) {
        setProducts(json.data.products || []);
        setShops(json.data.shops || []);
        if (json.data.pagination) setPagination(json.data.pagination);
      }
    } catch (err) {
      console.error('Unified search fetch error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeQuery, activeType, selectedCategory, minPrice, maxPrice, minRating, sortOption, page]);

  useEffect(() => {
    executeSearch();
  }, [executeSearch]);

  const syncSearchUrl = (nextQ: string, nextCat: string) => {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set('q', nextQ.trim());
    if (nextCat && nextCat !== 'all') params.set('category', nextCat);
    const qs = params.toString();
    router.replace(qs ? `/search?${qs}` : '/search', { scroll: false });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputQuery.trim();
    setActiveQuery(cleaned);
    setPage(1);
    syncSearchUrl(cleaned, selectedCategory);
  };

  const handleApplyPriceFilter = () => {
    const parsedMin = Math.max(0, parseFloat(draftMinPrice) || 0);
    const parsedMax = parseFloat(draftMaxPrice);
    const resolvedMax = Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : DEFAULT_MAX_PRICE;
    setMinPrice(parsedMin);
    setMaxPrice(resolvedMax);
    setPage(1);
    setIsFilterOpen(false);
  };

  const handleResetFilters = () => {
    setSelectedCategory('all');
    setMinPrice(0);
    setMaxPrice(DEFAULT_MAX_PRICE);
    setDraftMinPrice('');
    setDraftMaxPrice('');
    setMinRating(0);
    setSortOption('relevance');
    setPage(1);
    syncSearchUrl(activeQuery, 'all');
  };

  const activeFilterCount =
    (minPrice > 0 || maxPrice < DEFAULT_MAX_PRICE ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    (sortOption !== 'relevance' ? 1 : 0) +
    (selectedCategory && selectedCategory !== 'all' ? 1 : 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 font-sans">
      {/* 1. BREADCRUMBS */}
      <div className="bg-white border-b border-slate-200 py-2.5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center gap-2 text-xs text-slate-500">
          <Link href="/" className="hover:text-navy flex items-center gap-1 transition-colors">
            <Home className="w-3.5 h-3.5" /> Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-orange font-extrabold">Search</span>
          {activeQuery.trim() && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-navy font-bold truncate">&quot;{activeQuery.trim()}&quot;</span>
            </>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
        {/* 2. COMPACT SEARCH BAR + SIDE FILTER ICON */}
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-xs space-y-3">
          <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search shirts, kurtis, shoes, boutiques..."
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-8 py-2.5 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:border-navy focus:outline-none font-medium"
              />
              {inputQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setInputQuery('');
                    setActiveQuery('');
                    setPage(1);
                    syncSearchUrl('', selectedCategory);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Compact Filter Toggle Icon Button right beside search bar */}
            <button
              type="button"
              onClick={() => setIsFilterOpen((prev) => !prev)}
              aria-expanded={isFilterOpen}
              aria-label="Toggle filters"
              title="Filters & Sort"
              className={`relative h-[38px] sm:h-[42px] px-3 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-bold transition-all cursor-pointer shrink-0 ${
                isFilterOpen || activeFilterCount > 0
                  ? 'bg-orange/10 border-orange text-orange'
                  : 'bg-slate-50 border-slate-200 text-navy hover:bg-slate-100'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden sm:inline">Filters</span>
              {activeFilterCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-orange text-white text-[10px] font-black flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <button
              type="submit"
              className="h-[38px] sm:h-[42px] px-4 sm:px-5 bg-navy hover:bg-navy/90 text-white font-extrabold text-xs rounded-xl transition-all shadow-xs cursor-pointer active:scale-95 shrink-0"
            >
              Search
            </button>
          </form>

          {/* Collapsible Compact Filter Drawer (Opens only on Filter Icon click) */}
          {isFilterOpen && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs animate-in fade-in duration-150">
              {/* Price Range */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-2">
                <span className="font-extrabold text-slate-700 uppercase tracking-wider text-[10px] block">
                  Price Range (₹)
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    placeholder="Min"
                    value={draftMinPrice}
                    onChange={(e) => setDraftMinPrice(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 font-mono font-bold text-xs focus:border-navy focus:outline-none"
                  />
                  <span className="text-slate-400 font-bold">-</span>
                  <input
                    type="number"
                    placeholder="Max"
                    value={draftMaxPrice}
                    onChange={(e) => setDraftMaxPrice(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 font-mono font-bold text-xs focus:border-navy focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyPriceFilter}
                    className="px-3 py-1.5 bg-navy hover:bg-navy/90 text-white rounded-lg font-extrabold text-[11px] shrink-0 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>

              {/* Customer Rating */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-2">
                <span className="font-extrabold text-slate-700 uppercase tracking-wider text-[10px] block">
                  Customer Rating
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'All', value: 0 },
                    { label: '4★+', value: 4 },
                    { label: '3★+', value: 3 },
                  ].map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => {
                        setMinRating(r.value);
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                        minRating === r.value
                          ? 'bg-orange text-white border-orange shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>{r.label}</span>
                      {r.value > 0 && <Star className="w-3 h-3 fill-current" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sort + Reset */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-slate-700 uppercase tracking-wider text-[10px]">
                    Sort Order
                  </span>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="text-[11px] font-extrabold text-rose-600 hover:underline cursor-pointer"
                    >
                      Reset All
                    </button>
                  )}
                </div>
                <select
                  value={sortOption}
                  onChange={(e) => {
                    setSortOption(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 font-bold text-xs focus:border-navy focus:outline-none cursor-pointer"
                >
                  <option value="relevance">Relevance</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="rating">Rating: High to Low</option>
                  <option value="newest">Newest Arrivals</option>
                </select>
              </div>
            </div>
          )}

          {/* Active Filter Pills (if any applied) */}
          {activeFilterCount > 0 && !isFilterOpen && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(minPrice > 0 || maxPrice < DEFAULT_MAX_PRICE) && (
                <button
                  type="button"
                  onClick={() => {
                    setMinPrice(0);
                    setMaxPrice(DEFAULT_MAX_PRICE);
                    setDraftMinPrice('');
                    setDraftMaxPrice('');
                    setPage(1);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange/10 text-orange font-bold border border-orange/25 cursor-pointer"
                >
                  ₹{minPrice} – ₹{maxPrice === DEFAULT_MAX_PRICE ? 'Any' : maxPrice}
                  <X className="w-3 h-3" />
                </button>
              )}
              {minRating > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMinRating(0);
                    setPage(1);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange/10 text-orange font-bold border border-orange/25 cursor-pointer"
                >
                  {minRating}★ & Above
                  <X className="w-3 h-3" />
                </button>
              )}
              {sortOption !== 'relevance' && (
                <button
                  type="button"
                  onClick={() => {
                    setSortOption('relevance');
                    setPage(1);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-navy/10 text-navy font-bold border border-navy/20 cursor-pointer"
                >
                  Sort: {sortOption.replace('_', ' ')}
                  <X className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[11px] font-bold text-rose-600 hover:underline px-1.5 cursor-pointer"
              >
                Clear All
              </button>
            </div>
          )}

          {/* Entity Tabs */}
          <div className="flex border-b border-slate-200 gap-4 sm:gap-6 text-xs font-extrabold pt-1">
            <button
              type="button"
              onClick={() => {
                setActiveType('all');
                setPage(1);
              }}
              className={`pb-2.5 border-b-2 transition-all cursor-pointer ${
                activeType === 'all'
                  ? 'border-orange text-orange font-black'
                  : 'border-transparent text-slate-500 hover:text-navy'
              }`}
            >
              All Results
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveType('products');
                setPage(1);
              }}
              className={`pb-2.5 border-b-2 transition-all cursor-pointer ${
                activeType === 'products'
                  ? 'border-orange text-orange font-black'
                  : 'border-transparent text-slate-500 hover:text-navy'
              }`}
            >
              Products ({pagination.total})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveType('shops');
                setPage(1);
              }}
              className={`pb-2.5 border-b-2 transition-all cursor-pointer ${
                activeType === 'shops'
                  ? 'border-orange text-orange font-black'
                  : 'border-transparent text-slate-500 hover:text-navy'
              }`}
            >
              Shops & Stores ({shops.length})
            </button>
          </div>
        </div>

        {/* 3. FULL-WIDTH RESULTS GRID (Matched to /shop card sizing) */}
        <div className="space-y-6">
          {isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <div
                  key={i}
                  className="h-64 sm:h-80 bg-slate-200 rounded-2xl sm:rounded-3xl animate-pulse border border-slate-300/60"
                />
              ))}
            </div>
          ) : products.length === 0 && shops.length === 0 ? (
            <div className="p-10 sm:p-12 text-center text-slate-500 bg-white border border-slate-200 rounded-3xl space-y-2">
              <Search className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-extrabold text-slate-800 text-sm">
                No products or boutiques found matching &quot;{activeQuery || 'your filters'}&quot;.
              </p>
              <p className="text-xs text-slate-500">
                Try adjusting your keyword, price range, or filter selection.
              </p>
            </div>
          ) : (
            <>
              {/* PRODUCTS RESULTS FIRST */}
              {products.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-navy text-sm sm:text-base flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-orange shrink-0" /> Products (
                      {pagination.total})
                    </h3>
                    {activeQuery.trim() && (
                      <span className="text-[11px] font-semibold text-slate-500">
                        Results for &quot;{activeQuery.trim()}&quot;
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                    {products.map((p: any) => {
                      const priceNum = Number(p.price || 0);
                      const comparePriceNum = Number(p.compareAtPrice || 0);
                      const hasDiscount = comparePriceNum > priceNum && priceNum > 0;
                      const discountPct = hasDiscount
                        ? Math.round(((comparePriceNum - priceNum) / comparePriceNum) * 100)
                        : 0;
                      const isRecent = p.createdAt
                        ? Date.now() - new Date(p.createdAt).getTime() <= 60 * 24 * 60 * 60 * 1000
                        : false;
                      const isNew = Boolean(p.isNewArrival || isRecent);

                      return (
                        <Link
                          key={p.id}
                          href={`/product/${p.slug}`}
                          className="group bg-white border border-slate-200 rounded-2xl sm:rounded-3xl overflow-hidden hover:border-navy hover:shadow-xl transition-all flex flex-col justify-between"
                        >
                          <div className="aspect-[3/4] bg-white border-b border-slate-100 relative overflow-hidden select-none">
                            {p.images?.[0]?.imageUrl ? (
                              <Image
                                src={p.images[0].imageUrl}
                                alt={p.name}
                                fill
                                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                                className="object-contain object-center p-1.5 sm:p-2 group-hover:scale-105 transition-transform duration-500"
                                unoptimized
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-400">
                                <Tag className="w-10 h-10" />
                              </div>
                            )}

                            {p.category?.name && (
                              <div className="absolute top-2 left-2 sm:top-3 sm:left-3 px-2 py-0.5 bg-white/95 backdrop-blur-md rounded-full text-[9px] sm:text-[10px] font-extrabold text-navy shadow-xs border border-slate-100 max-w-[65%] truncate">
                                {p.category.name}
                              </div>
                            )}

                            {discountPct > 0 ? (
                              <div className="absolute top-2 right-2 sm:top-3 sm:right-3 px-1.5 sm:px-2 py-0.5 bg-gradient-to-r from-red-600 to-orange text-white rounded-full text-[9px] sm:text-[10px] font-black shadow-sm">
                                {discountPct}% OFF
                              </div>
                            ) : isNew ? (
                              <div className="absolute top-2 right-2 sm:top-3 sm:right-3 px-1.5 sm:px-2 py-0.5 bg-navy text-white rounded-full text-[9px] sm:text-[10px] font-extrabold shadow-sm flex items-center gap-0.5">
                                <Sparkles className="w-2.5 h-2.5 text-orange" />
                                NEW
                              </div>
                            ) : null}
                          </div>

                          <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between space-y-1.5 sm:space-y-2">
                            <div>
                              <h4 className="font-extrabold text-slate-900 text-xs sm:text-sm line-clamp-1 group-hover:text-navy transition-colors">
                                {p.name}
                              </h4>
                              {p.shop?.name && (
                                <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">
                                  {p.shop.name}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center justify-between pt-1.5 sm:pt-2 border-t border-slate-100 gap-1">
                              <div className="flex items-baseline gap-1 flex-wrap">
                                <span className="text-sm sm:text-base font-black text-navy font-mono">
                                  ₹{priceNum.toLocaleString('en-IN')}
                                </span>
                                {hasDiscount && (
                                  <span className="text-[10px] sm:text-[11px] text-slate-400 line-through font-mono">
                                    ₹{comparePriceNum.toLocaleString('en-IN')}
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] sm:text-xs text-orange font-extrabold group-hover:translate-x-0.5 transition-transform shrink-0">
                                View →
                              </span>
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* SHOPS RESULTS (Below products so matching items always come first) */}
              {shops.length > 0 && (
                <div className="space-y-3 pt-2">
                  <h3 className="font-extrabold text-navy text-sm sm:text-base flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-orange shrink-0" /> Boutique Stores (
                    {shops.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {shops.map((shop: any) => (
                      <Link
                        key={shop.id}
                        href={`/shop/${shop.slug}`}
                        className="p-3.5 bg-white border border-slate-200 rounded-2xl hover:border-navy hover:shadow-md transition-all flex items-center gap-3 group"
                      >
                        <div className="w-11 h-11 rounded-xl bg-orange/10 border border-orange/20 overflow-hidden shrink-0 flex items-center justify-center text-orange relative">
                          {shop.logo ? (
                            <Image
                              src={shop.logo}
                              alt={shop.name}
                              fill
                              className="object-cover"
                              unoptimized
                            />
                          ) : (
                            <Building2 className="w-5 h-5 text-orange" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-extrabold text-slate-900 text-xs sm:text-sm group-hover:text-navy transition-colors truncate">
                            {shop.name}
                          </h4>
                          <span className="text-[11px] text-slate-500 block font-medium truncate">
                            {shop.city || 'Hisar'}, {shop.state || 'HR'}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-navy group-hover:translate-x-1 transition-transform shrink-0" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* PAGINATION */}
              {pagination.pages > 1 && (
                <div className="p-3.5 sm:p-4 bg-white border border-slate-200 rounded-2xl flex items-center justify-between text-xs text-slate-600 shadow-xs">
                  <span>
                    Page <strong>{page}</strong> of <strong>{pagination.pages}</strong> (
                    {pagination.total} Results)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage(page - 1)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold border border-slate-200 rounded-xl disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= pagination.pages}
                      onClick={() => setPage(page + 1)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold border border-slate-200 rounded-xl disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
