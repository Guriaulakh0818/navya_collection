import { describe, expect, it } from 'vitest';

import {
  canSellerDeliverToState,
  doIndianNamesMatch,
  evaluateTurnoverCompliance,
  formatIndianStateName,
  getSellerDeliveryScope,
  getSellerTaxDocumentType,
  getSellerTurnoverThresholds,
  hasValidEnrollmentId,
  hasValidGst,
  hasValidUdyam,
  isShopGstRegistered,
  isSpecialCategoryGstState,
  normalizeEnrollmentId,
  normalizeIndianState,
  normalizeUdyamNumber,
  resolveShopEffectiveGstin,
  verifyEnrollmentIdMatch,
} from '../../src/shared/utils/gst-eligibility';
import {
  businessTypeSchema,
  documentsSchema,
  sellerRegistrationSchema,
} from '../../src/shared/validations/seller-registration.schema';
import { shopManagementSchema } from '../../src/shared/validations/shop-management.schema';

describe('GST Intra-State Compliance & Udyam Validation', () => {
  it('validates Indian GSTIN format accurately', () => {
    expect(hasValidGst('06ABCDE1234F1Z5')).toBe(true);
    expect(hasValidGst(' 07aabcu9603r1zm ')).toBe(true);
    expect(hasValidGst('')).toBe(false);
    expect(hasValidGst(null)).toBe(false);
    expect(hasValidGst('INVALIDGST123')).toBe(false);
  });

  it('validates and normalizes Udyam Registration Numbers', () => {
    expect(normalizeUdyamNumber(' udyam-hr-05-0012345 ')).toBe('UDYAM-HR-05-0012345');
    expect(hasValidUdyam('UDYAM-HR-05-0012345')).toBe(true);
    expect(hasValidUdyam('udyam-mh-12-9876543')).toBe(true);
    expect(hasValidUdyam('UDYAM-HR-05-123')).toBe(false);
    expect(hasValidUdyam('')).toBe(false);
  });

  it('normalizes Indian state names and common aliases consistently', () => {
    expect(normalizeIndianState('NCT of Delhi')).toBe('delhi');
    expect(normalizeIndianState('New Delhi')).toBe('delhi');
    expect(normalizeIndianState('  Haryana  ')).toBe('haryana');
    expect(normalizeIndianState('Orissa')).toBe('odisha');
    expect(normalizeIndianState('Jammu & Kashmir')).toBe('jammu and kashmir');
    expect(normalizeIndianState('Hariyana')).toBe('haryana');
    expect(normalizeIndianState('Gujrat')).toBe('gujarat');
    expect(normalizeIndianState('Maharastra')).toBe('maharashtra');
    expect(normalizeIndianState('Chattisgarh')).toBe('chhattisgarh');
    expect(formatIndianStateName('Hariyana')).toBe('Haryana');
    expect(formatIndianStateName('nct of delhi')).toBe('Delhi');

    // Misspelled shop state still allows matching canonical customer state and formats cleanly
    const misspelledSameState = canSellerDeliverToState(
      { id: 'downtown', name: 'Down Town', gstin: null, state: 'Hariyana' },
      'Haryana',
    );
    expect(misspelledSameState.allowed).toBe(true);
    expect(misspelledSameState.sellerState).toBe('Haryana');

    const misspelledCrossState = canSellerDeliverToState(
      { id: 'downtown', name: 'Down Town', gstin: null, state: 'Hariyana' },
      'Punjab',
    );
    expect(misspelledCrossState.allowed).toBe(false);
    expect(misspelledCrossState.reason).toBe('Currently your area is unserviceable.');
    expect(misspelledCrossState.reason).not.toContain('GST');
    expect(misspelledCrossState.reason).not.toContain('Hariyana');
    expect(misspelledCrossState.internalReason).toContain('Haryana');
    expect(misspelledCrossState.internalReason).not.toContain('Hariyana');
  });

  it('allows Pan-India delivery for GST sellers and restricts Non-GST sellers to home state', () => {
    const gstShop = {
      id: 's1',
      name: 'Royal Silk House',
      gstin: '06ABCDE1234F1Z5',
      state: 'Haryana',
    };
    const nonGstShop = { id: 's2', name: 'Hisar Craft Loom', gstin: null, state: 'Haryana' };

    expect(getSellerDeliveryScope(gstShop.gstin)).toBe('PAN_INDIA');
    expect(getSellerDeliveryScope(nonGstShop.gstin)).toBe('INTRA_STATE');

    // GST seller ships anywhere
    expect(canSellerDeliverToState(gstShop, 'Maharashtra').allowed).toBe(true);
    expect(canSellerDeliverToState(gstShop, 'Karnataka').allowed).toBe(true);

    // Non-GST seller ships to same state (case-insensitive)
    const sameStateCheck = canSellerDeliverToState(nonGstShop, ' haryana ');
    expect(sameStateCheck.allowed).toBe(true);
    expect(sameStateCheck.hasGst).toBe(false);

    // Non-GST seller blocked for out-of-state customers with clean neutral message
    const crossStateCheck = canSellerDeliverToState(nonGstShop, 'Maharashtra');
    expect(crossStateCheck.allowed).toBe(false);
    expect(crossStateCheck.deliveryScope).toBe('INTRA_STATE');
    expect(crossStateCheck.reason).toBe('Currently your area is unserviceable.');
    expect(crossStateCheck.internalReason).toContain('Hisar Craft Loom');
    expect(crossStateCheck.internalReason).toContain('Haryana');

    // Non-GST seller blocked during strict order creation if state unknown
    const strictUnknown = canSellerDeliverToState(nonGstShop, '', {
      requireKnownCustomerStateForNonGst: true,
    });
    expect(strictUnknown.allowed).toBe(false);

    // Sanitized public shop objects (no raw gstin exposed, only hasGst/deliveryScope) must allow Pan-India for GST sellers
    const sanitizedWugoShop = {
      id: 'wugo-id',
      name: 'Wugo',
      state: 'Uttar Pradesh',
      gstin: undefined,
      hasGst: true,
      deliveryScope: 'PAN_INDIA' as const,
    };
    expect(isShopGstRegistered(sanitizedWugoShop)).toBe(true);
    expect(getSellerDeliveryScope(sanitizedWugoShop)).toBe('PAN_INDIA');
    expect(canSellerDeliverToState(sanitizedWugoShop, 'Haryana').allowed).toBe(true);
    expect(canSellerDeliverToState(sanitizedWugoShop, 'Maharashtra').allowed).toBe(true);
    expect(canSellerDeliverToState(sanitizedWugoShop, 'Tamil Nadu').allowed).toBe(true);

    // Shop whose GSTIN is stored on sellerProfile relation instead of shop.gstin must allow Pan-India
    const profileGstShop = {
      id: 'wugo-profile-id',
      name: 'Wugo',
      state: 'Uttar Pradesh',
      gstin: null,
      sellerProfile: { gstin: '09ABCDE1234F1Z5' },
    };
    expect(resolveShopEffectiveGstin(profileGstShop)).toBe('09ABCDE1234F1Z5');
    expect(isShopGstRegistered(profileGstShop)).toBe(true);
    expect(canSellerDeliverToState(profileGstShop, 'Haryana').allowed).toBe(true);

    // Explicitly sanitized Non-GST shop stays intra-state only
    const sanitizedNonGstShop = {
      id: 'non-gst-id',
      name: 'Local Crafts',
      state: 'Uttar Pradesh',
      gstin: undefined,
      hasGst: false,
      deliveryScope: 'INTRA_STATE' as const,
    };
    expect(canSellerDeliverToState(sanitizedNonGstShop, 'Uttar Pradesh').allowed).toBe(true);
    expect(canSellerDeliverToState(sanitizedNonGstShop, 'Haryana').allowed).toBe(false);
  });

  it('validates seller registration with Udyam and non-GST mode + document photos', () => {
    const validNonGst = sellerRegistrationSchema.safeParse({
      basicInfo: {
        fullName: 'Asha Sharma',
        email: 'asha@example.com',
        mobile: '9876543210',
        password: 'Password@123',
      },
      shopDetails: {
        shopName: 'Asha Boutique',
        description: 'Authentic handloom kurtis and traditional ethnic wear from Haryana.',
        phone: '9876543210',
        email: 'asha@example.com',
      },
      businessType: {
        businessType: 'PROPRIETORSHIP',
        legalName: 'Asha Sharma',
        pan: 'ABCDE1234F',
        hasGst: false,
        gstin: '',
        enrollmentId: '06ABCDE1234F1E5',
        udyamNumber: 'UDYAM-HR-05-0012345',
      },
      address: {
        fullAddress: 'Plot 12, Sector 14 Market',
        city: 'Hisar',
        state: 'Haryana',
        pincode: '125001',
      },
      bankDetails: {
        accountHolderName: 'Asha Sharma',
        bankName: 'State Bank of India',
        accountNumber: '123456789012',
        ifscCode: 'SBIN0001234',
      },
      documents: {
        panCard: 'https://res.cloudinary.com/demo/image/upload/pan.jpg',
        enrollmentCertificate: 'https://res.cloudinary.com/demo/image/upload/enrol.jpg',
        digitalSignature: 'https://res.cloudinary.com/demo/image/upload/sign.jpg',
        shopPhoto: 'https://res.cloudinary.com/demo/image/upload/shop.jpg',
        udyamCertificate: 'https://res.cloudinary.com/demo/image/upload/udyam.jpg',
      },
    });
    expect(validNonGst.success).toBe(true);

    const invalidUdyam = businessTypeSchema.safeParse({
      businessType: 'PROPRIETORSHIP',
      legalName: 'Test Biz',
      pan: 'ABCDE1234F',
      hasGst: false,
      enrollmentId: '06ABCDE1234F1E5',
      udyamNumber: 'BAD-UDYAM-123',
    });
    expect(invalidUdyam.success).toBe(false);

    const docsParse = documentsSchema.safeParse({
      panCard: 'https://res.cloudinary.com/demo/image/upload/pan.jpg',
      digitalSignature: 'https://res.cloudinary.com/demo/image/upload/sign.jpg',
      udyamCertificate: 'https://res.cloudinary.com/demo/image/upload/udyam.jpg',
    });
    expect(docsParse.success).toBe(true);

    const shopMgmt = shopManagementSchema.safeParse({
      name: 'Asha Boutique',
      phone: '9876543210',
      email: 'asha@example.com',
      fullAddress: 'Plot 12, Sector 14 Market',
      city: 'Hisar',
      state: 'Haryana',
      pincode: '125001',
      panNumber: 'ABCDE1234F',
      enrollmentId: '06abcde1234f1e5',
      udyamNumber: 'udyam-hr-05-0012345',
    });
    expect(shopMgmt.success).toBe(true);
    if (shopMgmt.success) {
      expect(shopMgmt.data.udyamNumber).toBe('UDYAM-HR-05-0012345');
      expect(shopMgmt.data.enrollmentId).toBe('06ABCDE1234F1E5');
    }

    const shopAddressUpdateWithoutTaxId = shopManagementSchema.safeParse({
      name: 'Asha Boutique',
      phone: '9876543210',
      email: 'asha@example.com',
      fullAddress: 'Plot 12, Sector 14 Market',
      city: 'Hisar',
      state: 'Haryana',
      pincode: '125001',
    });
    expect(shopAddressUpdateWithoutTaxId.success).toBe(true);

    const shopInvalidEnrollmentId = shopManagementSchema.safeParse({
      name: 'Asha Boutique',
      phone: '9876543210',
      email: 'asha@example.com',
      fullAddress: 'Plot 12, Sector 14 Market',
      city: 'Hisar',
      state: 'Haryana',
      pincode: '125001',
      enrollmentId: 'BAD123',
    });
    expect(shopInvalidEnrollmentId.success).toBe(false);
  });

  it('validates 15-character Enrolment ID and auto-selects invoice document format', () => {
    expect(normalizeEnrollmentId(' es-06-2026-0012345 ')).toBe('ES0620260012345');
    expect(hasValidEnrollmentId('ES0620260012345')).toBe(true);
    expect(hasValidEnrollmentId('12345')).toBe(false);

    expect(getSellerTaxDocumentType('06ABCDE1234F1Z5')).toBe('TAX_INVOICE');
    expect(getSellerTaxDocumentType('')).toBe('BILL_OF_SUPPLY');

    const missingEnrolmentNonGst = businessTypeSchema.safeParse({
      businessType: 'PROPRIETORSHIP',
      legalName: 'No Enrolment Biz',
      pan: 'ABCDE1234F',
      hasGst: false,
      gstin: '',
      enrollmentId: '',
    });
    expect(missingEnrolmentNonGst.success).toBe(false);

    // Enrolment ID must have valid state code (first 2 digits) & match shop state (PAN is NOT embedded in Enrolment ID)
    expect(
      verifyEnrollmentIdMatch({
        enrollmentId: '062600112041ES0',
        pan: 'JPKPK6856N',
        state: 'Haryana',
      }).isValid,
    ).toBe(true);
    expect(
      verifyEnrollmentIdMatch({
        enrollmentId: '04ZZZZZ9999Z1E5',
        pan: 'ABCDE1234F',
        state: 'Chandigarh',
      }).isValid,
    ).toBe(true);
    expect(
      verifyEnrollmentIdMatch({
        enrollmentId: '992600112041ES0',
        pan: 'JPKPK6856N',
      }).status,
    ).toBe('INVALID_STATE_CODE');
    expect(
      verifyEnrollmentIdMatch({
        enrollmentId: '042600112041ES0',
        pan: 'JPKPK6856N',
        state: 'Haryana',
      }).status,
    ).toBe('STATE_MISMATCH');

    expect(doIndianNamesMatch('Mr. Gurvinder Singh', 'Gurvinder Singh Aulakh')).toBe(true);
    expect(doIndianNamesMatch('Ramesh Kumar', 'Priya Verma')).toBe(false);
  });

  it('evaluates annual FY turnover warning and hard limit thresholds for standard vs special states', () => {
    expect(isSpecialCategoryGstState('Uttarakhand')).toBe(true);
    expect(isSpecialCategoryGstState('Haryana')).toBe(false);

    expect(getSellerTurnoverThresholds('Haryana')).toEqual({
      warnThresholdInr: 3500000,
      blockThresholdInr: 4000000,
      isSpecialState: false,
    });
    expect(getSellerTurnoverThresholds('Manipur')).toEqual({
      warnThresholdInr: 1800000,
      blockThresholdInr: 2000000,
      isSpecialState: true,
    });

    expect(
      evaluateTurnoverCompliance({ fySalesInr: 3500000, state: 'Haryana', hasGst: false }).status,
    ).toBe('WARNING');
    expect(
      evaluateTurnoverCompliance({ fySalesInr: 4000000, state: 'Haryana', hasGst: false }).status,
    ).toBe('LIMIT_REACHED');
    expect(
      evaluateTurnoverCompliance({ fySalesInr: 1900000, state: 'Uttarakhand', hasGst: false })
        .status,
    ).toBe('WARNING');
    expect(
      evaluateTurnoverCompliance({ fySalesInr: 2000000, state: 'Uttarakhand', hasGst: false })
        .status,
    ).toBe('LIMIT_REACHED');
    expect(
      evaluateTurnoverCompliance({
        fySalesInr: 5500000,
        state: 'Haryana',
        hasGst: true,
      }).status,
    ).toBe('OK');
  });
});
