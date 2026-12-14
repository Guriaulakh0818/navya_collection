import { describe, expect, it } from 'vitest';

import {
  evaluateCartPaymentModes,
  normalizeProductPaymentMode,
} from '../../src/shared/utils/product-payment';
import { sellerProductSchema } from '../../src/shared/validations/seller-product.schema';

const BASE_VALID_PRODUCT = {
  name: 'Handloom Silk Saree',
  description: 'Authentic pure silk saree woven by master weavers in Haryana.',
  price: 1999,
  compareAtPrice: 2999,
  stock: 10,
  categoryId: 'cat_sarees',
  images: [
    { imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg', isPrimary: true },
  ],
};

describe('Product Payment Mode (COD / Prepaid)', () => {
  it('normalizes paymentMode cleanly with BOTH as default', () => {
    expect(normalizeProductPaymentMode(undefined)).toBe('BOTH');
    expect(normalizeProductPaymentMode(null)).toBe('BOTH');
    expect(normalizeProductPaymentMode('prepaid_only')).toBe('PREPAID_ONLY');
    expect(normalizeProductPaymentMode(' COD_ONLY ')).toBe('COD_ONLY');
    expect(normalizeProductPaymentMode('UNKNOWN')).toBe('BOTH');
  });

  it('allows both COD and Prepaid when items allow BOTH', () => {
    const res = evaluateCartPaymentModes([{ paymentMode: 'BOTH' }, { paymentMode: undefined }]);
    expect(res.allowsCod).toBe(true);
    expect(res.allowsPrepaid).toBe(true);
    expect(res.hasConflict).toBe(false);
  });

  it('blocks COD when cart contains a PREPAID_ONLY item', () => {
    const res = evaluateCartPaymentModes([
      { paymentMode: 'BOTH' },
      { paymentMode: 'PREPAID_ONLY' },
    ]);
    expect(res.allowsCod).toBe(false);
    expect(res.allowsPrepaid).toBe(true);
    expect(res.hasPrepaidOnlyItems).toBe(true);
    expect(res.codBlockedReason).toContain('Prepaid');
  });

  it('blocks Prepaid when cart contains a COD_ONLY item', () => {
    const res = evaluateCartPaymentModes([{ paymentMode: 'COD_ONLY' }]);
    expect(res.allowsCod).toBe(true);
    expect(res.allowsPrepaid).toBe(false);
    expect(res.hasCodOnlyItems).toBe(true);
    expect(res.prepaidBlockedReason).toContain('COD');
  });

  it('detects conflict when cart mixes PREPAID_ONLY and COD_ONLY items', () => {
    const res = evaluateCartPaymentModes([
      { paymentMode: 'PREPAID_ONLY' },
      { paymentMode: 'COD_ONLY' },
    ]);
    expect(res.hasConflict).toBe(true);
    expect(res.allowsCod).toBe(false);
    expect(res.allowsPrepaid).toBe(false);
    expect(res.conflictReason).toBeTruthy();
  });

  it('ignores out-of-stock or unavailable items when evaluating payment modes', () => {
    const res = evaluateCartPaymentModes([
      { paymentMode: 'BOTH', isAvailable: true, inStock: true },
      { paymentMode: 'PREPAID_ONLY', isAvailable: false, inStock: false },
    ]);
    expect(res.allowsCod).toBe(true);
    expect(res.allowsPrepaid).toBe(true);
    expect(res.hasConflict).toBe(false);
  });

  it('validates paymentMode in sellerProductSchema', () => {
    const defaultParsed = sellerProductSchema.parse(BASE_VALID_PRODUCT);
    expect(defaultParsed.paymentMode).toBe('BOTH');

    const prepaidParsed = sellerProductSchema.parse({
      ...BASE_VALID_PRODUCT,
      paymentMode: 'PREPAID_ONLY',
    });
    expect(prepaidParsed.paymentMode).toBe('PREPAID_ONLY');

    const codParsed = sellerProductSchema.parse({
      ...BASE_VALID_PRODUCT,
      paymentMode: 'COD_ONLY',
    });
    expect(codParsed.paymentMode).toBe('COD_ONLY');

    const invalidParsed = sellerProductSchema.safeParse({
      ...BASE_VALID_PRODUCT,
      paymentMode: 'CRYPTO',
    });
    expect(invalidParsed.success).toBe(false);
  });
});
