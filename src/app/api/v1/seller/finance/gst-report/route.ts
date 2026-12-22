import { NextRequest, NextResponse } from 'next/server';

import { MARKETPLACE_CONFIG } from '@/backend/config/marketplace.config';
import { getCurrentUser } from '@/backend/lib/session';
import { CommissionService } from '@/backend/services/commission.service';
import { prisma } from '@/lib/prisma';
import {
  isShopGstRegistered,
  normalizeIndianState,
  resolveShopEffectiveGstin,
} from '@/shared/utils/gst-eligibility';
import {
  resolveEffectiveProductTaxRate,
  resolveRecommendedProductGst,
} from '@/shared/utils/product-gst';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/seller/finance/gst-report?month=YYYY-MM&shopId=...
 *
 * Generates the seller's monthly GST Sales & Compliance Report for GSTR-1 & GSTR-8:
 * - State-wise CGST/SGST (Intra-State) vs IGST (Inter-State) breakup
 * - Taxable Base Value vs Included Customer GST (GST-inclusive selling prices)
 * - 0.5% GST TCS (Section 52 CGST Act on Base Value) for GSTR-8
 * - 18% Marketplace Service GST on Commission
 */
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser(undefined, request);
    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const roleUpper = (user.role || '').toUpperCase();
    const isAdmin = ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'SUPERVISOR'].includes(roleUpper);
    const isSeller = roleUpper === 'SELLER' || Boolean(user.shopId);

    if (!isAdmin && !isSeller) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Seller or Admin access required.' },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const requestedShopId = searchParams.get('shopId');
    const monthParam = searchParams.get('month');

    const now = new Date();
    const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const targetMonth = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : defaultMonth;
    const [yearStr, monthStr] = targetMonth.split('-');
    const yearNum = Number(yearStr);
    const monthNum = Number(monthStr);
    const periodStart = new Date(Date.UTC(yearNum, monthNum - 1, 1, 0, 0, 0));
    const periodEnd = new Date(Date.UTC(yearNum, monthNum, 1, 0, 0, 0));

    let shop = null;
    if (isAdmin && requestedShopId) {
      shop = await prisma.shop.findFirst({
        where: { id: requestedShopId, deletedAt: null },
        include: { sellerProfile: { select: { gstin: true, state: true } } },
      });
    } else {
      shop = await prisma.shop.findFirst({
        where: {
          deletedAt: null,
          ...(requestedShopId ? { id: requestedShopId } : {}),
          OR: [{ ownerId: user.id }, ...(user.email ? [{ email: user.email }] : [])],
        },
        include: { sellerProfile: { select: { gstin: true, state: true } } },
      });
    }

    if (!shop && isAdmin && !requestedShopId) {
      shop = await prisma.shop.findFirst({
        where: { status: 'APPROVED', deletedAt: null },
        include: { sellerProfile: { select: { gstin: true, state: true } } },
      });
    }

    if (!shop) {
      return NextResponse.json(
        { success: false, message: 'Seller shop not found.' },
        { status: 404 },
      );
    }

    const isGstSeller = isShopGstRegistered(shop);
    const sellerGstin = resolveShopEffectiveGstin(shop);
    const sellerState = shop.state || shop.sellerProfile?.state || 'Haryana';
    const normalizedSellerState = normalizeIndianState(sellerState);

    const vendorOrders = await prisma.vendorOrder.findMany({
      where: {
        shopId: shop.id,
        createdAt: { gte: periodStart, lt: periodEnd },
        status: { notIn: ['CANCELLED', 'RTO'] },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        masterOrder: {
          select: {
            orderNumber: true,
            orderStatus: true,
            paymentMethod: true,
            paymentStatus: true,
            createdAt: true,
            address: { select: { state: true, city: true } },
          },
        },
        items: {
          include: {
            product: {
              select: {
                hsnCode: true,
                taxRate: true,
                category: { select: { name: true, slug: true } },
              },
            },
          },
        },
      },
    });

    const stateWiseMap = new Map<
      string,
      {
        state: string;
        supplyType: 'INTRA_STATE' | 'INTER_STATE';
        invoiceCount: number;
        taxableValue: number;
        cgst: number;
        sgst: number;
        igst: number;
        totalGst: number;
        grossSales: number;
        tcsAmount: number;
      }
    >();

    const invoices: Array<{
      invoiceNumber: string;
      vendorOrderNumber: string;
      orderNumber: string;
      date: string;
      customerState: string;
      supplyType: 'INTRA_STATE' | 'INTER_STATE';
      documentType: 'TAX_INVOICE' | 'BILL_OF_SUPPLY';
      hsnCodes: string;
      grossAmount: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
      totalGst: number;
      commissionAmount: number;
      commissionGst18: number;
      tcsAmount: number;
      netBankPayout: number;
    }> = [];

    let totalGrossSales = 0;
    let totalTaxableValue = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let totalGstLiability = 0;
    let totalCommission = 0;
    let totalCommissionGst18 = 0;
    let totalTcsAmount = 0;

    for (const vo of vendorOrders) {
      const customerState = vo.masterOrder?.address?.state || sellerState;
      const isInterState =
        normalizedSellerState !== normalizeIndianState(customerState || sellerState);
      const supplyType: 'INTRA_STATE' | 'INTER_STATE' = isInterState
        ? 'INTER_STATE'
        : 'INTRA_STATE';

      let orderGross = 0;
      let orderTaxable = 0;
      let orderCgst = 0;
      let orderSgst = 0;
      let orderIgst = 0;
      let orderGst = 0;
      const hsnSet = new Set<string>();

      for (const itm of vo.items) {
        const lineGross = CommissionService.roundMoney(
          Number(itm.total || Number(itm.price) * Number(itm.quantity)),
        );
        const ratePct = resolveEffectiveProductTaxRate({
          sellerHasGst: isGstSeller,
          storedTaxRate:
            itm.taxRate !== null && itm.taxRate !== undefined && Number(itm.taxRate) > 0
              ? Number(itm.taxRate)
              : itm.product?.taxRate !== null && itm.product?.taxRate !== undefined
                ? Number(itm.product.taxRate)
                : 0,
          name: itm.name,
          categoryName: itm.product?.category?.name,
          categorySlug: itm.product?.category?.slug,
          price: Number(itm.price),
        });

        const recHsn = resolveRecommendedProductGst({
          name: itm.name,
          categoryName: itm.product?.category?.name,
          categorySlug: itm.product?.category?.slug,
          price: Number(itm.price),
        }).hsnCode;
        hsnSet.add(itm.product?.hsnCode || recHsn);

        const lineGst = isGstSeller
          ? CommissionService.roundMoney(
              lineGross - CommissionService.roundMoney((lineGross * 100) / (100 + ratePct)),
            )
          : 0;
        const lineTaxable = CommissionService.roundMoney(lineGross - lineGst);
        const lineCgst =
          !isGstSeller || isInterState ? 0 : CommissionService.roundMoney(lineGst / 2);
        const lineSgst =
          !isGstSeller || isInterState ? 0 : CommissionService.roundMoney(lineGst - lineCgst);
        const lineIgst = isGstSeller && isInterState ? lineGst : 0;

        orderGross = CommissionService.roundMoney(orderGross + lineGross);
        orderTaxable = CommissionService.roundMoney(orderTaxable + lineTaxable);
        orderCgst = CommissionService.roundMoney(orderCgst + lineCgst);
        orderSgst = CommissionService.roundMoney(orderSgst + lineSgst);
        orderIgst = CommissionService.roundMoney(orderIgst + lineIgst);
        orderGst = CommissionService.roundMoney(orderGst + lineGst);
      }

      if (vo.items.length === 0) {
        orderGross = CommissionService.roundMoney(Number(vo.totalAmount || 0));
        orderGst = isGstSeller ? CommissionService.roundMoney(Number(vo.sellerGstAmount || 0)) : 0;
        orderTaxable = CommissionService.roundMoney(orderGross - orderGst);
        orderCgst = !isGstSeller || isInterState ? 0 : CommissionService.roundMoney(orderGst / 2);
        orderSgst =
          !isGstSeller || isInterState ? 0 : CommissionService.roundMoney(orderGst - orderCgst);
        orderIgst = isGstSeller && isInterState ? orderGst : 0;
      }

      const comm = CommissionService.roundMoney(Number(vo.commissionAmount || 0));
      const commGst18 = CommissionService.roundMoney(
        comm * MARKETPLACE_CONFIG.TAX.COMMISSION_SERVICE_GST_RATE,
      );
      const tcsAmount = isGstSeller
        ? CommissionService.roundMoney(orderTaxable * MARKETPLACE_CONFIG.TAX.GST_TCS_RATE)
        : 0;
      const netBankPayout = CommissionService.roundMoney(
        Math.max(0, orderGross - comm - commGst18 - tcsAmount),
      );

      totalGrossSales = CommissionService.roundMoney(totalGrossSales + orderGross);
      totalTaxableValue = CommissionService.roundMoney(totalTaxableValue + orderTaxable);
      totalCgst = CommissionService.roundMoney(totalCgst + orderCgst);
      totalSgst = CommissionService.roundMoney(totalSgst + orderSgst);
      totalIgst = CommissionService.roundMoney(totalIgst + orderIgst);
      totalGstLiability = CommissionService.roundMoney(totalGstLiability + orderGst);
      totalCommission = CommissionService.roundMoney(totalCommission + comm);
      totalCommissionGst18 = CommissionService.roundMoney(totalCommissionGst18 + commGst18);
      totalTcsAmount = CommissionService.roundMoney(totalTcsAmount + tcsAmount);

      const stateKey = `${customerState.trim()}__${supplyType}`;
      const existingState = stateWiseMap.get(stateKey) || {
        state: customerState.trim() || sellerState,
        supplyType,
        invoiceCount: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalGst: 0,
        grossSales: 0,
        tcsAmount: 0,
      };
      existingState.invoiceCount += 1;
      existingState.taxableValue = CommissionService.roundMoney(
        existingState.taxableValue + orderTaxable,
      );
      existingState.cgst = CommissionService.roundMoney(existingState.cgst + orderCgst);
      existingState.sgst = CommissionService.roundMoney(existingState.sgst + orderSgst);
      existingState.igst = CommissionService.roundMoney(existingState.igst + orderIgst);
      existingState.totalGst = CommissionService.roundMoney(existingState.totalGst + orderGst);
      existingState.grossSales = CommissionService.roundMoney(
        existingState.grossSales + orderGross,
      );
      existingState.tcsAmount = CommissionService.roundMoney(existingState.tcsAmount + tcsAmount);
      stateWiseMap.set(stateKey, existingState);

      invoices.push({
        invoiceNumber: `INV-${vo.vendorOrderNumber}`,
        vendorOrderNumber: vo.vendorOrderNumber,
        orderNumber: vo.masterOrder?.orderNumber || vo.vendorOrderNumber,
        date: vo.createdAt.toISOString(),
        customerState,
        supplyType,
        documentType: isGstSeller ? 'TAX_INVOICE' : 'BILL_OF_SUPPLY',
        hsnCodes: Array.from(hsnSet).join(', ') || '6204',
        grossAmount: orderGross,
        taxableValue: orderTaxable,
        cgst: orderCgst,
        sgst: orderSgst,
        igst: orderIgst,
        totalGst: orderGst,
        commissionAmount: comm,
        commissionGst18: commGst18,
        tcsAmount,
        netBankPayout,
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        month: targetMonth,
        shop: {
          id: shop.id,
          name: shop.name,
          state: sellerState,
          isGstSeller,
          gstin: sellerGstin,
          enrollmentId: shop.enrollmentId || null,
        },
        summary: {
          invoiceCount: invoices.length,
          grossSales: totalGrossSales,
          taxableBaseValue: totalTaxableValue,
          cgst: totalCgst,
          sgst: totalSgst,
          igst: totalIgst,
          totalGstLiability,
          commissionAmount: totalCommission,
          commissionGst18: totalCommissionGst18,
          tcsAmount: totalTcsAmount,
          netBankPayout: CommissionService.roundMoney(
            Math.max(0, totalGrossSales - totalCommission - totalCommissionGst18 - totalTcsAmount),
          ),
        },
        stateWiseSummary: Array.from(stateWiseMap.values()),
        invoices,
      },
    });
  } catch (error: any) {
    console.error('[SELLER_MONTHLY_GST_REPORT_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to generate monthly GST report.' },
      { status: 500 },
    );
  }
}
