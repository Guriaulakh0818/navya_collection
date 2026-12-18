import { NextRequest, NextResponse } from 'next/server';

import { handleApiError } from '@/backend/lib/api-error-handler';
import { revalidateMarketplaceCatalog } from '@/backend/lib/catalog-cache';
import { getAdminUser } from '@/backend/lib/session';
import { prisma } from '@/lib/prisma';

export async function POST(request: NextRequest) {
  try {
    const adminUser = await getAdminUser(request);

    if (!adminUser || !['ADMIN', 'OWNER', 'SUPER_ADMIN'].includes(adminUser.role?.toUpperCase())) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Supervisor is in read-only mode.' },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { productId, reason } = body;

    if (!productId) {
      return NextResponse.json(
        { success: false, message: 'Product ID is required.' },
        { status: 400 },
      );
    }

    if (!reason || reason.trim().length < 5) {
      return NextResponse.json(
        {
          success: false,
          message: 'A clear rejection reason (at least 5 characters) is required.',
        },
        { status: 400 },
      );
    }

    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: {
        shop: {
          select: { id: true, name: true, slug: true, ownerId: true },
        },
      },
    });

    if (!product || product.deletedAt) {
      return NextResponse.json({ success: false, message: 'Product not found.' }, { status: 404 });
    }

    const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';

    await prisma.$transaction(async (tx) => {
      // 1. Update product status to archived / rejected with soft delete timestamp
      await tx.product.update({
        where: { id: productId },
        data: {
          status: 'archived',
          deletedAt: new Date(),
        },
      });

      // 2. Send Notification to Seller Owner
      if (product.shop?.ownerId) {
        await tx.notification.create({
          data: {
            userId: product.shop.ownerId,
            type: 'SYSTEM',
            title: '⚠️ Product Submission Rejected',
            message: `Your product submission "${product.name}" was rejected by admin. Reason: ${reason}`,
          },
        });
      }

      // 3. Audit Log
      await tx.auditLog.create({
        data: {
          adminId: adminUser.id,
          action: 'PRODUCT_REJECTED',
          entity: 'Product',
          entityId: productId,
          metadata: {
            productName: product.name,
            shopId: product.shopId,
            shopName: product.shop?.name,
            rejectionReason: reason,
            rejectedBy: adminUser.name || 'Admin',
          },
          ipAddress: clientIp,
        },
      });
    });

    await revalidateMarketplaceCatalog(product.shop?.slug);

    return NextResponse.json({
      success: true,
      message: `Product "${product.name}" rejected successfully. Seller notified.`,
    });
  } catch (error: any) {
    return handleApiError(error, 'POST Reject Product Error', { isAdmin: true });
  }
}
