import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CartSyncProvider } from '../../src/frontend/providers/cart-sync-provider';
import { useCartStore } from '../../src/frontend/stores/cart.store';
import { useWishlistStore } from '../../src/frontend/stores/wishlist.store';

const { mockUseAuth } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
}));

vi.mock('@/providers/auth-provider', () => ({
  useAuth: mockUseAuth,
}));

describe('Cart & Wishlist Stale State Reset on Unauthenticated Load', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('clears stale persisted cart and wishlist items when user is logged out even after a fresh reload', async () => {
    // Seed stale cart & wishlist as if left over from an expired session in browser storage
    localStorage.setItem(
      'cart-storage',
      JSON.stringify({
        state: {
          items: [
            { id: 'c1', productId: 'p1', name: 'Shoes', price: 2900, quantity: 1 },
            { id: 'c2', productId: 'p2', name: 'Trouser', price: 749, quantity: 1 },
            { id: 'c3', productId: 'p3', name: 'Shirt', price: 449, quantity: 1 },
          ],
          isGuest: false,
        },
        version: 0,
      }),
    );
    localStorage.setItem(
      'wishlist-storage',
      JSON.stringify({
        state: {
          items: [
            {
              productId: 'p1',
              name: 'Shoes',
              slug: 'shoes',
              price: 2900,
              image: '',
              inStock: true,
            },
          ],
          isGuest: false,
        },
        version: 0,
      }),
    );

    useCartStore.setState({
      items: [
        { id: 'c1', productId: 'p1', name: 'Shoes', price: 2900, quantity: 1 },
        { id: 'c2', productId: 'p2', name: 'Trouser', price: 749, quantity: 1 },
        { id: 'c3', productId: 'p3', name: 'Shirt', price: 449, quantity: 1 },
      ],
      itemCount: 3,
      isGuest: false,
    });
    useWishlistStore.setState({
      items: [
        {
          productId: 'p1',
          name: 'Shoes',
          slug: 'shoes',
          price: 2900,
          image: '',
          inStock: true,
        },
      ],
      count: 1,
      isGuest: false,
    });

    // Pending cart item saved before login redirect must survive unauthenticated cleanup
    sessionStorage.setItem(
      'jiivaa_pending_cart_item',
      JSON.stringify({ productId: 'p99', quantity: 1 }),
    );

    mockUseAuth.mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: false,
    });

    render(
      <CartSyncProvider>
        <div>Storefront</div>
      </CartSyncProvider>,
    );

    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(0);
      expect(useCartStore.getState().itemCount).toBe(0);
      expect(useWishlistStore.getState().items).toHaveLength(0);
    });

    expect(localStorage.getItem('cart-storage')).toBeNull();
    expect(localStorage.getItem('wishlist-storage')).toBeNull();
    expect(sessionStorage.getItem('jiivaa_pending_cart_item')).not.toBeNull();
  });

  it('does not clear cart while auth session is still loading', () => {
    useCartStore.setState({
      items: [{ id: 'c1', productId: 'p1', name: 'Shoes', price: 2900, quantity: 1 }],
      itemCount: 1,
      isGuest: false,
    });

    mockUseAuth.mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: true,
    });

    render(
      <CartSyncProvider>
        <div>Loading</div>
      </CartSyncProvider>,
    );

    expect(useCartStore.getState().items).toHaveLength(1);
  });
});
