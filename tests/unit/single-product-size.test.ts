import { describe, expect, it } from 'vitest';

import {
  resolveAttributeTemplate,
  resolveSizeSystem,
} from '../../src/shared/config/product-attribute-engine';
import {
  buildSingleProductVariants,
  deriveVariantStateFromExisting,
} from '../../src/shared/utils/single-variant-helper';
import { sellerProductSchema } from '../../src/shared/validations/seller-product.schema';

describe('Single-Size Product Selection & Category-Aware Size Systems', () => {
  it('resolves appropriate size systems for shoes, pants/jeans, shirts, lehengas, and sarees', () => {
    const shoesTemplate = resolveAttributeTemplate('cat_fw_men_sneakers');
    expect(shoesTemplate.sizeSystemId).toBe('FOOTWEAR_MEN_UK');
    expect(resolveSizeSystem('cat_fw_men_sneakers')).toContain('UK 8');

    const jeansTemplate = resolveAttributeTemplate('men-jeans', 'men_jeans');
    expect(jeansTemplate.sizeSystemId).toBe('MEN_BOTTOMWEAR');
    expect(resolveSizeSystem('men-jeans', 'men_jeans')).toEqual([
      '28',
      '30',
      '32',
      '34',
      '36',
      '38',
      '40',
      '42',
      '44',
    ]);

    const shirtSizes = resolveSizeSystem('men-shirts', 'men_shirts');
    expect(shirtSizes).toContain('M');
    expect(shirtSizes).toContain('XL');

    const lehengaSizes = resolveSizeSystem('cat_women_lehengas', 'women_lehengas');
    expect(lehengaSizes).toContain('M');
    expect(lehengaSizes).toContain('Free Size');

    const sareeSizes = resolveSizeSystem('cat_women_sarees', 'women_sarees');
    expect(sareeSizes).toEqual(['One Size', 'Free Size']);
  });

  it('derives NONE mode with prefilled size and color when editing a single-variant product', () => {
    const derived = deriveVariantStateFromExisting([
      {
        id: 'var_1',
        sku: 'JVK-BLK-UK8-1',
        size: 'UK 8',
        color: 'Black',
        price: 1299,
        stock: 5,
      },
    ]);

    expect(derived.mode).toBe('NONE');
    expect(derived.singleSize).toBe('UK 8');
    expect(derived.singleColor).toBe('Black');
    expect(derived.selectedSizes).toEqual(['UK 8']);
    expect(derived.selectedColors).toEqual(['Black']);
  });

  it('derives multi-variant modes cleanly when 2+ variants exist', () => {
    const both = deriveVariantStateFromExisting([
      { size: 'M', color: 'Red' },
      { size: 'L', color: 'Red' },
    ]);
    expect(both.mode).toBe('SIZE_AND_COLOR');

    const sizesOnly = deriveVariantStateFromExisting([{ size: '30' }, { size: '32' }]);
    expect(sizesOnly.mode).toBe('SIZE_ONLY');

    const colorsOnly = deriveVariantStateFromExisting([{ color: 'Black' }, { color: 'Blue' }]);
    expect(colorsOnly.mode).toBe('COLOR_ONLY');
  });

  it('builds a schema-valid single variant preserving existing id and sku', () => {
    const built = buildSingleProductVariants({
      existingVariant: { id: 'var_123', sku: 'JVK-TEST-UK9-0' },
      singleSize: 'UK 9',
      singleColor: 'White',
      price: 1499,
      compareAtPrice: 1999,
      stock: 4,
      galleryImageUrls: ['https://res.cloudinary.com/demo/image/upload/v1/shoe.jpg'],
    });

    expect(built).toHaveLength(1);
    expect(built[0]).toMatchObject({
      id: 'var_123',
      sku: 'JVK-TEST-UK9-0',
      size: 'UK 9',
      color: 'White',
      price: 1499,
      compareAtPrice: 1999,
      stock: 4,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/shoe.jpg',
    });

    const parsed = sellerProductSchema.safeParse({
      name: 'Men Classic White Sneakers',
      description: 'Comfortable lightweight white sneakers in UK 9 size only.',
      price: 1499,
      compareAtPrice: 1999,
      stock: 4,
      categoryId: 'cat_fw_men_sneakers',
      color: 'White',
      images: [
        {
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/shoe.jpg',
          isPrimary: true,
        },
      ],
      variants: built,
    });

    expect(parsed.success).toBe(true);
  });
});
