/**
 * Shared Product GST & HSN Resolution Utility
 *
 * Authoritative JiivaaKart Tax Rules (Tax-Exclusive Pricing):
 * - Seller enters selling price WITHOUT GST.
 * - For GST-Registered sellers (valid 15-char GSTIN): product-level GST% is added at checkout
 *   on top of the selling price (`sellingSubtotal * taxRate / 100`).
 * - For Non-GST / Enrolment ID sellers (no valid GSTIN): GST is always 0% (Bill of Supply),
 *   and delivery is restricted intra-state.
 */

export const STANDARD_GST_RATES = [0, 3, 5, 12, 18, 28] as const;

export interface ProductGstInferenceInput {
  name?: string | null;
  productType?: string | null;
  categoryName?: string | null;
  categorySlug?: string | null;
  price?: number | string | null;
}

export interface ProductGstRecommendation {
  gstRate: number;
  hsnCode: string;
}

/**
 * Infers the standard Indian GST slab and HSN code for fashion, footwear, accessories, and covers
 * based on category/product metadata and selling price.
 */
export function resolveRecommendedProductGst(
  input: ProductGstInferenceInput,
): ProductGstRecommendation {
  const priceNum = Math.max(0, Number(input.price || 0));
  const text = [input.productType, input.categoryName, input.categorySlug, input.name]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  // Bags, Handbags, Purses, Clutches, Wallets, Backpacks -> 18% (HSN 4202)
  if (
    /\b(handbag|handbags|purse|purses|clutch|clutches|potli|potlis|wristlet|satchel|hobo|tote|sling\s*bag|wallet|wallets|backpack|bag|bags|luggage|duffel|duffle|tuffle|pouch)\b/.test(
      text,
    )
  ) {
    return { gstRate: 18, hsnCode: '4202' };
  }

  // Belts & Leather Accessories -> 18% (HSN 4203)
  if (/\b(belt|belts)\b/.test(text)) {
    return { gstRate: 18, hsnCode: '4203' };
  }

  // Watches -> 18% (HSN 9102)
  if (/\b(watch|watches|wrist\s*watch)\b/.test(text)) {
    return { gstRate: 18, hsnCode: '9102' };
  }

  // Sunglasses / Eyewear -> 18% (HSN 9004)
  if (/\b(sunglass|sunglasses|eyewear|goggles|spectacle)\b/.test(text)) {
    return { gstRate: 18, hsnCode: '9004' };
  }

  // Jewellery -> 3% (HSN 7117)
  if (
    /\b(jewel|jewellery|jewelry|earring|earrings|necklace|bangle|bangles|bracelet|ring|anklet|mangalsutra|jhumka)\b/.test(
      text,
    )
  ) {
    return { gstRate: 3, hsnCode: '7117' };
  }

  // Appliance / Phone / Accessory Covers -> 18% (HSN 3926)
  if (/\b(cover|covers|case|cases|protector)\b/.test(text)) {
    return { gstRate: 18, hsnCode: '3926' };
  }

  // Footwear -> 5% (< ₹1,000) / 12% (>= ₹1,000) (HSN 6404)
  if (
    /\b(shoe|shoes|sneaker|sneakers|loafer|loafers|boot|boots|heel|heels|sandal|sandals|slipper|slippers|footwear|jutti|mojari|flipflop|crocs|floaters)\b/.test(
      text,
    )
  ) {
    return { gstRate: priceNum > 0 && priceNum < 1000 ? 5 : 12, hsnCode: '6404' };
  }

  // Apparel: 5% (< ₹1,000) / 12% (>= ₹1,000)
  const rate = priceNum > 0 && priceNum < 1000 ? 5 : 12;

  if (/\b(t-shirt|tshirt|tee|tees|polo)\b/.test(text)) {
    return { gstRate: rate, hsnCode: '6109' };
  }

  if (
    /\b(men|mens|boy|boys|shirt|shirts|jean|jeans|denim|trouser|trousers|pant|pants|cargo|blazer|blazers|suit|tuxedo|jacket|hoodie)\b/.test(
      text,
    )
  ) {
    return { gstRate: rate, hsnCode: '6203' };
  }

  return { gstRate: rate, hsnCode: '6204' };
}

/**
 * Resolves the effective GST rate to apply/store for a product given the seller's GST status.
 *
 * - Non-GST / Enrolment ID sellers MUST always evaluate to 0%.
 * - GST-registered sellers preserve their explicit positive GST rate (> 0%), or fall back
 *   to the category/price-based statutory GST rate when DB still holds the legacy default (0).
 */
export function resolveEffectiveProductTaxRate(
  params: ProductGstInferenceInput & {
    sellerHasGst: boolean;
    storedTaxRate?: number | string | null;
  },
): number {
  if (!params.sellerHasGst) {
    return 0;
  }

  const parsed =
    params.storedTaxRate !== undefined && params.storedTaxRate !== null
      ? Number(params.storedTaxRate)
      : NaN;

  if (!isNaN(parsed) && parsed > 0) {
    return parsed;
  }

  return resolveRecommendedProductGst(params).gstRate;
}
