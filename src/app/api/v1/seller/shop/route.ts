import { jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { ensureSellerComplianceSchema } from '@/backend/lib/seller-schema-guard';
import { SESSION_COOKIE_NAME } from '@/backend/lib/session';
import {
  assertEnrollmentIdUniquePerPan,
  sendNonGstEnrollmentReminder,
} from '@/backend/services/seller-compliance.service';
import { getShopFyTurnoverReport } from '@/backend/services/turnover-compliance.service';
import { prisma } from '@/lib/prisma';
import {
  doIndianNamesMatch,
  getSellerDeliveryScope,
  hasValidEnrollmentId,
  hasValidGst,
  normalizeEnrollmentId,
  normalizeUdyamNumber,
  verifyEnrollmentIdMatch,
} from '@/shared/utils/gst-eligibility';
import {
  sellerSettlementSchema,
  shopManagementSchema,
} from '@/shared/validations/shop-management.schema';

function getJwtSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET || 'navya_collection_jwt_secret_key_2026_min_32chars';
  return new TextEncoder().encode(secret);
}

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const { payload } = await jwtVerify(token, getJwtSecretKey());
    const userId = payload.userId as string;
    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'Invalid session token.' },
        { status: 401 },
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, name: true, email: true, mobile: true },
    });

    await ensureSellerComplianceSchema();

    if (!user) {
      return NextResponse.json({ success: false, message: 'User not found.' }, { status: 401 });
    }

    const userRole = String(user.role || payload.role || 'USER').toUpperCase();
    const validSellerRoles = ['SELLER', 'OWNER', 'ADMIN', 'SUPER_ADMIN'];
    if (!validSellerRoles.includes(userRole)) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Seller or Admin role required.' },
        { status: 403 },
      );
    }

    let shop = await prisma.shop.findFirst({
      where: {
        deletedAt: null,
        OR: [{ ownerId: userId }, { sellerProfile: { userId } }],
      },
      include: {
        pickupLocations: true,
        sellerProfile: true,
        owner: { select: { id: true, name: true, email: true, mobile: true, role: true } },
      },
    });

    if (!shop && ['ADMIN', 'SUPER_ADMIN', 'OWNER'].includes(userRole)) {
      shop = await prisma.shop.findFirst({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        include: {
          pickupLocations: true,
          sellerProfile: true,
          owner: { select: { id: true, name: true, email: true, mobile: true, role: true } },
        },
      });
    }

    if (!shop) {
      return NextResponse.json(
        { success: false, message: 'Seller shop not found.' },
        { status: 404 },
      );
    }

    const effectiveGstin = shop.gstin || shop.sellerProfile?.gstin;
    const effectiveEnrollmentId = normalizeEnrollmentId(
      shop.enrollmentId || shop.sellerProfile?.enrollmentId,
    );
    const sellerHasGst = hasValidGst(effectiveGstin);
    const sellerHasEnrollment = hasValidEnrollmentId(effectiveEnrollmentId);

    if (!sellerHasGst && !sellerHasEnrollment && shop.status === 'APPROVED') {
      sendNonGstEnrollmentReminder({
        userId: shop.ownerId,
        email: shop.owner?.email || shop.email,
        sellerName: shop.owner?.name,
        shopName: shop.name,
      }).catch(() => {});
    }

    const turnoverReport = await getShopFyTurnoverReport(shop.id, { dispatchAlerts: true }).catch(
      () => null,
    );

    return NextResponse.json({
      success: true,
      data: {
        shop,
        sellerProfile: shop.sellerProfile,
        owner: shop.owner || user,
        hasGst: sellerHasGst,
        hasEnrollmentId: sellerHasEnrollment,
        enrollmentId: effectiveEnrollmentId,
        deliveryScope: getSellerDeliveryScope(effectiveGstin),
        turnoverReport,
      },
    });
  } catch (error: any) {
    console.error('❌ GET Seller Shop API Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to load shop details.' },
      { status: 500 },
    );
  }
}

export async function PUT(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const { payload } = await jwtVerify(token, getJwtSecretKey());
    const userId = payload.userId as string;
    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'Invalid session token.' },
        { status: 401 },
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Invalid session token.' },
        { status: 401 },
      );
    }

    const userRole = String(user.role || payload.role || 'USER').toUpperCase();
    const validSellerRoles = ['SELLER', 'OWNER', 'ADMIN', 'SUPER_ADMIN'];
    if (!validSellerRoles.includes(userRole)) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Seller or Admin role required.' },
        { status: 403 },
      );
    }

    const body = await req.json();
    const validationResult = shopManagementSchema.safeParse(body);

    if (!validationResult.success) {
      const fieldErrors = validationResult.error.flatten().fieldErrors;
      const firstError =
        Object.values(fieldErrors)
          .flat()
          .find((m) => typeof m === 'string' && m.length > 0) || 'Validation failed';
      return NextResponse.json(
        {
          success: false,
          message: firstError,
          errors: fieldErrors,
        },
        { status: 400 },
      );
    }

    const data = validationResult.data;

    await ensureSellerComplianceSchema();

    const effectiveGstin = data.gstin?.trim().toUpperCase() || null;
    const normalizedUdyam = normalizeUdyamNumber(data.udyamNumber);
    const normalizedEnrollmentId = hasValidGst(effectiveGstin)
      ? normalizeEnrollmentId(data.enrollmentId)
      : normalizeEnrollmentId(data.enrollmentId);

    // Flexibly find seller shop
    let shop = null;
    if (data.shopId || body.shopId) {
      shop = await prisma.shop.findFirst({
        where: { id: data.shopId || body.shopId, deletedAt: null },
        include: { pickupLocations: true, sellerProfile: true },
      });
    }

    if (!shop) {
      shop = await prisma.shop.findFirst({
        where: {
          deletedAt: null,
          OR: [{ ownerId: userId }, { sellerProfile: { userId } }],
        },
        include: { pickupLocations: true, sellerProfile: true },
      });
    }

    // If Admin/Super Admin/Owner, allow editing first active shop
    if (!shop && ['ADMIN', 'SUPER_ADMIN', 'OWNER'].includes(userRole)) {
      shop = await prisma.shop.findFirst({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        include: { pickupLocations: true, sellerProfile: true },
      });
    }

    if (!shop) {
      return NextResponse.json(
        { success: false, message: 'Seller shop not found.' },
        { status: 404 },
      );
    }

    if (normalizedEnrollmentId) {
      const effectivePan = (data.panNumber || shop.panNumber || shop.sellerProfile?.panNumber || '')
        .trim()
        .toUpperCase();

      if (!hasValidGst(effectiveGstin)) {
        const enrolCheck = verifyEnrollmentIdMatch({
          enrollmentId: normalizedEnrollmentId,
          pan: effectivePan || undefined,
          state: data.state,
        });
        if (!enrolCheck.isValid) {
          return NextResponse.json(
            { success: false, message: enrolCheck.message },
            { status: 400 },
          );
        }
      }

      const uniqueCheck = await assertEnrollmentIdUniquePerPan({
        panNumber: effectivePan,
        enrollmentId: normalizedEnrollmentId,
        excludeUserId: shop.ownerId,
        excludeShopId: shop.id,
      });
      if (!uniqueCheck.allowed) {
        return NextResponse.json({ success: false, message: uniqueCheck.message }, { status: 400 });
      }
    }

    const panLegalRef = (shop.sellerProfile?.legalName || data.ownerName || '').trim();
    if (
      panLegalRef &&
      data.bankAccountHolder &&
      !doIndianNamesMatch(panLegalRef, data.bankAccountHolder)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Bank Account Holder Name ('${data.bankAccountHolder}') must match PAN / Legal Name ('${panLegalRef}').`,
        },
        { status: 400 },
      );
    }

    const cleanSlug = (
      data.slug ||
      shop.slug ||
      data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    )
      .trim()
      .replace(/^-+|-+$/g, '');

    // Check slug uniqueness if slug changed
    if (cleanSlug !== shop.slug) {
      const existingSlug = await prisma.shop.findUnique({
        where: { slug: cleanSlug },
      });
      if (existingSlug && existingSlug.id !== shop.id) {
        return NextResponse.json(
          {
            success: false,
            message: 'This unique shop URL slug is already taken. Please choose another.',
          },
          { status: 400 },
        );
      }
    }

    // Capture previous tax values before update to audit any Enrolment ID / GSTIN additions or edits
    const prevGstin = (shop.gstin || shop.sellerProfile?.gstin || '').trim().toUpperCase() || null;
    const prevEnrollmentId =
      normalizeEnrollmentId(shop.enrollmentId || shop.sellerProfile?.enrollmentId) || null;
    const prevEnrollmentCert =
      shop.enrollmentCertificateUrl || shop.sellerProfile?.enrollmentCertificateUrl || null;

    // 1. Update shop details
    const updatedShop = await prisma.shop.update({
      where: { id: shop.id },
      data: {
        name: data.name,
        slug: cleanSlug,
        logo: data.logo || null,
        banner: '/images/default-shop-banner.png',
        description: data.description || null,
        phone: data.phone,
        email: data.email,
        fullAddress: data.fullAddress,
        city: data.city,
        state: data.state,
        pincode: data.pincode,
        shippingPolicy: data.shippingPolicy || null,
        returnPolicy: data.returnPolicy || null,
        metaTitle: data.metaTitle || null,
        metaDescription: data.metaDescription || null,
        gstin: effectiveGstin,
        panNumber: data.panNumber || null,
        udyamNumber: normalizedUdyam,
        ...(normalizedEnrollmentId !== undefined ? { enrollmentId: normalizedEnrollmentId } : {}),
        ...(data.enrollmentCertificateUrl !== undefined
          ? { enrollmentCertificateUrl: data.enrollmentCertificateUrl || null }
          : {}),
        ...(data.cancelledChequeUrl !== undefined
          ? { cancelledChequeUrl: data.cancelledChequeUrl || null }
          : {}),
        ...(data.digitalSignatureUrl !== undefined
          ? { digitalSignatureUrl: data.digitalSignatureUrl || null }
          : {}),
        bankAccountHolder: data.bankAccountHolder || null,
        bankAccountNumber: data.bankAccountNumber || null,
        bankIfscCode: data.bankIfscCode || null,
        bankName: data.bankName || null,
        isClosed: data.isClosed ?? false,
        closedReason: data.closedReason || null,
        closedUntil: data.closedUntil ? new Date(data.closedUntil) : null,
        vacationMessage: data.vacationMessage || null,
      },
    });

    // 2. Synchronize Owner User Name & SellerProfile if provided
    const resolvedContactPerson = (
      data.contactPerson ||
      data.ownerName ||
      data.bankAccountHolder ||
      ''
    ).trim();

    if (shop.ownerId && resolvedContactPerson) {
      await prisma.user
        .update({
          where: { id: shop.ownerId },
          data: { name: resolvedContactPerson },
        })
        .catch(() => {});
    }

    if (shop.sellerProfileId) {
      await prisma.sellerProfile
        .update({
          where: { id: shop.sellerProfileId },
          data: {
            businessName: data.name,
            legalName: resolvedContactPerson || data.name,
            businessAddress: data.fullAddress,
            city: data.city,
            state: data.state,
            pincode: data.pincode,
            gstin: effectiveGstin,
            panNumber: data.panNumber || null,
            udyamNumber: normalizedUdyam,
            ...(normalizedEnrollmentId !== undefined
              ? { enrollmentId: normalizedEnrollmentId }
              : {}),
            ...(data.enrollmentCertificateUrl !== undefined
              ? { enrollmentCertificateUrl: data.enrollmentCertificateUrl || null }
              : {}),
            ...(data.cancelledChequeUrl !== undefined
              ? { cancelledChequeUrl: data.cancelledChequeUrl || null }
              : {}),
            ...(data.digitalSignatureUrl !== undefined
              ? { digitalSignatureUrl: data.digitalSignatureUrl || null }
              : {}),
            bankAccountHolder: data.bankAccountHolder || null,
            bankAccountNumber: data.bankAccountNumber || null,
            bankIfscCode: data.bankIfscCode || null,
            bankName: data.bankName || null,
          },
        })
        .catch(() => {});
    }

    // 3. Synchronize Primary Pickup Location
    let primaryPickup = shop.pickupLocations?.find((p) => p.isPrimary) || shop.pickupLocations?.[0];
    const contactName = resolvedContactPerson || data.name || 'Store Manager';
    const shopCode = shop.shopCode || `JIIVAA-SHOP-${shop.id.slice(-6).toUpperCase()}`;
    const locationCode = primaryPickup?.locationCode || `${shopCode}-PKP1`;

    if (primaryPickup) {
      primaryPickup = await prisma.pickupLocation.update({
        where: { id: primaryPickup.id },
        data: {
          name: `${data.name} Hub`,
          addressLine1: data.fullAddress,
          city: data.city,
          state: data.state,
          pincode: data.pincode,
          contactName,
          contactPhone: data.phone,
          contactEmail: data.email,
        },
      });
    } else {
      primaryPickup = await prisma.pickupLocation.create({
        data: {
          shopId: shop.id,
          locationCode,
          name: `${data.name} Hub`,
          addressLine1: data.fullAddress,
          city: data.city,
          state: data.state,
          pincode: data.pincode,
          country: 'India',
          contactName,
          contactPhone: data.phone,
          contactEmail: data.email,
          isPrimary: true,
          status: 'ACTIVE',
          shiprocketPickupName: locationCode,
          shiprocketStatus: 'PENDING',
        },
      });
    }

    // 3b. Record AuditLog + Admin In-App Notification whenever GSTIN or Enrolment ID is added/updated
    const newGstin = (updatedShop.gstin || '').trim().toUpperCase() || null;
    const newEnrollmentId = normalizeEnrollmentId(updatedShop.enrollmentId) || null;
    const newEnrollmentCert = updatedShop.enrollmentCertificateUrl || null;
    const taxFieldsChanged =
      newGstin !== prevGstin ||
      newEnrollmentId !== prevEnrollmentId ||
      newEnrollmentCert !== prevEnrollmentCert;

    if (taxFieldsChanged) {
      try {
        await prisma.auditLog.create({
          data: {
            adminId: userId,
            action: 'SELLER_TAX_COMPLIANCE_UPDATED',
            entity: 'Shop',
            entityId: updatedShop.id,
            metadata: {
              shopId: updatedShop.id,
              shopName: updatedShop.name,
              previousGstin: prevGstin,
              newGstin,
              previousEnrollmentId: prevEnrollmentId,
              newEnrollmentId,
              hasCertificate: Boolean(newEnrollmentCert),
              updatedByRole: userRole,
            },
          },
        });

        const adminUsers = await prisma.user.findMany({
          where: {
            role: { in: ['OWNER', 'ADMIN', 'SUPER_ADMIN'] as any },
            deletedAt: null,
          },
          select: { id: true },
          take: 10,
        });

        const taxSummaryLabel = newGstin
          ? `GSTIN (${newGstin})`
          : newEnrollmentId
            ? `Enrolment ID (${newEnrollmentId})`
            : 'Tax details cleared';

        if (adminUsers.length > 0) {
          await prisma.notification.createMany({
            data: adminUsers.map((adm) => ({
              userId: adm.id,
              channel: 'IN_APP',
              type: 'SYSTEM',
              status: 'SENT',
              sentAt: new Date(),
              title: `Tax Update: ${updatedShop.name}`,
              message: `${updatedShop.name} updated compliance details: ${taxSummaryLabel}.`,
              link: `/admin/sellers/${updatedShop.id}`,
              metadata: {
                shopId: updatedShop.id,
                newGstin,
                newEnrollmentId,
              },
            })),
          });
        }
      } catch (auditErr) {
        console.warn('[SELLER_TAX_AUDIT_LOG_WARN]', auditErr);
      }
    }

    // 4. Trigger background sync with primary logistics provider (BharatShip / Shiprocket secondary)
    const { PickupLocationService } =
      await import('@/backend/services/shipping/pickup-location.service');
    PickupLocationService.registerWithPrimaryProvider(primaryPickup.id).catch((err) => {
      console.warn('[BACKGROUND_LOGISTICS_PICKUP_SYNC_ERROR]', err);
    });

    // 5. Purge cached storefront/catalog data immediately so GST scope/address changes reflect live
    try {
      const { revalidatePath, revalidateTag } = await import('next/cache');
      revalidateTag('marketplace-catalog');
      revalidateTag('marketplace-home');
      revalidateTag('products');
      revalidateTag('shops');
      revalidatePath('/');
      revalidatePath('/shop');
      if (updatedShop.slug) {
        revalidatePath(`/shop/${updatedShop.slug}`);
      }
    } catch {
      // Non-fatal cache revalidation fallback
    }

    return NextResponse.json({
      success: true,
      message:
        'Shop details, compliance, settlement bank, and pickup location updated successfully!',
      data: updatedShop,
      hasGst: hasValidGst(updatedShop.gstin),
      hasEnrollmentId: hasValidEnrollmentId(updatedShop.enrollmentId),
      enrollmentId: updatedShop.enrollmentId || null,
      deliveryScope: getSellerDeliveryScope(updatedShop.gstin),
    });
  } catch (error: any) {
    console.error('❌ PUT Seller Shop API Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to update shop details.' },
      { status: 500 },
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const { payload } = await jwtVerify(token, getJwtSecretKey());
    const userId = payload.userId as string;
    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'Invalid session token.' },
        { status: 401 },
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Invalid session token.' },
        { status: 401 },
      );
    }

    const userRole = String(user.role || payload.role || 'USER').toUpperCase();
    const isAdmin = ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(userRole);
    if (!isAdmin && userRole !== 'SELLER') {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Seller or Admin role required.' },
        { status: 403 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const validationResult = sellerSettlementSchema.safeParse(body);

    if (!validationResult.success) {
      const fieldErrors = validationResult.error.flatten().fieldErrors;
      const firstError =
        Object.values(fieldErrors)
          .flat()
          .find((m) => typeof m === 'string' && m.length > 0) || 'Validation failed';
      return NextResponse.json(
        {
          success: false,
          message: firstError,
          errors: fieldErrors,
        },
        { status: 400 },
      );
    }

    const data = validationResult.data;
    await ensureSellerComplianceSchema();

    let shop = null;
    if (data.shopId) {
      shop = await prisma.shop.findFirst({
        where: {
          id: data.shopId,
          deletedAt: null,
          ...(!isAdmin ? { OR: [{ ownerId: userId }, { sellerProfile: { userId } }] } : {}),
        },
        include: { sellerProfile: true },
      });
    }

    if (!shop) {
      shop = await prisma.shop.findFirst({
        where: {
          deletedAt: null,
          OR: [{ ownerId: userId }, { sellerProfile: { userId } }],
        },
        include: { sellerProfile: true },
      });
    }

    if (!shop && isAdmin) {
      shop = await prisma.shop.findFirst({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        include: { sellerProfile: true },
      });
    }

    if (!shop) {
      return NextResponse.json(
        { success: false, message: 'Seller shop not found.' },
        { status: 404 },
      );
    }

    const panLegalRef = (shop.sellerProfile?.legalName || '').trim();
    if (panLegalRef && !doIndianNamesMatch(panLegalRef, data.bankAccountHolder)) {
      return NextResponse.json(
        {
          success: false,
          message: `Bank Account Holder Name ('${data.bankAccountHolder}') must match PAN / Legal Name ('${panLegalRef}').`,
        },
        { status: 400 },
      );
    }

    const cleanUpi = data.upiId?.trim() || null;

    const updatedShop = await prisma.shop.update({
      where: { id: shop.id },
      data: {
        bankAccountHolder: data.bankAccountHolder,
        bankName: data.bankName,
        bankAccountNumber: data.bankAccountNumber,
        bankIfscCode: data.bankIfscCode,
        upiId: cleanUpi,
      },
    });

    if (shop.sellerProfileId) {
      await prisma.sellerProfile
        .update({
          where: { id: shop.sellerProfileId },
          data: {
            bankAccountHolder: data.bankAccountHolder,
            bankName: data.bankName,
            bankAccountNumber: data.bankAccountNumber,
            bankIfscCode: data.bankIfscCode,
            upiId: cleanUpi,
          },
        })
        .catch(() => {});
    }

    return NextResponse.json({
      success: true,
      message: 'Settlement bank and UPI details updated successfully!',
      data: updatedShop,
    });
  } catch (error: any) {
    console.error('❌ PATCH Seller Settlement Settings Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to update settlement settings.' },
      { status: 500 },
    );
  }
}
