import { NextRequest, NextResponse } from 'next/server';

import { getAdminUser } from '@/backend/lib/session';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/users
 * Returns total registered users metrics and paginated list of all registered users.
 */
export async function GET(request: NextRequest) {
  try {
    const admin = await getAdminUser(request);
    if (
      !admin ||
      !['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes(admin.role?.toUpperCase())
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin credentials required.' },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim();
    const roleFilter = (searchParams.get('role') || 'ALL').toUpperCase();
    const limitParam = searchParams.get('limit') || '50';
    const limit =
      limitParam.toUpperCase() === 'ALL'
        ? 1000
        : Math.min(Math.max(parseInt(limitParam, 10) || 50, 1), 1000);
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10) || 1, 1);
    const skip = (page - 1) * limit;

    const where: any = {};
    if (roleFilter === 'USER' || roleFilter === 'CUSTOMER') {
      where.role = { in: ['USER', 'CUSTOMER'] };
    } else if (roleFilter === 'ADMIN') {
      where.role = { in: ['ADMIN', 'OWNER', 'SUPER_ADMIN', 'SUPERVISOR'] };
    } else if (roleFilter !== 'ALL') {
      where.role = roleFilter;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { mobile: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [totalUsers, customerCount, sellerCount, adminCount, filteredCount, usersList] =
      await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { role: { in: ['USER', 'CUSTOMER'] } } }),
        prisma.user.count({ where: { role: 'SELLER' } }),
        prisma.user.count({
          where: { role: { in: ['ADMIN', 'OWNER', 'SUPER_ADMIN', 'SUPERVISOR'] } },
        }),
        prisma.user.count({ where }),
        prisma.user.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit,
          select: {
            id: true,
            name: true,
            email: true,
            mobile: true,
            role: true,
            approvalStatus: true,
            createdAt: true,
            ownedShops: {
              select: { id: true, name: true, status: true },
              take: 1,
            },
          },
        }),
      ]);

    const totalPages = Math.max(1, Math.ceil(filteredCount / limit));

    return NextResponse.json({
      success: true,
      data: {
        stats: {
          totalUsers,
          customerCount,
          sellerCount,
          adminCount,
        },
        pagination: {
          page,
          limit,
          total: filteredCount,
          totalPages,
        },
        users: usersList.map((u) => ({
          id: u.id,
          name: u.name || 'Registered User',
          email: u.email || 'N/A',
          mobile: u.mobile || 'N/A',
          role: u.role,
          status: u.approvalStatus || 'APPROVED',
          shopName: u.ownedShops[0]?.name || null,
          createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : new Date().toISOString(),
        })),
      },
    });
  } catch (error: any) {
    console.error('❌ GET Admin Users Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to fetch users.' },
      { status: 500 },
    );
  }
}
