/**
 * Shared GST & State-Eligibility Helpers
 *
 * Indian GST compliance rule implemented across JiivaaKart:
 * - Sellers WITH a valid GSTIN can sell and ship Pan-India.
 * - Sellers WITHOUT a GSTIN can only receive orders and display products
 *   for customers within the seller's registered state (Intra-State only).
 */

export type SellerDeliveryScope = 'PAN_INDIA' | 'INTRA_STATE';

export interface GstEligibleShop {
  id?: string;
  name?: string;
  gstin?: string | null;
  state?: string | null;
}

export interface StateDeliveryCheckResult {
  allowed: boolean;
  hasGst: boolean;
  deliveryScope: SellerDeliveryScope;
  sellerState: string;
  customerState: string;
  reason?: string;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const UDYAM_REGEX = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;

const STATE_ALIASES: Record<string, string> = {
  'nct of delhi': 'delhi',
  'new delhi': 'delhi',
  dl: 'delhi',
  'andaman and nicobar': 'andaman and nicobar islands',
  'andaman & nicobar islands': 'andaman and nicobar islands',
  'dadra and nagar haveli': 'dadra and nagar haveli and daman and diu',
  'daman and diu': 'dadra and nagar haveli and daman and diu',
  'dadra & nagar haveli and daman & diu': 'dadra and nagar haveli and daman and diu',
  'jammu & kashmir': 'jammu and kashmir',
  jk: 'jammu and kashmir',
  orissa: 'odisha',
  pondicherry: 'puducherry',
  uttaranchal: 'uttarakhand',
  hr: 'haryana',
  mh: 'maharashtra',
  up: 'uttar pradesh',
  rj: 'rajasthan',
  gj: 'gujarat',
  ka: 'karnataka',
  tn: 'tamil nadu',
  wb: 'west bengal',
  pb: 'punjab',
  mp: 'madhya pradesh',
  ap: 'andhra pradesh',
  ts: 'telangana',
  tg: 'telangana',
  kl: 'kerala',
  br: 'bihar',
  jh: 'jharkhand',
  cg: 'chhattisgarh',
  ct: 'chhattisgarh',
  as: 'assam',
  hp: 'himachal pradesh',
  uk: 'uttarakhand',
  ua: 'uttarakhand',
  ga: 'goa',
  ch: 'chandigarh',
};

/**
 * Normalizes GSTIN input (trimmed, uppercased) and checks standard 15-character Indian GSTIN format.
 */
export function hasValidGst(gstin?: string | null): boolean {
  if (!gstin) return false;
  const cleaned = gstin.trim().toUpperCase();
  return GSTIN_REGEX.test(cleaned);
}

/**
 * Normalizes Udyam Registration Number (e.g. UDYAM-HR-05-0012345).
 */
export function normalizeUdyamNumber(udyam?: string | null): string | null {
  if (!udyam) return null;
  const cleaned = udyam.trim().toUpperCase();
  return cleaned || null;
}

/**
 * Checks standard MSME Udyam Registration Number format: UDYAM-XX-00-0000000.
 */
export function hasValidUdyam(udyam?: string | null): boolean {
  const cleaned = normalizeUdyamNumber(udyam);
  if (!cleaned) return false;
  return UDYAM_REGEX.test(cleaned);
}

/**
 * Normalizes an Indian state / UT name for reliable equality comparison.
 */
export function normalizeIndianState(state?: string | null): string {
  if (!state) return '';
  const cleaned = state
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return STATE_ALIASES[cleaned] ?? cleaned;
}

/**
 * Returns whether a seller is enabled for Pan-India selling or restricted to Intra-State only.
 */
export function getSellerDeliveryScope(gstin?: string | null): SellerDeliveryScope {
  return hasValidGst(gstin) ? 'PAN_INDIA' : 'INTRA_STATE';
}

/**
 * Checks whether a seller can display/sell/deliver products to a given customer state.
 * - Sellers with valid GSTIN can sell to any state (even if customerState is unknown).
 * - Non-GST sellers can ONLY sell when customerState matches shop.state.
 * - When customerState is omitted/empty (anonymous browsing without state filter),
 *   discovery remains allowed unless explicitly restricted at checkout.
 */
export function canSellerDeliverToState(
  shop: GstEligibleShop,
  customerState?: string | null,
  options: { requireKnownCustomerStateForNonGst?: boolean } = {},
): StateDeliveryCheckResult {
  const hasGst = hasValidGst(shop.gstin);
  const deliveryScope: SellerDeliveryScope = hasGst ? 'PAN_INDIA' : 'INTRA_STATE';
  const sellerStateDisplay = (shop.state || '').trim();
  const customerStateDisplay = (customerState || '').trim();

  if (hasGst) {
    return {
      allowed: true,
      hasGst: true,
      deliveryScope,
      sellerState: sellerStateDisplay,
      customerState: customerStateDisplay,
    };
  }

  const normalizedSeller = normalizeIndianState(sellerStateDisplay);
  const normalizedCustomer = normalizeIndianState(customerStateDisplay);

  if (!normalizedCustomer) {
    if (options.requireKnownCustomerStateForNonGst) {
      return {
        allowed: false,
        hasGst: false,
        deliveryScope,
        sellerState: sellerStateDisplay,
        customerState: customerStateDisplay,
        reason: sellerStateDisplay
          ? `${shop.name || 'This seller'} does not have GSTIN and only delivers within ${sellerStateDisplay}. Please select a delivery address in ${sellerStateDisplay}.`
          : `${shop.name || 'This seller'} does not have GSTIN and only accepts same-state orders.`,
      };
    }

    return {
      allowed: true,
      hasGst: false,
      deliveryScope,
      sellerState: sellerStateDisplay,
      customerState: customerStateDisplay,
    };
  }

  if (normalizedSeller && normalizedSeller === normalizedCustomer) {
    return {
      allowed: true,
      hasGst: false,
      deliveryScope,
      sellerState: sellerStateDisplay,
      customerState: customerStateDisplay,
    };
  }

  const shopLabel = shop.name ? `"${shop.name}"` : 'This seller';
  return {
    allowed: false,
    hasGst: false,
    deliveryScope,
    sellerState: sellerStateDisplay,
    customerState: customerStateDisplay,
    reason: sellerStateDisplay
      ? `${shopLabel} sells without GST and can only deliver within ${sellerStateDisplay} (selected address is in ${customerStateDisplay}). Remove this item or choose a ${sellerStateDisplay} address.`
      : `${shopLabel} sells without GST and cannot deliver outside its registered state.`,
  };
}
