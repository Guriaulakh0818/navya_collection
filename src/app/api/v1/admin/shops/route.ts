import { NextRequest, NextResponse } from 'next/server';

import { ensureSellerComplianceSchema } from '@/backend/lib/seller-schema-guard';
import { getAdminUser } from '@/backend/lib/session';
import { prisma } from '@/lib/prisma';
import { resolveShopTaxSummary } from '@/shared/utils/gst-eligibility';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/shops
 * Returns total registered merchant shops metrics and full list of boutique stores.
 */
export async function GET(request: NextRequest) {
  try {
    const admin = await getAdminUser();
    if (
      !admin ||
      !['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes(admin.role?.toUpperCase())
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin credentials required.' },
        { status: 403 },
      );
    }

    await ensureSellerComplianceSchema().catch(() => {});

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim();
    const statusFilter = searchParams.get('status') || 'ALL';
    const taxFilter = (searchParams.get('taxStatus') || 'ALL').toUpperCase();
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '100', 10), 1), 200);

    const where: any = {
      deletedAt: null,
    };
    if (statusFilter !== 'ALL') {
      where.status = statusFilter;
    }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
        { gstin: { contains: search, mode: 'insensitive' } },
        { enrollmentId: { contains: search, mode: 'insensitive' } },
        { sellerProfile: { gstin: { contains: search, mode: 'insensitive' } } },
        { sellerProfile: { enrollmentId: { contains: search, mode: 'insensitive' } } },
      ];
    }

    // 1. Fetch counts defensively
    let [totalShops, approvedShops, pendingShops, suspendedShops] = await Promise.all([
      prisma.shop.count({ where: { deletedAt: null } }).catch(() => 0),
      prisma.shop.count({ where: { status: 'APPROVED', deletedAt: null } }).catch(() => 0),
      prisma.shop
        .count({
          where: { status: { in: ['PENDING_VERIFICATION', 'UNDER_REVIEW'] }, deletedAt: null },
        })
        .catch(() => 0),
      prisma.shop.count({ where: { status: 'SUSPENDED', deletedAt: null } }).catch(() => 0),
    ]);

    // 2. Fetch shops with relational fallback to prevent crashes
    let shopsList: any[] = [];
    try {
      shopsList = await prisma.shop.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        include: {
          owner: {
            select: { name: true, email: true, mobile: true },
          },
          sellerProfile: {
            select: {
              gstin: true,
              enrollmentId: true,
              enrollmentCertificateUrl: true,
              panNumber: true,
            },
          },
          documents: {
            select: { documentType: true, fileUrl: true },
          },
          _count: {
            select: { products: true, orderItems: true },
          },
        },
      });
    } catch (err: any) {
      console.warn(
        '⚠️ Full shop include failed, falling back to basic owner include:',
        err?.message,
      );
      try {
        shopsList = await prisma.shop.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          include: {
            owner: {
              select: { name: true, email: true, mobile: true },
            },
          },
        });
      } catch (fallbackErr: any) {
        console.error(
          '⚠️ Secondary shop fetch failed, attempting minimal fetch:',
          fallbackErr?.message,
        );
        shopsList = await prisma.shop
          .findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: limit,
          })
          .catch(() => []);
      }
    }

    // Auto-reconcile stats from fetched list if individual counts were zeroed out
    if (totalShops === 0 && shopsList.length > 0) {
      totalShops = shopsList.length;
      approvedShops = shopsList.filter((s) => s.status === 'APPROVED').length;
      pendingShops = shopsList.filter((s) =>
        ['PENDING_VERIFICATION', 'UNDER_REVIEW'].includes(s.status),
      ).length;
      suspendedShops = shopsList.filter((s) => s.status === 'SUSPENDED').length;
    }

    // Attach latest SELLER_TAX_COMPLIANCE_UPDATED audit record per shop
    const shopIds = shopsList.map((s) => s.id).filter(Boolean);
    const recentTaxLogs =
      shopIds.length > 0
        ? await prisma.auditLog
            .findMany({
              where: {
                action: 'SELLER_TAX_COMPLIANCE_UPDATED',
                entity: 'Shop',
                entityId: { in: shopIds },
              },
              orderBy: { createdAt: 'desc' },
              take: 200,
              select: { entityId: true, metadata: true, createdAt: true },
            })
            .catch(() => [])
        : [];

    const latestTaxLogByShop = new Map<string, any>();
    for (const log of recentTaxLogs) {
      if (log.entityId && !latestTaxLogByShop.has(log.entityId)) {
        latestTaxLogByShop.set(log.entityId, {
          updatedAt: log.createdAt ? new Date(log.createdAt).toISOString() : null,
          ...(typeof log.metadata === 'object' && log.metadata !== null ? log.metadata : {}),
        });
      }
    }

    const mappedShops = shopsList.map((s) => {
      const taxSummary = resolveShopTaxSummary(s);
      return {
        id: s.id,
        name: s.name,
        slug: s.slug,
        city: s.city || '',
        state: s.state || '',
        hasGst: taxSummary.hasGst,
        hasEnrollmentId: taxSummary.hasEnrollmentId,
        taxStatus: taxSummary.taxStatus,
        gstin: taxSummary.gstin,
        enrollmentId: taxSummary.enrollmentId,
        panNumber: taxSummary.panNumber,
        gstDocumentUrl: taxSummary.gstDocumentUrl,
        enrollmentCertificateUrl: taxSummary.enrollmentCertificateUrl,
        deliveryScope: taxSummary.deliveryScope,
        lastTaxUpdate: latestTaxLogByShop.get(s.id) || null,
        status: s.status,
        commissionRate: Number(s.commissionRate || 10.0),
        verificationBadge: s.verificationBadge || 'NONE',
        productCount: s._count?.products ?? 0,
        ordersCount: s._count?.orderItems ?? 0,
        ownerName: s.owner?.name || 'Store Owner',
        ownerEmail: s.owner?.email || 'N/A',
        ownerMobile: s.owner?.mobile || 'N/A',
        createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString(),
      };
    });

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const isRecentlyUpdated = (s: any) =>
      Boolean(
        s.lastTaxUpdate?.updatedAt && new Date(s.lastTaxUpdate.updatedAt).getTime() >= sevenDaysAgo,
      );

    const taxCounts = {
      ALL: mappedShops.length,
      GST: mappedShops.filter((s) => s.taxStatus === 'GST').length,
      ENROLMENT: mappedShops.filter((s) => s.taxStatus === 'ENROLMENT').length,
      MISSING: mappedShops.filter((s) => s.taxStatus === 'MISSING').length,
      RECENTLY_UPDATED: mappedShops.filter(isRecentlyUpdated).length,
    };

    const filteredShops =
      taxFilter === 'ALL'
        ? mappedShops
        : taxFilter === 'RECENTLY_UPDATED'
          ? mappedShops.filter(isRecentlyUpdated)
          : mappedShops.filter((s) => s.taxStatus === taxFilter);

    return NextResponse.json({
      success: true,
      data: {
        stats: {
          totalShops,
          approvedShops,
          pendingShops,
          suspendedShops,
        },
        taxCounts,
        shops: filteredShops,
      },
    });
  } catch (error: any) {
    console.error('❌ GET Admin Shops Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to fetch shops.' },
      { status: 500 },
    );
  }
}
