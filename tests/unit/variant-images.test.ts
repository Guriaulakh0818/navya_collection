import { describe, expect, it } from 'vitest';

import {
  mergeUniqueVariantImages,
  normalizeVariantImages,
  removeVariantImageAt,
  reorderPrimaryVariantImage,
} from '@/shared/utils/variant-images';
import { variantSchema } from '@/shared/validations/seller-product.schema';

describe('Variant multi-image utilities', () => {
  it('normalizes explicit images array, attributes.images, and legacy single imageUrl cleanly', () => {
    expect(
      normalizeVariantImages({
        imageUrl: 'https://cdn.example.com/v1.jpg',
        images: [
          ' https://cdn.example.com/v1.jpg ',
          'https://cdn.example.com/v2.jpg',
          'https://cdn.example.com/v1.jpg',
        ],
      }),
    ).toEqual(['https://cdn.example.com/v1.jpg', 'https://cdn.example.com/v2.jpg']);

    expect(
      normalizeVariantImages({
        attributes: {
          images: ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg'],
        },
      }),
    ).toEqual(['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg']);

    expect(
      normalizeVariantImages({
        imageUrl: 'https://cdn.example.com/legacy.jpg',
      }),
    ).toEqual(['https://cdn.example.com/legacy.jpg']);
  });

  it('merges newly uploaded photos without duplicates while keeping order', () => {
    expect(
      mergeUniqueVariantImages(
        ['https://cdn.example.com/1.jpg', 'https://cdn.example.com/2.jpg'],
        ['https://cdn.example.com/2.jpg', 'https://cdn.example.com/3.jpg'],
      ),
    ).toEqual([
      'https://cdn.example.com/1.jpg',
      'https://cdn.example.com/2.jpg',
      'https://cdn.example.com/3.jpg',
    ]);
  });

  it('promotes a selected photo to main (index 0) and removes individual photos cleanly', () => {
    const promoted = reorderPrimaryVariantImage(
      [
        'https://cdn.example.com/1.jpg',
        'https://cdn.example.com/2.jpg',
        'https://cdn.example.com/3.jpg',
      ],
      'https://cdn.example.com/3.jpg',
    );
    expect(promoted).toEqual([
      'https://cdn.example.com/3.jpg',
      'https://cdn.example.com/1.jpg',
      'https://cdn.example.com/2.jpg',
    ]);

    expect(removeVariantImageAt(promoted, 'https://cdn.example.com/1.jpg')).toEqual([
      'https://cdn.example.com/3.jpg',
      'https://cdn.example.com/2.jpg',
    ]);
  });

  it('validates variantSchema payloads containing multiple images', () => {
    const parsed = variantSchema.safeParse({
      color: 'Black',
      size: 'UK 8',
      price: 1299,
      compareAtPrice: 1999,
      stock: 15,
      imageUrl: 'https://cdn.example.com/black-1.jpg',
      images: [
        'https://cdn.example.com/black-1.jpg',
        'https://cdn.example.com/black-2.jpg',
        'https://cdn.example.com/black-3.jpg',
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.images).toHaveLength(3);
    }
  });
});
