import { describe, expect, it } from 'vitest';

import {
  canSellerDeliverToState,
  getSellerDeliveryScope,
  hasValidGst,
  hasValidUdyam,
  normalizeIndianState,
  normalizeUdyamNumber,
} from '@/shared/utils/gst-eligibility';
import {
  businessTypeSchema,
  documentsSchema,
  sellerRegistrationSchema,
} from '@/shared/validations/seller-registration.schema';
import { shopManagementSchema } from '@/shared/validations/shop-management.schema';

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

    // Non-GST seller blocked for out-of-state customers
    const crossStateCheck = canSellerDeliverToState(nonGstShop, 'Maharashtra');
    expect(crossStateCheck.allowed).toBe(false);
    expect(crossStateCheck.deliveryScope).toBe('INTRA_STATE');
    expect(crossStateCheck.reason).toContain('Hisar Craft Loom');
    expect(crossStateCheck.reason).toContain('Haryana');

    // Non-GST seller blocked during strict order creation if state unknown
    const strictUnknown = canSellerDeliverToState(nonGstShop, '', {
      requireKnownCustomerStateForNonGst: true,
    });
    expect(strictUnknown.allowed).toBe(false);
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
        legalName: 'Asha Textiles',
        pan: 'ABCDE1234F',
        hasGst: false,
        gstin: '',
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
        shopPhoto: 'https://res.cloudinary.com/demo/image/upload/shop.jpg',
        udyamCertificate: 'https://res.cloudinary.com/demo/image/upload/udyam.jpg',
      },
    });
    expect(validNonGst.success).toBe(true);

    const invalidUdyam = businessTypeSchema.safeParse({
      businessType: 'PROPRIETORSHIP',
      legalName: 'Test Biz',
      pan: 'ABCDE1234F',
      udyamNumber: 'BAD-UDYAM-123',
    });
    expect(invalidUdyam.success).toBe(false);

    const docsParse = documentsSchema.safeParse({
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
      udyamNumber: 'udyam-hr-05-0012345',
    });
    expect(shopMgmt.success).toBe(true);
    if (shopMgmt.success) {
      expect(shopMgmt.data.udyamNumber).toBe('UDYAM-HR-05-0012345');
    }
  });
});
