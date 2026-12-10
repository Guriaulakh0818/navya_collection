import { NextRequest, NextResponse } from 'next/server';

import { canUserAccessOrderForShipping, requireSellerOrAdmin } from '@/backend/lib/session';
import { MultiSellerShipmentService } from '@/backend/services/shipping/multi-seller-shipment.service';
import { ShipmentService } from '@/services/shipping/shipment.service';
import { LOGISTICS_PROVIDER_CONFIG } from '@/shared/config/logistics-provider';

/**
 * POST /api/v1/shipping/shipments
 * Creates and dispatches shipment via Primary provider (BharatShip) or Secondary (Shiprocket).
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

    if (LOGISTICS_PROVIDER_CONFIG.primary === 'BHARATSHIP') {
      const results = await MultiSellerShipmentService.autoFulfillOrder(String(orderId));
      if (!results || results.length === 0) {
        await MultiSellerShipmentService.createShipmentsForOrder(String(orderId));
        const retryResults = await MultiSellerShipmentService.autoFulfillOrder(String(orderId));
        const allOk = retryResults.length > 0 && retryResults.every((r) => r.success);
        return NextResponse.json(
          {
            success: allOk,
            provider: 'BHARATSHIP',
            message: allOk
              ? 'Shipment(s) dispatched to BharatShip successfully.'
              : retryResults[0]?.message || 'BharatShip dispatch failed.',
            data: retryResults,
          },
          { status: allOk ? 200 : 400 },
        );
      }

      const allOk = results.every((r) => r.success);
      return NextResponse.json(
        {
          success: allOk,
          provider: 'BHARATSHIP',
          message: allOk
            ? 'Shipment(s) dispatched to BharatShip successfully.'
            : results[0]?.message || 'BharatShip dispatch failed.',
          data: results,
        },
        { status: allOk ? 200 : 400 },
      );
    }

    const result = await ShipmentService.createShipmentForOrder(orderId, {
      weight: body.weight ? Number(body.weight) : undefined,
      length: body.length ? Number(body.length) : undefined,
      breadth: body.breadth ? Number(body.breadth) : undefined,
      height: body.height ? Number(body.height) : undefined,
      pickupLocation: body.pickupLocation,
    });

    return NextResponse.json(result, { status: result.statusCode });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to process shipment creation.',
        statusCode: 500,
        error: {
          code: 'SHIPMENT_CREATION_API_ERROR',
          details: error.message,
        },
      },
      { status: 500 },
    );
  }
}
