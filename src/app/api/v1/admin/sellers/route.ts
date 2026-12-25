import { ShopStatus } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';

import { ensureSellerComplianceSchema } from '@/backend/lib/seller-schema-guard';
import { getAdminUser } from '@/backend/lib/session';
import { prisma } from '@/lib/prisma';
import { resolveShopTaxSummary } from '@/shared/utils/gst-eligibility';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const user = await getAdminUser();
    if (
      !user ||
      !['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes((user.role || '').toUpperCase())
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    await ensureSellerComplianceSchema();
    const status = searchParams.get('status') || 'ALL';
    const taxFilter = (searchParams.get('taxStatus') || 'ALL').toUpperCase();
    const query = (searchParams.get('q') || searchParams.get('query') || '').trim().toLowerCase();

    // Build Prisma query conditions
    const whereCondition: any = {
      deletedAt: null,
    };

    if (status !== 'ALL') {
      if (status === 'PENDING_VERIFICATION') {
        whereCondition.status = { in: [ShopStatus.PENDING_VERIFICATION, 'UNDER_REVIEW'] };
      } else {
        whereCondition.status = status as ShopStatus;
      }
    }

    if (query) {
      whereCondition.OR = [
        { name: { contains: query, mode: 'insensitive' } },
        { email: { contains: query, mode: 'insensitive' } },
        { phone: { contains: query, mode: 'insensitive' } },
        { gstin: { contains: query, mode: 'insensitive' } },
        { enrollmentId: { contains: query, mode: 'insensitive' } },
        { panNumber: { contains: query, mode: 'insensitive' } },
        { owner: { name: { contains: query, mode: 'insensitive' } } },
        { owner: { email: { contains: query, mode: 'insensitive' } } },
        { sellerProfile: { legalName: { contains: query, mode: 'insensitive' } } },
        { sellerProfile: { gstin: { contains: query, mode: 'insensitive' } } },
        { sellerProfile: { enrollmentId: { contains: query, mode: 'insensitive' } } },
      ];
    }

    // 1. Calculate tab counts
    let [countAll, countPending, countApproved, countRejected, countSuspended] = await Promise.all([
      prisma.shop.count({ where: { deletedAt: null } }).catch(() => 0),
      prisma.shop
        .count({
          where: {
            status: { in: [ShopStatus.PENDING_VERIFICATION, 'UNDER_REVIEW' as any] },
            deletedAt: null,
          },
        })
        .catch(() => 0),
      prisma.shop.count({ where: { status: ShopStatus.APPROVED, deletedAt: null } }).catch(() => 0),
      prisma.shop.count({ where: { status: ShopStatus.REJECTED, deletedAt: null } }).catch(() => 0),
      prisma.shop
        .count({ where: { status: ShopStatus.SUSPENDED, deletedAt: null } })
        .catch(() => 0),
    ]);

    // 2. Fetch shops with relational fallbacks
    let shops: any[] = [];
    try {
      shops = await prisma.shop.findMany({
        where: whereCondition,
        include: {
          owner: {
            select: {
              id: true,
              name: true,
              email: true,
              mobile: true,
              role: true,
              approvalStatus: true,
              createdAt: true,
            },
          },
          sellerProfile: true,
          addresses: true,
          documents: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    } catch (err: any) {
      console.warn(
        '⚠️ Full seller include failed, falling back to basic owner include:',
        err?.message,
      );
      try {
        shops = await prisma.shop.findMany({
          where: whereCondition,
          include: {
            owner: {
              select: {
                id: true,
                name: true,
                email: true,
                mobile: true,
                role: true,
                approvalStatus: true,
                createdAt: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        });
      } catch (fallbackErr: any) {
        console.error('⚠️ Minimal seller fetch fallback:', fallbackErr?.message);
        shops = await prisma.shop
          .findMany({
            where: whereCondition,
            orderBy: { createdAt: 'desc' },
            take: 100,
          })
          .catch(() => []);
      }
    }

    // Auto-reconcile tab counts from fetched shops if individual counts were zeroed out
    if (countAll === 0 && shops.length > 0) {
      countAll = shops.length;
      countPending = shops.filter((s) =>
        [ShopStatus.PENDING_VERIFICATION, 'UNDER_REVIEW'].includes(s.status),
      ).length;
      countApproved = shops.filter((s) => s.status === ShopStatus.APPROVED).length;
      countRejected = shops.filter((s) => s.status === ShopStatus.REJECTED).length;
      countSuspended = shops.filter((s) => s.status === ShopStatus.SUSPENDED).length;
    }

    const counts = {
      ALL: countAll,
      PENDING_VERIFICATION: countPending,
      APPROVED: countApproved,
      REJECTED: countRejected,
      SUSPENDED: countSuspended,
    };

    // 3. Attach recent seller tax update audit logs & unified tax summary
    const shopIds = shops.map((s) => s.id).filter(Boolean);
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

    const enrichedShops = shops.map((s) => ({
      ...s,
      taxSummary: resolveShopTaxSummary(s),
      lastTaxUpdate: latestTaxLogByShop.get(s.id) || null,
    }));

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const isRecentlyUpdated = (s: any) =>
      Boolean(
        s.lastTaxUpdate?.updatedAt && new Date(s.lastTaxUpdate.updatedAt).getTime() >= sevenDaysAgo,
      );

    const taxCounts = {
      ALL: enrichedShops.length,
      GST: enrichedShops.filter((s) => s.taxSummary.taxStatus === 'GST').length,
      ENROLMENT: enrichedShops.filter((s) => s.taxSummary.taxStatus === 'ENROLMENT').length,
      MISSING: enrichedShops.filter((s) => s.taxSummary.taxStatus === 'MISSING').length,
      RECENTLY_UPDATED: enrichedShops.filter(isRecentlyUpdated).length,
    };

    const filteredByTax =
      taxFilter === 'ALL'
        ? enrichedShops
        : taxFilter === 'RECENTLY_UPDATED'
          ? enrichedShops.filter(isRecentlyUpdated)
          : enrichedShops.filter((s) => s.taxSummary.taxStatus === taxFilter);

    return NextResponse.json({
      success: true,
      data: filteredByTax,
      counts,
      taxCounts,
    });
  } catch (error: any) {
    console.error('❌ Admin GET Sellers Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to fetch sellers list.' },
      { status: 500 },
    );
  }
}
