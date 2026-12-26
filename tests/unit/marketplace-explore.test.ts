import { describe, expect, it } from 'vitest';

import { matchesExploreFilter } from '../../src/frontend/features/marketplace/services/marketplace-data';
import { expandProductsForStorefront } from '../../src/shared/utils/product-showcase';

describe('Marketplace Endless Discovery Feed & Auto-Expansion', () => {
  it('auto-expands multi-color products with distinct photos when enableAutoDiscoveryExpansion is true', () => {
    const product = {
      id: 'p-multi-1',
      name: 'Women Designer Hobo Bag',
      slug: 'women-designer-hobo-bag',
      price: 699,
      stock: 40,
      variantShowcaseMode: 'NONE',
      boostSplitCount: 1,
      images: [{ imageUrl: 'https://example.com/black.jpg' }],
      variants: [
        { id: 'v1', color: 'Black', stock: 20, imageUrl: 'https://example.com/black.jpg' },
        { id: 'v2', color: 'Beige', stock: 20, imageUrl: 'https://example.com/beige.jpg' },
      ],
    };

    const defaultCards = expandProductsForStorefront([product]);
    expect(defaultCards.length).toBe(1);

    const exploreCards = expandProductsForStorefront([product], {
      enableAutoDiscoveryExpansion: true,
    });
    expect(exploreCards.length).toBe(2);
    expect(new Set(exploreCards.map((c) => c.showcaseKey)).size).toBe(2);
    expect(exploreCards.map((c) => c.preselectedColor)).toEqual(['Black', 'Beige']);
  });

  it('auto-expands 3+ gallery image products into 2x angle cards when enableAutoDiscoveryExpansion is true', () => {
    const product = {
      id: 'p-angle-1',
      name: 'Men Cotton Checked Shirt',
      slug: 'men-cotton-checked-shirt',
      price: 899,
      stock: 20,
      variantShowcaseMode: 'NONE',
      boostSplitCount: 1,
      images: [
        { imageUrl: 'https://example.com/img1.jpg' },
        { imageUrl: 'https://example.com/img2.jpg' },
        { imageUrl: 'https://example.com/img3.jpg' },
      ],
      variants: [],
    };

    const defaultCards = expandProductsForStorefront([product]);
    expect(defaultCards.length).toBe(1);

    const exploreCards = expandProductsForStorefront([product], {
      enableAutoDiscoveryExpansion: true,
    });
    expect(exploreCards.length).toBe(2);
    expect(exploreCards[0].showcaseKey).toBe('p-angle-1');
    expect(exploreCards[1].showcaseKey).toBe('p-angle-1::boost::1');
  });

  it('filters explore products accurately by quick filter tabs', () => {
    const budgetHandbag = {
      name: 'Trendy Women Hobo Purse',
      price: 399,
      category: { name: 'Handbags', slug: 'women-handbags' },
    };
    const kidsKurti = {
      name: 'Girls Pink Printed Kurti',
      price: 699,
      category: { name: 'Ethnic Wear', slug: 'girls-ethnic-wear' },
    };
    const menShoes = {
      name: 'Men Running Sports Shoes',
      price: 1199,
      category: { name: 'Sports Shoes', slug: 'fw-men-sports' },
    };

    expect(matchesExploreFilter(budgetHandbag, 'all')).toBe(true);
    expect(matchesExploreFilter(budgetHandbag, 'under_499')).toBe(true);
    expect(matchesExploreFilter(budgetHandbag, 'handbags')).toBe(true);
    expect(matchesExploreFilter(budgetHandbag, 'footwear')).toBe(false);

    expect(matchesExploreFilter(kidsKurti, 'kids')).toBe(true);
    expect(matchesExploreFilter(kidsKurti, 'festive')).toBe(true);
    expect(matchesExploreFilter(kidsKurti, 'under_499')).toBe(false);

    expect(matchesExploreFilter(menShoes, 'footwear')).toBe(true);
    expect(matchesExploreFilter(menShoes, 'men')).toBe(true);
    expect(matchesExploreFilter(menShoes, 'handbags')).toBe(false);
  });
});
