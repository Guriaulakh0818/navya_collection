import { NextRequest, NextResponse } from 'next/server';

import { canUserAccessOrderForShipping, requireSellerOrAdmin } from '@/backend/lib/session';
import { PickupService } from '@/services/shipping/pickup.service';

/**
 * POST /api/v1/shipping/pickup/schedule
 * Accepts { orderId: string, pickupDate?: string, pickupLocation?: string }
 * Schedules courier pickup request for the given order with retries.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireSellerOrAdmin(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Seller or Admin access required.', statusCode: 403 },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const orderId = body.orderId || body.orderNumber;

    if (!orderId) {
      return NextResponse.json(
        {
          success: false,
          message: 'Order ID or Order Number is required.',
          statusCode: 400,
        },
        { status: 400 },
      );
    }

    if (!(await canUserAccessOrderForShipping(auth, String(orderId)))) {
      return NextResponse.json(
        {
          success: false,
          message: 'Forbidden. Order does not belong to your shop.',
          statusCode: 403,
        },
        { status: 403 },
      );
    }

    const result = await PickupService.schedulePickupForOrder(orderId, {
      pickupDate: body.pickupDate,
      pickupLocation: body.pickupLocation,
      maxRetries: body.maxRetries ? Number(body.maxRetries) : undefined,
      retryDelayMs: body.retryDelayMs ? Number(body.retryDelayMs) : undefined,
    });

    return NextResponse.json(result, { status: result.statusCode });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to process pickup scheduling request.',
        statusCode: 500,
        error: {
          code: 'PICKUP_SCHEDULING_API_ERROR',
          details: error.message,
        },
      },
      { status: 500 },
    );
  }
}
