import { Role, ShopStatus, SubscriptionTier, VerificationBadge } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';

import { saveEncryptedOnboardingPassword } from '@/backend/lib/seller-credentials-crypto';
import { ensureSellerComplianceSchema } from '@/backend/lib/seller-schema-guard';
import {
  createUserSession,
  resolveSessionCookieDomain,
  SESSION_COOKIE_NAME,
  SESSION_EXPIRY_SECONDS,
  SESSION_HINT_COOKIE_NAME,
} from '@/backend/lib/session';
import { generateShopCode } from '@/backend/lib/sku-generator';
import { KycVerificationService } from '@/backend/services/kyc-verification.service';
import { NotificationService } from '@/backend/services/notification.service';
import { assertEnrollmentIdUniquePerPan } from '@/backend/services/seller-compliance.service';
import { prisma } from '@/lib/prisma';
import {
  getSellerDeliveryScope,
  hasValidGst,
  normalizeEnrollmentId,
  normalizeUdyamNumber,
} from '@/shared/utils/gst-eligibility';
import { sellerRegistrationSchema } from '@/shared/validations/seller-registration.schema';

export async function POST(req: Request) {
  try {
    const body = await req.json();

    const validationResult = sellerRegistrationSchema.safeParse(body);
    if (!validationResult.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Validation failed',
          errors: validationResult.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    const { basicInfo, shopDetails, businessType, address, bankDetails, documents } =
      validationResult.data;

    await ensureSellerComplianceSchema();

    const effectiveGstin =
      businessType.hasGst === false ? null : businessType.gstin?.trim().toUpperCase() || null;
    const normalizedEnrollmentId =
      businessType.hasGst === false ? normalizeEnrollmentId(businessType.enrollmentId) : null;
    const normalizedUdyam = normalizeUdyamNumber(businessType.udyamNumber);

    // Enforce server-side KYC checks: PAN active, GSTIN or Enrolment ID (state + PAN match), & Bank Penny-Drop name match
    const panVerification = await KycVerificationService.verifyPan(
      businessType.pan,
      businessType.legalName,
    );
    if (!panVerification.isValid) {
      return NextResponse.json(
        { success: false, message: panVerification.message },
        { status: 400 },
      );
    }
    const verifiedLegalName = panVerification.registeredName || businessType.legalName;

    if (effectiveGstin) {
      const gstVerification = await KycVerificationService.verifyGstin(
        effectiveGstin,
        businessType.pan,
      );
      if (!gstVerification.isValid) {
        return NextResponse.json(
          { success: false, message: gstVerification.message },
          { status: 400 },
        );
      }
    } else if (normalizedEnrollmentId) {
      const enrolVerification = KycVerificationService.verifyEnrollmentId(
        normalizedEnrollmentId,
        businessType.pan,
        address.state,
      );
      if (!enrolVerification.isValid) {
        return NextResponse.json(
          { success: false, message: enrolVerification.message },
          { status: 400 },
        );
      }
    }

    const bankVerification = await KycVerificationService.verifyBankAccount(
      bankDetails.accountNumber,
      bankDetails.ifscCode,
      bankDetails.accountHolderName,
      verifiedLegalName,
    );
    if (!bankVerification.isValid) {
      return NextResponse.json(
        { success: false, message: bankVerification.message },
        { status: 400 },
      );
    }

    // Check for existing user with email or mobile
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email: basicInfo.email }, { mobile: basicInfo.mobile }],
      },
    });

    const trimmedPassword = (basicInfo.password || '').trim();
    if (trimmedPassword.length < 6) {
      return NextResponse.json(
        { success: false, message: 'Account password must be at least 6 characters.' },
        { status: 400 },
      );
    }

    const existingShop = existingUser
      ? await prisma.shop.findFirst({
          where: { ownerId: existingUser.id },
        })
      : null;

    if (normalizedEnrollmentId) {
      const uniqueCheck = await assertEnrollmentIdUniquePerPan({
        panNumber: businessType.pan,
        enrollmentId: normalizedEnrollmentId,
        excludeUserId: existingUser?.id,
        excludeShopId: existingShop?.id,
      });
      if (!uniqueCheck.allowed) {
        return NextResponse.json({ success: false, message: uniqueCheck.message }, { status: 400 });
      }
    }

    if (
      existingUser &&
      existingUser.approvalStatus === 'APPROVED' &&
      existingUser.role === Role.SELLER
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            'An approved seller account with this email or mobile already exists. Please login.',
        },
        { status: 400 },
      );
    }

    const passwordHash = await bcrypt.hash(trimmedPassword, 10);

    // Generate unique slug for shop
    let baseSlug = shopDetails.shopName
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (!baseSlug) {
      baseSlug = 'seller-shop';
    }

    let uniqueSlug = baseSlug;
    let counter = 1;
    while (await prisma.shop.findUnique({ where: { slug: uniqueSlug } })) {
      uniqueSlug = `${baseSlug}-${counter++}`;
    }

    let shopCode = existingShop?.shopCode;
    if (!shopCode) {
      shopCode = await generateShopCode(prisma);
    }

    // Atomic transaction with 30s timeout to create or update User, SellerProfile, Shop, ShopAddress, SellerDocument
    const result = await prisma.$transaction(
      async (tx) => {
        // 1. Create or update User
        let user;
        if (existingUser) {
          user = await tx.user.update({
            where: { id: existingUser.id },
            data: {
              name: basicInfo.fullName,
              email: basicInfo.email,
              mobile: basicInfo.mobile,
              password: passwordHash,
              mustChangePassword: false,
              role: Role.SELLER,
              approvalStatus: 'PENDING_APPROVAL',
            },
          });
        } else {
          user = await tx.user.create({
            data: {
              name: basicInfo.fullName,
              email: basicInfo.email,
              mobile: basicInfo.mobile,
              password: passwordHash,
              role: Role.SELLER,
              approvalStatus: 'PENDING_APPROVAL',
              mustChangePassword: false,
            },
          });
        }

        // 2. Upsert SellerProfile safely
        const sellerProfile = await tx.sellerProfile.upsert({
          where: { userId: user.id },
          update: {
            businessName: shopDetails.shopName,
            legalName: businessType.legalName,
            gstin: effectiveGstin,
            panNumber: businessType.pan,
            udyamNumber: normalizedUdyam,
            enrollmentId: normalizedEnrollmentId,
            enrollmentCertificateUrl: documents?.enrollmentCertificate || null,
            cancelledChequeUrl: documents?.cancelledCheque || null,
            digitalSignatureUrl: documents?.digitalSignature || null,
            city: address.city,
            state: address.state,
            pincode: address.pincode,
            businessAddress: `${address.fullAddress}${address.landmark ? `, Near ${address.landmark}` : ''}`,
            bankAccountHolder: bankDetails.accountHolderName,
            bankAccountNumber: bankDetails.accountNumber,
            bankIfscCode: bankDetails.ifscCode,
            bankName: bankDetails.bankName,
            commissionRate: 10.0,
            subscriptionTier: SubscriptionTier.STARTER,
            deletedAt: null,
          },
          create: {
            userId: user.id,
            businessName: shopDetails.shopName,
            legalName: businessType.legalName,
            gstin: effectiveGstin,
            panNumber: businessType.pan,
            udyamNumber: normalizedUdyam,
            enrollmentId: normalizedEnrollmentId,
            enrollmentCertificateUrl: documents?.enrollmentCertificate || null,
            cancelledChequeUrl: documents?.cancelledCheque || null,
            digitalSignatureUrl: documents?.digitalSignature || null,
            city: address.city,
            state: address.state,
            pincode: address.pincode,
            businessAddress: `${address.fullAddress}${address.landmark ? `, Near ${address.landmark}` : ''}`,
            bankAccountHolder: bankDetails.accountHolderName,
            bankAccountNumber: bankDetails.accountNumber,
            bankIfscCode: bankDetails.ifscCode,
            bankName: bankDetails.bankName,
            commissionRate: 10.0,
            subscriptionTier: SubscriptionTier.STARTER,
            deletedAt: null,
          },
        });

        // 3. Upsert Shop safely
        let shop;
        if (existingShop) {
          shop = await tx.shop.update({
            where: { id: existingShop.id },
            data: {
              shopCode,
              sellerProfileId: sellerProfile.id,
              name: shopDetails.shopName,
              description: shopDetails.description,
              logo: shopDetails.logo || null,
              banner: '/images/default-shop-banner.png',
              phone: shopDetails.phone,
              email: shopDetails.email,
              gstin: effectiveGstin,
              panNumber: businessType.pan,
              udyamNumber: normalizedUdyam,
              enrollmentId: normalizedEnrollmentId,
              enrollmentCertificateUrl: documents?.enrollmentCertificate || null,
              cancelledChequeUrl: documents?.cancelledCheque || null,
              digitalSignatureUrl: documents?.digitalSignature || null,
              city: address.city,
              state: address.state,
              pincode: address.pincode,
              fullAddress: `${address.fullAddress}${address.landmark ? `, Near ${address.landmark}` : ''}`,
              bankAccountHolder: bankDetails.accountHolderName,
              bankAccountNumber: bankDetails.accountNumber,
              bankIfscCode: bankDetails.ifscCode,
              bankName: bankDetails.bankName,
              status: ShopStatus.PENDING_VERIFICATION,
              deletedAt: null,
            },
          });
        } else {
          shop = await tx.shop.create({
            data: {
              shopCode,
              ownerId: user.id,
              sellerProfileId: sellerProfile.id,
              name: shopDetails.shopName,
              slug: uniqueSlug,
              description: shopDetails.description,
              logo: shopDetails.logo || null,
              banner: '/images/default-shop-banner.png',
              phone: shopDetails.phone,
              email: shopDetails.email,
              gstin: effectiveGstin,
              panNumber: businessType.pan,
              udyamNumber: normalizedUdyam,
              enrollmentId: normalizedEnrollmentId,
              enrollmentCertificateUrl: documents?.enrollmentCertificate || null,
              cancelledChequeUrl: documents?.cancelledCheque || null,
              digitalSignatureUrl: documents?.digitalSignature || null,
              city: address.city,
              state: address.state,
              pincode: address.pincode,
              fullAddress: `${address.fullAddress}${address.landmark ? `, Near ${address.landmark}` : ''}`,
              bankAccountHolder: bankDetails.accountHolderName,
              bankAccountNumber: bankDetails.accountNumber,
              bankIfscCode: bankDetails.ifscCode,
              bankName: bankDetails.bankName,
              status: ShopStatus.PENDING_VERIFICATION,
              verificationBadge: VerificationBadge.NONE,
              commissionRate: 10.0,
              subscriptionTier: SubscriptionTier.STARTER,
              rating: 0.0,
              reviewCount: 0,
            },
          });
        }

        // 4. Upsert ShopAddress
        const existingShopAddress = await tx.shopAddress.findFirst({
          where: { shopId: shop.id },
        });

        if (existingShopAddress) {
          await tx.shopAddress.update({
            where: { id: existingShopAddress.id },
            data: {
              addressLine1: address.fullAddress,
              city: address.city,
              state: address.state,
              pincode: address.pincode,
            },
          });
        } else {
          await tx.shopAddress.create({
            data: {
              shopId: shop.id,
              title: 'Primary Pickup Warehouse',
              addressLine1: address.fullAddress,
              city: address.city,
              state: address.state,
              pincode: address.pincode,
              isPrimary: true,
            },
          });
        }

        // 4b. Upsert Primary PickupLocation for Shiprocket
        const existingPickup = await tx.pickupLocation.findFirst({
          where: { shopId: shop.id },
        });

        if (existingPickup) {
          await tx.pickupLocation.update({
            where: { id: existingPickup.id },
            data: {
              name: `${shop.name} - Primary Hub`,
              addressLine1: address.fullAddress,
              city: address.city,
              state: address.state,
              pincode: address.pincode,
              contactName: bankDetails.accountHolderName || shop.name,
              contactPhone: shopDetails.phone,
              contactEmail: shopDetails.email,
            },
          });
        } else {
          await tx.pickupLocation.create({
            data: {
              shopId: shop.id,
              locationCode: `${shop.shopCode || shop.id}-PKP1`,
              name: `${shop.name} - Primary Hub`,
              addressLine1: address.fullAddress,
              city: address.city,
              state: address.state,
              pincode: address.pincode,
              country: 'India',
              contactName: bankDetails.accountHolderName || shop.name,
              contactPhone: shopDetails.phone,
              contactEmail: shopDetails.email,
              status: 'ACTIVE',
              shiprocketPickupName: `${shop.shopCode || 'SHOP'}-PKP1`,
              shiprocketStatus: 'PENDING',
              isPrimary: true,
            },
          });
        }

        // 5. Create SellerDocuments if provided
        if (
          documents &&
          (documents.gstCertificate ||
            documents.enrollmentCertificate ||
            documents.panCard ||
            documents.shopPhoto ||
            documents.cancelledCheque ||
            documents.digitalSignature ||
            documents.udyamCertificate)
        ) {
          if (existingShop) {
            await tx.sellerDocument.deleteMany({
              where: { shopId: shop.id },
            });
          }
          const docPairs: Array<{ type: string; url?: string }> = [
            { type: 'GST_CERTIFICATE', url: documents.gstCertificate },
            { type: 'ENROLMENT_CERTIFICATE', url: documents.enrollmentCertificate },
            { type: 'PAN_CARD', url: documents.panCard },
            { type: 'SHOP_PHOTO', url: documents.shopPhoto },
            { type: 'CANCELLED_CHEQUE', url: documents.cancelledCheque },
            { type: 'DIGITAL_SIGNATURE', url: documents.digitalSignature },
            { type: 'UDYAM_CERTIFICATE', url: documents.udyamCertificate },
          ];
          for (const entry of docPairs) {
            if (entry.url) {
              await tx.sellerDocument.create({
                data: {
                  shopId: shop.id,
                  documentType: entry.type,
                  fileUrl: entry.url,
                  status: 'PENDING',
                },
              });
            }
          }
        }

        return { user, shop, sellerProfile };
      },
      {
        maxWait: 15000,
        timeout: 30000,
      },
    );

    // Temporarily store AES-256-GCM encrypted password so approval email can share credentials & wipe
    await saveEncryptedOnboardingPassword(result.sellerProfile.id, trimmedPassword);

    // Trigger Admin Email Alert and Seller Initial Notification asynchronously
    try {
      await NotificationService.notifyAdminNewSellerRegistration({
        sellerName: basicInfo.fullName,
        shopName: result.shop.name,
        mobile: basicInfo.mobile,
        email: basicInfo.email,
        city: address.city,
        state: address.state,
        submissionTime: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
        shopId: result.shop.id,
      });

      await NotificationService.notifySellerStatusChange(
        result.user.id,
        basicInfo.email,
        result.shop.name,
        'PENDING',
      );
    } catch (notifErr) {
      console.warn('⚠️ Non-critical Notification Dispatch Warning:', notifErr);
    }

    const cookieDomain = resolveSessionCookieDomain(req.headers.get('host'));

    // Create session cookie for newly registered seller
    const sessionResult = await createUserSession(
      {
        id: result.user.id,
        phone: result.user.mobile,
        email: result.user.email,
        name: result.user.name,
        role: Role.SELLER,
      },
      { cookieDomain },
    );

    const response = NextResponse.json(
      {
        success: true,
        message:
          'Seller application submitted successfully! Your shop is currently pending admin review.',
        data: {
          userId: result.user.id,
          shopId: result.shop.id,
          shopName: result.shop.name,
          slug: result.shop.slug,
          status: result.shop.status,
          approvalStatus: result.user.approvalStatus,
          hasGst: hasValidGst(effectiveGstin),
          enrollmentId: normalizedEnrollmentId,
          deliveryScope: getSellerDeliveryScope(effectiveGstin),
        },
      },
      { status: 201 },
    );

    if (sessionResult?.token) {
      response.cookies.set(SESSION_COOKIE_NAME, sessionResult.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: SESSION_EXPIRY_SECONDS,
        ...(cookieDomain ? { domain: cookieDomain } : {}),
      });
      response.cookies.set(SESSION_HINT_COOKIE_NAME, '1', {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: SESSION_EXPIRY_SECONDS,
        ...(cookieDomain ? { domain: cookieDomain } : {}),
      });
    }

    return response;
  } catch (error: any) {
    console.error('❌ Seller Registration API Error:', error);
    return NextResponse.json(
      {
        success: false,
        message: error.message || 'An error occurred while processing your seller application.',
      },
      { status: 500 },
    );
  }
}
