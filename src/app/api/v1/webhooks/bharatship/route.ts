import { NextRequest, NextResponse } from 'next/server';

import { extractSupersededBharatShipRefs } from '@/backend/services/shipping/bharatship-order.service';
import { normalizeBharatShipStatus } from '@/backend/services/shipping/bharatship-tracking.service';
import { ReverseShipmentService } from '@/backend/services/shipping/reverse-shipment.service';
import {
  extractBharatShipWebhookPayload,
  ShippingStatusSyncService,
} from '@/backend/services/shipping/shipping-status-sync.service';
import { prisma } from '@/lib/prisma';

/**
 * POST /api/v1/webhooks/bharatship
 *
 * Processes BharatShip callback_url / webhook tracking updates for forward & reverse orders.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    let body: any;

    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      return NextResponse.json(
        { success: false, message: 'Invalid JSON payload' },
        { status: 400 },
      );
    }

    // Optional webhook secret check if configured in environment
    const webhookSecret = process.env.BHARATSHIP_WEBHOOK_SECRET;
    if (webhookSecret) {
      const authHeader =
        req.headers.get('x-webhook-secret') ||
        req.headers.get('x-api-key') ||
        req.headers.get('authorization');
      if (
        !authHeader ||
        (authHeader !== webhookSecret && authHeader !== `Bearer ${webhookSecret}`)
      ) {
        console.warn('[BHARATSHIP_WEBHOOK_UNAUTHORIZED]', {
          hasAuthHeader: Boolean(authHeader),
        });
        return NextResponse.json(
          { success: false, message: 'Unauthorized BharatShip webhook request' },
          { status: 401 },
        );
      }
    }

    const parsed = extractBharatShipWebhookPayload(body);

    if (!parsed.awb && !parsed.clientOrderId) {
      return NextResponse.json(
        { success: true, message: 'BharatShip webhook handshake/test ping acknowledged.' },
        { status: 200 },
      );
    }

    const strippedRebookBase = parsed.clientOrderId
      ? parsed.clientOrderId.replace(/-R\d+$/i, '')
      : null;

    const shipment = await prisma.shipment.findFirst({
      where: {
        OR: [
          ...(parsed.awb ? [{ awbCode: parsed.awb }] : []),
          ...(parsed.clientOrderId
            ? [
                { shipmentNumber: parsed.clientOrderId },
                { bharatshipOrderId: parsed.clientOrderId },
                { id: parsed.clientOrderId },
                ...(strippedRebookBase && strippedRebookBase !== parsed.clientOrderId
                  ? [{ shipmentNumber: strippedRebookBase }]
                  : []),
              ]
            : []),
        ],
      },
      select: {
        id: true,
        shipmentNumber: true,
        awbCode: true,
        bharatshipOrderId: true,
        bharatshipResponse: true,
      },
    });

    if (!shipment) {
      const strippedClientRef = parsed.clientOrderId
        ? parsed.clientOrderId.replace(/^REV-/i, '')
        : null;
      const returnReq = await prisma.returnRequest.findFirst({
        where: {
          OR: [
            ...(parsed.awb
              ? [{ reverseAwbCode: parsed.awb }, { reverseShipmentId: parsed.awb }]
              : []),
            ...(parsed.clientOrderId
              ? [
                  { reverseShipmentId: parsed.clientOrderId },
                  ...(strippedClientRef ? [{ requestNumber: strippedClientRef }] : []),
                ]
              : []),
          ],
        },
        select: { id: true, requestNumber: true, reverseAwbCode: true, status: true },
      });

      if (returnReq) {
        const revMapped = normalizeBharatShipStatus(parsed.rawCode, parsed.rawTitle);
        const targetReturnStatus = ReverseShipmentService.mapBharatShipStatusToReturnStatus(
          revMapped.normalizedStatus,
        );

        if (targetReturnStatus) {
          const revRes = await ReverseShipmentService.updateReverseTrackingStatus({
            returnRequestId: returnReq.id,
            reverseAwb: parsed.awb || returnReq.reverseAwbCode || parsed.clientOrderId || '',
            status: targetReturnStatus,
            location: parsed.location || undefined,
          });
          return NextResponse.json({
            success: true,
            message: revRes.message,
            data: {
              returnRequestId: returnReq.id,
              requestNumber: returnReq.requestNumber,
              reverseAwbCode: parsed.awb || returnReq.reverseAwbCode,
              status: targetReturnStatus,
              changed: Boolean(revRes.changed),
            },
          });
        }

        return NextResponse.json({
          success: true,
          message: `Reverse return webhook received (${revMapped.title}) with no status change needed.`,
          data: {
            returnRequestId: returnReq.id,
            requestNumber: returnReq.requestNumber,
            status: returnReq.status,
          },
        });
      }

      console.warn('[BHARATSHIP_WEBHOOK_SHIPMENT_NOT_FOUND]', {
        awb: parsed.awb,
        clientOrderId: parsed.clientOrderId,
      });
      return NextResponse.json({
        success: true,
        message: 'Shipment not found for BharatShip callback identifier.',
      });
    }

    // Guard against delayed callbacks from an earlier BharatShip order/AWB superseded by Admin Rebook
    const rebookRefs = extractSupersededBharatShipRefs(shipment.bharatshipResponse);
    const isSupersededAwb = Boolean(
      parsed.awb &&
      parsed.awb !== shipment.awbCode &&
      rebookRefs.supersededAwbs.includes(parsed.awb),
    );
    const isSupersededClientOrder = Boolean(
      rebookRefs.rebookClientOrderId &&
      parsed.clientOrderId &&
      parsed.clientOrderId !== rebookRefs.rebookClientOrderId &&
      parsed.clientOrderId !== shipment.bharatshipOrderId &&
      rebookRefs.supersededClientOrderIds.includes(parsed.clientOrderId) &&
      (!parsed.awb || parsed.awb !== shipment.awbCode),
    );

    if (isSupersededAwb || isSupersededClientOrder) {
      return NextResponse.json({
        success: true,
        ignored: true,
        message: 'Ignored stale webhook event for superseded/cancelled BharatShip attempt.',
      });
    }

    const mapped = normalizeBharatShipStatus(parsed.rawCode, parsed.rawTitle);
    const checkpoints = Array.isArray(parsed.scans)
      ? parsed.scans.map((scan: any) => {
          const scanMapped = normalizeBharatShipStatus(
            scan?.status_code ?? scan?.code,
            scan?.status || scan?.activity || scan?.remark || scan?.instructions,
          );
          return {
            date: String(
              scan?.date || scan?.timestamp || scan?.updated_at || parsed.eventTime.toISOString(),
            ),
            status: scanMapped.normalizedStatus,
            activity: String(
              scan?.activity ||
                scan?.remark ||
                scan?.instructions ||
                scan?.status ||
                scanMapped.title,
            ),
            location: String(scan?.location || scan?.scanned_location || scan?.city || ''),
            sr_status_label: scanMapped.title,
          };
        })
      : [];

    const syncResult = await ShippingStatusSyncService.syncShipmentUpdate({
      shipmentId: shipment.id,
      normalizedStatus: mapped.normalizedStatus,
      rtoStatus: mapped.rtoStatus,
      awbCode: parsed.awb,
      courierName: parsed.courierName,
      eventTime: parsed.eventTime,
      activity: parsed.activity || mapped.title,
      location: parsed.location,
      checkpoints,
      rawData: body,
      source: 'WEBHOOK',
    });

    if (syncResult.skipped) {
      return NextResponse.json({
        success: true,
        message: syncResult.reason || 'Transition skipped safely.',
      });
    }

    return NextResponse.json({
      success: true,
      message: 'BharatShip tracking webhook processed successfully.',
      data: {
        shipmentNumber: shipment.shipmentNumber,
        status: syncResult.currentStatus || mapped.normalizedStatus,
        vendorOrderStatus: syncResult.vendorOrderStatus,
        masterOrderStatus: syncResult.masterOrderStatus,
      },
    });
  } catch (error: any) {
    console.error('[BHARATSHIP_WEBHOOK_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Error processing BharatShip webhook.' },
      { status: 500 },
    );
  }
}
