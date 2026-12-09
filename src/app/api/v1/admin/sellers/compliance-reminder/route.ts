import { NextResponse } from 'next/server';

import { ensureSellerComplianceSchema } from '@/backend/lib/seller-schema-guard';
import { getAdminUser } from '@/backend/lib/session';
import { notifyAllMissingEnrollmentSellers } from '@/backend/services/seller-compliance.service';
import { prisma } from '@/lib/prisma';
import { hasValidGst, normalizeEnrollmentId } from '@/shared/utils/gst-eligibility';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/sellers/compliance-reminder
 * Lists approved non-GST shops missing their mandatory 15-character GST Enrolment ID.
 */
export async function GET() {
  try {
    const admin = await getAdminUser();
    if (
      !admin ||
      !['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes((admin.role || '').toUpperCase())
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    await ensureSellerComplianceSchema();

    const approvedShops = await prisma.shop.findMany({
      where: { deletedAt: null, status: 'APPROVED' },
      include: {
        owner: { select: { id: true, name: true, email: true, mobile: true } },
        sellerProfile: { select: { gstin: true, enrollmentId: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const missingShops = approvedShops
      .filter((s) => {
        const effGstin = s.gstin || s.sellerProfile?.gstin;
        const effEnrollment = normalizeEnrollmentId(
          s.enrollmentId || s.sellerProfile?.enrollmentId,
        );
        return !hasValidGst(effGstin) && !effEnrollment;
      })
      .map((s) => ({
        shopId: s.id,
        shopName: s.name,
        state: s.state,
        ownerName: s.owner?.name || s.name,
        email: s.owner?.email || s.email,
        mobile: s.owner?.mobile || s.phone,
      }));

    return NextResponse.json({
      success: true,
      data: {
        totalApprovedShops: approvedShops.length,
        missingEnrollmentCount: missingShops.length,
        missingShops,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to check seller compliance.' },
      { status: 500 },
    );
  }
}

/**
 * POST /api/v1/admin/sellers/compliance-reminder
 * Sends email + dashboard reminder notifications to all approved non-GST sellers missing Enrolment ID.
 */
export async function POST() {
  try {
    const admin = await getAdminUser();
    if (!admin || !['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes((admin.role || '').toUpperCase())) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    const result = await notifyAllMissingEnrollmentSellers({ force: true });

    return NextResponse.json({
      success: true,
      message: `Sent Enrolment ID compliance alerts to ${result.notifiedCount} non-GST seller(s) (${result.emailedCount} emailed).`,
      data: result,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to send compliance reminders.' },
      { status: 500 },
    );
  }
}
