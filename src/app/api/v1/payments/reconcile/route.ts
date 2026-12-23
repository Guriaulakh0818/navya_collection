import { NextRequest, NextResponse } from 'next/server';

import { getAdminUser, getCurrentUser } from '@/backend/lib/session';
import { PaymentService } from '@/features/payments/services/payment.service';
import { ensureOrderSchemaSynced } from '@/lib/order-schema-guard';

/**
 * POST /api/v1/payments/reconcile
 * Checks Razorpay live payment status for pending PaymentIntents and automatically
 * fulfills any captured payments that did not complete client-side /verify.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const razorpayOrderId =
      typeof body.razorpayOrderId === 'string' ? body.razorpayOrderId.trim() : undefined;

    const admin = await getAdminUser(request).catch(() => null);
    const isAdmin =
      Boolean(admin) &&
      ['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes((admin?.role || '').toUpperCase());

    if (!razorpayOrderId && !isAdmin) {
      const user = await getCurrentUser().catch(() => null);
      if (!user) {
        return NextResponse.json(
          { success: false, message: 'razorpayOrderId or admin credentials required.' },
          { status: 400 },
        );
      }
      await ensureOrderSchemaSynced();
      const result = await PaymentService.reconcilePendingRazorpayPayments({ userId: user.id });
      return NextResponse.json({ success: true, data: result }, { status: 200 });
    }

    await ensureOrderSchemaSynced();
    const result = await PaymentService.reconcilePendingRazorpayPayments({
      razorpayOrderId: razorpayOrderId || undefined,
    });

    return NextResponse.json({ success: true, data: result }, { status: 200 });
  } catch (error: any) {
    console.error('[RAZORPAY_RECONCILE_API_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to reconcile Razorpay payments.' },
      { status: 500 },
    );
  }
}
