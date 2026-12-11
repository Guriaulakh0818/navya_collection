/**
 * Shared GST & State-Eligibility Helpers
 *
 * Indian GST compliance rule implemented across JiivaaKart:
 * - Sellers WITH a valid GSTIN can sell and ship Pan-India.
 * - Sellers WITHOUT a GSTIN can only receive orders and display products
 *   for customers within the seller's registered state (Intra-State only).
 */

export type SellerDeliveryScope = 'PAN_INDIA' | 'INTRA_STATE';
export type SellerTaxDocumentType = 'TAX_INVOICE' | 'BILL_OF_SUPPLY';
export type TurnoverComplianceStatus = 'OK' | 'WARNING' | 'LIMIT_REACHED';

export interface GstEligibleShop {
  id?: string;
  name?: string;
  gstin?: string | null;
  enrollmentId?: string | null;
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
const ENROLMENT_ID_REGEX = /^[A-Z0-9]{15}$/;

export const SPECIAL_CATEGORY_GST_STATES = new Set([
  'arunachal pradesh',
  'manipur',
  'meghalaya',
  'mizoram',
  'nagaland',
  'sikkim',
  'tripura',
  'uttarakhand',
  'himachal pradesh',
  'puducherry',
]);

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
 * Normalizes GST Enrolment ID (15-character uppercase alphanumeric from reg.gst.gov.in/registration/generateuid).
 */
export function normalizeEnrollmentId(enrollmentId?: string | null): string | null {
  if (!enrollmentId) return null;
  const cleaned = enrollmentId
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return cleaned || null;
}

/**
 * Checks 15-character GST Portal Enrolment ID format for unregistered intra-state sellers.
 */
export function hasValidEnrollmentId(enrollmentId?: string | null): boolean {
  const cleaned = normalizeEnrollmentId(enrollmentId);
  if (!cleaned) return false;
  return ENROLMENT_ID_REGEX.test(cleaned);
}

/**
 * Determines whether the seller issues a GST Tax Invoice or Non-GST Bill of Supply.
 */
export function getSellerTaxDocumentType(gstin?: string | null): SellerTaxDocumentType {
  return hasValidGst(gstin) ? 'TAX_INVOICE' : 'BILL_OF_SUPPLY';
}

/**
 * Checks whether seller's registered state falls under GST Special Category states (₹20L threshold).
 */
export function isSpecialCategoryGstState(state?: string | null): boolean {
  const normalized = normalizeIndianState(state);
  return Boolean(normalized && SPECIAL_CATEGORY_GST_STATES.has(normalized));
}

/**
 * Returns annual FY turnover warning & GST registration cap thresholds (in INR).
 */
export function getSellerTurnoverThresholds(state?: string | null): {
  isSpecialState: boolean;
  warnThresholdInr: number;
  blockThresholdInr: number;
} {
  const isSpecialState = isSpecialCategoryGstState(state);
  if (isSpecialState) {
    return {
      isSpecialState: true,
      warnThresholdInr: 1_800_000,
      blockThresholdInr: 2_000_000,
    };
  }
  return {
    isSpecialState: false,
    warnThresholdInr: 3_500_000,
    blockThresholdInr: 4_000_000,
  };
}

/**
 * Evaluates annual FY turnover status for a non-GST seller.
 */
export function evaluateTurnoverCompliance(params: {
  state?: string | null;
  fySalesInr: number;
  hasGst: boolean;
}): {
  status: TurnoverComplianceStatus;
  fySalesInr: number;
  warnThresholdInr: number;
  blockThresholdInr: number;
  isSpecialState: boolean;
  percentOfCap: number;
} {
  const thresholds = getSellerTurnoverThresholds(params.state);
  const safeSales = Math.max(0, Number(params.fySalesInr || 0));
  const percentOfCap = Math.min(
    100,
    Math.round((safeSales / thresholds.blockThresholdInr) * 1000) / 10,
  );

  if (params.hasGst) {
    return {
      status: 'OK',
      fySalesInr: safeSales,
      ...thresholds,
      percentOfCap,
    };
  }

  let status: TurnoverComplianceStatus = 'OK';
  if (safeSales >= thresholds.blockThresholdInr) {
    status = 'LIMIT_REACHED';
  } else if (safeSales >= thresholds.warnThresholdInr) {
    status = 'WARNING';
  }

  return {
    status,
    fySalesInr: safeSales,
    ...thresholds,
    percentOfCap,
  };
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
