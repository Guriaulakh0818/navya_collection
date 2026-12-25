'use client';

import { useEffect, useRef } from 'react';

import { syncVisitorInterestsWithUser } from '@/frontend/lib/browse-interests';
import { useAuth } from '@/providers/auth-provider';
import { useCartStore } from '@/stores/cart.store';
import { useWishlistStore } from '@/stores/wishlist.store';

/**
 * CartSyncProvider Component
 *
 * Listens to authentication state changes. When a customer logs in,
 * it automatically merges guest localStorage cart & wishlist with database PostgreSQL records,
 * refreshes Zustand stores, and switches to active server mode.
 */
export function CartSyncProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const hasMergedRef = useRef(false);
  const wasAuthRef = useRef(false);

  useEffect(() => {
    if (isLoading) return;

    if (isAuthenticated) {
      wasAuthRef.current = true;
      if (!hasMergedRef.current) {
        hasMergedRef.current = true;
        syncVisitorInterestsWithUser();

        // Perform guest merge ONLY if stores are currently in guest mode, otherwise simply fetch server cart
        const cartState = useCartStore.getState();
        if (cartState.isGuest) {
          cartState.mergeGuestCart();
        } else {
          cartState.fetchCart();
        }

        const wishlistState = useWishlistStore.getState();
        if (wishlistState.isGuest) {
          wishlistState.mergeGuestWishlist();
        } else {
          wishlistState.fetchWishlist();
        }

        // Restore pending cart item if user tried to add to cart while unauthenticated
        if (typeof window !== 'undefined') {
          const rawPending = sessionStorage.getItem('jiivaa_pending_cart_item');
          if (rawPending) {
            try {
              const pending = JSON.parse(rawPending);
              sessionStorage.removeItem('jiivaa_pending_cart_item');
              if (pending && pending.productId) {
                setTimeout(async () => {
                  await useCartStore.getState().addItem({
                    productId: pending.productId,
                    variantId: pending.variantId || null,
                    name: pending.name || pending.productName || 'Boutique Product',
                    productName: pending.productName || pending.name || 'Boutique Product',
                    productSlug: pending.productSlug,
                    variantName: pending.variantName || null,
                    size: pending.size || null,
                    color: pending.color || null,
                    sku: pending.sku || pending.productId,
                    price: Number(pending.price || 0),
                    compareAtPrice: pending.compareAtPrice ? Number(pending.compareAtPrice) : null,
                    quantity: pending.quantity || 1,
                    availableStock:
                      typeof pending.availableStock === 'number' ? pending.availableStock : 99,
                    image: pending.image,
                    shopId: pending.shopId || 'jiivaakart-boutique',
                    shopName: pending.shopName || 'JiivaaKart Boutique',
                    shopSlug: pending.shopSlug || '',
                    shopLogo: pending.shopLogo,
                  });

                  if (pending.buyNow) {
                    window.location.href = '/checkout';
                  }
                }, 350);
              }
            } catch (err) {
              console.warn('Failed to restore pending cart item:', err);
            }
          }
        }

        // Restore pending wishlist item if user tried to add to wishlist while unauthenticated
        if (typeof window !== 'undefined') {
          const rawPendingWishlist = sessionStorage.getItem('jiivaa_pending_wishlist_item');
          if (rawPendingWishlist) {
            try {
              const pendingW = JSON.parse(rawPendingWishlist);
              sessionStorage.removeItem('jiivaa_pending_wishlist_item');
              if (pendingW && pendingW.productId) {
                setTimeout(async () => {
                  await useWishlistStore.getState().addItem({
                    productId: pendingW.productId,
                    variantId: pendingW.variantId || null,
                    name: pendingW.name || 'Boutique Product',
                    slug: pendingW.slug || '',
                    price: Number(pendingW.price || 0),
                    compareAtPrice: pendingW.compareAtPrice
                      ? Number(pendingW.compareAtPrice)
                      : null,
                    image: pendingW.image || '',
                    inStock: pendingW.inStock !== false,
                    categoryName: pendingW.categoryName || null,
                    shopId: pendingW.shopId,
                    shopName: pendingW.shopName,
                    shopSlug: pendingW.shopSlug,
                    shopLogo: pendingW.shopLogo,
                    selectedSize: pendingW.selectedSize || null,
                    selectedColor: pendingW.selectedColor || null,
                    variantName: pendingW.variantName || null,
                  });
                }, 350);
              }
            } catch (err) {
              console.warn('Failed to restore pending wishlist item:', err);
            }
          }
        }
      }
    } else {
      hasMergedRef.current = false;
      wasAuthRef.current = false;
      // Clear any persisted localStorage cart/wishlist whenever the user is unauthenticated
      // so stale items from expired or logged-out sessions never appear while logged out.
      useCartStore.getState().resetLocalCart();
      useWishlistStore.getState().resetLocalWishlist();
    }
  }, [isAuthenticated, isLoading]);

  return <>{children}</>;
}
