import { prisma } from '@/lib/prisma';

export interface AccountDeletionSummary {
  ordersRetainedCount: number;
  savedAddressesCount: number;
  hasActiveShop: boolean;
  isAdminAccount: boolean;
  canSelfDelete: boolean;
  blockReason?: string;
}

export interface AccountDeletionResult {
  success: boolean;
  statusCode: number;
  message: string;
  deletedAt?: string;
  retainedOrdersCount?: number;
  retainedGstInvoices?: boolean;
}

const PROTECTED_ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'OWNER', 'SUPERVISOR']);

export class AccountDeletionService {
  /**
   * Returns pre-deletion account summary and statutory GST retention notice.
   */
  public static async getAccountSummary(userId: string): Promise<AccountDeletionSummary | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        deletedAt: true,
        ownedShops: {
          where: { deletedAt: null },
          select: { id: true, status: true },
        },
        _count: {
          select: {
            orders: true,
            addresses: true,
          },
        },
      },
    });

    if (!user || user.deletedAt) {
      return null;
    }

    const isAdminAccount = PROTECTED_ADMIN_ROLES.has((user.role || '').toUpperCase());
    const hasActiveShop = user.ownedShops.some((s) => s.status !== 'REJECTED');

    let canSelfDelete = true;
    let blockReason: string | undefined;

    if (isAdminAccount) {
      canSelfDelete = false;
      blockReason =
        'Administrator governance accounts cannot be self-deleted. Contact the platform owner.';
    } else if (hasActiveShop) {
      canSelfDelete = false;
      blockReason =
        'Active seller boutique accounts must settle pending payouts and close their storefront via helpdesk@jiivaakart.com before account deletion.';
    }

    return {
      ordersRetainedCount: user._count.orders,
      savedAddressesCount: user._count.addresses,
      hasActiveShop,
      isAdminAccount,
      canSelfDelete,
      blockReason,
    };
  }

  /**
   * Permanently deletes/anonymizes personal data for a user while safely retaining
   * anonymized Order & GST Invoice records required under Indian tax compliance (CGST Act).
   */
  public static async deleteAndAnonymizeAccount(userId: string): Promise<AccountDeletionResult> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        email: true,
        mobile: true,
        deletedAt: true,
        ownedShops: {
          where: { deletedAt: null },
          select: { id: true, status: true },
        },
        _count: {
          select: { orders: true },
        },
      },
    });

    if (!user || user.deletedAt) {
      return {
        success: false,
        statusCode: 404,
        message: 'Account not found or already deleted.',
      };
    }

    const roleUpper = (user.role || 'USER').toUpperCase();
    if (PROTECTED_ADMIN_ROLES.has(roleUpper)) {
      return {
        success: false,
        statusCode: 403,
        message:
          'Administrator accounts cannot be deleted via self-service. Please contact the platform owner.',
      };
    }

    const hasActiveShop = user.ownedShops.some((s) => s.status !== 'REJECTED');
    if (hasActiveShop) {
      return {
        success: false,
        statusCode: 409,
        message:
          'You own an active seller boutique. Please settle pending payouts and contact helpdesk@jiivaakart.com to offboard your store before closing your account.',
      };
    }

    const now = new Date();
    const identifiers = [user.email, user.mobile].filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0,
    );

    await prisma.$transaction(async (tx) => {
      // 1. Delete non-financial PII, preferences, carts, wishlists, notifications & reviews
      await tx.customerProfile.deleteMany({ where: { userId } });
      await tx.userSession.deleteMany({ where: { userId } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.account.deleteMany({ where: { userId } });
      await tx.cart.deleteMany({ where: { userId } });
      await tx.wishlist.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.review.deleteMany({ where: { userId } });
      await tx.shopReview.deleteMany({ where: { userId } });

      // 2. Purge verification OTP records bound to user email or mobile
      if (identifiers.length > 0) {
        await tx.otpVerification.deleteMany({
          where: { phone: { in: identifiers } },
        });
        await tx.otpToken.deleteMany({
          where: { mobile: { in: identifiers } },
        });
      }

      // 3. Hard-delete standalone addresses that have no linked order or payment intent
      await tx.address.deleteMany({
        where: {
          userId,
          orders: { none: {} },
          paymentIntents: { none: {} },
        },
      });

      // 4. Anonymize personal contact details on order-linked addresses while preserving
      //    city/state/pincode so statutory GST Invoices (Place of Supply & GSTR-1/8) stay valid
      await tx.address.updateMany({
        where: {
          userId,
          OR: [{ orders: { some: {} } }, { paymentIntents: { some: {} } }],
        },
        data: {
          fullName: 'Deleted User',
          mobile: '0000000000',
          addressLine1: 'Anonymized (Account Deleted)',
          addressLine2: null,
          isDefault: false,
          deletedAt: now,
        },
      });

      // 5. Anonymize User row while keeping PK references intact for Order/VendorOrder/Refund/GST records
      await tx.user.update({
        where: { id: userId },
        data: {
          name: 'Deleted User',
          email: null,
          mobile: null,
          avatar: null,
          password: null,
          inviteToken: null,
          inviteTokenExpiry: null,
          approvalStatus: 'DELETED',
          deletedAt: now,
        },
      });
    });

    // 6. Best-effort cleanup of auxiliary marketing, push, loyalty & referral tables
    await AccountDeletionService.cleanupAuxiliaryTables(userId);

    const retainedOrdersCount = user._count.orders;

    return {
      success: true,
      statusCode: 200,
      message:
        retainedOrdersCount > 0
          ? 'Your account and personal data have been deleted/anonymized. Past GST Tax Invoices and order ledger entries are safely retained anonymously for statutory tax compliance.'
          : 'Your account and all associated personal data have been permanently deleted.',
      deletedAt: now.toISOString(),
      retainedOrdersCount,
      retainedGstInvoices: retainedOrdersCount > 0,
    };
  }

  /**
   * Cleans up dynamic raw-SQL tables created lazily by auxiliary services.
   * Individual statements are wrapped safely in case a table hasn't been initialized yet.
   */
  private static async cleanupAuxiliaryTables(userId: string): Promise<void> {
    const ops: Array<Promise<unknown>> = [
      prisma.$executeRawUnsafe(`DELETE FROM "push_subscriptions" WHERE "user_id" = $1`, userId),
      prisma.$executeRawUnsafe(`DELETE FROM "user_browse_interests" WHERE "user_id" = $1`, userId),
      prisma.$executeRawUnsafe(`DELETE FROM shop_followers WHERE user_id = $1`, userId),
      prisma.$executeRawUnsafe(`DELETE FROM user_loyalty_cycle WHERE user_id = $1`, userId),
      prisma.$executeRawUnsafe(`DELETE FROM user_next_order_perks WHERE user_id = $1`, userId),
      prisma.$executeRawUnsafe(`DELETE FROM user_referral_codes WHERE user_id = $1`, userId),
      prisma.$executeRawUnsafe(
        `UPDATE user_coins_ledger SET user_name = 'Deleted User', user_email_or_phone = 'anonymized' WHERE user_id = $1`,
        userId,
      ),
      prisma.$executeRawUnsafe(
        `UPDATE referral_events SET friend_name = 'Deleted User' WHERE friend_user_id = $1`,
        userId,
      ),
    ];

    await Promise.allSettled(ops);
  }
}
