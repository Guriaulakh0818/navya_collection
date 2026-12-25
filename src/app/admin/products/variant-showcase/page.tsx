'use client';

import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Package,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/providers';
import {
  generateBoostCardTitles,
  generateVariantCardTitle,
} from '@/shared/utils/showcase-title-generator';
import { useAdminAuthStore } from '@/stores';
import { formatPrice } from '@/utils/format-price';

interface ShowcaseVariant {
  id: string;
  name?: string | null;
  sku: string;
  size?: string | null;
  color?: string | null;
  price: number;
  stock: number;
  imageUrl?: string | null;
  showAsSeparateCard: boolean;
  showcaseTitle?: string | null;
}

interface ShowcaseProduct {
  id: string;
  name: string;
  slug: string;
  sku: string;
  price: number;
  stock: number;
  effectiveStock: number;
  variantShowcaseMode: 'NONE' | 'BY_COLOR' | 'CUSTOM';
  boostSplitCount: number;
  boostConfig?: {
    minStockThreshold?: number;
    slots?: Array<{ title?: string; imageUrl?: string; variantId?: string }>;
  } | null;
  distinctColorsCount: number;
  storefrontCardCount: number;
  shop?: { id: string; name: string } | null;
  category?: { id: string; name: string } | null;
  images: Array<{ id: string; imageUrl: string }>;
  variants: ShowcaseVariant[];
  previewCards: Array<{
    key: string;
    title: string;
    imageUrl?: string | null;
    badge?: string | null;
  }>;
}

export default function AdminVariantShowcasePage() {
  const [products, setProducts] = useState<ShowcaseProduct[]>([]);
  const [shops, setShops] = useState<Array<{ id: string; name: string }>>([]);
  const [stats, setStats] = useState({
    totalBackendProducts: 0,
    totalStorefrontCards: 0,
    highStockCount: 0,
    activeSplitsCount: 0,
  });
  const [activeTab, setActiveTab] = useState<'VARIANTS' | 'HIGH_STOCK' | 'ACTIVE_SPLITS'>(
    'VARIANTS',
  );
  const [minStock, setMinStock] = useState(30);
  const [shopId, setShopId] = useState('ALL');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isBulkRunning, setIsBulkRunning] = useState(false);
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);
  const [variantDrafts, setVariantDrafts] = useState<
    Record<string, { title: string; checked: boolean }>
  >({});
  const [boostSlotDrafts, setBoostSlotDrafts] = useState<
    Record<string, { minStockThreshold: number; slots: Array<{ title: string; imageUrl: string }> }>
  >({});

  const { toast } = useToast();
  const router = useRouter();

  const buildHeaders = () => {
    const token = useAdminAuthStore.getState().token;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  };

  const fetchCatalog = useCallback(async () => {
    setIsLoading(true);
    try {
      const url = new URL('/api/v1/admin/products/variant-showcase', window.location.origin);
      url.searchParams.set('tab', activeTab);
      url.searchParams.set('minStock', String(minStock));
      if (shopId !== 'ALL') url.searchParams.set('shopId', shopId);
      if (search) url.searchParams.set('q', search);

      const res = await fetch(url.toString(), {
        headers: buildHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (res.status === 401 || res.status === 403) {
        router.push(
          `/admin/login?redirectUrl=${encodeURIComponent('/admin/products/variant-showcase')}`,
        );
        return;
      }
      if (res.ok && json?.success && json?.data) {
        const list: ShowcaseProduct[] = json.data.products || [];
        setProducts(list);
        setShops(json.data.shops || []);
        setStats(json.data.stats || stats);

        const nextVarDrafts: Record<string, { title: string; checked: boolean }> = {};
        const nextBoostDrafts: Record<
          string,
          { minStockThreshold: number; slots: Array<{ title: string; imageUrl: string }> }
        > = {};

        for (const p of list) {
          for (const v of p.variants) {
            nextVarDrafts[v.id] = {
              checked: Boolean(v.showAsSeparateCard),
              title: v.showcaseTitle || '',
            };
          }
          const slots = Array.isArray(p.boostConfig?.slots) ? p.boostConfig!.slots! : [];
          nextBoostDrafts[p.id] = {
            minStockThreshold: Number(p.boostConfig?.minStockThreshold ?? 5),
            slots: [0, 1, 2].map((idx) => ({
              title: slots[idx]?.title || '',
              imageUrl:
                slots[idx]?.imageUrl ||
                p.images?.[idx % Math.max(1, p.images.length)]?.imageUrl ||
                '',
            })),
          };
        }
        setVariantDrafts(nextVarDrafts);
        setBoostSlotDrafts(nextBoostDrafts);
      } else {
        toast(json?.message || 'Failed to load showcase catalog.', 'error');
      }
    } catch {
      toast('Network error while loading variant showcase.', 'error');
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, minStock, shopId, search]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const handleSaveProductConfig = async (
    product: ShowcaseProduct,
    overrides?: {
      variantShowcaseMode?: 'NONE' | 'BY_COLOR' | 'CUSTOM';
      boostSplitCount?: number;
      boostConfig?: any;
      variants?: Array<{ id: string; showAsSeparateCard: boolean; showcaseTitle?: string }>;
    },
  ) => {
    setSavingId(product.id);
    try {
      const payload: any = {
        productId: product.id,
        ...overrides,
      };
      const res = await fetch('/api/v1/admin/products/variant-showcase', {
        method: 'PATCH',
        headers: buildHeaders(),
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        toast(json.message || 'Storefront visibility updated!', 'success');
        await fetchCatalog();
      } else {
        toast(json?.message || 'Failed to update product visibility.', 'error');
      }
    } catch {
      toast('Network error saving product display settings.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleBulkAction = async (
    action:
      | 'BULK_SPLIT_BY_COLOR'
      | 'BULK_BOOST_HIGH_STOCK'
      | 'BULK_SMART_EXPAND'
      | 'BULK_AUTO_TITLES'
      | 'RESET_ALL',
  ) => {
    setIsBulkRunning(true);
    try {
      const res = await fetch('/api/v1/admin/products/variant-showcase', {
        method: 'POST',
        headers: buildHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          action,
          shopId,
          minStock,
          boostCount: 3,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        toast(json.message || 'Bulk update applied!', 'success');
        await fetchCatalog();
      } else {
        toast(json?.message || 'Bulk update failed.', 'error');
      }
    } catch {
      toast('Network error running bulk action.', 'error');
    } finally {
      setIsBulkRunning(false);
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header Banner */}
      <div className="bg-navy text-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-extrabold text-orange uppercase tracking-widest block mb-1">
            Storefront Merchandising Engine
          </span>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <Layers className="w-7 h-7 text-orange" /> Variant &amp; High-Stock Card Split
          </h1>
          <p className="text-xs text-slate-300 font-medium mt-1 max-w-2xl">
            Existing variants aur 30+ stock products ko website storefront par alag-alag cards me
            dikhayein. Backend me product 1 hi rahega—orders se real shared stock automatically
            deduct hoga.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0 text-center">
          <div className="bg-white/10 backdrop-blur-md px-3.5 py-2.5 rounded-2xl border border-white/15">
            <span className="text-[10px] uppercase font-bold text-slate-300 block">
              Backend Products
            </span>
            <span className="text-xl font-extrabold text-white font-mono">
              {stats.totalBackendProducts}
            </span>
          </div>
          <div className="bg-orange/20 backdrop-blur-md px-3.5 py-2.5 rounded-2xl border border-orange/40">
            <span className="text-[10px] uppercase font-bold text-orange-200 block">
              Website Cards
            </span>
            <span className="text-xl font-extrabold text-white font-mono">
              {stats.totalStorefrontCards}
            </span>
          </div>
          <div className="bg-emerald-500/20 backdrop-blur-md px-3.5 py-2.5 rounded-2xl border border-emerald-400/30">
            <span className="text-[10px] uppercase font-bold text-emerald-200 block">
              Active Splits
            </span>
            <span className="text-xl font-extrabold text-white font-mono">
              {stats.activeSplitsCount}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs + Bulk Controls */}
      <Card className="p-5 bg-white border border-slate-200 rounded-3xl shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('VARIANTS')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'VARIANTS'
                  ? 'bg-navy text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-orange" />
              Split Existing Variants
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('HIGH_STOCK')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'HIGH_STOCK'
                  ? 'bg-navy text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
              High-Stock Boost ({minStock}+)
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
                {stats.highStockCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ACTIVE_SPLITS')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'ACTIVE_SPLITS'
                  ? 'bg-navy text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-sky-500" />
              Active Splits ({stats.activeSplitsCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={isBulkRunning}
              onClick={() => handleBulkAction('BULK_SMART_EXPAND')}
              className="rounded-xl bg-navy hover:bg-navy/90 text-white text-xs font-extrabold cursor-pointer shadow-xs"
              title="Enable Color Split, High-Stock Boost (30+), and Both combined with distinct titles"
            >
              <Sparkles className="w-3.5 h-3.5 mr-1 text-orange" />
              Smart Expand All (Color + Stock + Both)
            </Button>
            {activeTab === 'VARIANTS' && (
              <Button
                size="sm"
                disabled={isBulkRunning}
                onClick={() => handleBulkAction('BULK_SPLIT_BY_COLOR')}
                className="rounded-xl bg-orange hover:bg-orange/90 text-white text-xs font-extrabold cursor-pointer"
              >
                Split Multi-Color Only
              </Button>
            )}
            {activeTab === 'HIGH_STOCK' && (
              <Button
                size="sm"
                disabled={isBulkRunning}
                onClick={() => handleBulkAction('BULK_BOOST_HIGH_STOCK')}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Boost All {minStock}+ Stock (3x)
              </Button>
            )}
            {activeTab === 'ACTIVE_SPLITS' && (
              <Button
                size="sm"
                disabled={isBulkRunning}
                onClick={() => handleBulkAction('BULK_AUTO_TITLES')}
                className="rounded-xl bg-orange hover:bg-orange/90 text-white text-xs font-extrabold cursor-pointer"
              >
                Auto-Title All Splits
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={isBulkRunning}
              onClick={() => handleBulkAction('RESET_ALL')}
              className="rounded-xl text-xs font-bold text-slate-600 cursor-pointer"
            >
              Reset All
            </Button>
            <button
              type="button"
              onClick={fetchCatalog}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search product name or SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 rounded-xl text-xs bg-slate-50 border-slate-200 font-semibold"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeTab === 'HIGH_STOCK' && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">Min Stock:</span>
                <select
                  value={minStock}
                  onChange={(e) => setMinStock(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-navy focus:outline-none"
                >
                  <option value={30}>30+ pieces</option>
                  <option value={20}>20+ pieces</option>
                  <option value={10}>10+ pieces</option>
                  <option value={5}>5+ pieces</option>
                </select>
              </div>
            )}

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600">Boutique:</span>
              <select
                value={shopId}
                onChange={(e) => setShopId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-navy focus:outline-none"
              >
                <option value="ALL">All Approved Shops</option>
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Product List */}
        {isLoading ? (
          <div className="py-16 text-center text-xs font-semibold text-slate-500">
            Loading catalog &amp; variants...
          </div>
        ) : products.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Package className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-navy">No matching products found</p>
            <p className="text-xs text-slate-500">
              Try changing boutique filter, search query, or minimum stock threshold.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {products.map((product) => {
              const isExpanded = expandedProductId === product.id;
              const isSaving = savingId === product.id;
              const primaryImg = product.images?.[0]?.imageUrl;
              const boostDraft = boostSlotDrafts[product.id] || {
                minStockThreshold: 5,
                slots: [0, 1, 2].map(() => ({ title: '', imageUrl: primaryImg || '' })),
              };

              return (
                <div
                  key={product.id}
                  className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-2xs"
                >
                  {/* Summary Row */}
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-50/50">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {primaryImg ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={primaryImg}
                          alt={product.name}
                          className="w-14 h-14 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0">
                          <Package className="w-5 h-5 text-slate-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-navy truncate max-w-md">
                            {product.name}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-navy/10 text-navy">
                            {product.shop?.name || 'Boutique'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-orange/10 text-orange">
                            1 Product → {product.storefrontCardCount} Website Card(s)
                          </span>
                          {product.variantShowcaseMode !== 'NONE' &&
                            product.boostSplitCount > 1 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                Both (Variant + Boost)
                              </span>
                            )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 font-mono">
                          {formatPrice(product.price)} • Shared Stock:{' '}
                          <strong className="text-emerald-700">{product.effectiveStock}</strong> •
                          Variants: {product.variants.length} ({product.distinctColorsCount} color
                          {product.distinctColorsCount === 1 ? '' : 's'})
                        </p>
                      </div>
                    </div>

                    {/* Quick Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {/* Variant Split Mode */}
                      <select
                        aria-label="Variant split mode"
                        disabled={isSaving}
                        value={product.variantShowcaseMode}
                        onChange={(e) => {
                          const nextMode = e.target.value as 'NONE' | 'BY_COLOR' | 'CUSTOM';
                          if (nextMode === 'CUSTOM') {
                            setExpandedProductId(product.id);
                          }
                          handleSaveProductConfig(product, { variantShowcaseMode: nextMode });
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-navy focus:outline-none cursor-pointer"
                      >
                        <option value="NONE">Variant Split: Off (Single)</option>
                        <option value="BY_COLOR">Split by Color (Recommended)</option>
                        <option value="CUSTOM">Custom Variants (Pick Below)</option>
                      </select>

                      {/* High-Stock Boost Selector */}
                      <select
                        aria-label="High stock boost multiplier"
                        disabled={isSaving}
                        value={product.boostSplitCount}
                        onChange={(e) =>
                          handleSaveProductConfig(product, {
                            boostSplitCount: Number(e.target.value),
                            boostConfig: boostDraft,
                          })
                        }
                        className={`rounded-xl border px-3 py-1.5 text-xs font-bold focus:outline-none cursor-pointer ${
                          product.boostSplitCount > 1
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <option value={1}>Stock Boost: 1x (Off)</option>
                        <option value={2}>Stock Boost: 2x Cards</option>
                        <option value={3}>Stock Boost: 3x Cards</option>
                      </select>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setExpandedProductId(isExpanded ? null : product.id)}
                        className="rounded-xl text-xs font-bold cursor-pointer"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5 mr-1" /> Hide
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5 mr-1" /> Configure
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {/* Expanded Configuration Panel */}
                  {isExpanded && (
                    <div className="p-4 sm:p-5 border-t border-slate-200 bg-white space-y-5">
                      {/* 1. Preview Cards */}
                      <div className="space-y-2">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          Live Website Preview ({product.previewCards.length} cards will show)
                        </p>
                        <div className="flex gap-3 overflow-x-auto pb-1">
                          {product.previewCards.map((card) => (
                            <div
                              key={card.key}
                              className="w-40 shrink-0 rounded-xl border border-slate-200 p-2 bg-slate-50/70 space-y-1.5"
                            >
                              {card.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={card.imageUrl}
                                  alt={card.title}
                                  className="w-full h-28 object-contain bg-white rounded-lg border border-slate-100"
                                />
                              ) : (
                                <div className="w-full h-28 bg-slate-100 rounded-lg" />
                              )}
                              <p className="text-[11px] font-bold text-navy line-clamp-2 leading-tight">
                                {card.title}
                              </p>
                              {card.badge && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-orange/10 text-orange text-[9px] font-extrabold">
                                  {card.badge}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* 2. Individual Existing Variants Checkboxes */}
                      {product.variants.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-xs font-extrabold uppercase tracking-wider text-navy">
                              Existing Variants ({product.variants.length}) — Tick Variants to Split
                              Individually
                            </h4>
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setVariantDrafts((prev) => {
                                    const next = { ...prev };
                                    for (const v of product.variants) {
                                      const existing = next[v.id] || {
                                        checked: v.showAsSeparateCard,
                                        title: v.showcaseTitle || '',
                                      };
                                      next[v.id] = {
                                        ...existing,
                                        checked: true,
                                        title: generateVariantCardTitle(product, v),
                                      };
                                    }
                                    return next;
                                  });
                                  toast(
                                    'Generated clean titles for all variants — click Save!',
                                    'info',
                                  );
                                }}
                                className="rounded-xl text-xs font-bold border-orange/40 text-orange hover:bg-orange/10 cursor-pointer"
                              >
                                <Sparkles className="w-3.5 h-3.5 mr-1" />
                                Auto-Generate Titles
                              </Button>
                              <Button
                                size="sm"
                                disabled={isSaving}
                                onClick={() =>
                                  handleSaveProductConfig(product, {
                                    variantShowcaseMode: 'CUSTOM',
                                    variants: product.variants.map((v) => ({
                                      id: v.id,
                                      showAsSeparateCard: Boolean(variantDrafts[v.id]?.checked),
                                      showcaseTitle: variantDrafts[v.id]?.title || '',
                                    })),
                                  })
                                }
                                className="rounded-xl bg-navy hover:bg-navy/90 text-white text-xs font-extrabold cursor-pointer"
                              >
                                {isSaving ? 'Saving...' : 'Save Custom Variants'}
                              </Button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {product.variants.map((v) => {
                              const draft = variantDrafts[v.id] || {
                                checked: v.showAsSeparateCard,
                                title: v.showcaseTitle || '',
                              };
                              return (
                                <div
                                  key={v.id}
                                  className={`p-3 rounded-xl border flex items-center gap-3 ${
                                    draft.checked
                                      ? 'border-orange bg-orange/5'
                                      : 'border-slate-200 bg-slate-50/50'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={draft.checked}
                                    onChange={(e) =>
                                      setVariantDrafts((prev) => ({
                                        ...prev,
                                        [v.id]: { ...draft, checked: e.target.checked },
                                      }))
                                    }
                                    className="w-4 h-4 accent-orange cursor-pointer"
                                  />
                                  {v.imageUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={v.imageUrl}
                                      alt={v.sku}
                                      className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                                    />
                                  ) : null}
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <p className="text-[11px] font-bold text-navy truncate">
                                      {[v.color, v.size, v.name].filter(Boolean).join(' • ') ||
                                        v.sku}{' '}
                                      <span className="text-emerald-700 font-mono">
                                        (Stock: {v.stock})
                                      </span>
                                    </p>
                                    <input
                                      type="text"
                                      placeholder={`Optional card title (${product.name}...)`}
                                      value={draft.title}
                                      onChange={(e) =>
                                        setVariantDrafts((prev) => ({
                                          ...prev,
                                          [v.id]: { ...draft, title: e.target.value },
                                        }))
                                      }
                                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700 focus:border-orange focus:outline-none"
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* 3. High-Stock Boost Custom Photos & Titles */}
                      <div className="space-y-2.5 border-t border-slate-100 pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-extrabold uppercase tracking-wider text-navy">
                              High-Stock Boost Photos &amp; Titles (For 2x / 3x Shared Stock Cards)
                            </h4>
                            <p className="text-[11px] text-slate-500">
                              Pick a different photo per card so customers see fresh angles while
                              buying from the same {product.effectiveStock}-unit shared stock.
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                const titles = generateBoostCardTitles(product, 3);
                                const imgs = product.images.map((i) => i.imageUrl).filter(Boolean);
                                const nextSlots = [0, 1, 2].map((idx) => ({
                                  title: titles[idx] || product.name,
                                  imageUrl:
                                    imgs[idx % Math.max(1, imgs.length)] ||
                                    boostDraft.slots[idx]?.imageUrl ||
                                    '',
                                }));
                                setBoostSlotDrafts((prev) => ({
                                  ...prev,
                                  [product.id]: { ...boostDraft, slots: nextSlots },
                                }));
                                toast(
                                  'Generated 3 distinct titles & picked photos — click Save Boost Cards!',
                                  'info',
                                );
                              }}
                              className="rounded-xl text-xs font-bold border-orange/40 text-orange hover:bg-orange/10 cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5 mr-1" />
                              Auto-Generate 3 Titles
                            </Button>
                            <Button
                              size="sm"
                              disabled={isSaving}
                              onClick={() =>
                                handleSaveProductConfig(product, {
                                  boostSplitCount: Math.max(2, product.boostSplitCount || 2),
                                  boostConfig: boostDraft,
                                })
                              }
                              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                            >
                              {isSaving ? 'Saving...' : 'Save Boost Cards'}
                            </Button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {[0, 1, 2].map((slotIdx) => {
                            const slotVal = boostDraft.slots[slotIdx] || {
                              title: '',
                              imageUrl: '',
                            };
                            return (
                              <div
                                key={slotIdx}
                                className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                              >
                                <span className="text-[10px] font-extrabold uppercase text-navy">
                                  Boost Card #{slotIdx + 1}
                                </span>
                                <input
                                  type="text"
                                  placeholder={
                                    slotIdx === 0 ? product.name : 'Optional variant/angle title'
                                  }
                                  value={slotVal.title}
                                  onChange={(e) => {
                                    const nextSlots = [...boostDraft.slots];
                                    nextSlots[slotIdx] = { ...slotVal, title: e.target.value };
                                    setBoostSlotDrafts((prev) => ({
                                      ...prev,
                                      [product.id]: { ...boostDraft, slots: nextSlots },
                                    }));
                                  }}
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-navy"
                                />
                                {product.images.length > 0 && (
                                  <div className="flex gap-1.5 overflow-x-auto py-1">
                                    {product.images.map((img) => (
                                      <button
                                        key={img.id}
                                        type="button"
                                        onClick={() => {
                                          const nextSlots = [...boostDraft.slots];
                                          nextSlots[slotIdx] = {
                                            ...slotVal,
                                            imageUrl: img.imageUrl,
                                          };
                                          setBoostSlotDrafts((prev) => ({
                                            ...prev,
                                            [product.id]: { ...boostDraft, slots: nextSlots },
                                          }));
                                        }}
                                        className={`w-10 h-10 rounded-lg overflow-hidden border shrink-0 cursor-pointer ${
                                          slotVal.imageUrl === img.imageUrl
                                            ? 'border-orange ring-2 ring-orange/40'
                                            : 'border-slate-200'
                                        }`}
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={img.imageUrl}
                                          alt="Gallery option"
                                          className="w-full h-full object-cover"
                                        />
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
