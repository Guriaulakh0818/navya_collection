import { describe, expect, it } from 'vitest';

import {
  getExpandedSearchTerms,
  scoreSearchProductRelevance,
} from '@/backend/services/marketplace-search.service';

describe('Marketplace search query expansion and relevance scoring', () => {
  it('expands singular/plural apparel and footwear queries cleanly', () => {
    const shirtTerms = getExpandedSearchTerms('shirts');
    expect(shirtTerms).toContain('shirts');
    expect(shirtTerms).toContain('shirt');
    expect(shirtTerms).not.toContain('t-shirt');

    const shoeTerms = getExpandedSearchTerms('shoes');
    expect(shoeTerms).toContain('shoes');
    expect(shoeTerms).toContain('shoe');
    expect(shoeTerms).toContain('sneakers');
  });

  it('ranks exact matching Shirts far higher than T-Shirts or unrelated description hits', () => {
    const casualShirt = {
      name: "Men's Checked Cotton Casual Shirt",
      category: { name: 'Casual Shirts', slug: 'men-casual-shirts' },
      description: 'Breathable cotton shirt for daily wear.',
    };
    const tShirt = {
      name: "Men's Solid Crew Neck T-Shirt",
      category: { name: 'T-Shirts', slug: 'men-tshirts' },
      description: 'Soft cotton t-shirt.',
    };
    const leggings = {
      name: "Women's Maroon & White Side Stripe High-Waist Leggings",
      category: { name: 'Activewear', slug: 'women-activewear' },
      description: 'Pairs great with any workout shirt or top.',
    };

    const shirtScore = scoreSearchProductRelevance(casualShirt, 'shirts');
    const tshirtScore = scoreSearchProductRelevance(tShirt, 'shirts');
    const leggingsScore = scoreSearchProductRelevance(leggings, 'shirts');

    expect(shirtScore).toBeGreaterThan(tshirtScore);
    expect(shirtScore).toBeGreaterThan(leggingsScore);
    expect(tshirtScore).toBeGreaterThan(leggingsScore);
  });
});
