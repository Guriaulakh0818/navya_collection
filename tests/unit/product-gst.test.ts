import { describe, expect, it } from 'vitest';

import {
  calculateMarketplaceCommissionInvoice,
  calculateSellerWithholding,
} from '@/backend/config/marketplace.config';
import { CommissionService } from '@/backend/services/commission.service';
import { SettlementService } from '@/backend/services/settlement.service';
import { TaxService } from '@/features/tax/services/tax.service';
import {
  resolveEffectiveProductTaxRate,
  resolveRecommendedProductGst,
} from '@/shared/utils/product-gst';

describe('Product GST Resolution & Tax-Inclusive Calculation', () => {
  it('infers 18% GST + HSN 4202 for handbags, purses, and duffel/tuffle bags', () => {
    const rec = resolveRecommendedProductGst({
      name: 'Trendy Handbag for Women | Luxury Stylish Shoulder Bag',
      categoryName: 'Handbags',
      price: 325,
    });
    expect(rec.gstRate).toBe(18);
    expect(rec.hsnCode).toBe('4202');

    const tuffleRec = resolveRecommendedProductGst({
      name: 'Travel Tuffle Bag',
      price: 799,
    });
    expect(tuffleRec.gstRate).toBe(18);
    expect(tuffleRec.hsnCode).toBe('4202');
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
      price: 325,
    });
    expect(rate).toBe(0);
  });

  it('falls back to recommended GST when GST-registered seller has legacy 0% in DB', () => {
    const rate = resolveEffectiveProductTaxRate({
      sellerHasGst: true,
      storedTaxRate: 0,
      name: 'Trendy Handbag for Women',
      categoryName: 'Handbags',
      price: 325,
    });
    expect(rate).toBe(18);
  });

  it('extracts included 18% GST from ₹325 selling price for GST seller (IGST inter-state)', () => {
    const res = TaxService.calculateItemDynamicTax({
      price: 325,
      quantity: 1,
      sellerGstStatus: 'REGISTERED',
      explicitTaxRate: 18,
      sellerState: 'Uttar Pradesh',
      customerState: 'Haryana',
    });

    // Taxable = 325 / 1.18 = 275.42; Included GST = 325 - 275.42 = 49.58
    expect(res.taxRate).toBe(18);
    expect(res.taxAmount).toBe(49.58);
    expect(res.taxType).toBe('IGST');
    expect(res.igst).toBe(49.58);
    expect(res.cgst).toBe(0);
    expect(res.sgst).toBe(0);
  });

  it('splits included GST 50/50 into CGST + SGST for same-state GST seller orders', () => {
    const res = TaxService.calculateItemDynamicTax({
      price: 325,
      quantity: 1,
      sellerGstStatus: 'REGISTERED',
      explicitTaxRate: 18,
      sellerState: 'Uttar Pradesh',
      customerState: 'UP',
    });

    expect(res.taxRate).toBe(18);
    expect(res.taxAmount).toBe(49.58);
    expect(res.taxType).toBe('CGST_SGST');
    expect(res.cgst).toBe(24.79);
    expect(res.sgst).toBe(24.79);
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

  it('does not overpay seller GST when CommissionService calculates GST-inclusive payout', () => {
    // Selling price ₹325 already includes ₹49.58 GST; MRP ₹599 -> 10% commission = ₹59.90
    const gstItem = CommissionService.calculateItemCommission({
      mrp: 599,
      sellingPrice: 325,
      quantity: 1,
      taxRate: 18,
      taxAmount: 49.58,
      sellerGstStatus: 'REGISTERED',
      sellerGstin: '09AZUPL0595L1ZG',
      isTaxInclusive: true,
    });
    expect(gstItem.commissionAmount).toBe(59.9);
    expect(gstItem.sellerTotalPayout).toBe(265.1); // 325 - 59.90 (never 325 - 59.90 + 49.58)
    expect(gstItem.sellerGstAmount).toBe(49.58);
    expect(gstItem.sellerBasePayout).toBe(215.52); // 265.10 - 49.58

    const nonGstItem = CommissionService.calculateItemCommission({
      mrp: 599,
      sellingPrice: 325,
      quantity: 1,
      taxRate: 0,
      taxAmount: 0,
      sellerGstStatus: 'UNREGISTERED',
      sellerGstin: null,
      isTaxInclusive: true,
    });
    expect(nonGstItem.sellerGstAmount).toBe(0);
    expect(nonGstItem.sellerTotalPayout).toBe(265.1);
  });

  it('implements exact ₹1,050 (5% GST) Intra-State CGST/SGST, Inter-State IGST, 0.5% TCS, and 18% Comm GST rules', () => {
    // Case A: Same State (Haryana -> Haryana) -> ₹25 CGST + ₹25 SGST, ₹1,000 Base
    const intra = TaxService.calculateItemDynamicTax({
      price: 1050,
      quantity: 1,
      sellerGstStatus: 'REGISTERED',
      explicitTaxRate: 5,
      sellerState: 'Haryana',
      customerState: 'Haryana',
    });
    expect(intra.taxAmount).toBe(50);
    expect(intra.taxType).toBe('CGST_SGST');
    expect(intra.cgst).toBe(25);
    expect(intra.sgst).toBe(25);
    expect(intra.igst).toBe(0);

    // Case B: Different State (Haryana -> Punjab/Delhi) -> ₹50 IGST
    const inter = TaxService.calculateItemDynamicTax({
      price: 1050,
      quantity: 1,
      sellerGstStatus: 'REGISTERED',
      explicitTaxRate: 5,
      sellerState: 'Haryana',
      customerState: 'Punjab',
    });
    expect(inter.taxAmount).toBe(50);
    expect(inter.taxType).toBe('IGST');
    expect(inter.igst).toBe(50);

    // Settlement: ₹50 GST stays inside Seller Payout; 0.5% TCS on ₹1,000 base = ₹5; 18% GST on Commission
    const settlement = SettlementService.computeSettlementBreakdown({
      grossProductValue: 1050,
      totalMrp: 1500,
      commissionAmount: 150,
      sellerGstStatus: 'REGISTERED',
      sellerGstRate: 5,
      sellerGstAmount: 50,
      isTaxInclusive: true,
    });
    expect(settlement.sellerTotalPayout).toBe(900); // 1050 - 150 (includes ₹50 customer GST)
    expect(settlement.sellerGstAmount).toBe(50);
    expect(settlement.sellerBasePayout).toBe(850);

    const withholding = calculateSellerWithholding({
      taxableValue: 1000,
      grossSaleAmount: 1050,
      isInterState: true,
    });
    expect(withholding.tcsAmount).toBe(5); // 0.5% of ₹1,000 Base Value

    const commInvoice = calculateMarketplaceCommissionInvoice(1500, 10);
    expect(commInvoice.baseCommission).toBe(150);
    expect(commInvoice.commissionGstAmount).toBe(27); // 18% of ₹150 Commission
  });
});
