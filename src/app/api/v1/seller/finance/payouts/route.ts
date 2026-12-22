import { NextRequest, NextResponse } from 'next/server';

import { MARKETPLACE_CONFIG } from '@/backend/config/marketplace.config';
import { getCurrentUser } from '@/backend/lib/session';
import { CommissionService } from '@/backend/services/commission.service';
import { Founding50Service } from '@/backend/services/founding-50.service';
import { ensureOrderSchemaSynced } from '@/lib/order-schema-guard';
import { prisma } from '@/lib/prisma';
import { isShopGstRegistered } from '@/shared/utils/gst-eligibility';

export const dynamic = 'force-dynamic';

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

    await ensureOrderSchemaSynced().catch(() => {});

    const { searchParams } = new URL(request.url);
    const shopId = searchParams.get('shopId');

    let targetShopId: string | null = null;

    if (isAdmin) {
      if (shopId) {
        targetShopId = shopId;
      } else {
        const firstShop = await prisma.shop.findFirst({
          where: { status: 'APPROVED', deletedAt: null },
          select: { id: true },
        });
        targetShopId = firstShop?.id || null;
      }
    } else {
      const ownedShops = await prisma.shop.findMany({
        where: { ownerId: user.id, deletedAt: null },
        select: { id: true },
      });
      const ownedIds = ownedShops.map((s) => s.id);
      if (shopId) {
        if (!ownedIds.includes(shopId)) {
          return NextResponse.json(
            { success: false, message: 'Forbidden. You do not own this shop.' },
            { status: 403 },
          );
        }
        targetShopId = shopId;
      } else {
        targetShopId = ownedIds[0] || null;
      }
    }

    if (!targetShopId) {
      return NextResponse.json(
        { success: false, message: 'Seller shop not found.' },
        { status: 400 },
      );
    }

    // 1. Fetch Vendor Orders for Shop with Settlement & Items (with fallback if settlement table not ready)
    let vendorOrders: any[] = [];
    try {
      vendorOrders = await prisma.vendorOrder.findMany({
        where: { shopId: targetShopId },
        orderBy: { createdAt: 'desc' },
        include: {
          masterOrder: {
            select: {
              orderNumber: true,
              paymentStatus: true,
              paymentMethod: true,
              createdAt: true,
            },
          },
          settlement: true,
          items: true,
        },
      });
    } catch {
      vendorOrders = await prisma.vendorOrder.findMany({
        where: { shopId: targetShopId },
        orderBy: { createdAt: 'desc' },
        include: {
          masterOrder: {
            select: {
              orderNumber: true,
              paymentStatus: true,
              paymentMethod: true,
              createdAt: true,
            },
          },
          items: true,
        },
      });
    }

    // 2. Fetch Payout History
    const payouts = await prisma.vendorPayout.findMany({
      where: { shopId: targetShopId },
      orderBy: { createdAt: 'desc' },
    });

    const shopRecord = await prisma.shop.findUnique({
      where: { id: targetShopId },
      select: {
        id: true,
        name: true,
        state: true,
        gstin: true,
        enrollmentId: true,
        sellerProfile: { select: { gstin: true } },
      },
    });
    const isGstSeller = isShopGstRegistered(shopRecord);

    // 3. Compute Authoritative BM-03 Financial Totals (GST-Inclusive Selling Prices)
    let totalSellingPrice = 0;
    let totalMrp = 0;
    let totalCommission = 0;
    let totalCommissionGst = 0;
    let totalTaxableBaseValue = 0;
    let totalSellerBasePayout = 0;
    let totalSellerGstAmount = 0;
    let totalGstTcsAmount = 0;
    let totalSellerPayout = 0;
    let totalShippingDeductions = 0;
    let totalReturnDeductions = 0;
    let totalAdjustments = 0;
    let netSettlementAmount = 0;

    vendorOrders.forEach((vo) => {
      const sp = Number(vo.totalAmount || 0);
      const mrp = Number(vo.totalMrp || vo.totalAmount || 0);
      const comm = Number(vo.commissionAmount || 0);
      const commGst = CommissionService.roundMoney(
        comm * MARKETPLACE_CONFIG.TAX.COMMISSION_SERVICE_GST_RATE,
      );
      const itemsGstSum = (vo.items || []).reduce(
        (s: number, it: any) => s + Number(it.sellerGstAmount || it.taxAmount || 0),
        0,
      );
      const gst = isGstSeller ? Number(vo.sellerGstAmount || itemsGstSum || 0) : 0;
      const taxableBase = Math.max(0, CommissionService.roundMoney(sp - gst));
      const tcs = isGstSeller
        ? CommissionService.roundMoney(taxableBase * MARKETPLACE_CONFIG.TAX.GST_TCS_RATE)
        : 0;
      const grossPayoutBeforeWithholding = Number(
        vo.vendorPayoutAmount ?? Math.max(0, CommissionService.roundMoney(sp - comm)),
      );
      const basePayout = Number(
        vo.sellerBasePayout ??
          Math.max(0, CommissionService.roundMoney(grossPayoutBeforeWithholding - gst)),
      );
      const netOrderPayout = Math.max(
        0,
        CommissionService.roundMoney(grossPayoutBeforeWithholding - commGst - tcs),
      );

      totalSellingPrice += sp;
      totalMrp += mrp;
      totalCommission += comm;
      totalCommissionGst += commGst;
      totalTaxableBaseValue += taxableBase;
      totalSellerBasePayout += basePayout;
      totalSellerGstAmount += gst;
      totalGstTcsAmount += tcs;
      totalSellerPayout += netOrderPayout;

      if (vo.settlement) {
        totalShippingDeductions += Number(vo.settlement.returnShippingDeduction || 0);
        totalReturnDeductions += Number(vo.settlement.refundedProductValue || 0);
        totalAdjustments += Number(vo.settlement.adjustments || 0);
        netSettlementAmount += Math.max(
          0,
          CommissionService.roundMoney(
            Number(vo.settlement.netSettlementAmount || 0) - commGst - tcs,
          ),
        );
      } else {
        netSettlementAmount += netOrderPayout;
      }
    });

    let totalSettled = 0;
    payouts.forEach((p) => {
      if (p.status === 'PAID') {
        totalSettled += Number(p.amount || 0);
      }
    });

    const pendingPayout = Math.max(0, netSettlementAmount - totalSettled);

    const foundingProgress = await Founding50Service.getSellerProgress(targetShopId);

    return NextResponse.json({
      success: true,
      data: {
        shop: shopRecord
          ? {
              id: shopRecord.id,
              name: shopRecord.name,
              state: shopRecord.state,
              isGstSeller,
            }
          : null,
        founding50: foundingProgress,
        summary: {
          totalMrp: CommissionService.roundMoney(totalMrp),
          sellingPrice: CommissionService.roundMoney(totalSellingPrice),
          taxableBaseValue: CommissionService.roundMoney(totalTaxableBaseValue),
          grossEarnings: CommissionService.roundMoney(totalSellingPrice),
          commissionBaseAmount: CommissionService.roundMoney(totalMrp),
          commissionRate: foundingProgress.isFoundingSeller ? foundingProgress.currentRate : 10.0,
          commissionAmount: CommissionService.roundMoney(totalCommission),
          commissionGst18: CommissionService.roundMoney(totalCommissionGst),
          gstTcsAmount: CommissionService.roundMoney(totalGstTcsAmount),
          sellerBasePayout: CommissionService.roundMoney(totalSellerBasePayout),
          sellerGstAmount: CommissionService.roundMoney(totalSellerGstAmount),
          sellerTotalPayout: CommissionService.roundMoney(totalSellerPayout),
          shippingDeductions: CommissionService.roundMoney(totalShippingDeductions),
          returnDeductions: CommissionService.roundMoney(totalReturnDeductions),
          adjustments: CommissionService.roundMoney(totalAdjustments),
          netSettlementAmount: CommissionService.roundMoney(netSettlementAmount),
          totalSettled: CommissionService.roundMoney(totalSettled),
          pendingPayout: CommissionService.roundMoney(pendingPayout),
          commissionStructure:
            'Selling Price is GST-Inclusive | Net Payout = Selling Price − Commission − 18% Comm. GST − 0.5% TCS (Base Value) | Customer GST stays in Seller Payout for GSTR-1',
        },
        orders: vendorOrders,
        payouts,
      },
    });
  } catch (error: any) {
    console.error('❌ GET Seller Payout Ledger Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to load seller payout ledger.' },
      { status: 500 },
    );
  }
}
