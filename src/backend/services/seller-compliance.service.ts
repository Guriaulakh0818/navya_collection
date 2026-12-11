import axios from 'axios';

import { ensureSellerComplianceSchema } from '@/backend/lib/seller-schema-guard';
import { prisma } from '@/lib/prisma';
import { hasValidGst, normalizeEnrollmentId } from '@/shared/utils/gst-eligibility';

export interface PanEnrollmentCheckResult {
  allowed: boolean;
  message?: string;
}

/**
 * Enforces Indian GST ECO Notification 34/2023 rule:
 * - Each PAN Card may only be associated with a single GST Enrolment ID.
 * - A single GST Enrolment ID cannot be shared across different PANs / sellers.
 */
export async function assertEnrollmentIdUniquePerPan(params: {
  panNumber?: string | null;
  enrollmentId?: string | null;
  excludeUserId?: string;
  excludeShopId?: string;
}): Promise<PanEnrollmentCheckResult> {
  const cleanPan = (params.panNumber || '').trim().toUpperCase();
  const cleanEnrollment = normalizeEnrollmentId(params.enrollmentId);

  if (!cleanEnrollment) {
    return { allowed: true };
  }

  await ensureSellerComplianceSchema();

  // 1. Check if this Enrolment ID is already claimed by a different PAN / account
  const [matchingProfile, matchingShop] = await Promise.all([
    prisma.sellerProfile.findFirst({
      where: {
        deletedAt: null,
        enrollmentId: cleanEnrollment,
        ...(params.excludeUserId ? { userId: { not: params.excludeUserId } } : {}),
      },
      select: { id: true, userId: true, panNumber: true, businessName: true },
    }),
    prisma.shop.findFirst({
      where: {
        deletedAt: null,
        enrollmentId: cleanEnrollment,
        ...(params.excludeShopId ? { id: { not: params.excludeShopId } } : {}),
        ...(params.excludeUserId ? { ownerId: { not: params.excludeUserId } } : {}),
      },
      select: { id: true, ownerId: true, panNumber: true, name: true },
    }),
  ]);

  const conflictingPan =
    matchingProfile?.panNumber?.trim().toUpperCase() ||
    matchingShop?.panNumber?.trim().toUpperCase();

  if (matchingProfile || matchingShop) {
    if (!cleanPan || !conflictingPan || conflictingPan !== cleanPan) {
      return {
        allowed: false,
        message: `GST Enrolment ID "${cleanEnrollment}" is already registered with another seller account. Each seller/PAN must use its own unique Enrolment ID.`,
      };
    }
  }

  // 2. Check if this PAN already has a DIFFERENT Enrolment ID registered (1 Enrolment ID per PAN)
  if (cleanPan) {
    const [existingPanProfiles, existingPanShops] = await Promise.all([
      prisma.sellerProfile.findMany({
        where: {
          deletedAt: null,
          panNumber: cleanPan,
          enrollmentId: { not: null },
        },
        select: { userId: true, enrollmentId: true },
      }),
      prisma.shop.findMany({
        where: {
          deletedAt: null,
          panNumber: cleanPan,
          enrollmentId: { not: null },
        },
        select: { id: true, ownerId: true, enrollmentId: true },
      }),
    ]);

    for (const p of existingPanProfiles) {
      const existingId = normalizeEnrollmentId(p.enrollmentId);
      if (existingId && existingId !== cleanEnrollment) {
        return {
          allowed: false,
          message: `Only 1 GST Enrolment ID is permitted per PAN (${cleanPan}). Your existing Enrolment ID is ${existingId}.`,
        };
      }
    }

    for (const s of existingPanShops) {
      const existingId = normalizeEnrollmentId(s.enrollmentId);
      if (existingId && existingId !== cleanEnrollment) {
        return {
          allowed: false,
          message: `Only 1 GST Enrolment ID is permitted per PAN (${cleanPan}). Existing store record uses Enrolment ID ${existingId}.`,
        };
      }
    }
  }

  return { allowed: true };
}

/**
 * Sends a compliance reminder email + in-app notification to an existing approved non-GST seller
 * missing their 15-character GST Enrolment ID. Deduplicated over a 7-day window unless forced.
 */
export async function sendNonGstEnrollmentReminder(params: {
  userId: string;
  email?: string | null;
  sellerName?: string | null;
  shopName: string;
  force?: boolean;
}): Promise<{ emailed: boolean; notified: boolean; skipped?: boolean }> {
  const reminderTitle = '⚠️ Action Required: Add Your GST Enrolment ID';

  if (!params.force) {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recent = await prisma.notification
      .findFirst({
        where: {
          userId: params.userId,
          title: reminderTitle,
          createdAt: { gte: sevenDaysAgo },
        },
        select: { id: true },
      })
      .catch(() => null);

    if (recent) {
      return { emailed: false, notified: false, skipped: true };
    }
  }

  let notified = false;
  try {
    await prisma.notification.create({
      data: {
        userId: params.userId,
        type: 'SYSTEM',
        channel: 'IN_APP',
        title: reminderTitle,
        message: `As per Indian GST rules for Intra-State e-commerce sellers without GSTIN, please add your 15-character GST Enrolment ID (from reg.gst.gov.in/registration/generateuid) for "${params.shopName}" under Shop Management.`,
        link: '/seller/shop',
      },
    });
    notified = true;
  } catch (err) {
    console.warn('⚠️ Failed to create Enrolment ID dashboard notification:', err);
  }

  let emailed = false;
  const apiKey = process.env.BREVO_API_KEY;
  if (apiKey && params.email) {
    try {
      const sellerAppUrl = (
        process.env.NEXT_PUBLIC_SELLER_URL || 'https://seller.jiivaakart.com'
      ).replace(/\/$/, '');
      const htmlContent = `
        <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; background: #ffffff;">
          <div style="background: #0F172A; padding: 24px; text-align: center;">
            <h1 style="color: #F97316; margin: 0; font-size: 20px; font-weight: 800;">JiivaaKart Seller Compliance Notice</h1>
            <p style="color: #94a3b8; margin: 4px 0 0; font-size: 12px;">Mandatory GST Enrolment ID for Non-GST Sellers</p>
          </div>
          <div style="padding: 28px 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
            <p>Namaste <strong>${params.sellerName || 'Partner'}</strong>,</p>
            <p>Your boutique <strong>${params.shopName}</strong> is currently operating on JiivaaKart under the <strong>Without-GST (Intra-State)</strong> category.</p>
            <p>Under CBIC Notification No. 34/2023, sellers selling within their home state without a GSTIN must submit a valid <strong>15-character GST Enrolment ID</strong> generated from the official GST Portal (1 Enrolment ID per PAN).</p>
            <div style="background: #FFF7ED; border: 1px solid #FDBA74; border-radius: 12px; padding: 16px; margin: 18px 0;">
              <p style="margin: 0 0 8px; font-weight: 700; color: #9A3412;">How to complete this in 2 minutes:</p>
              <ol style="margin: 0; padding-left: 18px; font-size: 13px; color: #7C2D12;">
                <li>Generate your free Enrolment ID on <a href="https://reg.gst.gov.in/registration/generateuid" style="color: #EA580C; font-weight: 700;">reg.gst.gov.in/registration/generateuid</a></li>
                <li>Open your JiivaaKart Seller Dashboard → Shop Settings</li>
                <li>Enter your 15-character Enrolment ID &amp; save changes</li>
              </ol>
            </div>
            <div style="text-align: center; margin: 24px 0;">
              <a href="${sellerAppUrl}/shop" style="background: #F97316; color: #ffffff; text-decoration: none; padding: 12px 26px; border-radius: 10px; font-weight: 700; display: inline-block;">
                Update Enrolment ID Now →
              </a>
            </div>
            <p style="font-size: 12px; color: #64748b;">Need help? Reply to helpdesk@jiivaakart.com or WhatsApp +91 9053883125.</p>
          </div>
        </div>
      `;

      await axios.post(
        'https://api.brevo.com/v3/smtp/email',
        {
          sender: {
            name: 'JiivaaKart Compliance',
            email: process.env.BREVO_SENDER_EMAIL || 'noreply@jiivaakart.com',
          },
          to: [{ email: params.email, name: params.sellerName || params.shopName }],
          subject: `Action Required: Add GST Enrolment ID for ${params.shopName} | JiivaaKart`,
          htmlContent,
        },
        {
          headers: {
            'api-key': apiKey,
            'Content-Type': 'application/json',
          },
          timeout: 8000,
        },
      );
      emailed = true;
    } catch (emailErr) {
      console.warn('⚠️ Failed to send Enrolment ID compliance email:', emailErr);
    }
  }

  return { emailed, notified };
}

/**
 * Bulk reminder helper for Admin to notify all approved non-GST shops missing an Enrolment ID.
 */
export async function notifyAllMissingEnrollmentSellers(options?: { force?: boolean }): Promise<{
  totalApprovedChecked: number;
  missingEnrollmentCount: number;
  emailedCount: number;
  notifiedCount: number;
  details: Array<{ shopId: string; shopName: string; email: string | null; status: string }>;
}> {
  await ensureSellerComplianceSchema();

  const approvedShops = await prisma.shop.findMany({
    where: { deletedAt: null, status: 'APPROVED' },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      sellerProfile: { select: { gstin: true, enrollmentId: true } },
    },
  });

  const missingShops = approvedShops.filter((s) => {
    const effectiveGstin = s.gstin || s.sellerProfile?.gstin;
    const effectiveEnrollment = normalizeEnrollmentId(
      s.enrollmentId || s.sellerProfile?.enrollmentId,
    );
    return !hasValidGst(effectiveGstin) && !effectiveEnrollment;
  });

  let emailedCount = 0;
  let notifiedCount = 0;
  const details: Array<{ shopId: string; shopName: string; email: string | null; status: string }> =
    [];

  for (const shop of missingShops) {
    const res = await sendNonGstEnrollmentReminder({
      userId: shop.ownerId,
      email: shop.owner?.email || shop.email,
      sellerName: shop.owner?.name,
      shopName: shop.name,
      force: options?.force ?? true,
    });
    if (res.emailed) emailedCount++;
    if (res.notified) notifiedCount++;
    details.push({
      shopId: shop.id,
      shopName: shop.name,
      email: shop.owner?.email || shop.email || null,
      status: res.skipped ? 'SKIPPED_RECENT' : res.emailed ? 'EMAILED_AND_NOTIFIED' : 'NOTIFIED',
    });
  }

  return {
    totalApprovedChecked: approvedShops.length,
    missingEnrollmentCount: missingShops.length,
    emailedCount,
    notifiedCount,
    details,
  };
}
