'use client';

import { Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import type { Product } from '@/features/products/types/product.types';
import { useToast } from '@/providers';
import { trackMetaAddToCart } from '@/shared/utils/meta-pixel';
import { useAuthStore, useCartStore } from '@/stores';

type AddToCartButtonProps = {
  product: Product;
  className?: string;
  disabled?: boolean;
  compact?: boolean;
};

export function AddToCartButton({ product, className, disabled, compact }: AddToCartButtonProps) {
  const [mounted, setMounted] = useState(false);
  const items = useCartStore((s) => s.items);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const { toast } = useToast();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Find all cart items matching this product
  const matchingCartItems = useMemo(() => {
    if (!mounted || !product?.id) return [];
    return items.filter((item) => item.productId === product.id);
  }, [items, product?.id, mounted]);

  // Target variant resolution: prefer explicitly showcased variant, then variant already in cart, else first in-stock
  const defaultVariant = useMemo(() => {
    if (!product?.variants || product.variants.length === 0) return null;
    const preselectedId = (product as any).preselectedVariantId;
    if (preselectedId) {
      const explicit = product.variants.find((v) => v.id === preselectedId);
      if (explicit && Number((explicit as any).availableStock ?? explicit.stock ?? 0) > 0) {
        return explicit;
      }
    }
    for (const ci of matchingCartItems) {
      if (ci.variantId) {
        const match = product.variants.find((v) => v.id === ci.variantId);
        if (match) return match;
      }
    }
    return (
      product.variants.find((v) => Number((v as any).availableStock ?? v.stock ?? 0) > 0) ||
      product.variants[0]
    );
  }, [product, matchingCartItems]);

  const cartItem = useMemo(() => {
    if (matchingCartItems.length === 0) return undefined;
    if (defaultVariant?.id) {
      return (
        matchingCartItems.find((i) => i.variantId === defaultVariant.id) || matchingCartItems[0]
      );
    }
    return matchingCartItems.find((i) => !i.variantId) || matchingCartItems[0];
  }, [matchingCartItems, defaultVariant?.id]);

  const currentQuantity = cartItem?.quantity || 0;

  // Determine realistic available stock
  const rawStock =
    (defaultVariant as any)?.availableStock ?? defaultVariant?.stock ?? product?.stock;
  const maxStock = useMemo(() => {
    const numericProductStock =
      rawStock !== undefined && rawStock !== null && Number.isFinite(Number(rawStock))
        ? Math.max(0, Math.min(Math.floor(Number(rawStock)), 99))
        : null;
    const numericCartStock =
      typeof cartItem?.availableStock === 'number' && Number.isFinite(cartItem.availableStock)
        ? Math.max(0, Math.min(Math.floor(cartItem.availableStock), 99))
        : null;

    if (numericProductStock !== null && numericCartStock !== null) {
      return Math.min(numericProductStock, numericCartStock);
    }
    if (numericProductStock !== null) return numericProductStock;
    if (numericCartStock !== null) return numericCartStock;
    return 99;
  }, [cartItem?.availableStock, rawStock]);

  const isOutOfStock = Boolean(
    maxStock <= 0 ||
    (product?.stock !== undefined &&
      Number(product.stock) <= 0 &&
      (!product?.variants ||
        product.variants.length === 0 ||
        product.variants.every((v) => Number((v as any).availableStock ?? v.stock ?? 0) <= 0))),
  );

  const isMaxReached = currentQuantity >= maxStock;

  if (!product?.id) return null;

  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isOutOfStock) {
      toast?.('This item is currently out of stock.', 'error');
      return;
    }

    if (isMaxReached) {
      toast?.(`Maximum available stock (${maxStock} units) already in your cart.`, 'info');
      return;
    }

    const authUser = useAuthStore.getState().user;
    if (!authUser?.id) {
      if (typeof window !== 'undefined') {
        const imgUrl =
          defaultVariant?.imageUrl ||
          defaultVariant?.image ||
          (product as any).image ||
          product.images?.find((i: any) => i.isPrimary)?.imageUrl ||
          product.images?.find((i: any) => i.isPrimary)?.url ||
          product.images?.[0]?.imageUrl ||
          product.images?.[0]?.url;

        const shopInfo = (product as any).shop || {};
        const price = Number(defaultVariant?.price ?? product.price ?? 0);
        const compareAtPrice = defaultVariant?.compareAtPrice
          ? Number(defaultVariant.compareAtPrice)
          : product.compareAtPrice
            ? Number(product.compareAtPrice)
            : null;

        const variantName = defaultVariant
          ? defaultVariant.name ||
            `${defaultVariant.color || ''} ${defaultVariant.size || ''}`.trim() ||
            null
          : null;

        const pendingItem = {
          productId: product.id,
          variantId: defaultVariant?.id || null,
          name: variantName ? `${product.name} - ${variantName}` : product.name,
          productName: product.name,
          productSlug: product.slug,
          variantName: variantName,
          size: defaultVariant?.size || null,
          color: defaultVariant?.color || null,
          sku: defaultVariant?.sku || product.sku,
          price: price,
          compareAtPrice: compareAtPrice,
          quantity: 1,
          availableStock: maxStock,
          image: imgUrl,
          shopId: shopInfo.id || 'jiivaakart-boutique',
          shopName: shopInfo.name || 'JiivaaKart Boutique',
          shopSlug: shopInfo.slug || '',
          shopLogo: shopInfo.logo,
          buyNow: false,
        };
        sessionStorage.setItem('jiivaa_pending_cart_item', JSON.stringify(pendingItem));
        const returnPath = window.location.pathname + window.location.search;
        window.location.href = `/login?redirect=${encodeURIComponent(returnPath)}&reason=cart`;
      }
      return;
    }

    const imgUrl =
      defaultVariant?.imageUrl ||
      defaultVariant?.image ||
      (product as any).image ||
      product.images?.find((i: any) => i.isPrimary)?.imageUrl ||
      product.images?.find((i: any) => i.isPrimary)?.url ||
      product.images?.[0]?.imageUrl ||
      product.images?.[0]?.url;

    const shopInfo = (product as any).shop || {};

    const price = Number(defaultVariant?.price ?? product.price ?? 0);
    const compareAtPrice = defaultVariant?.compareAtPrice
      ? Number(defaultVariant.compareAtPrice)
      : product.compareAtPrice
        ? Number(product.compareAtPrice)
        : null;

    const variantName = defaultVariant
      ? defaultVariant.name ||
        `${defaultVariant.color || ''} ${defaultVariant.size || ''}`.trim() ||
        null
      : null;

    trackMetaAddToCart({
      contentId: product.id,
      contentName: variantName ? `${product.name} - ${variantName}` : product.name,
      value: price,
      quantity: 1,
    });

    await addItem({
      productId: product.id,
      variantId: defaultVariant?.id || null,
      name: variantName ? `${product.name} - ${variantName}` : product.name,
      productName: product.name,
      productSlug: product.slug,
      variantName: variantName,
      size: defaultVariant?.size || null,
      color: defaultVariant?.color || null,
      sku: defaultVariant?.sku || product.sku,
      price: price,
      compareAtPrice: compareAtPrice,
      quantity: 1,
      availableStock: maxStock,
      image: imgUrl,
      shopId: shopInfo.id || 'jiivaakart-boutique',
      shopName: shopInfo.name || 'JiivaaKart Boutique',
      shopSlug: shopInfo.slug || '',
      shopLogo: shopInfo.logo,
    });
  };

  const handleDecrease = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!cartItem) return;

    if (currentQuantity <= 1) {
      await removeItem(cartItem.id, cartItem.variantId);
    } else {
      // If previous quantity was inflated beyond maxStock (e.g. 62), clamp down to maxStock - 1
      const targetQty = currentQuantity > maxStock ? maxStock - 1 : currentQuantity - 1;
      await updateQuantity(cartItem.id, Math.max(1, targetQty));
    }
  };

  const handleIncrease = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!cartItem) return;

    const authUser = useAuthStore.getState().user;
    if (!authUser?.id) {
      if (typeof window !== 'undefined') {
        const returnPath = window.location.pathname + window.location.search;
        window.location.href = `/login?redirect=${encodeURIComponent(returnPath)}&reason=cart`;
      }
      return;
    }

    if (isMaxReached) {
      toast?.(`Maximum available stock (${maxStock} units) reached for this product.`, 'info');
      return;
    }

    await updateQuantity(cartItem.id, currentQuantity + 1);
  };

  // If item is already in cart, show interactive quantity controller
  if (cartItem && currentQuantity > 0) {
    if (compact) {
      return (
        <div
          className={`inline-flex items-center justify-between rounded-lg sm:rounded-xl bg-navy text-white px-1 py-0.5 border border-navy-700 shadow-2xs h-7 sm:h-8 shrink-0 ${className || ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleDecrease}
            className="h-5 w-5 sm:h-6 sm:w-6 rounded-md bg-navy-600 hover:bg-orange text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
            aria-label="Decrease quantity"
            title="Decrease quantity"
          >
            <Minus className="h-2.5 w-2.5 sm:h-3 sm:w-3 stroke-[3]" />
          </button>

          <span className="font-heading text-[11px] sm:text-xs font-black text-white px-1.5 select-none tracking-wider">
            {currentQuantity}
          </span>

          <button
            type="button"
            onClick={handleIncrease}
            disabled={isMaxReached}
            className={`h-5 w-5 sm:h-6 sm:w-6 rounded-md text-white flex items-center justify-center transition-all active:scale-95 shrink-0 shadow-2xs ${
              isMaxReached
                ? 'opacity-35 cursor-not-allowed bg-slate-600'
                : 'bg-orange hover:bg-orange-600 cursor-pointer'
            }`}
            aria-label="Increase quantity"
            title={isMaxReached ? `Maximum limit of ${maxStock} reached` : 'Increase quantity'}
          >
            <Plus className="h-2.5 w-2.5 sm:h-3 sm:w-3 stroke-[3]" />
          </button>
        </div>
      );
    }

    return (
      <div
        className={`w-full flex items-center justify-between rounded-xl bg-navy text-white px-1 py-0.5 border border-navy-700 shadow-sm h-8 sm:h-9 ${className || ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={handleDecrease}
          className="h-6 w-6 sm:h-7 sm:w-7 rounded-lg bg-navy-600 hover:bg-orange text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
          aria-label="Decrease quantity"
          title="Decrease quantity"
        >
          <Minus className="h-3 w-3 stroke-[3]" />
        </button>

        <span className="font-heading text-xs sm:text-sm font-black text-white px-2 select-none tracking-wider">
          {currentQuantity}
        </span>

        <button
          type="button"
          onClick={handleIncrease}
          disabled={isMaxReached}
          className={`h-6 w-6 sm:h-7 sm:w-7 rounded-lg text-white flex items-center justify-center transition-all active:scale-95 shrink-0 shadow-xs ${
            isMaxReached
              ? 'opacity-35 cursor-not-allowed bg-slate-600'
              : 'bg-orange hover:bg-orange-600 cursor-pointer'
          }`}
          aria-label="Increase quantity"
          title={isMaxReached ? `Maximum limit of ${maxStock} reached` : 'Increase quantity'}
        >
          <Plus className="h-3 w-3 stroke-[3]" />
        </button>
      </div>
    );
  }

  if (compact) {
    return (
      <button
        type="button"
        className={`inline-flex items-center justify-center gap-1 rounded-lg sm:rounded-xl bg-orange hover:bg-orange-600 text-white font-extrabold text-[11px] sm:text-xs h-7 sm:h-8 px-2.5 sm:px-3 shadow-2xs hover:shadow-xs transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 ${className || ''}`}
        onClick={handleAddToCart}
        disabled={disabled || isOutOfStock}
        aria-label={`Add ${product.name} to cart`}
      >
        <Plus className="w-3.5 h-3.5 stroke-[3]" />
        <span>{isOutOfStock ? 'Out of Stock' : 'Add'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`w-full rounded-xl bg-orange hover:bg-orange-600 text-white font-bold text-[11px] sm:text-xs h-8 sm:h-9 py-1.5 px-3 shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${className || ''}`}
      onClick={handleAddToCart}
      disabled={disabled || isOutOfStock}
    >
      {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
    </button>
  );
}
