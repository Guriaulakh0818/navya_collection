export type ProductPaymentMode = 'BOTH' | 'PREPAID_ONLY' | 'COD_ONLY';

export const PRODUCT_PAYMENT_MODES: readonly ProductPaymentMode[] = [
  'BOTH',
  'PREPAID_ONLY',
  'COD_ONLY',
] as const;

export function normalizeProductPaymentMode(mode?: string | null): ProductPaymentMode {
  const upper = (mode || '').trim().toUpperCase();
  if (upper === 'PREPAID_ONLY') return 'PREPAID_ONLY';
  if (upper === 'COD_ONLY') return 'COD_ONLY';
  return 'BOTH';
}

export interface CartPaymentModeEvaluation {
  allowsCod: boolean;
  allowsPrepaid: boolean;
  hasPrepaidOnlyItems: boolean;
  hasCodOnlyItems: boolean;
  hasConflict: boolean;
  codBlockedReason?: string;
  prepaidBlockedReason?: string;
  conflictReason?: string;
}

export function evaluateCartPaymentModes(
  items: Array<{
    paymentMode?: string | null;
    isAvailable?: boolean;
    inStock?: boolean;
  }>,
): CartPaymentModeEvaluation {
  const activeItems = (items || []).filter(
    (item) => item.isAvailable !== false && item.inStock !== false,
  );

  const hasPrepaidOnlyItems = activeItems.some(
    (item) => normalizeProductPaymentMode(item.paymentMode) === 'PREPAID_ONLY',
  );
  const hasCodOnlyItems = activeItems.some(
    (item) => normalizeProductPaymentMode(item.paymentMode) === 'COD_ONLY',
  );
  const hasConflict = hasPrepaidOnlyItems && hasCodOnlyItems;

  return {
    allowsCod: !hasPrepaidOnlyItems && !hasConflict,
    allowsPrepaid: !hasCodOnlyItems && !hasConflict,
    hasPrepaidOnlyItems,
    hasCodOnlyItems,
    hasConflict,
    codBlockedReason: hasPrepaidOnlyItems
      ? 'Cash on Delivery is unavailable because one or more items in your cart accept Prepaid (Online) payment only.'
      : undefined,
    prepaidBlockedReason: hasCodOnlyItems
      ? 'Online payment is unavailable because one or more items in your cart accept Cash on Delivery (COD) only.'
      : undefined,
    conflictReason: hasConflict
      ? 'Your cart mixes Prepaid-only and COD-only items, which cannot be paid together in one order. Please remove one item or place two separate orders.'
      : undefined,
  };
}
