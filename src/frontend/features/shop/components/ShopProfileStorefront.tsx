'use client';

import {
  Award,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  Heart,
  Home,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Tag,
  Truck,
  UserMinus,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';

import { ShopAvatar } from '@/frontend/components/ui/default-profile-avatar';
import { AddToCartButton } from '@/frontend/features/products/components/AddToCartButton';
import { useShopFollow } from '@/frontend/features/shop/hooks/useShopFollow';

export function ShopProfileStorefront({
  shop,
  products: initialProducts,
  categories,
  relatedProducts,
}: {
  shop: any;
  products: any[];
  categories: any[];
  relatedProducts: any[];
}) {
  const [products, setProducts] = useState<any[]>(initialProducts || []);
  const [activeTab, setActiveTab] = useState<'catalog' | 'policies' | 'contact'>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortOption, setSortOption] = useState<string>('newest');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(false);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState<boolean>(false);

  const {
    isFollowing,
    followerCount,
    isLoading: isFollowLoading,
    toggleFollow,
  } = useShopFollow(shop);

  // Filter Catalog Fetcher (Strict Shop Isolation)
  const filterCatalog = async (q: string, cat: string, sort: string) => {
    setIsLoadingCatalog(true);
    try {
      const url = new URL(`/api/v1/shop/${shop.slug}`, window.location.origin);
      if (q) url.searchParams.set('q', q);
      if (cat && cat !== 'all') url.searchParams.set('category', cat);
      if (sort) url.searchParams.set('sort', sort);

      const res = await fetch(url.toString());
      const json = await res.json();
      if (json.success && json.data) {
        setProducts(json.data.products || []);
      }
    } catch (err) {
      console.error('Failed to filter shop catalog:', err);
    } finally {
      setIsLoadingCatalog(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    filterCatalog(searchQuery, selectedCategory, sortOption);
  };

  const handleCategoryChange = (catSlug: string) => {
    setSelectedCategory(catSlug);
    filterCatalog(searchQuery, catSlug, sortOption);
  };

  const handleSortChange = (newSort: string) => {
    setSortOption(newSort);
    filterCatalog(searchQuery, selectedCategory, newSort);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 font-sans">
      {/* 1. BREADCRUMBS NAVIGATION */}
      <div className="bg-white border-b border-slate-200 py-3 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto flex items-center gap-2 text-xs text-slate-500">
          <Link href="/" className="hover:text-navy flex items-center gap-1 transition-colors">
            <Home className="w-3.5 h-3.5" /> Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <Link href="/shop" className="hover:text-navy transition-colors">
            Marketplace Shops
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-orange font-bold truncate">{shop.name}</span>
        </div>
      </div>

      {/* 2. STORE COVER BANNER - Permanent "Style That Speaks" Banner */}
      <div className="relative w-full h-48 sm:h-64 lg:h-80 bg-slate-100 border-b border-slate-200 overflow-hidden select-none">
        <Image
          src="/images/default-shop-banner.png"
          alt="Style That Speaks - JiivaaKart"
          fill
          priority
          sizes="100vw"
          className="w-full h-full object-cover select-none overflow-hidden"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-900/40 via-transparent to-transparent" />
      </div>

      {/* 3. STORE PROFILE HEADER OVERLAY */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-16 sm:-mt-20 relative z-10 space-y-8">
        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-md backdrop-blur-xl space-y-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <ShopAvatar
                logo={shop.logo}
                shopName={shop.name}
                isNavya={
                  shop.slug === 'navya-collection' ||
                  shop.name?.toLowerCase().trim() === 'navya collection'
                }
                size={96}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl shadow-md border-2 border-slate-200/90"
                priority
              />

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-navy tracking-tight">
                    {shop.name}
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1 shadow-xs">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    {shop.verificationBadge || 'VERIFIED MERCHANT'}
                  </span>
                  {shop.isFoundingSeller && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-50 text-amber-900 border border-amber-300 flex items-center gap-1 shadow-xs">
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      Founding Seller {shop.foundingSlotNumber ? `#${shop.foundingSlotNumber}` : ''}
                    </span>
                  )}
                  {shop.hasGst === false && shop.state && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-950 border border-amber-300 flex items-center gap-1 shadow-xs">
                      <MapPin className="w-3.5 h-3.5 text-amber-700" />
                      Delivers in {shop.state} Only
                    </span>
                  )}
                </div>

                {(() => {
                  const shopDesc =
                    shop.description || `${shop.name} boutique partner on JiivaaKart marketplace.`;
                  const isLong = shopDesc.length > 110;

                  return (
                    <div className="mt-1 max-w-2xl">
                      <p
                        className={`text-xs sm:text-sm text-slate-600 leading-relaxed transition-all ${
                          !isDescriptionExpanded ? 'line-clamp-2' : ''
                        }`}
                      >
                        {shopDesc}
                      </p>
                      {isLong && (
                        <button
                          type="button"
                          onClick={() => setIsDescriptionExpanded((prev) => !prev)}
                          className="mt-1 text-xs text-orange hover:text-orange/80 font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          {isDescriptionExpanded ? (
                            <>
                              <span>Show less</span>
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              <span>Read more</span>
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })()}

                <div className="flex items-center gap-4 mt-3 text-xs text-slate-600 flex-wrap">
                  {shop.rating && shop.rating > 0 && shop.reviewCount && shop.reviewCount > 0 ? (
                    <span className="flex items-center gap-1 font-extrabold text-orange">
                      <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                      {Number(shop.rating).toFixed(1)} ({shop.reviewCount}{' '}
                      {shop.reviewCount === 1 ? 'Review' : 'Reviews'})
                    </span>
                  ) : (
                    <span className="text-slate-400 font-medium">No reviews yet</span>
                  )}
                  {(shop.city || shop.state) && (
                    <span className="flex items-center gap-1 text-slate-500 font-medium">
                      <MapPin className="w-3.5 h-3.5 text-orange" />
                      {[shop.city, shop.state].filter(Boolean).join(', ')}
                    </span>
                  )}
                  <span className="flex items-center gap-1 text-slate-500 font-mono font-bold">
                    <ShoppingBag className="w-3.5 h-3.5 text-orange" />
                    {products.length} Products Available
                  </span>
                  <span className="flex items-center gap-1 text-slate-600 font-bold">
                    <Users className="w-3.5 h-3.5 text-orange" />
                    <span>
                      {followerCount.toLocaleString('en-IN')}{' '}
                      {followerCount === 1 ? 'Follower' : 'Followers'}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* Header Action Buttons: Follow Boutique + Buyer Protection */}
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => toggleFollow()}
                disabled={isFollowLoading}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-black text-xs shadow-xs transition-all cursor-pointer active:scale-95 ${
                  isFollowing
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 group'
                    : 'bg-orange hover:bg-orange-600 text-white shadow-orange/20'
                }`}
                title={isFollowing ? 'Click to unfollow' : 'Follow to see this boutique first'}
              >
                {isFollowing ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 group-hover:hidden" />
                    <UserMinus className="w-3.5 h-3.5 text-rose-600 hidden group-hover:inline" />
                    <span className="group-hover:hidden">Following</span>
                    <span className="hidden group-hover:inline">Unfollow</span>
                  </>
                ) : (
                  <>
                    <Heart className="w-3.5 h-3.5 fill-current" />
                    <span>Follow Boutique</span>
                  </>
                )}
              </button>

              <span className="px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1.5 shadow-2xs">
                <ShieldCheck className="w-4 h-4 text-emerald-600" /> 100% Protected Boutique
              </span>
            </div>
          </div>

          {/* Tab Controls */}
          <div className="flex border-b border-slate-200 pt-2 gap-4 text-xs font-extrabold max-w-full overflow-x-auto scrollbar-none">
            <button
              onClick={() => setActiveTab('catalog')}
              className={`pb-3 border-b-2 transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                activeTab === 'catalog'
                  ? 'border-orange text-orange font-black'
                  : 'border-transparent text-slate-500 hover:text-navy'
              }`}
            >
              <ShoppingBag className="w-4 h-4" /> Shop Catalog ({products.length})
            </button>
            <button
              onClick={() => setActiveTab('policies')}
              className={`pb-3 border-b-2 transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                activeTab === 'policies'
                  ? 'border-orange text-orange font-black'
                  : 'border-transparent text-slate-500 hover:text-navy'
              }`}
            >
              <Truck className="w-4 h-4" /> Shipping & Return Policies
            </button>
            <button
              onClick={() => setActiveTab('contact')}
              className={`pb-3 border-b-2 transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                activeTab === 'contact'
                  ? 'border-orange text-orange font-black'
                  : 'border-transparent text-slate-500 hover:text-navy'
              }`}
            >
              <Building2 className="w-4 h-4" /> Contact & Warehouse Info
            </button>
          </div>
        </div>

        {/* 4. TAB CONTENT: CATALOG */}
        {activeTab === 'catalog' && (
          <div className="space-y-6">
            {/* Filter Bar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 shadow-sm">
              {/* Search Form */}
              <form onSubmit={handleSearchSubmit} className="flex gap-2 flex-1 max-w-md">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    placeholder={`Search products in ${shop.name}...`}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-navy focus:outline-none font-medium"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-navy hover:bg-navy/90 text-white font-extrabold text-xs rounded-xl transition-all shadow-xs cursor-pointer"
                >
                  Search
                </button>
              </form>

              {/* Category Pills & Sort */}
              <div className="flex items-center gap-3 overflow-x-auto">
                <select
                  value={sortOption}
                  onChange={(e) => handleSortChange(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:border-navy focus:outline-none font-extrabold cursor-pointer"
                >
                  <option value="newest">Sort: Newest Arrivals</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="popular">Most Popular</option>
                </select>
              </div>
            </div>

            {/* Category Filter Chips */}
            {categories.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => handleCategoryChange('all')}
                  className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition-all border cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-navy text-white border-navy shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-orange/5 hover:text-orange'
                  }`}
                >
                  All Products
                </button>
                {categories.map((cat: any) => (
                  <button
                    key={cat.id}
                    onClick={() => handleCategoryChange(cat.slug)}
                    className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition-all border cursor-pointer ${
                      selectedCategory === cat.slug
                        ? 'bg-navy text-white border-navy shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-orange/5 hover:text-orange'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}

            {/* Products Grid */}
            {isLoadingCatalog ? (
              <div className="p-12 text-center text-slate-600 flex items-center justify-center gap-2 font-semibold text-xs">
                <div className="w-5 h-5 border-2 border-orange border-t-transparent rounded-full animate-spin" />
                Filtering shop products...
              </div>
            ) : products.length === 0 ? (
              <div className="p-12 text-center text-slate-500 border border-dashed border-slate-200 bg-white rounded-3xl space-y-2">
                <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="font-bold text-sm text-slate-700">
                  No products found matching your search filter.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                {products.map((product: any) => (
                  <div
                    key={product.id}
                    className="group bg-white border border-slate-200 rounded-3xl overflow-hidden hover:border-navy hover:shadow-xl transition-all flex flex-col justify-between"
                  >
                    <Link
                      href={`/product/${product.slug}`}
                      className="aspect-[3/4] bg-white border-b border-slate-100 relative overflow-hidden select-none block"
                    >
                      {product.images?.[0]?.imageUrl ? (
                        <Image
                          src={product.images[0].imageUrl}
                          alt={product.name}
                          fill
                          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                          className="object-contain object-center p-2 group-hover:scale-105 transition-transform duration-500 select-none overflow-hidden"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <Tag className="w-12 h-12" />
                        </div>
                      )}
                      <div className="absolute top-3 left-3 px-2.5 py-1 bg-white/95 backdrop-blur-md rounded-full text-[10px] font-extrabold text-navy shadow-xs border border-slate-100">
                        {product.category?.name || 'Couture'}
                      </div>
                    </Link>

                    <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between space-y-2">
                      <div>
                        <Link href={`/product/${product.slug}`}>
                          <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm line-clamp-1 group-hover:text-navy transition-colors">
                            {product.name}
                          </h3>
                        </Link>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">{shop.name}</p>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                        <span className="text-sm sm:text-base font-black text-navy font-mono">
                          ₹{Number(product.price || 0).toLocaleString('en-IN')}
                        </span>
                        <div className="shrink-0">
                          <AddToCartButton product={{ ...product, shop } as any} compact />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 5. TAB CONTENT: POLICIES */}
        {activeTab === 'policies' && (
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6 shadow-sm">
            <h2 className="text-base font-extrabold text-navy uppercase tracking-wider flex items-center gap-2">
              <Truck className="w-5 h-5 text-orange" />
              Boutique Shipping & Return Guarantee
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
              <div className="p-6 bg-slate-50/80 rounded-2xl border border-slate-200 space-y-3">
                <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                  <Truck className="w-4 h-4 text-orange" /> Express Shipping Policy
                </h3>
                <p className="text-slate-600 leading-relaxed font-medium">
                  {shop.shippingPolicy ||
                    'Standard Express Pan-India Delivery via Shiprocket within 3-5 business days.'}
                </p>
              </div>

              <div className="p-6 bg-slate-50/80 rounded-2xl border border-slate-200 space-y-3">
                <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-orange" /> 3-Day Return &amp; 7-Day Replacement
                  Policy
                </h3>
                <p className="text-slate-600 leading-relaxed font-medium">
                  {shop.returnPolicy ||
                    '3-day easy returns and 7-day size replacements for unworn items with original boutique tags intact.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 6. TAB CONTENT: CONTACT & WAREHOUSE */}
        {activeTab === 'contact' && (
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6 shadow-sm">
            <h2 className="text-base font-extrabold text-navy uppercase tracking-wider flex items-center gap-2">
              <Building2 className="w-5 h-5 text-orange" />
              Primary Warehouse Location & Contact Details
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
              <div className="p-6 bg-slate-50/80 rounded-2xl border border-slate-200 space-y-3">
                <h3 className="font-extrabold text-slate-900 text-sm">Pickup Warehouse Address</h3>
                <p className="text-slate-700 font-semibold">
                  {shop.fullAddress || [shop.city, shop.state, 'India'].filter(Boolean).join(', ')}
                </p>
                <div className="flex gap-4 text-slate-500 pt-2 border-t border-slate-200">
                  <span>
                    City: <strong className="text-slate-900">{shop.city || 'N/A'}</strong>
                  </span>
                  <span>
                    State: <strong className="text-slate-900">{shop.state || 'N/A'}</strong>
                  </span>
                  <span>
                    Pincode:{' '}
                    <strong className="text-navy font-mono font-bold">
                      {shop.pincode || 'N/A'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="p-6 bg-slate-50/80 rounded-2xl border border-slate-200 space-y-3">
                <h3 className="font-extrabold text-slate-900 text-sm">
                  Customer Protection &amp; Care
                </h3>
                <p className="text-slate-600 leading-relaxed font-medium">
                  All orders, payments, shipments, and return requests are safely managed by
                  JiivaaKart customer care for 100% buyer protection.
                </p>
                <div className="pt-2 text-slate-700 font-bold flex items-center gap-2">
                  <span>Platform Support:</span>
                  <a
                    href="mailto:support@jiivaakart.com"
                    className="text-navy hover:text-orange transition-colors"
                  >
                    support@jiivaakart.com
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 7. RELATED MARKETPLACE RECOMMENDATIONS */}
        {relatedProducts.length > 0 && (
          <section className="space-y-6 pt-6 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-navy tracking-tight flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-orange" />
                Explore Recommended Items From Other Boutiques
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {relatedProducts.map((rel: any) => (
                <div
                  key={rel.id}
                  className="group bg-white border border-slate-200 rounded-3xl overflow-hidden hover:border-navy hover:shadow-xl transition-all flex flex-col justify-between"
                >
                  <Link
                    href={`/product/${rel.slug}`}
                    className="aspect-[3/4] bg-white border-b border-slate-100 relative overflow-hidden block"
                  >
                    {rel.images?.[0]?.imageUrl ? (
                      <Image
                        src={rel.images[0].imageUrl}
                        alt={rel.name}
                        fill
                        sizes="(max-width: 640px) 50vw, 25vw"
                        className="object-contain object-center p-2 group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Tag className="w-12 h-12" />
                      </div>
                    )}
                    <div className="absolute top-3 left-3 px-2.5 py-1 bg-white/95 backdrop-blur-md rounded-full text-[10px] font-extrabold text-navy shadow-xs border border-slate-100">
                      {rel.shop?.name || 'Boutique'}
                    </div>
                  </Link>

                  <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between space-y-2">
                    <div>
                      <Link href={`/product/${rel.slug}`}>
                        <h3 className="font-extrabold text-slate-900 text-xs sm:text-sm line-clamp-1 group-hover:text-navy transition-colors">
                          {rel.name}
                        </h3>
                      </Link>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {rel.category?.name || 'Couture'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                      <span className="text-sm sm:text-base font-black text-navy font-mono">
                        ₹{Number(rel.price || 0).toLocaleString('en-IN')}
                      </span>
                      <div className="shrink-0">
                        <AddToCartButton product={rel as any} compact />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
