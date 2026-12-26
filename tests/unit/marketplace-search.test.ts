import { describe, expect, it } from 'vitest';

import {
  getExpandedSearchTerms,
  scoreSearchProductRelevance,
} from '../../src/backend/services/marketplace-search.service';
import { expandProductsForStorefront } from '../../src/shared/utils/product-showcase';

describe('Marketplace Search Synonyms, Relevance & 3x Card Expansion', () => {
  it('expands "handbags" without truncating hobo/potli/satchel/purse/clutch/duffel synonyms', () => {
    const terms = getExpandedSearchTerms('handbags');
    expect(terms).toContain('handbags');
    expect(terms).toContain('handbag');
    expect(terms).toContain('hobo');
    expect(terms).toContain('tote');
    expect(terms).toContain('sling');
    expect(terms).toContain('purse');
    expect(terms).toContain('clutch');
    expect(terms).toContain('potli');
    expect(terms).toContain('satchel');
    expect(terms).toContain('baguette');
    expect(terms).toContain('tuffle');
    expect(terms).toContain('duffel');
  });

  it('expands broad apparel, footwear, and jewellery search queries accurately', () => {
    expect(getExpandedSearchTerms('sweatshirt')).toEqual(
      expect.arrayContaining(['sweatshirt', 'sweat shirt', 'hoodie', 'fleece']),
    );
    expect(getExpandedSearchTerms('jewellery')).toEqual(
      expect.arrayContaining(['jewellery', 'jewelry', 'necklace', 'jhumka', 'bangle']),
    );
    expect(getExpandedSearchTerms('trackpants')).toEqual(
      expect.arrayContaining(['trackpant', 'track lower', 'jogger', 'tracksuit']),
    );
  });

  it('expands 49 boosted 3x handbag products into 147 distinct showcase cards for search results', () => {
    const baseHandbags = Array.from({ length: 49 }, (_, idx) => ({
      id: `hb-${idx + 1}`,
      name: `Women Fashion Hobo Handbag #${idx + 1}`,
      slug: `women-hobo-handbag-${idx + 1}`,
      price: 799,
      stock: 50,
      variantShowcaseMode: 'NONE',
      boostSplitCount: 3,
      boostConfig: { minStockThreshold: 5 },
      images: [
        { imageUrl: `https://example.com/bag-${idx + 1}-1.jpg` },
        { imageUrl: `https://example.com/bag-${idx + 1}-2.jpg` },
        { imageUrl: `https://example.com/bag-${idx + 1}-3.jpg` },
      ],
      variants: [],
    }));

    const expanded = expandProductsForStorefront(baseHandbags);
    expect(expanded.length).toBe(147);

    const uniqueKeys = new Set(expanded.map((c) => c.showcaseKey));
    expect(uniqueKeys.size).toBe(147);
  });

  it('ranks direct Handbag/Hobo title matches ahead of loose description matches', () => {
    const exactBag = {
      name: 'Latest Luxury Look Women Hobo Bag | Handbag',
      category: { name: 'Handbags', slug: 'women-handbags' },
      description: 'Structured leather handbag',
    };
    const looseMatch = {
      name: 'Printed Casual Pouch',
      category: { name: 'Accessories', slug: 'accessories' },
      description: 'Great gift with tote or bag',
    };

    expect(scoreSearchProductRelevance(exactBag, 'handbags')).toBeGreaterThan(
      scoreSearchProductRelevance(looseMatch, 'handbags'),
    );

    const baggyJeans = {
      name: 'Baggy jean',
      category: { name: 'Jeans / Denims', slug: 'men-jeans' },
      description: 'Men casual baggy denim jeans',
    };
    expect(scoreSearchProductRelevance(baggyJeans, 'handbags')).toBeLessThan(20);
  });
});
