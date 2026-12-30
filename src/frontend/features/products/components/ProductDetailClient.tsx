/* eslint-disable @next/next/no-img-element */
'use client';

import {
  AlertTriangle,
  Award,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Coins,
  Heart,
  HelpCircle,
  Layers,
  MapPin,
  Minus,
  Package,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Truck,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Drawer } from '@/components/ui/drawer';
import { recordProductInterest } from '@/frontend/lib/browse-interests';
import { useToast } from '@/providers';
import { FOOTWEAR_CONVERSION_CHART } from '@/shared/config/footwear-sizes';
import { canSellerDeliverToState } from '@/shared/utils/gst-eligibility';
import { trackMetaAddToCart, trackMetaViewContent } from '@/shared/utils/meta-pixel';
import { normalizeProductPaymentMode } from '@/shared/utils/product-payment';
import { normalizeVariantImages } from '@/shared/utils/variant-images';
import {
  useAuthStore,
  useCartStore,
  useLocationStore,
  useRewardsStore,
  useWishlistStore,
} from '@/stores';

import { ProductCard } from './ProductCard';
import { ProductDescriptionShowcase } from './ProductDescriptionShowcase';
import { ProductImageGallery } from './ProductImageGallery';
import { ProductRating } from './ProductRating';

interface ProductDetailClientProps {
  product: any;
  relatedProducts?: any[];
  shopProducts?: any[];
  trendingProducts?: any[];
}

function getCleanVariantLabel(v: any, productName?: string): { main: string; sub?: string } {
  if (!v) return { main: 'Standard' };

  const size = v.size?.trim();
  const color = (v.color || v.colorName)?.trim();

  if (size && color && size !== color) {
    return { main: `${color} (${size})`, sub: size };
  }
  if (size) {
    return { main: size, sub: size };
  }
  if (color) {
    return { main: color, sub: color };
  }

  let name = (v.name || '').trim();
  if (productName && name.toLowerCase().startsWith(productName.toLowerCase())) {
    name = name
      .slice(productName.length)
      .replace(/^[\s\-–—:]+/, '')
      .trim();
  } else if (name.includes(' - ')) {
    name = name.split(' - ').pop()?.trim() || name;
  } else if (name.includes(' – ')) {
    name = name.split(' – ').pop()?.trim() || name;
  }

  return { main: name || 'Option' };
}

const COLOR_HEX_MAP: Record<string, string> = {
  Red: '#ef4444',
  Blue: '#3b82f6',
  Black: '#1e293b',
  White: '#f8fafc',
  Green: '#22c55e',
  Yellow: '#eab308',
  Pink: '#ec4899',
  Maroon: '#881337',
  Gold: '#d97706',
  Purple: '#a855f7',
  'Navy Blue': '#1e3a8a',
  Beige: '#d4b996',
  Grey: '#64748b',
  Orange: '#f97316',
  Brown: '#78350f',
  Multicolor: '#6366f1',
};

export function ProductDetailClient({
  product,
  relatedProducts = [],
  shopProducts = [],
  trendingProducts = [],
}: ProductDetailClientProps) {
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const cartItems = useCartStore((s) => s.items);
  const {
    addItem: addWishlistItem,
    removeItem: removeWishlistItem,
    isInWishlist,
  } = useWishlistStore();
  const router = useRouter();
  const { toast } = useToast();

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!product?.id) return;
    recordProductInterest({
      productId: String(product.id),
      name: String(product.name || ''),
      categorySlug: product.category?.slug || null,
      categoryName: product.category?.name || null,
    });
  }, [product?.id, product?.name, product?.category?.slug, product?.category?.name]);

  const [selectedVariant, setSelectedVariant] = useState<string>(
    () =>
      product?.variants?.find((v: any) => Number(v.availableStock ?? v.stock ?? 0) > 0)?.id ||
      product?.variants?.[0]?.id ||
      '',
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !product?.variants?.length) return;
    const params = new URLSearchParams(window.location.search);
    const paramVariantId = params.get('variant');
    const paramColor = params.get('color')?.trim().toLowerCase();

    if (paramVariantId) {
      const exact = product.variants.find((v: any) => v.id === paramVariantId);
      if (exact) {
        setSelectedVariant(exact.id);
        return;
      }
    }
    if (paramColor) {
      const byColorInStock = product.variants.find((v: any) => {
        const c = String(v.color || v.colorName || v.attributes?.color || '')
          .trim()
          .toLowerCase();
        return c === paramColor && Number(v.availableStock ?? v.stock ?? 1) > 0;
      });
      const byColorAny =
        byColorInStock ||
        product.variants.find((v: any) => {
          const c = String(v.color || v.colorName || v.attributes?.color || '')
            .trim()
            .toLowerCase();
          return c === paramColor;
        });
      if (byColorAny) {
        setSelectedVariant(byColorAny.id);
      }
    }
  }, [product?.id, product?.variants]);
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeTab, setActiveTab] = useState<'specs' | 'reviews' | 'shipping'>('specs');

  const customerState = useLocationStore((s) => s.customerState);
  const customerCity = useLocationStore((s) => s.customerCity);
  const customerPincode = useLocationStore((s) => s.customerPincode);
  const setLocation = useLocationStore((s) => s.setLocation);
  const [pincodeInput, setPincodeInput] = useState(customerPincode || '');
  const hasUserEditedPincodeRef = useRef(false);
  const [isCheckingPincode, setIsCheckingPincode] = useState(false);
  const [pincodeCheckError, setPincodeCheckError] = useState<string | null>(null);

  useEffect(() => {
    if (customerPincode && !hasUserEditedPincodeRef.current) {
      setPincodeInput(customerPincode);
    }
  }, [customerPincode]);

  const shopDeliveryCheck = useMemo(
    () => canSellerDeliverToState(product?.shop || {}, mounted ? customerState : ''),
    [product?.shop, customerState, mounted],
  );
  const productPaymentMode = normalizeProductPaymentMode(product?.paymentMode);

  const handleCheckPincode = async () => {
    const cleanPin = pincodeInput.replace(/\D/g, '').slice(0, 6);
    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setPincodeCheckError('Enter a valid 6-digit Indian pincode.');
      return;
    }
    setIsCheckingPincode(true);
    setPincodeCheckError(null);
    try {
      const res = await fetch(`/api/v1/pincode/${cleanPin}`);
      const json = await res.json();
      if (json.success && json.data?.state) {
        hasUserEditedPincodeRef.current = false;
        setLocation({
          state: json.data.state,
          city: json.data.city || json.data.district || '',
          pincode: cleanPin,
        });
      } else {
        setPincodeCheckError(json.message || 'Could not resolve delivery state for this pincode.');
      }
    } catch {
      setPincodeCheckError('Network error while checking pincode.');
    } finally {
      setIsCheckingPincode(false);
    }
  };

  // --- Amazon / Flipkart / Myntra / Meesho style Discovery & Recommendation States ---
  const [exploreFilter, setExploreFilter] = useState<
    'all' | 'top_rated' | 'deals' | 'under_999' | 'under_499'
  >('all');
  const [visibleExploreCount, setVisibleExploreCount] = useState(10);

  // 1. Similar Products (Category matches excluding current product)
  const similarItems = useMemo(() => {
    return (relatedProducts || []).filter((p: any) => p && p.id !== product?.id);
  }, [relatedProducts, product?.id]);

  // 2. Boutique Store Products (Same boutique, excluding current product and duplicates)
  const boutiqueItems = useMemo(() => {
    const similarIds = new Set(similarItems.map((p: any) => p.id));
    return (shopProducts || []).filter(
      (p: any) => p && p.id !== product?.id && !similarIds.has(p.id),
    );
  }, [shopProducts, product?.id, similarItems]);

  // 3. Trending Items (Top rated/popular styles across JiivaaKart)
  const trendingItems = useMemo(() => {
    const seenIds = new Set([
      product?.id,
      ...similarItems.map((p: any) => p.id),
      ...boutiqueItems.map((p: any) => p.id),
    ]);
    return (trendingProducts || []).filter((p: any) => p && !seenIds.has(p.id));
  }, [trendingProducts, product?.id, similarItems, boutiqueItems]);

  // 4. Combined Discovery Feed for Continuous Browsing
  const allDiscoveryProducts = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of [
      ...(trendingProducts || []),
      ...(relatedProducts || []),
      ...(shopProducts || []),
    ]) {
      if (p && p.id && p.id !== product?.id && !map.has(p.id)) {
        map.set(p.id, p);
      }
    }
    return Array.from(map.values());
  }, [trendingProducts, relatedProducts, shopProducts, product?.id]);

  // Quick Filtered feed
  const filteredExploreProducts = useMemo(() => {
    return allDiscoveryProducts.filter((p: any) => {
      if (exploreFilter === 'top_rated') {
        return (p.rating ?? 0) >= 4;
      }
      if (exploreFilter === 'deals') {
        if (!p.compareAtPrice || p.compareAtPrice <= p.price) return false;
        const discountPercent = ((p.compareAtPrice - p.price) / p.compareAtPrice) * 100;
        return discountPercent >= 25;
      }
      if (exploreFilter === 'under_999') {
        return Number(p.price || 0) <= 999;
      }
      if (exploreFilter === 'under_499') {
        return Number(p.price || 0) <= 499;
      }
      return true;
    });
  }, [allDiscoveryProducts, exploreFilter]);

  const displayedExploreProducts = useMemo(() => {
    return filteredExploreProducts.slice(0, visibleExploreCount);
  }, [filteredExploreProducts, visibleExploreCount]);

  const scrollToTabs = (tabKey: 'specs' | 'reviews' | 'shipping' = 'specs') => {
    setActiveTab(tabKey);
    const el = document.getElementById('product-details-tabs');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Helper to extract variant color safely
  const getVColor = (v: any) => {
    if (!v) return '';
    const raw =
      v.color ??
      v.colorName ??
      (typeof v.attributes === 'object' && v.attributes !== null ? v.attributes.color : '');
    return raw !== undefined && raw !== null ? String(raw).trim() : '';
  };

  // Helper to extract variant size safely
  const getVSize = (v: any) => {
    if (!v) return '';
    const raw =
      v.size ??
      v.sizeName ??
      (typeof v.attributes === 'object' && v.attributes !== null ? v.attributes.size : '');
    return raw !== undefined && raw !== null ? String(raw).trim() : '';
  };

  // Extract all unique colors present across variants
  const availableColors = useMemo(() => {
    if (!product?.variants || product.variants.length === 0) return [];
    const colors: string[] = [];
    product.variants.forEach((v: any) => {
      const clr = getVColor(v);
      if (clr && !colors.some((c) => c.toLowerCase() === clr.toLowerCase())) {
        colors.push(clr);
      }
    });
    return colors;
  }, [product?.variants]);

  // Extract all unique sizes present across variants
  const availableSizes = useMemo(() => {
    if (!product?.variants || product.variants.length === 0) return [];
    const sizes: string[] = [];
    product.variants.forEach((v: any) => {
      const sz = getVSize(v);
      if (sz && !sizes.some((s) => s.toLowerCase() === sz.toLowerCase())) {
        sizes.push(sz);
      }
    });
    return sizes;
  }, [product?.variants]);

  // Review Form state
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [newName, setNewName] = useState('');
  const [reviewsList, setReviewsList] = useState(product?.reviews || []);
  const [liveRating, setLiveRating] = useState<number>(Number(product?.rating || 0));
  const [liveReviewCount, setLiveReviewCount] = useState<number>(
    Number(product?.reviewCount ?? product?.reviews?.length ?? 0),
  );
  const authUser = useAuthStore((s) => s.user);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewAlert, setReviewAlert] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const fetchLiveReviews = useCallback(async () => {
    if (!product?.id) return;
    try {
      const res = await fetch(
        `/api/v1/reviews?productId=${encodeURIComponent(String(product.id))}`,
        { cache: 'no-store' },
      );
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success && json?.data) {
        const fetched = Array.isArray(json.data.reviews) ? json.data.reviews : [];
        setReviewsList(
          fetched.map((r: any) => ({
            id: r.id,
            userName: r.user?.name || r.userName || 'Verified Buyer',
            rating: Number(r.rating || 0),
            comment: r.comment || '',
            isVerifiedPurchase: Boolean(r.isVerifiedPurchase),
            sellerReply: r.sellerReply || null,
            createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
          })),
        );
        if (json.data.summary) {
          setLiveRating(Number(json.data.summary.averageRating || 0));
          setLiveReviewCount(Number(json.data.summary.totalCount || fetched.length));
        } else {
          setLiveReviewCount(fetched.length);
        }
      }
    } catch {
      // Keep initial SSR reviews if offline/network error
    }
  }, [product?.id]);

  useEffect(() => {
    fetchLiveReviews();
  }, [fetchLiveReviews]);

  const activeVariant = useMemo(() => {
    return (
      product?.variants?.find((v: any) => v.id === selectedVariant) ||
      product?.variants?.[0] ||
      null
    );
  }, [selectedVariant, product]);

  const activeColor = useMemo(() => {
    const raw = getVColor(activeVariant);
    return raw || availableColors[0] || '';
  }, [activeVariant, availableColors]);

  const activeSize = useMemo(() => {
    const raw = getVSize(activeVariant);
    return raw || availableSizes[0] || '';
  }, [activeVariant, availableSizes]);

  const handleSelectColor = (clr: string) => {
    const targetClr = clr.trim().toLowerCase();
    const currentSize = activeSize.trim().toLowerCase();

    // 1. Match same size with new color (in-stock preferred)
    const matchSameSizeInStock = product?.variants?.find((v: any) => {
      const c = getVColor(v).toLowerCase();
      const s = getVSize(v).toLowerCase();
      return c === targetClr && s === currentSize && (v.stock ?? 1) > 0;
    });
    if (matchSameSizeInStock) {
      setSelectedVariant(matchSameSizeInStock.id);
      return;
    }

    // 2. Match same size with new color
    const matchSameSize = product?.variants?.find((v: any) => {
      const c = getVColor(v).toLowerCase();
      const s = getVSize(v).toLowerCase();
      return c === targetClr && s === currentSize;
    });
    if (matchSameSize) {
      setSelectedVariant(matchSameSize.id);
      return;
    }

    // 3. Fallback to first in-stock variant of that specific color
    const matchInStock = product?.variants?.find((v: any) => {
      const c = getVColor(v).toLowerCase();
      return c === targetClr && (v.stock ?? 1) > 0;
    });
    if (matchInStock) {
      setSelectedVariant(matchInStock.id);
      return;
    }

    // 4. Fallback to any variant of that specific color
    const matchAny = product?.variants?.find((v: any) => {
      const c = getVColor(v).toLowerCase();
      return c === targetClr;
    });
    if (matchAny) {
      setSelectedVariant(matchAny.id);
    }
  };

  const handleSelectSize = (sz: string) => {
    const targetSz = sz.trim().toLowerCase();
    const currentColor = activeColor.trim().toLowerCase();

    // 1. Match exact same color with requested size
    if (currentColor) {
      const matchSameColor = product?.variants?.find((v: any) => {
        const c = getVColor(v).toLowerCase();
        const s = getVSize(v).toLowerCase();
        return c === currentColor && s === targetSz;
      });
      if (matchSameColor) {
        setSelectedVariant(matchSameColor.id);
        return;
      }
    }

    // 2. If no active color or single-color product, match size only
    const matchSizeOnly = product?.variants?.find((v: any) => {
      const s = getVSize(v).toLowerCase();
      return s === targetSz;
    });
    if (matchSizeOnly) {
      setSelectedVariant(matchSizeOnly.id);
    }
  };

  const isWishlisted = Boolean(mounted && isInWishlist(product.id, activeVariant?.id));

  const stockStatus = useMemo(() => {
    if (!activeVariant && (product.stock || 0) <= 0) {
      return { label: 'Out of Stock', color: 'bg-rose-500' };
    }
    const currentStock = activeVariant?.stock ?? product.stock ?? 0;
    if (currentStock <= 0) return { label: 'Out of Stock', color: 'bg-rose-500' };
    if (currentStock <= (product.lowStockThreshold || 5)) {
      return { label: `Only ${currentStock} left in stock!`, color: 'bg-orange' };
    }
    return { label: 'In Stock', color: 'bg-emerald-600' };
  }, [activeVariant, product]);

  const price = Number(activeVariant?.price ?? product.price ?? 0);
  const compareAtPrice = activeVariant?.compareAtPrice
    ? Number(activeVariant.compareAtPrice)
    : product.compareAtPrice
      ? Number(product.compareAtPrice)
      : null;

  const trackedViewProductIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!product?.id || trackedViewProductIdRef.current === product.id) return;
    trackedViewProductIdRef.current = product.id;
    trackMetaViewContent({
      contentId: product.id,
      contentName: product.name,
      categoryName: product.category?.name || null,
      value: Number(activeVariant?.price ?? product.price ?? 0),
    });
  }, [product?.id, product?.name, product?.category?.name, product?.price, activeVariant?.price]);
  const discountPercent =
    compareAtPrice && compareAtPrice > price
      ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100)
      : null;

  // Find cart item for the currently selected variant (or base product if no variants)
  const currentCartItem = useMemo(() => {
    if (!mounted) return undefined;
    const currentVariantId = activeVariant?.id || null;
    return cartItems.find((item) => {
      if (item.productId !== product.id) return false;
      if (currentVariantId) {
        return item.variantId === currentVariantId;
      }
      return !item.variantId;
    });
  }, [cartItems, product.id, activeVariant?.id, mounted]);

  const activeVariantImages = useMemo(() => {
    return normalizeVariantImages(activeVariant);
  }, [activeVariant]);

  const activeVariantImageUrl = activeVariantImages[0] || undefined;

  const currentVariantQuantity = currentCartItem?.quantity || 0;

  const activeVariantRawStock =
    (activeVariant as any)?.availableStock ?? activeVariant?.stock ?? product.stock;

  const maxAvailableStock = useMemo(() => {
    if (
      activeVariantRawStock !== undefined &&
      activeVariantRawStock !== null &&
      Number.isFinite(Number(activeVariantRawStock))
    ) {
      const n = Math.floor(Number(activeVariantRawStock));
      return n > 0 ? Math.min(n, 99) : 0;
    }
    return 99;
  }, [activeVariantRawStock]);

  const handleAddToCart = async () => {
    if (maxAvailableStock <= 0) {
      toast('This item is currently out of stock.', 'error');
      return;
    }
    if (currentVariantQuantity >= maxAvailableStock) {
      toast(`Maximum available stock (${maxAvailableStock} units) already in cart.`, 'info');
      return;
    }
    const { main: variantLabel } = getCleanVariantLabel(activeVariant, product.name);
    const hasAttributes = Boolean(
      activeColor ||
      activeSize ||
      (variantLabel && variantLabel !== 'Standard' && variantLabel !== 'Option'),
    );

    const variantTitle =
      hasAttributes && variantLabel && variantLabel !== 'Standard' && variantLabel !== 'Option'
        ? `${product.name} - ${variantLabel}`
        : product.name;

    if (!authUser?.id) {
      if (typeof window !== 'undefined') {
        const pendingItem = {
          productId: product.id,
          variantId: activeVariant?.id || null,
          name: variantTitle,
          productName: product.name,
          productSlug: product.slug,
          variantName: hasAttributes ? variantLabel || `${activeColor} ${activeSize}`.trim() : null,
          size: activeSize || null,
          color: activeColor || null,
          sku: activeVariant?.sku || product.sku,
          price: price,
          compareAtPrice: compareAtPrice,
          quantity: 1,
          availableStock: maxAvailableStock,
          image:
            activeVariantImageUrl ||
            product.images?.[0]?.url ||
            product.images?.[0]?.imageUrl ||
            '',
          shopId: product.shop?.id || product.shopId || 'independent-shop',
          shopName: product.shop?.name || 'Independent Boutique',
          shopSlug: product.shop?.slug || 'shop',
          shopLogo: product.shop?.logo,
          paymentMode: productPaymentMode,
          buyNow: false,
        };
        sessionStorage.setItem('jiivaa_pending_cart_item', JSON.stringify(pendingItem));
        const returnPath = window.location.pathname + window.location.search;
        router.push(`/login?redirect=${encodeURIComponent(returnPath)}&reason=cart`);
      }
      return;
    }

    trackMetaAddToCart({
      contentId: product.id,
      contentName: variantTitle,
      value: price,
      quantity: 1,
    });

    await addItem({
      productId: product.id,
      variantId: activeVariant?.id || null,
      name: variantTitle,
      productName: product.name,
      productSlug: product.slug,
      variantName: hasAttributes ? variantLabel || `${activeColor} ${activeSize}`.trim() : null,
      size: activeSize || null,
      color: activeColor || null,
      sku: activeVariant?.sku || product.sku,
      price: price,
      compareAtPrice: compareAtPrice,
      quantity: 1,
      availableStock: maxAvailableStock,
      image:
        activeVariantImageUrl || product.images?.[0]?.url || product.images?.[0]?.imageUrl || '',
      shopId: product.shop?.id || product.shopId || 'independent-shop',
      shopName: product.shop?.name || 'Independent Boutique',
      shopSlug: product.shop?.slug || 'shop',
      shopLogo: product.shop?.logo,
      paymentMode: productPaymentMode,
    });
  };

  const handleIncreaseVariantQty = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!authUser?.id) {
      if (typeof window !== 'undefined') {
        const returnPath = window.location.pathname + window.location.search;
        router.push(`/login?redirect=${encodeURIComponent(returnPath)}&reason=cart`);
      }
      return;
    }
    if (!currentCartItem) return;
    if (currentVariantQuantity >= maxAvailableStock) {
      toast(`Maximum available stock (${maxAvailableStock} units) reached.`, 'info');
      return;
    }
    await updateQuantity(currentCartItem.id, currentVariantQuantity + 1);
  };

  const handleDecreaseVariantQty = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!currentCartItem) return;
    if (currentVariantQuantity <= 1) {
      await removeItem(currentCartItem.id, activeVariant?.id || null);
    } else {
      const targetQty =
        currentVariantQuantity > maxAvailableStock
          ? maxAvailableStock - 1
          : currentVariantQuantity - 1;
      await updateQuantity(currentCartItem.id, Math.max(1, targetQty));
    }
  };

  const handleBuyNow = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!authUser?.id) {
      if (typeof window !== 'undefined') {
        const { main: variantLabel } = getCleanVariantLabel(activeVariant, product.name);
        const hasAttributes = Boolean(
          activeColor ||
          activeSize ||
          (variantLabel && variantLabel !== 'Standard' && variantLabel !== 'Option'),
        );
        const variantTitle =
          hasAttributes && variantLabel && variantLabel !== 'Standard' && variantLabel !== 'Option'
            ? `${product.name} - ${variantLabel}`
            : product.name;

        const pendingItem = {
          productId: product.id,
          variantId: activeVariant?.id || null,
          name: variantTitle,
          productName: product.name,
          productSlug: product.slug,
          variantName: hasAttributes ? variantLabel || `${activeColor} ${activeSize}`.trim() : null,
          size: activeSize || null,
          color: activeColor || null,
          sku: activeVariant?.sku || product.sku,
          price: price,
          compareAtPrice: compareAtPrice,
          quantity: 1,
          availableStock: maxAvailableStock,
          image:
            activeVariantImageUrl ||
            product.images?.[0]?.url ||
            product.images?.[0]?.imageUrl ||
            '',
          shopId: product.shop?.id || product.shopId || 'independent-shop',
          shopName: product.shop?.name || 'Independent Boutique',
          shopSlug: product.shop?.slug || 'shop',
          shopLogo: product.shop?.logo,
          paymentMode: productPaymentMode,
          buyNow: true,
        };
        sessionStorage.setItem('jiivaa_pending_cart_item', JSON.stringify(pendingItem));
        const returnPath = window.location.pathname + window.location.search;
        router.push(`/login?redirect=${encodeURIComponent(returnPath)}&reason=cart`);
      }
      return;
    }
    if (!currentCartItem) {
      await handleAddToCart();
    }
    router.push('/checkout');
  };

  const handleShare = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleAddReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    if (!authUser?.id) {
      setReviewAlert({
        type: 'error',
        message: 'Please log in to submit a review so it appears publicly on this product.',
      });
      return;
    }

    setIsSubmittingReview(true);
    setReviewAlert(null);

    try {
      const res = await fetch('/api/v1/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: authUser.id,
          productId: product?.id,
          rating: newRating,
          comment: newComment.trim(),
          reviewerName: newName.trim() || authUser?.name || undefined,
        }),
      });

      const json = await res.json();

      if (res.ok && json.success) {
        setNewComment('');
        setNewName('');
        await fetchLiveReviews();

        const coinsAwarded = Number(json.coinsAwarded) || 0;
        if (coinsAwarded > 0) {
          useRewardsStore
            .getState()
            .addCoins(
              coinsAwarded,
              'ORDER_EARNED',
              `Verified Review Reward: +${coinsAwarded} Jiivaa Coin for "${product?.name || 'Boutique Product'}"`,
            );
        }
        setReviewAlert({
          type: 'success',
          message:
            coinsAwarded > 0
              ? `Review published! You earned +${coinsAwarded} Jiivaa Coin! 🎉`
              : 'Review published successfully and is now visible to everyone!',
        });
      } else {
        setReviewAlert({
          type: 'error',
          message: json.message || 'Failed to submit review. Please try again.',
        });
      }
    } catch (err: any) {
      console.error('Error submitting review:', err);
      setReviewAlert({
        type: 'error',
        message: 'Network error while saving your review. Please try again.',
      });
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const displayImages = useMemo(() => {
    const productGallery = [...(product.images || [])];
    if (activeVariantImages.length === 0) {
      return productGallery;
    }

    const activeSet = new Set(activeVariantImages);
    const otherVariantExclusiveUrls = new Set<string>();
    (product.variants || []).forEach((ov: any) => {
      if (!ov || ov.id === activeVariant?.id) return;
      if (activeVariant?.color && ov.color === activeVariant.color) return;
      normalizeVariantImages(ov).forEach((url) => {
        if (!activeSet.has(url)) {
          otherVariantExclusiveUrls.add(url);
        }
      });
    });

    const variantEntries = activeVariantImages.map((url, idx) => ({
      id: `variant-img-${activeVariant?.id || 'active'}-${idx}`,
      url,
      imageUrl: url,
      alt: `${product.name} - ${activeVariant?.color || activeVariant?.size || 'Variant'}`,
    }));

    const sharedProductImages = productGallery.filter((img: any) => {
      const url = (img?.url || img?.imageUrl || '').trim();
      return url && !activeSet.has(url) && !otherVariantExclusiveUrls.has(url);
    });

    return [...variantEntries, ...sharedProductImages];
  }, [product.images, product.variants, activeVariantImages, product.name, activeVariant]);

  // Extract all dynamic specifications
  const specifications = useMemo(() => {
    const specs: { label: string; value: string }[] = [];
    const addedKeys = new Set<string>();

    const addSpec = (label: string, value: any, keyAlias?: string) => {
      if (!value || typeof value !== 'string' || !value.trim()) return;
      const key = (keyAlias || label).toLowerCase().replace(/[^a-z0-9]/g, '');
      if (addedKeys.has(key)) return;
      addedKeys.add(key);
      specs.push({ label, value: value.trim() });
    };

    if (product.brand) addSpec('Brand', product.brand, 'brand');
    if (product.category?.name) addSpec('Category', product.category.name, 'category');
    if (product.fabric || activeVariant?.attributes?.fabric) {
      addSpec('Fabric', product.fabric || activeVariant?.attributes?.fabric, 'fabric');
    }
    if (product.fit || activeVariant?.attributes?.fit) {
      addSpec('Fit', product.fit || activeVariant?.attributes?.fit, 'fit');
    }
    if (product.occasion || activeVariant?.attributes?.occasion) {
      addSpec('Occasion', product.occasion || activeVariant?.attributes?.occasion, 'occasion');
    }
    if (activeColor) {
      addSpec('Color', activeColor, 'color');
    }
    if (activeSize) {
      addSpec('Size', activeSize, 'size');
    }

    // Dynamic attributes dictionary
    const dynamicAttrs = {
      ...(typeof product.attributes === 'object' ? product.attributes : {}),
      ...(typeof activeVariant?.attributes === 'object' ? activeVariant.attributes : {}),
    };

    Object.entries(dynamicAttrs).forEach(([key, val]) => {
      if (!val || typeof val !== 'string' || key === 'imageUrl' || key === 'images') return;
      const formattedLabel = key
        .replace(/([A-Z])/g, ' $1')
        .replace(/^./, (str) => str.toUpperCase())
        .trim();
      addSpec(formattedLabel, String(val), key);
    });

    addSpec('Country of Origin', product.countryOfOrigin || 'India', 'countryoforigin');

    return specs;
  }, [product, activeVariant, activeColor, activeSize]);

  // Determine Category size chart type
  const isBottomwear = useMemo(() => {
    const cat = (product.category?.name || '').toLowerCase();
    return (
      cat.includes('jean') ||
      cat.includes('trouser') ||
      cat.includes('bottom') ||
      cat.includes('pant')
    );
  }, [product.category]);

  const isFootwear = useMemo(() => {
    const catText =
      `${product.category?.name || ''} ${product.category?.slug || ''} ${product.name || ''}`.toLowerCase();
    const hasFootwearSize = (product.variants || []).some((v: any) =>
      /^(uk|us|eu|ind)\s+\d+|\d+(\.\d+)?\s*cm$/i.test(String(v?.size || '').trim()),
    );
    return (
      hasFootwearSize ||
      catText.includes('footwear') ||
      catText.includes('shoe') ||
      catText.includes('sneaker') ||
      catText.includes('heel') ||
      catText.includes('sandal') ||
      catText.includes('jutti') ||
      catText.includes('mojari') ||
      catText.includes('loafer') ||
      catText.includes('boot') ||
      catText.includes('clog') ||
      catText.includes('flip-flop') ||
      catText.includes('slipper')
    );
  }, [product.category, product.name, product.variants]);

  const isKids = useMemo(() => {
    const cat = (product.category?.name || '').toLowerCase();
    return (
      cat.includes('kid') || cat.includes('boy') || cat.includes('girl') || cat.includes('baby')
    );
  }, [product.category]);

  const handleToggleWishlist = async () => {
    const pid = product.id || product.productId;
    const vid = activeVariant?.id || null;
    const currentlyWishlisted = isInWishlist(pid, vid);

    if (currentlyWishlisted) {
      await removeWishlistItem(pid, vid);
    } else {
      if (!authUser?.id) {
        if (typeof window !== 'undefined') {
          const pendingItem = {
            productId: pid,
            variantId: vid,
            name: product.name,
            slug: product.slug,
            price: price,
            compareAtPrice: compareAtPrice,
            image:
              activeVariantImageUrl || displayImages?.[0]?.url || product.images?.[0]?.url || '',
            inStock: (activeVariant?.stock ?? product.stock ?? 1) > 0,
            categoryName: product.category?.name || null,
            shopId: product.shop?.id || product.shopId,
            shopName: product.shop?.name || product.shopName,
            shopSlug: product.shop?.slug || product.shopSlug,
            shopLogo: product.shop?.logo || product.shopLogo,
            selectedSize: activeSize || activeVariant?.size || null,
            selectedColor: activeColor || activeVariant?.color || null,
            variantName: activeVariant?.name || null,
          };
          sessionStorage.setItem('jiivaa_pending_wishlist_item', JSON.stringify(pendingItem));
          const returnPath = window.location.pathname + window.location.search;
          router.push(`/login?redirect=${encodeURIComponent(returnPath)}&reason=wishlist`);
        }
        return;
      }

      await addWishlistItem({
        productId: pid,
        variantId: vid,
        name: product.name,
        slug: product.slug,
        price: price,
        compareAtPrice: compareAtPrice,
        image: activeVariantImageUrl || displayImages?.[0]?.url || product.images?.[0]?.url || '',
        inStock: (activeVariant?.stock ?? product.stock ?? 1) > 0,
        categoryName: product.category?.name || null,
        shopId: product.shop?.id || product.shopId,
        shopName: product.shop?.name || product.shopName,
        shopSlug: product.shop?.slug || product.shopSlug,
        shopLogo: product.shop?.logo || product.shopLogo,
        selectedSize: activeSize || activeVariant?.size || null,
        selectedColor: activeColor || activeVariant?.color || null,
        variantName: activeVariant?.name || null,
      });
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 md:space-y-8 max-w-7xl mx-auto">
      {/* Breadcrumb Navigation */}
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'Shop', href: '/shop' },
          {
            label: product.category?.name || 'Couture',
            href: `/category/${product.category?.slug || 'women-sarees'}`,
          },
          { label: product.name },
        ]}
      />

      {/* Main Product Layout: 2 Columns on Desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
        {/* Left Column: Image Gallery with Sticky Positioning & Floating Wishlist Heart */}
        <div className="lg:col-span-6 lg:sticky lg:top-24 self-start">
          <ProductImageGallery
            images={displayImages}
            activeImageUrl={activeVariantImageUrl}
            renderOverlay={
              <button
                type="button"
                onClick={handleToggleWishlist}
                className={`absolute top-3 right-3 sm:top-4 sm:right-4 z-20 p-2.5 sm:p-3 rounded-full shadow-md backdrop-blur-md transition-all duration-200 cursor-pointer active:scale-90 ${
                  isWishlisted
                    ? 'bg-rose-50/95 text-rose-600 ring-2 ring-rose-300'
                    : 'bg-white/90 text-slate-700 hover:text-rose-600 hover:bg-white'
                }`}
                title={isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
                aria-label={isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
              >
                <Heart
                  className={`w-5 h-5 sm:w-6 sm:h-6 transition-transform ${
                    isWishlisted ? 'fill-rose-600 text-rose-600 scale-110' : ''
                  }`}
                />
              </button>
            }
          />
        </div>

        {/* Right Column: Product Info & Purchase Form */}
        <div className="lg:col-span-6 space-y-3 sm:space-y-4">
          {/* Header & Badges with Title & Price Side-by-Side (Mobile Space Optimization) */}
          <div className="space-y-1.5 sm:space-y-2 border-b border-slate-100 pb-2.5 sm:pb-3">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {product.brand && (
                <span className="px-2 py-0.5 sm:px-2.5 sm:py-1 bg-orange/10 text-orange font-extrabold text-[10px] sm:text-[11px] uppercase tracking-wider rounded-full border border-orange/20">
                  {product.brand}
                </span>
              )}
              {product.category?.name && (
                <span className="px-2 py-0.5 sm:px-2.5 sm:py-1 bg-navy/5 text-navy font-extrabold text-[10px] sm:text-[11px] uppercase tracking-wider rounded-full border border-navy/10">
                  {product.category.name}
                </span>
              )}
              {discountPercent && (
                <span className="px-2 py-0.5 sm:px-2.5 sm:py-1 bg-orange text-white font-black text-[10px] sm:text-[11px] uppercase tracking-wider rounded-full shadow-2xs">
                  {discountPercent}% OFF
                </span>
              )}
              <span
                className={`px-2 py-0.5 sm:px-2.5 sm:py-1 text-white font-extrabold text-[10px] sm:text-[11px] uppercase tracking-wider rounded-full ${stockStatus.color}`}
              >
                {stockStatus.label}
              </span>
            </div>

            {/* Product Name & Price Side-by-Side */}
            <div className="flex items-start justify-between gap-2.5 pt-0.5">
              <div className="space-y-1 min-w-0 flex-1">
                <h1 className="font-extrabold text-navy text-lg sm:text-2xl md:text-3xl tracking-tight leading-snug">
                  {product.name}
                </h1>

                {/* Rating & Boutique Pills in 1 compact line */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {product.shop && (
                    <Link
                      href={`/shop/${product.shop.slug || product.shop.id}`}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 bg-orange/5 hover:bg-orange/10 border border-orange/20 hover:border-orange/30 rounded-md text-[11px] sm:text-xs text-navy font-bold shadow-2xs transition-colors cursor-pointer group"
                      title={`Visit ${product.shop.name} Storefront`}
                    >
                      <Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-orange shrink-0 group-hover:scale-110 transition-transform" />
                      <span>
                        Boutique:{' '}
                        <strong className="text-orange group-hover:underline">
                          {product.shop.name}
                        </strong>
                      </span>
                      <ChevronRight className="w-3 h-3 text-orange/60 group-hover:translate-x-0.5 transition-transform" />
                    </Link>
                  )}

                  {liveReviewCount > 0 && liveRating > 0 ? (
                    <div className="inline-flex items-center gap-1 text-[11px] sm:text-xs text-navy font-bold bg-navy/5 border border-navy/15 px-2 py-0.5 rounded-md shadow-2xs">
                      <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-amber-500 text-amber-500" />
                      <span>{Number(liveRating).toFixed(1)}</span>
                      <span className="text-slate-400 font-normal">({liveReviewCount})</span>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Price on right side (Compact & prominent) */}
              <div className="text-right shrink-0 flex flex-col items-end pl-2">
                <div className="flex items-baseline gap-1 sm:gap-1.5">
                  <span className="text-xl sm:text-2xl md:text-3xl font-extrabold text-navy font-mono leading-none">
                    ₹{Number(price).toLocaleString('en-IN')}
                  </span>
                  {compareAtPrice && compareAtPrice > price && (
                    <span className="text-xs sm:text-sm text-slate-400 line-through font-mono">
                      ₹{Number(compareAtPrice).toLocaleString('en-IN')}
                    </span>
                  )}
                </div>
                {compareAtPrice && compareAtPrice > price && (
                  <span className="text-[9.5px] sm:text-[11px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full mt-0.5">
                    Save ₹{(compareAtPrice - price).toLocaleString('en-IN')}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Color & Size Variant Selection (Amazon / Myntra / Flipkart 1-line style) */}
          {(availableColors.length > 0 ||
            availableSizes.length > 0 ||
            (product.variants && product.variants.length > 1)) && (
            <div className="space-y-2 sm:space-y-2.5">
              {/* Color Row (1-line) */}
              {availableColors.length > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">
                      Color:{' '}
                      <strong className="text-navy font-extrabold">
                        {activeColor || 'Default'}
                      </strong>
                    </span>
                    {availableColors.length > 1 && (
                      <span className="text-[10px] text-slate-400 font-semibold">
                        {availableColors.length} Colors
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [-ms-overflow-style:none]">
                    {availableColors.map((clr) => {
                      const isSelected =
                        activeColor.trim().toLowerCase() === clr.trim().toLowerCase();
                      const hex = COLOR_HEX_MAP[clr] || '#94a3b8';
                      const targetClr = clr.trim().toLowerCase();
                      const sampleVariant =
                        product.variants.find((v: any) => {
                          const c = getVColor(v).toLowerCase();
                          return c === targetClr && v.imageUrl;
                        }) ||
                        product.variants.find((v: any) => {
                          const c = getVColor(v).toLowerCase();
                          return c === targetClr;
                        });
                      const swatchImg = sampleVariant?.imageUrl;

                      return (
                        <button
                          key={clr}
                          type="button"
                          onClick={() => handleSelectColor(clr)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border text-xs font-bold transition-all shrink-0 cursor-pointer active:scale-95 ${
                            isSelected
                              ? 'border-navy bg-navy text-white shadow-xs ring-2 ring-navy/20'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {swatchImg ? (
                            <img
                              src={swatchImg}
                              alt={clr}
                              loading="lazy"
                              decoding="async"
                              className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-md object-cover shrink-0"
                            />
                          ) : (
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                              style={{ backgroundColor: hex }}
                            />
                          )}
                          <span>{clr}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Size Row (1-line) */}
              {availableSizes.length > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-700">
                        Select Size:{' '}
                        <strong className="text-navy font-extrabold">
                          {activeSize || 'Free Size'}
                        </strong>
                      </span>
                      {activeVariant?.stock !== undefined &&
                        activeVariant.stock <= (product.lowStockThreshold || 5) &&
                        activeVariant.stock > 0 && (
                          <span className="text-[10px] font-extrabold text-orange bg-orange/10 px-1.5 py-0.2 rounded-full border border-orange/20 animate-pulse">
                            Only {activeVariant.stock} left!
                          </span>
                        )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsSizeGuideOpen(true)}
                      className="inline-flex items-center px-2.5 py-1 rounded-full bg-orange/10 border border-orange/25 text-xs font-extrabold text-orange hover:bg-orange/15 gap-1 cursor-pointer transition-colors shrink-0"
                    >
                      <HelpCircle className="h-3.5 w-3.5" /> Size Chart Guide
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [-ms-overflow-style:none]">
                    {availableSizes.map((sz) => {
                      const targetSz = sz.trim().toLowerCase();
                      const currentColor = activeColor.trim().toLowerCase();
                      const match = currentColor
                        ? product.variants.find((v: any) => {
                            const c = getVColor(v).toLowerCase();
                            const s = getVSize(v).toLowerCase();
                            return c === currentColor && s === targetSz;
                          })
                        : product.variants.find((v: any) => {
                            const s = getVSize(v).toLowerCase();
                            return s === targetSz;
                          });

                      const isSelected = activeSize.trim().toLowerCase() === targetSz;
                      const isOut =
                        !match ||
                        (match.stock !== undefined && match.stock !== null && match.stock <= 0);

                      return (
                        <button
                          key={sz}
                          type="button"
                          disabled={isOut}
                          onClick={() => {
                            if (match) {
                              setSelectedVariant(match.id);
                            } else {
                              handleSelectSize(sz);
                            }
                          }}
                          className={`min-w-8.5 h-8 sm:min-w-10 sm:h-9 px-2.5 rounded-lg border text-xs font-extrabold flex items-center justify-center transition-all shrink-0 active:scale-95 ${
                            isOut
                              ? 'border-slate-300 bg-slate-100 text-slate-600 line-through cursor-not-allowed'
                              : isSelected
                                ? 'border-navy bg-navy text-white shadow-xs ring-2 ring-navy/20 cursor-pointer'
                                : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Fallback Single-Row Chips if variants have neither clean colors nor sizes */}
              {availableColors.length === 0 &&
                availableSizes.length === 0 &&
                product.variants.length > 1 && (
                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-700">Select Option:</span>
                    <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [-ms-overflow-style:none]">
                      {product.variants.map((v: any) => {
                        const isSelected = selectedVariant === v.id;
                        const isOut = (v.stock ?? 1) <= 0;
                        const { main: label } = getCleanVariantLabel(v, product.name);
                        return (
                          <button
                            key={v.id}
                            type="button"
                            disabled={isOut}
                            onClick={() => setSelectedVariant(v.id)}
                            className={`px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-lg border text-xs font-bold transition-all shrink-0 active:scale-95 ${
                              isOut
                                ? 'border-slate-300 bg-slate-100 text-slate-600 line-through cursor-not-allowed'
                                : isSelected
                                  ? 'border-navy bg-navy text-white shadow-xs ring-2 ring-navy/20 cursor-pointer'
                                  : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50 cursor-pointer'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
            </div>
          )}

          {/* Structured Product Description Showcase (Compact Mode in Buy Box) */}
          <ProductDescriptionShowcase
            description={product.description}
            variant="compact"
            onViewMore={() => scrollToTabs('specs')}
            additionalSpecs={specifications}
          />

          {/* Delivery Eligibility & Pincode Check */}
          <div
            className={`rounded-xl border p-3 space-y-2 text-xs ${
              mounted && !shopDeliveryCheck.allowed
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-slate-50/70 border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 font-bold text-navy">
                <MapPin className="w-3.5 h-3.5 text-orange shrink-0" />
                <span>Check Delivery Availability</span>
              </div>
              {mounted && customerState && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                  {customerCity ? `${customerCity}, ` : ''}
                  {customerState}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="Enter delivery pincode"
                value={pincodeInput}
                onChange={(e) => {
                  hasUserEditedPincodeRef.current = true;
                  setPincodeCheckError(null);
                  setPincodeInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                }}
                className="flex-1 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-navy focus:border-orange focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCheckPincode}
                disabled={isCheckingPincode || pincodeInput.length !== 6}
                className="px-3 py-1.5 rounded-lg bg-navy hover:bg-navy-hover text-white font-extrabold text-[11px] disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isCheckingPincode ? 'Checking...' : 'Check'}
              </button>
            </div>

            {pincodeCheckError && (
              <p className="text-[11px] font-semibold text-rose-600">{pincodeCheckError}</p>
            )}

            {mounted && customerState && !shopDeliveryCheck.allowed && (
              <div className="flex items-start gap-1.5 text-[11px] font-bold text-amber-900 bg-amber-100/80 border border-amber-300 rounded-lg p-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                <span>{shopDeliveryCheck.reason || 'Currently your area is unserviceable.'}</span>
              </div>
            )}

            {mounted && customerState && shopDeliveryCheck.allowed && (
              <p className="text-[11px] font-bold text-emerald-700">
                ✓ Delivery available in your area ({customerState}).
              </p>
            )}

            {mounted && !customerState && shopDeliveryCheck.hasGst && (
              <p className="text-[11px] font-bold text-emerald-700">
                ✓ All-India Pan-India delivery available.
              </p>
            )}
          </div>

          {/* Action Buttons: Dynamic Add to Cart / Quantity Controller & Buy Now */}
          <div className="flex flex-row items-center gap-1.5 xs:gap-2 sm:gap-3 w-full flex-nowrap">
            {currentVariantQuantity > 0 ? (
              <div className="flex-1 min-w-0 h-[42px] sm:h-[46px] rounded-xl sm:rounded-2xl bg-navy text-white flex items-center justify-between px-2 sm:px-3 shadow-md shrink-0 border border-navy-700">
                <button
                  type="button"
                  onClick={handleDecreaseVariantQty}
                  className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl bg-navy-600 hover:bg-orange text-white flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                  aria-label="Decrease quantity"
                  title="Decrease quantity"
                >
                  <Minus className="w-3.5 h-3.5 stroke-[3]" />
                </button>

                <div className="flex flex-col items-center justify-center px-2 select-none">
                  <span className="font-mono text-sm sm:text-base font-black text-white leading-none">
                    {currentVariantQuantity}
                  </span>
                  <span className="text-[8.5px] sm:text-[9px] font-bold text-white uppercase tracking-wider">
                    in cart
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleIncreaseVariantQty}
                  disabled={currentVariantQuantity >= maxAvailableStock}
                  className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl bg-orange hover:bg-orange-600 text-white flex items-center justify-center transition-all active:scale-90 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs"
                  aria-label="Increase quantity"
                  title={
                    currentVariantQuantity >= maxAvailableStock
                      ? `Maximum available stock reached (${maxAvailableStock} items)`
                      : 'Increase quantity'
                  }
                >
                  <Plus className="w-3.5 h-3.5 stroke-[3]" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={
                  stockStatus.label === 'Out of Stock' || (mounted && !shopDeliveryCheck.allowed)
                }
                className="flex-1 min-w-0 h-[42px] sm:h-[46px] px-2 xs:px-3 sm:px-6 rounded-xl sm:rounded-2xl font-extrabold text-[11px] xs:text-xs sm:text-sm transition-all shadow-md flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer active:scale-98 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed bg-orange hover:bg-orange-600 text-white"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span className="truncate">Add to Cart</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleBuyNow}
              disabled={
                stockStatus.label === 'Out of Stock' || (mounted && !shopDeliveryCheck.allowed)
              }
              className="flex-1 min-w-0 h-[42px] sm:h-[46px] px-2 xs:px-3 sm:px-6 bg-navy hover:bg-navy-hover text-white rounded-xl sm:rounded-2xl font-extrabold text-[11px] xs:text-xs sm:text-sm transition-all shadow-md flex items-center justify-center gap-1 sm:gap-2 cursor-pointer text-center active:scale-98 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-orange shrink-0" />
              <span className="truncate">Buy Now</span>
            </button>

            <button
              type="button"
              onClick={handleToggleWishlist}
              className={`h-[42px] sm:h-[46px] w-[42px] sm:w-[46px] rounded-xl sm:rounded-2xl border transition-all cursor-pointer flex items-center justify-center shrink-0 active:scale-90 ${
                isWishlisted
                  ? 'border-rose-300 bg-rose-50 text-rose-600 shadow-sm'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-rose-600 hover:bg-slate-50'
              }`}
              title={isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
              aria-label={isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
            >
              <Heart
                className={`w-4 h-4 sm:w-5 sm:h-5 transition-transform ${
                  isWishlisted ? 'fill-rose-600 text-rose-600 scale-110' : ''
                }`}
              />
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="h-[42px] sm:h-[46px] w-[42px] sm:w-[46px] rounded-xl sm:rounded-2xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-all cursor-pointer flex items-center justify-center shrink-0"
              title="Share Link"
              aria-label="Share Link"
            >
              {copiedLink ? (
                <Check className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600" />
              ) : (
                <Share2 className="w-4 h-4 sm:w-5 sm:h-5" />
              )}
            </button>
          </div>

          {/* Value Props & Assurance Cards */}
          <div className="grid grid-cols-2 gap-2 pt-2 sm:pt-3 border-t border-slate-100 text-xs">
            <div className="flex items-center gap-2 p-2 sm:p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80">
              <Truck className="w-3.5 h-3.5 text-orange shrink-0" />
              <div>
                <strong className="block text-navy font-bold text-[10.5px] sm:text-[11px] leading-tight">
                  Free Delivery
                </strong>
                <span className="text-[9.5px] sm:text-[10px] text-slate-500 leading-tight">
                  Express courier delivery
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 p-2 sm:p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <div>
                <strong className="block text-navy font-bold text-[10.5px] sm:text-[11px] leading-tight">
                  {productPaymentMode === 'PREPAID_ONLY'
                    ? 'Prepaid Payment Only'
                    : productPaymentMode === 'COD_ONLY'
                      ? 'Cash on Delivery Only'
                      : 'COD & Online Payment'}
                </strong>
                <span className="text-[9.5px] sm:text-[10px] text-slate-500 leading-tight">
                  {productPaymentMode === 'PREPAID_ONLY'
                    ? 'UPI, Cards, NetBanking'
                    : productPaymentMode === 'COD_ONLY'
                      ? 'Pay on doorstep delivery'
                      : 'UPI, Cards & COD available'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* FULL-WIDTH LUXURY TABS: Specifications, Customer Reviews & Shipping Assurances (Amazon / Myntra / Flipkart standard) */}
      <section
        id="product-details-tabs"
        className="pt-6 sm:pt-8 border-t border-slate-200 space-y-5 sm:space-y-6"
      >
        {/* Modern Tab Bar */}
        <div className="flex items-center gap-2 sm:gap-4 border-b border-slate-200 overflow-x-auto pb-px [scrollbar-width:none] [-ms-overflow-style:none]">
          <button
            type="button"
            onClick={() => setActiveTab('specs')}
            className={`pb-3.5 px-3 sm:px-5 text-xs sm:text-sm font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'specs'
                ? 'border-orange text-orange'
                : 'border-transparent text-slate-500 hover:text-navy'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Product Specifications &amp; Details</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            className={`pb-3.5 px-3 sm:px-5 text-xs sm:text-sm font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'reviews'
                ? 'border-orange text-orange'
                : 'border-transparent text-slate-500 hover:text-navy'
            }`}
          >
            <Star className="w-4 h-4" />
            <span>Customer Reviews ({liveReviewCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('shipping')}
            className={`pb-3.5 px-3 sm:px-5 text-xs sm:text-sm font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'shipping'
                ? 'border-orange text-orange'
                : 'border-transparent text-slate-500 hover:text-navy'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>Shipping, Returns &amp; Assurance</span>
          </button>
        </div>

        {/* Tab 1: Product Specifications & Craftsmanship */}
        {activeTab === 'specs' && (
          <div className="pt-1">
            <ProductDescriptionShowcase
              description={product.description}
              variant="full"
              additionalSpecs={specifications}
            />
          </div>
        )}

        {/* Tab 2: Customer Reviews & Ratings */}
        {activeTab === 'reviews' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 pt-1">
            {/* Left: Summary & Write Review Form */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-navy">Customer Rating</h3>
                  <p className="text-[11px] text-slate-400 font-medium">
                    Based on {liveReviewCount} verified reviews
                  </p>
                </div>
                <ProductRating rating={liveRating} reviewCount={liveReviewCount} />
              </div>

              {/* Write Review Form */}
              <form onSubmit={handleAddReview} className="space-y-3">
                <h4 className="font-extrabold text-navy text-xs sm:text-sm">
                  Write a Customer Review
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1 text-[11px]">
                      Your Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Ananya Sharma"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 sm:p-2.5 text-xs text-slate-900 font-medium focus:bg-white focus:border-orange focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-bold mb-1 text-[11px]">
                      Rating
                    </label>
                    <select
                      value={newRating}
                      onChange={(e) => setNewRating(Number(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 sm:p-2.5 text-xs text-slate-900 font-extrabold focus:bg-white focus:border-orange focus:outline-none cursor-pointer"
                    >
                      <option value={5}>⭐⭐⭐⭐⭐ 5 - Excellent</option>
                      <option value={4}>⭐⭐⭐⭐ 4 - Very Good</option>
                      <option value={3}>⭐⭐⭐ 3 - Good</option>
                      <option value={2}>⭐⭐ 2 - Average</option>
                      <option value={1}>⭐ 1 - Poor</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-[11px]">
                    Your Review &amp; Feedback
                  </label>
                  <textarea
                    placeholder="Share details of your experience with fabric, fitting, and delivery..."
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    rows={3}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 sm:p-2.5 text-xs text-slate-900 font-medium focus:bg-white focus:border-orange focus:outline-none"
                    required
                  />
                </div>

                <div className="flex items-center gap-1.5 py-1 px-2.5 bg-orange/10 border border-orange/20 rounded-lg text-orange text-[11px] font-bold">
                  <Coins className="w-3.5 h-3.5 shrink-0" />
                  <span>Verified Review Reward: Earn +1 Jiivaa Coin instantly!</span>
                </div>

                {reviewAlert && (
                  <div
                    className={`p-2.5 rounded-lg text-xs font-semibold ${
                      reviewAlert.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-red-50 text-red-700 border border-red-200'
                    }`}
                  >
                    {reviewAlert.message}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmittingReview}
                  className="px-5 py-2 bg-orange hover:bg-orange/90 disabled:opacity-50 text-white text-xs font-extrabold rounded-lg shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmittingReview ? 'Submitting Review...' : 'Submit Verified Review'}
                </button>
              </form>
            </div>

            {/* Right: Reviews List */}
            <div className="lg:col-span-7 space-y-3">
              <h3 className="text-sm sm:text-base font-extrabold text-navy">
                Verified Reviews ({liveReviewCount})
              </h3>
              {reviewsList.length > 0 ? (
                <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                  {reviewsList.map((r: any) => (
                    <div
                      key={r.id}
                      className="p-3.5 sm:p-4 bg-white border border-slate-200 rounded-xl space-y-1.5 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-navy text-xs sm:text-sm">
                            {r.userName}
                          </span>
                          {r.isVerifiedPurchase && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Verified Buyer
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] sm:text-[11px] text-slate-400 font-medium">
                          {new Date(r.createdAt).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-amber-500 text-xs font-bold">
                        {'★'.repeat(r.rating)}
                        {'☆'.repeat(5 - r.rating)}
                      </div>
                      <p className="text-xs text-slate-600 font-medium leading-relaxed">
                        {r.comment}
                      </p>
                      {r.sellerReply && (
                        <div className="mt-2 p-2.5 bg-slate-50 border border-orange/20 rounded-lg text-[11px] text-slate-600">
                          <span className="font-bold text-orange block mb-0.5">Store Reply:</span>
                          {r.sellerReply}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-200 rounded-2xl space-y-2">
                  <Star className="w-8 h-8 text-amber-400 mx-auto" />
                  <h4 className="text-xs sm:text-sm font-extrabold text-navy">No reviews yet</h4>
                  <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                    Be the first customer to share feedback and review this boutique collection!
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Shipping, Returns & Assurance */}
        {activeTab === 'shipping' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 pt-1">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2 shadow-xs">
              <div className="w-9 h-9 rounded-xl bg-orange/10 text-orange flex items-center justify-center">
                <Truck className="w-5 h-5" />
              </div>
              <h4 className="font-extrabold text-navy text-xs sm:text-sm">
                Express Courier Delivery
              </h4>
              <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                Free shipping on eligible prepaid orders. Dispatched within 24-48 hours via verified
                express couriers with live WhatsApp &amp; SMS tracking.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2 shadow-xs">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <RotateCcw className="w-5 h-5" />
              </div>
              <h4 className="font-extrabold text-navy text-xs sm:text-sm">
                7-Day Easy Returns &amp; Exchange
              </h4>
              <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                If the size doesn’t fit or you’re not satisfied, request an easy doorstep exchange
                or return within 7 days of delivery.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2 shadow-xs">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h4 className="font-extrabold text-navy text-xs sm:text-sm">
                100% Verified Boutique Quality
              </h4>
              <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                Directly sourced from trusted boutiques. Hand-inspected for fabric quality, stitch
                finishing, and exact measurements.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2 shadow-xs">
              <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h4 className="font-extrabold text-navy text-xs sm:text-sm">
                Secure &amp; Protected Checkout
              </h4>
              <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                {productPaymentMode === 'PREPAID_ONLY'
                  ? '100% safe prepaid checkout powered by SSL 256-bit encryption. UPI (GPay, PhonePe), Cards, and NetBanking supported (Prepaid only).'
                  : productPaymentMode === 'COD_ONLY'
                    ? 'Cash on Delivery supported for this product — pay easily when your parcel arrives at your doorstep.'
                    : '100% safe payments powered by SSL 256-bit encryption. UPI (GPay, PhonePe), Cards, NetBanking, and Cash on Delivery supported.'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 1. SIMILAR PRODUCTS SECTION (Category Recommendations) */}
      {similarItems.length > 0 && (
        <section className="space-y-3.5 sm:space-y-4 pt-4 border-t border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 sm:gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 bg-orange/10 border border-orange/20 rounded-full text-orange font-bold text-[10.5px] sm:text-xs uppercase tracking-wider mb-1 sm:mb-1.5">
                <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Handpicked Recommendations</span>
              </div>
              <h2 className="text-lg sm:text-2xl font-black text-navy tracking-tight leading-tight">
                Similar Products You May Like
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 font-medium">
                Popular styles and customer favorites in {product.category?.name || 'fashion'}
              </p>
            </div>
            {product.category?.slug && (
              <Link
                href={`/category/${product.category.slug}`}
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-orange hover:text-orange-600 transition-colors self-start sm:self-auto group"
              >
                <span>View All In {product.category.name}</span>
                <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
            {similarItems.slice(0, 10).map((relProd: any) => (
              <ProductCard key={`sim-${relProd.id}`} product={relProd} />
            ))}
          </div>
        </section>
      )}

      {/* 2. MORE FROM THIS BOUTIQUE (Exclusive Store Collection) */}
      {boutiqueItems.length > 0 && product.shop && (
        <section className="space-y-3.5 sm:space-y-4 pt-6 border-t border-slate-200/90">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 sm:gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 bg-navy/10 border border-navy/20 rounded-full text-navy font-bold text-[10.5px] sm:text-xs uppercase tracking-wider mb-1 sm:mb-1.5">
                <Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-navy" />
                <span>Boutique Showcase</span>
              </div>
              <h2 className="text-lg sm:text-2xl font-black text-navy tracking-tight leading-tight">
                More From {product.shop.name || 'This Boutique'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 font-medium">
                Handcrafted & curated styles directly from{' '}
                {product.shop.city ? `${product.shop.city}, ` : ''}verified boutique partner
              </p>
            </div>
            {product.shop.slug && (
              <Link
                href={`/shop/${product.shop.slug || product.shop.id}`}
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-navy hover:text-orange transition-colors self-start sm:self-auto group"
              >
                <span>Explore Boutique Store</span>
                <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
            {boutiqueItems.slice(0, 5).map((shopProd: any) => (
              <ProductCard key={`shop-${shopProd.id}`} product={shopProd} />
            ))}
          </div>
        </section>
      )}

      {/* 3. TRENDING PICKS & BESTSELLERS ACROSS JIIVAAKART */}
      {trendingItems.length > 0 && (
        <section className="space-y-3.5 sm:space-y-4 pt-6 border-t border-slate-200/90">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 sm:gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 bg-amber-500/10 border border-amber-500/20 rounded-full text-amber-700 font-bold text-[10.5px] sm:text-xs uppercase tracking-wider mb-1 sm:mb-1.5">
                <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-500" />
                <span>Trending Now</span>
              </div>
              <h2 className="text-lg sm:text-2xl font-black text-navy tracking-tight leading-tight">
                Trending Styles & Best Sellers
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 font-medium">
                Most loved picks across Indian fashion boutiques this week
              </p>
            </div>
            <Link
              href="/shop?filter=trending"
              className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-orange hover:text-orange-600 transition-colors self-start sm:self-auto group"
            >
              <span>Explore All Trending</span>
              <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 group-hover:translate-x-0.5 transition-transform" />
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
            {trendingItems.slice(0, 5).map((trendProd: any) => (
              <ProductCard key={`trend-${trendProd.id}`} product={trendProd} />
            ))}
          </div>
        </section>
      )}

      {/* 4. CONTINUOUS DISCOVERY FEED (Amazon / Flipkart / Myntra / Meesho style) */}
      {allDiscoveryProducts.length > 0 && (
        <section className="space-y-4 sm:space-y-5 pt-8 pb-4 border-t-2 border-slate-200">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 bg-orange/10 border border-orange/20 rounded-full text-orange font-bold text-[10.5px] sm:text-xs uppercase tracking-wider mb-1 sm:mb-1.5">
                <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Endless Discovery</span>
              </div>
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-navy tracking-tight leading-tight">
                Explore More For You
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 font-medium mt-0.5">
                Customers who viewed this product also loved exploring these curated styles
              </p>
            </div>

            {/* Interactive Filter Pills */}
            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none]">
              {[
                { id: 'all', label: '🔥 All For You' },
                { id: 'top_rated', label: '⭐ Top Rated' },
                { id: 'deals', label: '🏷️ 25%+ Off' },
                { id: 'under_999', label: '💰 Under ₹999' },
                { id: 'under_499', label: '✨ Under ₹499' },
              ].map((filterTab) => (
                <button
                  key={filterTab.id}
                  type="button"
                  onClick={() => {
                    setExploreFilter(filterTab.id as any);
                    setVisibleExploreCount(10);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer active:scale-95 ${
                    exploreFilter === filterTab.id
                      ? 'bg-navy text-white shadow-xs ring-2 ring-navy/20'
                      : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {filterTab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Product Discovery Grid */}
          {displayedExploreProducts.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3.5">
              {displayedExploreProducts.map((expProd: any) => (
                <ProductCard key={`exp-${expProd.id}`} product={expProd} />
              ))}
            </div>
          ) : (
            <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 p-6">
              <p className="text-sm font-bold text-slate-600">
                No styles match this quick filter right now.
              </p>
              <button
                type="button"
                onClick={() => setExploreFilter('all')}
                className="mt-3 px-4 py-2 bg-orange text-white text-xs font-bold rounded-xl hover:bg-orange-600 transition-all cursor-pointer"
              >
                Show All Recommended Styles
              </button>
            </div>
          )}

          {/* Load More Button or Completion Banner */}
          {filteredExploreProducts.length > visibleExploreCount ? (
            <div className="pt-4 flex flex-col items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleExploreCount((prev) => prev + 10)}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-white hover:bg-orange text-navy-900 hover:text-white font-extrabold text-xs sm:text-sm rounded-2xl border-2 border-slate-200 hover:border-orange shadow-sm hover:shadow-md transition-all active:scale-98 cursor-pointer"
              >
                <span>
                  Load More Styles ({filteredExploreProducts.length - visibleExploreCount} More)
                </span>
                <ChevronDown className="w-4 h-4" />
              </button>
              <p className="text-[11px] text-slate-400 font-semibold">
                Showing {displayedExploreProducts.length} of {filteredExploreProducts.length}{' '}
                curated products
              </p>
            </div>
          ) : (
            displayedExploreProducts.length > 0 && (
              <div className="pt-4 pb-2 text-center">
                <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-100 text-slate-600 text-xs font-bold">
                  <span>🎉 You&apos;ve explored all recommendations in this filter!</span>
                </span>
              </div>
            )
          )}

          {/* Bottom Quick-Category Discovery Strip */}
          <div className="mt-8 rounded-2xl bg-gradient-to-r from-navy-900 via-navy-800 to-navy-900 p-5 sm:p-6 text-white shadow-md flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-center sm:text-left">
              <h3 className="text-base sm:text-lg font-black text-white">
                Looking for something else?
              </h3>
              <p className="text-xs text-white/80 mt-0.5">
                Explore thousands of local boutique fashion styles across India.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                href="/category/men"
                className="px-3.5 py-1.5 bg-white/10 hover:bg-white hover:text-navy-900 text-white font-bold text-xs rounded-xl border border-white/20 transition-all backdrop-blur-xs"
              >
                Men
              </Link>
              <Link
                href="/category/women"
                className="px-3.5 py-1.5 bg-white/10 hover:bg-white hover:text-navy-900 text-white font-bold text-xs rounded-xl border border-white/20 transition-all backdrop-blur-xs"
              >
                Women
              </Link>
              <Link
                href="/category/kids"
                className="px-3.5 py-1.5 bg-white/10 hover:bg-white hover:text-navy-900 text-white font-bold text-xs rounded-xl border border-white/20 transition-all backdrop-blur-xs"
              >
                Kids
              </Link>
              <Link
                href="/shop"
                className="px-3.5 py-1.5 bg-white/10 hover:bg-white hover:text-navy-900 text-white font-bold text-xs rounded-xl border border-white/20 transition-all backdrop-blur-xs"
              >
                Boutiques
              </Link>
              <Link
                href="/shop"
                className="px-4 py-1.5 bg-orange hover:bg-orange-600 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all active:scale-95"
              >
                Explore All →
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* DYNAMIC CATEGORY SIZE GUIDE DRAWER */}
      <Drawer
        open={isSizeGuideOpen}
        onClose={() => setIsSizeGuideOpen(false)}
        title="Size Chart & Fit Guide"
      >
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 bg-white text-slate-800 space-y-4 text-xs">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-navy text-white">
              {isFootwear
                ? 'Footwear Conversion Guide'
                : isBottomwear
                  ? 'Bottomwear & Waist Guide'
                  : isKids
                    ? "Kids' Growth & Fit Guide"
                    : 'Apparel Standard Fit Guide'}
            </span>
            <p className="text-slate-600 font-medium leading-relaxed">
              {isFootwear
                ? 'International Footwear Conversion Chart (UK / IND, US, Euro EU & Foot Length in CM):'
                : 'Standard Indian sizing measurements in inches for this product category:'}
            </p>
          </div>

          {isFootwear ? (
            (() => {
              const catText = `${product.category?.name || ''} ${product.name || ''}`.toLowerCase();
              const footwearGroup = isKids
                ? 'KIDS'
                : catText.includes('women') || catText.includes('heel') || catText.includes('flat')
                  ? 'WOMEN'
                  : 'MEN';
              const rows = FOOTWEAR_CONVERSION_CHART[footwearGroup];
              return (
                <div className="space-y-3">
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
                    <table className="w-full text-left text-xs border-collapse text-slate-700 bg-white">
                      <thead className="bg-slate-100 text-navy font-extrabold">
                        <tr>
                          <th className="p-2.5 border-r border-b border-slate-200">UK / IND</th>
                          <th className="p-2.5 border-r border-b border-slate-200">US Size</th>
                          <th className="p-2.5 border-r border-b border-slate-200">Euro (EU)</th>
                          <th className="p-2.5 border-b border-slate-200">Foot Length (CM)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {rows.map((r) => (
                          <tr key={r.uk} className="even:bg-slate-50/70">
                            <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">
                              {r.uk}
                            </td>
                            <td className="p-2.5 border-r border-slate-200 text-slate-700">
                              {r.us}
                            </td>
                            <td className="p-2.5 border-r border-slate-200 text-slate-700">
                              {r.eu}
                            </td>
                            <td className="p-2.5 text-slate-700 font-semibold">{r.cm}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[11px] text-slate-600 bg-orange/5 border border-orange/20 rounded-xl p-3 leading-relaxed">
                    <strong className="text-navy">Fit Tip:</strong> Stand barefoot on a sheet of
                    paper against a wall, mark the longest toe, and measure heel-to-toe length in
                    centimeters (CM) to pick your exact UK/US/EU size.
                  </p>
                </div>
              );
            })()
          ) : isBottomwear ? (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
              <table className="w-full text-left text-xs border-collapse text-slate-700 bg-white">
                <thead className="bg-slate-100 text-navy font-extrabold">
                  <tr>
                    <th className="p-2.5 border-r border-b border-slate-200">Waist (Inches)</th>
                    <th className="p-2.5 border-r border-b border-slate-200">Hip (Inches)</th>
                    <th className="p-2.5 border-r border-b border-slate-200">Thigh (Inches)</th>
                    <th className="p-2.5 border-b border-slate-200">Length (Inches)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">28</td>
                    <td className="p-2.5 border-r border-slate-200">36 in</td>
                    <td className="p-2.5 border-r border-slate-200">21 in</td>
                    <td className="p-2.5">39 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">30</td>
                    <td className="p-2.5 border-r border-slate-200">38 in</td>
                    <td className="p-2.5 border-r border-slate-200">22 in</td>
                    <td className="p-2.5">40 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">32</td>
                    <td className="p-2.5 border-r border-slate-200">40 in</td>
                    <td className="p-2.5 border-r border-slate-200">23 in</td>
                    <td className="p-2.5">40 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">34</td>
                    <td className="p-2.5 border-r border-slate-200">42 in</td>
                    <td className="p-2.5 border-r border-slate-200">24 in</td>
                    <td className="p-2.5">41 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">36</td>
                    <td className="p-2.5 border-r border-slate-200">44 in</td>
                    <td className="p-2.5 border-r border-slate-200">25 in</td>
                    <td className="p-2.5">41 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">38</td>
                    <td className="p-2.5 border-r border-slate-200">46 in</td>
                    <td className="p-2.5 border-r border-slate-200">26 in</td>
                    <td className="p-2.5">42 in</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : isKids ? (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
              <table className="w-full text-left text-xs border-collapse text-slate-700 bg-white">
                <thead className="bg-slate-100 text-navy font-extrabold">
                  <tr>
                    <th className="p-2.5 border-r border-b border-slate-200">Age Group</th>
                    <th className="p-2.5 border-r border-b border-slate-200">Chest</th>
                    <th className="p-2.5 border-r border-b border-slate-200">Height (cm)</th>
                    <th className="p-2.5 border-b border-slate-200">Weight (kg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">
                      0-6 Months
                    </td>
                    <td className="p-2.5 border-r border-slate-200">18 in</td>
                    <td className="p-2.5 border-r border-slate-200">60-68 cm</td>
                    <td className="p-2.5">4-7 kg</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">
                      1-2 Years
                    </td>
                    <td className="p-2.5 border-r border-slate-200">20 in</td>
                    <td className="p-2.5 border-r border-slate-200">80-90 cm</td>
                    <td className="p-2.5">10-13 kg</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">
                      3-4 Years
                    </td>
                    <td className="p-2.5 border-r border-slate-200">22 in</td>
                    <td className="p-2.5 border-r border-slate-200">98-104 cm</td>
                    <td className="p-2.5">15-18 kg</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">
                      5-6 Years
                    </td>
                    <td className="p-2.5 border-r border-slate-200">24 in</td>
                    <td className="p-2.5 border-r border-slate-200">110-116 cm</td>
                    <td className="p-2.5">19-22 kg</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">
                      7-8 Years
                    </td>
                    <td className="p-2.5 border-r border-slate-200">26 in</td>
                    <td className="p-2.5 border-r border-slate-200">122-128 cm</td>
                    <td className="p-2.5">23-27 kg</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
              <table className="w-full text-left text-xs border-collapse text-slate-700 bg-white">
                <thead className="bg-slate-100 text-navy font-extrabold">
                  <tr>
                    <th className="p-2.5 border-r border-b border-slate-200">Size</th>
                    <th className="p-2.5 border-r border-b border-slate-200">Chest / Bust</th>
                    <th className="p-2.5 border-r border-b border-slate-200">Waist</th>
                    <th className="p-2.5 border-b border-slate-200">Length</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">XS</td>
                    <td className="p-2.5 border-r border-slate-200">34-36 in</td>
                    <td className="p-2.5 border-r border-slate-200">28-30 in</td>
                    <td className="p-2.5">27 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">S</td>
                    <td className="p-2.5 border-r border-slate-200">36-38 in</td>
                    <td className="p-2.5 border-r border-slate-200">30-32 in</td>
                    <td className="p-2.5">28 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">M</td>
                    <td className="p-2.5 border-r border-slate-200">38-40 in</td>
                    <td className="p-2.5 border-r border-slate-200">32-34 in</td>
                    <td className="p-2.5">29 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">L</td>
                    <td className="p-2.5 border-r border-slate-200">40-42 in</td>
                    <td className="p-2.5 border-r border-slate-200">34-36 in</td>
                    <td className="p-2.5">30 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">XL</td>
                    <td className="p-2.5 border-r border-slate-200">42-44 in</td>
                    <td className="p-2.5 border-r border-slate-200">36-38 in</td>
                    <td className="p-2.5">31 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">
                      XXL
                    </td>
                    <td className="p-2.5 border-r border-slate-200">44-46 in</td>
                    <td className="p-2.5 border-r border-slate-200">38-40 in</td>
                    <td className="p-2.5">32 in</td>
                  </tr>
                  <tr className="even:bg-slate-50/70">
                    <td className="p-2.5 border-r border-slate-200 font-extrabold text-navy">
                      3XL
                    </td>
                    <td className="p-2.5 border-r border-slate-200">46-48 in</td>
                    <td className="p-2.5 border-r border-slate-200">40-42 in</td>
                    <td className="p-2.5">32 in</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Drawer>
    </div>
  );
}
