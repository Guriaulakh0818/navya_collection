import { Role, ShopStatus, VerificationBadge } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';

import { consumeEncryptedOnboardingPassword } from '@/backend/lib/seller-credentials-crypto';
import { getCurrentUser } from '@/backend/lib/session';
import { Founding50Service } from '@/backend/services/founding-50.service';
import { MarketingBroadcastService } from '@/backend/services/marketing-broadcast.service';
import { NotificationService } from '@/backend/services/notification.service';
import { PushNotificationService } from '@/backend/services/push-notification.service';
import { prisma } from '@/lib/prisma';
import { CANONICAL_SELLER_ORIGIN } from '@/shared/utils/domain-urls';
import {
  doIndianNamesMatch,
  hasValidGst,
  verifyEnrollmentIdMatch,
} from '@/shared/utils/gst-eligibility';

export async function POST(request: NextRequest) {
  try {
    const admin = await getCurrentUser();
    if (!admin || !['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(admin.role)) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const {
      shopId,
      commissionRate = 10.0,
      verificationBadge = VerificationBadge.VERIFIED_SELLER,
    } = body;

    if (!shopId) {
      return NextResponse.json(
        { success: false, message: 'Shop ID is required.' },
        { status: 400 },
      );
    }

    const targetShop = await prisma.shop.findUnique({
      where: { id: shopId },
      include: { owner: true, sellerProfile: true },
    });

    if (!targetShop) {
      return NextResponse.json({ success: false, message: 'Shop not found.' }, { status: 404 });
    }

    // KYC Compliance Gate: PAN + Bank Name match + (GSTIN or Enrolment ID matching State)
    const effectivePan = (targetShop.panNumber || targetShop.sellerProfile?.panNumber || '')
      .trim()
      .toUpperCase();
    const effectiveGstin = (targetShop.gstin || targetShop.sellerProfile?.gstin || '').trim();
    const effectiveEnrol = (
      targetShop.enrollmentId ||
      targetShop.sellerProfile?.enrollmentId ||
      ''
    ).trim();
    const effectiveLegalName = (
      targetShop.sellerProfile?.legalName ||
      targetShop.owner?.name ||
      ''
    ).trim();
    const effectiveBankHolder = (
      targetShop.bankAccountHolder ||
      targetShop.sellerProfile?.bankAccountHolder ||
      ''
    ).trim();

    if (!effectivePan || !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(effectivePan)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Cannot approve seller: Valid 10-character PAN number is missing.',
        },
        { status: 400 },
      );
    }

    if (!hasValidGst(effectiveGstin)) {
      const enrolCheck = verifyEnrollmentIdMatch({
        enrollmentId: effectiveEnrol,
        pan: effectivePan,
        state: targetShop.state || targetShop.sellerProfile?.state || undefined,
      });
      if (!enrolCheck.isValid) {
        return NextResponse.json(
          {
            success: false,
            message: `Cannot approve Non-GST seller: ${enrolCheck.message}`,
          },
          { status: 400 },
        );
      }
    }

    if (
      effectiveLegalName &&
      effectiveBankHolder &&
      !doIndianNamesMatch(effectiveLegalName, effectiveBankHolder)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot approve seller: PAN / Legal Name ('${effectiveLegalName}') does not match Bank Account Holder Name ('${effectiveBankHolder}').`,
        },
        { status: 400 },
      );
    }

    // Atomic approval transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Evaluate & Allocate Founding 50 Slot (First 50 approved boutiques)
      const foundingAllocation = await Founding50Service.allocateSlot(shopId, tx);
      const effectiveCommissionRate = foundingAllocation.allocated
        ? foundingAllocation.initialRate
        : parseFloat(String(commissionRate || 10.0));

      const updatedShop = await tx.shop.update({
        where: { id: shopId },
        data: {
          status: ShopStatus.APPROVED,
          deletedAt: null,
          verificationBadge: verificationBadge as VerificationBadge,
          commissionRate: effectiveCommissionRate,
        },
      });

      // 1b. Universal restore for products auto-archived when this shop was previously rejected/deleted
      const [lastRejectionLog, lastApprovalLog] = await Promise.all([
        tx.auditLog.findFirst({
          where: {
            entity: 'Shop',
            entityId: shopId,
            action: 'SELLER_REJECTED',
          },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true, metadata: true },
        }),
        tx.auditLog.findFirst({
          where: {
            entity: 'Shop',
            entityId: shopId,
            action: 'SELLER_APPROVED',
          },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        }),
      ]);

      const hasUnresolvedRejection = Boolean(
        lastRejectionLog &&
        (!lastApprovalLog || lastRejectionLog.createdAt > lastApprovalLog.createdAt),
      );

      const rejectionMeta = hasUnresolvedRejection
        ? ((lastRejectionLog?.metadata as Record<string, any> | null) ?? null)
        : null;
      const recordedProducts: Array<{ id: string; previousStatus?: string }> = Array.isArray(
        rejectionMeta?.archivedProducts,
      )
        ? rejectionMeta.archivedProducts
        : Array.isArray(rejectionMeta?.archivedProductIds)
          ? rejectionMeta.archivedProductIds.map((id: string) => ({ id }))
          : [];

      if (recordedProducts.length > 0) {
        const draftIds = recordedProducts
          .filter((p) => p.previousStatus === 'draft')
          .map((p) => p.id);
        const activeIds = recordedProducts
          .filter((p) => p.previousStatus !== 'draft')
          .map((p) => p.id);

        if (activeIds.length > 0) {
          await tx.product.updateMany({
            where: { id: { in: activeIds }, shopId, status: 'archived' },
            data: { status: 'active', deletedAt: null },
          });
        }
        if (draftIds.length > 0) {
          await tx.product.updateMany({
            where: { id: { in: draftIds }, shopId, status: 'archived' },
            data: { status: 'draft', deletedAt: null },
          });
        }
      } else {
        // Fallback when Shop was rejected before archivedProducts metadata existed
        const anchorTime =
          targetShop.deletedAt || (hasUnresolvedRejection ? lastRejectionLog?.createdAt : null);
        if (anchorTime) {
          const windowStart = new Date(anchorTime.getTime() - 5 * 60 * 1000);
          const windowEnd = new Date(anchorTime.getTime() + 5 * 60 * 1000);
          await tx.product.updateMany({
            where: {
              shopId,
              status: 'archived',
              deletedAt: { gte: windowStart, lte: windowEnd },
            },
            data: {
              status: 'active',
              deletedAt: null,
            },
          });
        }
      }

      // 2. Update User owner
      await tx.user.update({
        where: { id: targetShop.ownerId },
        data: {
          role: Role.SELLER,
          approvalStatus: 'APPROVED',
        },
      });

      // 3. Update SellerProfile if exists
      if (targetShop.sellerProfileId) {
        await tx.sellerProfile.update({
          where: { id: targetShop.sellerProfileId },
          data: {
            status: ShopStatus.APPROVED,
            deletedAt: null,
            verificationBadge: verificationBadge as VerificationBadge,
            commissionRate: parseFloat(String(commissionRate)),
          },
        });
      }

      // 4. Update SellerDocuments
      await tx.sellerDocument.updateMany({
        where: { shopId },
        data: { status: 'APPROVED' },
      });

      // 5. Create Notification for Seller
      await tx.notification.create({
        data: {
          userId: targetShop.ownerId,
          type: 'SYSTEM',
          title: '🎉 Shop Approved & Activated!',
          message: `Congratulations! Your shop "${targetShop.name}" has been approved by JiivaaKart Admin. Your seller dashboard is now active.`,
        },
      });

      // 6. Create Audit Log
      const clientIp =
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        request.headers.get('x-real-ip') ||
        '127.0.0.1';

      await tx.auditLog.create({
        data: {
          adminId: admin.id,
          action: 'SELLER_APPROVED',
          entity: 'Shop',
          entityId: shopId,
          metadata: {
            shopName: targetShop.name,
            ownerId: targetShop.ownerId,
            ownerEmail: targetShop.owner.email,
            commissionRate,
            verificationBadge,
          },
          ipAddress: clientIp,
        },
      });

      return updatedShop;
    });

    // Purge public marketplace cache immediately on status change
    try {
      const { revalidatePath, revalidateTag } = await import('next/cache');
      revalidateTag('marketplace-catalog');
      revalidateTag('marketplace-home');
      revalidateTag('products');
      revalidateTag('shops');
      revalidatePath('/', 'layout');
      revalidatePath('/shop');
      if (targetShop.slug) {
        revalidatePath(`/shop/${targetShop.slug}`);
      }
    } catch {
      // Cache revalidation fallback
    }

    // Trigger Seller Email Notification asynchronously with Login Credentials (encrypted copy wiped on read)
    try {
      if (targetShop.owner?.email) {
        const decryptedPassword = await consumeEncryptedOnboardingPassword(
          targetShop.sellerProfileId,
        );
        await NotificationService.notifySellerStatusChange(
          targetShop.ownerId,
          targetShop.owner.email,
          targetShop.name,
          'APPROVED',
          undefined,
          {
            loginUrl: `${CANONICAL_SELLER_ORIGIN}/dashboard`,
            email: targetShop.owner.email,
            mobile: targetShop.owner.mobile,
            password: decryptedPassword,
          },
        );

        // Auto-dispatch Founding 50 Welcome & Offer Email
        MarketingBroadcastService.autoSendFoundingOfferOnSellerApproval(shopId).catch((err) => {
          console.warn('⚠️ Non-critical Founding 50 email error:', err);
        });

        // Auto-enqueue New Boutique Push Notification into Smart Drip Queue
        PushNotificationService.autoEnqueueSellerApproved(targetShop).catch((err) => {
          console.warn('⚠️ Non-critical push auto-enqueue error:', err);
        });
      }
    } catch (notifErr) {
      console.warn('⚠️ Failed to dispatch approval notification email:', notifErr);
    }

    return NextResponse.json({
      success: true,
      message: `Shop "${targetShop.name}" approved successfully! Seller dashboard is active.`,
      data: result,
    });
  } catch (error: any) {
    console.error('❌ Approve Seller Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to approve seller.' },
      { status: 500 },
    );
  }
}
