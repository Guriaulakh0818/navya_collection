import { describe, expect, it } from 'vitest';

import { CommissionService } from '@/backend/services/commission.service';
import { TaxService } from '@/features/tax/services/tax.service';
import {
  resolveEffectiveProductTaxRate,
  resolveRecommendedProductGst,
} from '@/shared/utils/product-gst';

describe('Product GST Resolution & Tax-Exclusive Calculation', () => {
  it('infers 18% GST + HSN 4202 for handbags and purses', () => {
    const rec = resolveRecommendedProductGst({
      name: 'Trendy Handbag for Women | Luxury Stylish Shoulder Bag',
      categoryName: 'Handbags',
      price: 275,
    });
    expect(rec.gstRate).toBe(18);
    expect(rec.hsnCode).toBe('4202');
  });

  it('infers 5% (< ₹1000) and 12% (>= ₹1000) GST for footwear and apparel', () => {
    expect(
      resolveRecommendedProductGst({
        name: 'Men White Sneakers',
        categoryName: 'Casual Shoes & Sneakers',
        price: 1169,
      }),
    ).toEqual({ gstRate: 12, hsnCode: '6404' });

    expect(
      resolveRecommendedProductGst({
        name: "Women's Maroon Running Leggings",
        categoryName: 'Activewear',
        price: 299,
      }),
    ).toEqual({ gstRate: 5, hsnCode: '6204' });
  });

  it('forces 0% effective GST for Non-GST / Enrolment ID sellers even if storedTaxRate is positive', () => {
    const rate = resolveEffectiveProductTaxRate({
      sellerHasGst: false,
      storedTaxRate: 18,
      name: 'Handbag',
      price: 275,
    });
    expect(rate).toBe(0);
  });

  it('falls back to recommended GST when GST-registered seller has legacy 0% in DB', () => {
    const rate = resolveEffectiveProductTaxRate({
      sellerHasGst: true,
      storedTaxRate: 0,
      name: 'Trendy Handbag for Women',
      categoryName: 'Handbags',
      price: 275,
    });
    expect(rate).toBe(18);
  });

  it('adds 18% GST on top of ₹275 selling price for GST seller (IGST inter-state)', () => {
    const res = TaxService.calculateItemDynamicTax({
      price: 275,
      quantity: 1,
      sellerGstStatus: 'REGISTERED',
      explicitTaxRate: 18,
      sellerState: 'Uttar Pradesh',
      customerState: 'Haryana',
    });

    expect(res.taxRate).toBe(18);
    expect(res.taxAmount).toBe(49.5);
    expect(res.taxType).toBe('IGST');
    expect(res.igst).toBe(49.5);
    expect(res.cgst).toBe(0);
    expect(res.sgst).toBe(0);
  });

  it('splits GST 50/50 into CGST + SGST for same-state GST seller orders', () => {
    const res = TaxService.calculateItemDynamicTax({
      price: 275,
      quantity: 1,
      sellerGstStatus: 'REGISTERED',
      explicitTaxRate: 18,
      sellerState: 'Uttar Pradesh',
      customerState: 'UP',
    });

    expect(res.taxRate).toBe(18);
    expect(res.taxAmount).toBe(49.5);
    expect(res.taxType).toBe('CGST_SGST');
    expect(res.cgst).toBe(24.75);
    expect(res.sgst).toBe(24.75);
    expect(res.igst).toBe(0);
  });

  it('charges ₹0 EXEMPT tax for Unregistered / Enrolment ID seller', () => {
    const res = TaxService.calculateItemDynamicTax({
      price: 1499,
      quantity: 1,
      sellerGstStatus: 'UNREGISTERED',
      explicitTaxRate: 18,
      sellerState: 'Haryana',
      customerState: 'Haryana',
    });

    expect(res.taxRate).toBe(0);
    expect(res.taxAmount).toBe(0);
    expect(res.taxType).toBe('EXEMPT');
    expect(res.sellerGstAmount).toBe(0);
  });

  it('adds sellerGstAmount to GST seller payout and ₹0 to Unregistered seller payout in CommissionService', () => {
    const gstItem = CommissionService.calculateItemCommission({
      mrp: 500,
      sellingPrice: 275,
      quantity: 1,
      taxRate: 18,
      taxAmount: 49.5,
      sellerGstStatus: 'REGISTERED',
      sellerGstin: '09AZUPL0595L1ZG',
    });
    expect(gstItem.commissionAmount).toBe(50);
    expect(gstItem.sellerBasePayout).toBe(225);
    expect(gstItem.sellerGstAmount).toBe(49.5);
    expect(gstItem.sellerTotalPayout).toBe(274.5);

    const nonGstItem = CommissionService.calculateItemCommission({
      mrp: 500,
      sellingPrice: 275,
      quantity: 1,
      taxRate: 0,
      taxAmount: 0,
      sellerGstStatus: 'UNREGISTERED',
      sellerGstin: null,
    });
    expect(nonGstItem.sellerGstAmount).toBe(0);
    expect(nonGstItem.sellerTotalPayout).toBe(225);
  });
});
