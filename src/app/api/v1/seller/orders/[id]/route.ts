import { NextRequest, NextResponse } from 'next/server';

import { ensureSellerComplianceSchema } from '@/backend/lib/seller-schema-guard';
import { getCurrentUser } from '@/backend/lib/session';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

    const { id } = await params;

    if (!id) {
      return NextResponse.json(
        { success: false, message: 'Vendor Order ID is required.' },
        { status: 400 },
      );
    }

    await ensureSellerComplianceSchema();

    const vendorOrder = await prisma.vendorOrder.findUnique({
      where: { id },
      include: {
        shop: {
          include: {
            sellerProfile: true,
            addresses: true,
          },
        },
        masterOrder: {
          include: {
            address: true,
            user: { select: { name: true, email: true, mobile: true } },
          },
        },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                fabric: true,
                hsnCode: true,
                taxRate: true,
                images: {
                  select: { imageUrl: true },
                  take: 1,
                  orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
                },
              },
            },
            variant: {
              select: {
                size: true,
                color: true,
                sku: true,
              },
            },
          },
        },
      },
    });

    if (!vendorOrder) {
      return NextResponse.json(
        { success: false, message: 'Vendor Order not found.' },
        { status: 404 },
      );
    }

    if (!isAdmin && vendorOrder.shop?.ownerId !== user.id) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. You do not own this vendor order.' },
        { status: 403 },
      );
    }

    return NextResponse.json({
      success: true,
      data: vendorOrder,
    });
  } catch (error: any) {
    console.error('❌ GET Single Vendor Order Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to load vendor order details.' },
      { status: 500 },
    );
  }
}
