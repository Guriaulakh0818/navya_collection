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
  hasGst?: boolean | null;
  deliveryScope?: SellerDeliveryScope | null;
  sellerProfile?: { gstin?: string | null } | null;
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
  internalReason?: string;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const UDYAM_REGEX = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
const ENROLMENT_ID_REGEX = /^[A-Z0-9]{15}$/;

export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Dadra and Nagar Haveli and Daman and Diu',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

export interface EnrollmentIdVerificationResult {
  isValid: boolean;
  enrollmentId: string;
  stateCode: string;
  stateName: string;
  panFromEnrollment: string;
  panMatchesEnteredPan: boolean;
  stateMatchesShopState: boolean;
  status: 'VERIFIED' | 'INVALID_FORMAT' | 'INVALID_STATE_CODE' | 'PAN_MISMATCH' | 'STATE_MISMATCH';
  message: string;
}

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
  // Common Indian state/UT spelling variants & typos
  hariyana: 'haryana',
  harayana: 'haryana',
  haryna: 'haryana',
  haryanna: 'haryana',
  gujrat: 'gujarat',
  gujarath: 'gujarat',
  maharastra: 'maharashtra',
  maharstra: 'maharashtra',
  karnatka: 'karnataka',
  panjab: 'punjab',
  rajsthan: 'rajasthan',
  rajashthan: 'rajasthan',
  chattisgarh: 'chhattisgarh',
  chhatisgarh: 'chhattisgarh',
  chatisgarh: 'chhattisgarh',
  'utter pradesh': 'uttar pradesh',
  uttarpradesh: 'uttar pradesh',
  'madya pradesh': 'madhya pradesh',
  madhyapradesh: 'madhya pradesh',
  'himanchal pradesh': 'himachal pradesh',
  himachalpradesh: 'himachal pradesh',
  uttrakhand: 'uttarakhand',
  uttranchal: 'uttarakhand',
  telengana: 'telangana',
  telingana: 'telangana',
  tamilnadu: 'tamil nadu',
  'andra pradesh': 'andhra pradesh',
  andrapradesh: 'andhra pradesh',
  'arunanchal pradesh': 'arunachal pradesh',
  jharkand: 'jharkhand',
  'west bangal': 'west bengal',
  westbengal: 'west bengal',
  bangal: 'west bengal',
  odisa: 'odisha',
  orrisa: 'odisha',
  pondicheri: 'puducherry',
  keral: 'kerala',
  dihli: 'delhi',
  dilli: 'delhi',
  meghalya: 'meghalaya',
  asam: 'assam',
  tripra: 'tripura',
};

const CANONICAL_STATE_DISPLAY_MAP: Record<string, string> = Object.values(GST_STATE_CODES).reduce(
  (acc, displayName) => {
    const key = displayName.toLowerCase();
    if (!acc[key]) {
      acc[key] = displayName;
    }
    return acc;
  },
  {} as Record<string, string>,
);

const CANONICAL_STATE_KEYS = Object.keys(CANONICAL_STATE_DISPLAY_MAP);

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

/**
 * Normalizes GSTIN input (trimmed, uppercased) and checks standard 15-character Indian GSTIN format.
 */
export function hasValidGst(gstin?: string | null): boolean {
  if (!gstin) return false;
  const cleaned = gstin.trim().toUpperCase().replace(/\s+/g, '');
  return GSTIN_REGEX.test(cleaned);
}

/**
 * Resolves the effective GSTIN from either `shop.gstin` or `shop.sellerProfile.gstin`.
 */
export function resolveShopEffectiveGstin(shop?: GstEligibleShop | null): string | null {
  if (!shop) return null;
  const shopGstin = (shop.gstin || '').trim().toUpperCase().replace(/\s+/g, '');
  if (shopGstin) return shopGstin;
  const profileGstin = (shop.sellerProfile?.gstin || '').trim().toUpperCase().replace(/\s+/g, '');
  return profileGstin || null;
}

/**
 * Determines whether a shop is GST-registered for Pan-India selling, supporting both
 * full server objects (`gstin` / `sellerProfile.gstin`) and sanitized client shop objects
 * (`hasGst` / `deliveryScope === 'PAN_INDIA'`).
 */
export function isShopGstRegistered(shop?: GstEligibleShop | null): boolean {
  if (!shop) return false;
  const effectiveGstin = resolveShopEffectiveGstin(shop);
  if (effectiveGstin) {
    return hasValidGst(effectiveGstin);
  }
  if (typeof shop.hasGst === 'boolean') {
    return shop.hasGst;
  }
  return shop.deliveryScope === 'PAN_INDIA';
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
 * Normalizes an Indian state / UT name for reliable equality comparison,
 * including common aliases and unambiguous single/minor spelling typos (e.g. "Hariyana" -> "haryana").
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
  if (!cleaned) return '';

  const aliased = STATE_ALIASES[cleaned] ?? cleaned;
  if (CANONICAL_STATE_DISPLAY_MAP[aliased]) {
    return aliased;
  }

  // Deterministic typo fallback for misspelled state names (only on >= 5 chars to avoid short-code ambiguity)
  if (aliased.length >= 5) {
    let bestKey = '';
    let bestDist = Infinity;
    let secondBestDist = Infinity;

    for (const candidate of CANONICAL_STATE_KEYS) {
      const dist = levenshteinDistance(aliased, candidate);
      if (dist < bestDist) {
        secondBestDist = bestDist;
        bestDist = dist;
        bestKey = candidate;
      } else if (dist < secondBestDist) {
        secondBestDist = dist;
      }
    }

    if (bestDist === 1 && secondBestDist > 1) {
      return bestKey;
    }
    if (bestDist === 2 && aliased.length >= 7 && secondBestDist - bestDist >= 2) {
      return bestKey;
    }
  }

  return aliased;
}

/**
 * Returns the canonical Title Case Indian state/UT name when recognized (e.g. "Hariyana" -> "Haryana"),
 * falling back to the trimmed raw string otherwise.
 */
export function formatIndianStateName(state?: string | null): string {
  const trimmed = (state || '').trim();
  if (!trimmed) return '';
  const normalized = normalizeIndianState(trimmed);
  return CANONICAL_STATE_DISPLAY_MAP[normalized] || trimmed;
}

/**
 * Returns whether a seller is enabled for Pan-India selling or restricted to Intra-State only.
 */
export function getSellerDeliveryScope(
  gstinOrShop?: string | GstEligibleShop | null,
): SellerDeliveryScope {
  if (typeof gstinOrShop === 'object' && gstinOrShop !== null) {
    return isShopGstRegistered(gstinOrShop) ? 'PAN_INDIA' : 'INTRA_STATE';
  }
  return hasValidGst(gstinOrShop) ? 'PAN_INDIA' : 'INTRA_STATE';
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
  const hasGst = isShopGstRegistered(shop);
  const deliveryScope: SellerDeliveryScope = hasGst ? 'PAN_INDIA' : 'INTRA_STATE';
  const sellerStateDisplay = formatIndianStateName(shop.state);
  const customerStateDisplay = formatIndianStateName(customerState);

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
        reason: 'Please select a delivery address to check availability.',
        internalReason: sellerStateDisplay
          ? `${shop.name || 'This seller'} does not have GSTIN and only delivers within ${sellerStateDisplay}.`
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
    reason: 'Currently your area is unserviceable.',
    internalReason: sellerStateDisplay
      ? `${shopLabel} sells without GST and can only deliver within ${sellerStateDisplay} (selected address is in ${customerStateDisplay}).`
      : `${shopLabel} sells without GST and cannot deliver outside its registered state.`,
  };
}

/**
 * Returns the 2-digit GST state code (01-38) for an Indian state/UT name, if recognized.
 */
export function getStateCodeForIndianState(state?: string | null): string | null {
  const norm = normalizeIndianState(state);
  if (!norm) return null;
  for (const [code, name] of Object.entries(GST_STATE_CODES)) {
    if (normalizeIndianState(name) === norm) {
      return code;
    }
  }
  return null;
}

/**
 * Verifies a 15-character GST Enrolment ID (generated via reg.gst.gov.in/registration/generateuid)
 * against:
 * - Exact 15 uppercase alphanumeric character length (e.g. 062600112041ES0)
 * - First 2 digits = valid Indian GST State Code (01-38), and matching shop state when provided
 *
 * Note: Unlike regular GSTINs, GST Enrolment IDs contain a portal sequence (e.g. 062600112041ES0)
 * and do NOT embed the seller's PAN in characters 3-12.
 */
export function verifyEnrollmentIdMatch(params: {
  enrollmentId?: string | null;
  pan?: string | null;
  state?: string | null;
}): EnrollmentIdVerificationResult {
  const cleanId = normalizeEnrollmentId(params.enrollmentId) || '';
  const cleanState = (params.state || '').trim();

  if (!ENROLMENT_ID_REGEX.test(cleanId)) {
    return {
      isValid: false,
      enrollmentId: cleanId,
      stateCode: '',
      stateName: '',
      panFromEnrollment: '',
      panMatchesEnteredPan: true,
      stateMatchesShopState: false,
      status: 'INVALID_FORMAT',
      message:
        'GST Enrolment ID must be exactly 15 alphanumeric characters (e.g. 062600112041ES0).',
    };
  }

  const stateCode = cleanId.slice(0, 2);
  const stateName = GST_STATE_CODES[stateCode] || '';
  if (!stateName) {
    return {
      isValid: false,
      enrollmentId: cleanId,
      stateCode,
      stateName: '',
      panFromEnrollment: '',
      panMatchesEnteredPan: true,
      stateMatchesShopState: false,
      status: 'INVALID_STATE_CODE',
      message: `Enrolment ID first 2 digits '${stateCode}' are not a valid Indian GST state code (01–38).`,
    };
  }

  const normalizedCodeState = normalizeIndianState(stateName);
  const normalizedEnteredState = normalizeIndianState(cleanState);
  const stateMatchesShopState =
    !normalizedEnteredState || normalizedCodeState === normalizedEnteredState;

  if (!stateMatchesShopState) {
    return {
      isValid: false,
      enrollmentId: cleanId,
      stateCode,
      stateName,
      panFromEnrollment: '',
      panMatchesEnteredPan: true,
      stateMatchesShopState: false,
      status: 'STATE_MISMATCH',
      message: `Enrolment ID state code '${stateCode}' belongs to ${stateName}, which does not match shop state '${cleanState}'.`,
    };
  }

  return {
    isValid: true,
    enrollmentId: cleanId,
    stateCode,
    stateName,
    panFromEnrollment: '',
    panMatchesEnteredPan: true,
    stateMatchesShopState: true,
    status: 'VERIFIED',
    message: `Enrolment ID verified for ${stateName} (State Code ${stateCode}).`,
  };
}

/**
 * Compares two Indian legal/beneficiary names (e.g. NSDL PAN name vs Bank Account Holder name),
 * ignoring honorific prefixes and punctuation while requiring strong token agreement.
 */
export function doIndianNamesMatch(nameA?: string | null, nameB?: string | null): boolean {
  const tokenize = (raw?: string | null): string[] => {
    if (!raw) return [];
    const cleaned = raw
      .toLowerCase()
      .replace(/\b(mr|mrs|ms|miss|shri|smt|kumari|dr|prof|late|m\/s|ms\.?)\b/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return [];
    return cleaned.split(' ').filter((tok) => tok.length >= 2);
  };

  const tokensA = tokenize(nameA);
  const tokensB = tokenize(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  const shorter = tokensA.length <= tokensB.length ? tokensA : tokensB;
  const longerSet = tokensA.length <= tokensB.length ? setB : setA;

  let matches = 0;
  for (const tok of shorter) {
    if (longerSet.has(tok)) matches += 1;
  }

  if (shorter.length === 1) {
    return matches === 1;
  }
  return matches === shorter.length || (matches >= 2 && matches / shorter.length >= 0.66);
}

export type ShopTaxStatus = 'GST' | 'ENROLMENT' | 'MISSING';

export interface ShopTaxSummary {
  taxStatus: ShopTaxStatus;
  hasGst: boolean;
  hasEnrollmentId: boolean;
  gstin: string | null;
  enrollmentId: string | null;
  panNumber: string | null;
  gstDocumentUrl: string | null;
  enrollmentCertificateUrl: string | null;
  deliveryScope: SellerDeliveryScope;
}

/**
 * Resolves unified tax compliance status (GST vs Enrolment ID vs Missing) across
 * Shop, SellerProfile, and uploaded SellerDocuments for Admin monitoring.
 */
export function resolveShopTaxSummary(shop: any): ShopTaxSummary {
  const profile = shop?.sellerProfile || {};
  const docs = Array.isArray(shop?.documents) ? shop.documents : [];

  const rawGstin = String(shop?.gstin || profile?.gstin || '')
    .trim()
    .toUpperCase();
  const gstin = rawGstin || null;
  const gstValid = hasValidGst(gstin);

  const rawEnrol = normalizeEnrollmentId(shop?.enrollmentId || profile?.enrollmentId);
  const enrollmentId = rawEnrol || null;
  const enrolValid = hasValidEnrollmentId(enrollmentId);

  const rawPan = String(shop?.panNumber || profile?.panNumber || '')
    .trim()
    .toUpperCase();
  const panNumber = rawPan || null;

  const gstDocFromList = docs.find((d: any) => d?.documentType === 'GST_CERTIFICATE')?.fileUrl;
  const enrolDocFromList = docs.find(
    (d: any) => d?.documentType === 'ENROLMENT_CERTIFICATE',
  )?.fileUrl;

  const gstDocumentUrl = String(profile?.gstDocumentUrl || gstDocFromList || '').trim() || null;
  const enrollmentCertificateUrl =
    String(
      shop?.enrollmentCertificateUrl || profile?.enrollmentCertificateUrl || enrolDocFromList || '',
    ).trim() || null;

  const taxStatus: ShopTaxStatus = gstValid
    ? 'GST'
    : enrollmentId
      ? 'ENROLMENT'
      : gstin
        ? 'GST'
        : 'MISSING';

  return {
    taxStatus,
    hasGst: gstValid,
    hasEnrollmentId: enrolValid || (!gstValid && Boolean(enrollmentId)),
    gstin,
    enrollmentId,
    panNumber,
    gstDocumentUrl,
    enrollmentCertificateUrl,
    deliveryScope: gstValid ? 'PAN_INDIA' : 'INTRA_STATE',
  };
}
