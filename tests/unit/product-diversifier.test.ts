import { describe, expect, it } from 'vitest';

import { diversifyProductOrder } from '../../src/shared/utils/product-diversifier';

describe('diversifyProductOrder', () => {
  it('separates identical or variant products from appearing back-to-back', () => {
    const input = [
      {
        id: '1',
        name: 'Women Cotton Printed Kurti - Red',
        shopId: 's1',
        category: { slug: 'women-kurtis' },
      },
      {
        id: '2',
        name: 'Women Cotton Printed Kurti - Blue',
        shopId: 's1',
        category: { slug: 'women-kurtis' },
      },
      {
        id: '3',
        name: 'Women Cotton Printed Kurti - Green',
        shopId: 's1',
        category: { slug: 'women-kurtis' },
      },
      {
        id: '4',
        name: 'Banarasi Silk Zari Saree',
        shopId: 's2',
        category: { slug: 'women-sarees' },
      },
      {
        id: '5',
        name: 'Bridal Embroidered Lehenga',
        shopId: 's3',
        category: { slug: 'women-lehengas' },
      },
      {
        id: '6',
        name: 'Men Classic Polo T-Shirt',
        shopId: 's4',
        category: { slug: 'men-t-shirts' },
      },
    ];

    const output = diversifyProductOrder(input);
    expect(output).toHaveLength(input.length);

    // No two consecutive items in the first 4 slots should be the exact same Cotton Printed Kurti
    for (let i = 1; i < output.length; i++) {
      const prevIsCottonKurti = output[i - 1].name.includes('Cotton Printed Kurti');
      const currIsCottonKurti = output[i].name.includes('Cotton Printed Kurti');
      expect(prevIsCottonKurti && currIsCottonKurti).toBe(false);
    }
  });

  it('interleaves different shops, categories, and product families cleanly', () => {
    const input = [
      { id: 'k1', name: 'A-Line Kurti', shopId: 'shop-a', category: { slug: 'kurtis' } },
      { id: 'k2', name: 'Anarkali Kurti', shopId: 'shop-a', category: { slug: 'kurtis' } },
      { id: 's1', name: 'Kanjivaram Saree', shopId: 'shop-b', category: { slug: 'sarees' } },
      { id: 's2', name: 'Banarasi Saree', shopId: 'shop-b', category: { slug: 'sarees' } },
      { id: 'j1', name: 'Denim Slim Jeans', shopId: 'shop-c', category: { slug: 'jeans' } },
      {
        id: 'f1',
        name: 'Embellished Bridal Jutti',
        shopId: 'shop-d',
        category: { slug: 'juttis' },
      },
    ];

    const output = diversifyProductOrder(input);
    const firstFourShops = output.slice(0, 4).map((p) => p.shopId);
    expect(new Set(firstFourShops).size).toBe(4);
    for (let i = 1; i < output.length; i++) {
      expect(output[i].shopId).not.toBe(output[i - 1].shopId);
      expect(output[i].category?.slug).not.toBe(output[i - 1].category?.slug);
    }
  });

  it('respects limit, preferDistinctFromIds, and deterministic ordering', () => {
    const input = [
      { id: 'p1', name: 'Silk Saree', shopId: 's1', category: { slug: 'sarees' } },
      { id: 'p2', name: 'Cotton Kurti', shopId: 's2', category: { slug: 'kurtis' } },
      { id: 'p3', name: 'Denim Jeans', shopId: 's3', category: { slug: 'jeans' } },
      { id: 'p4', name: 'Running Sneakers', shopId: 's4', category: { slug: 'sneakers' } },
    ];

    const firstRun = diversifyProductOrder(input, {
      limit: 3,
      preferDistinctFromIds: ['p1', 'p2'],
    });
    const secondRun = diversifyProductOrder(input, {
      limit: 3,
      preferDistinctFromIds: ['p1', 'p2'],
    });

    expect(firstRun).toHaveLength(3);
    expect(firstRun.map((p) => p.id)).toEqual(secondRun.map((p) => p.id));
    expect(firstRun[0].id).toBe('p3');
    expect(firstRun[1].id).toBe('p4');
  });

  it('handles empty, single-item, and homogeneous arrays safely', () => {
    expect(diversifyProductOrder([])).toEqual([]);
    const single = [{ id: '1', name: 'Solo Kurti' }];
    expect(diversifyProductOrder(single)).toEqual(single);

    const sameShopAll = [
      { id: '1', name: 'Product One', shopId: 's1' },
      { id: '2', name: 'Product One', shopId: 's1' },
      { id: '3', name: 'Product One', shopId: 's1' },
    ];
    expect(diversifyProductOrder(sameShopAll)).toHaveLength(3);
  });
});
