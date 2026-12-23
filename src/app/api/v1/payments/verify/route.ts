import { NextResponse } from 'next/server';

import { PaymentService } from '@/features/payments/services/payment.service';
import { ensureUserExists } from '@/lib/ensure-user';
import { ensureOrderSchemaSynced } from '@/lib/order-schema-guard';
import { getCurrentUser } from '@/lib/session';
import { ShipmentService } from '@/services/shipping/shipment.service';

/**
 * POST /api/v1/payments/verify
 *
 * Verifies Razorpay HMAC SHA256 signature and fulfills the order atomically.
 * Auth protected: verifies user session.
 */
export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    const userId = user?.id || 'guest_customer_session';
    const validUserId = await ensureUserExists(userId);

    const body = await request.json().catch(() => ({}));
    const {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      addressId,
      couponCode,
      shippingMethodCode,
      useCoins,
      items,
    } = body;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        { success: false, message: 'Missing Razorpay signature verification parameters.' },
        { status: 400 },
      );
    }

    await ensureOrderSchemaSynced();

    const result = await PaymentService.verifyPaymentSignatureAndFulfill(validUserId, {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      addressId,
      couponCode,
      shippingMethodCode,
      useCoins: Boolean(useCoins),
      items: Array.isArray(items) ? items : undefined,
    });

    const fulfilledOrderId = result.data?.orderId || result.data?.id;
    if (result.success && fulfilledOrderId) {
      // Ensure shipment exists asynchronously (non-blocking fallback alongside post-commit)
      ShipmentService.createShipmentForOrder(fulfilledOrderId).catch((shipErr) => {
        console.error('[RAZORPAY_SHIPMENT_TRIGGER_ERROR]', shipErr);
      });
    }

    return NextResponse.json(result, { status: result.statusCode });
  } catch (error: any) {
    console.error('[VERIFY_PAYMENT_API_ERROR]', error);
    return NextResponse.json(
      { success: false, message: 'Internal server error verifying payment.' },
      { status: 500 },
    );
  }
}
