import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

import { Founding50Service } from '@/backend/services/founding-50.service';
import { LoyaltyService } from '@/backend/services/loyalty.service';
import { OrderEmailNotificationService } from '@/backend/services/order-email.service';
import { normalizeBharatShipStatus } from '@/backend/services/shipping/bharatship-tracking.service';
import { RtoService } from '@/backend/services/shipping/rto.service';
import { StatusAggregatorService } from '@/backend/services/shipping/status-aggregator.service';
import { TrackingService } from '@/backend/services/shipping/tracking.service';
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
        return NextResponse.json(
          { success: false, message: 'Unauthorized BharatShip webhook request' },
          { status: 401 },
        );
      }
    }

    const root = body?.data && typeof body.data === 'object' ? body.data : body;
    const awb = root?.awb || root?.awb_no || root?.waybill || body?.awb || null;
    const clientOrderId =
      root?.client_order_id ||
      root?.order_id ||
      root?.bharatship_order_id ||
      body?.client_order_id ||
      body?.order_id ||
      null;

    if (!awb && !clientOrderId) {
      return NextResponse.json(
        { success: true, message: 'BharatShip webhook handshake/test ping acknowledged.' },
        { status: 200 },
      );
    }

    const shipment = await prisma.shipment.findFirst({
      where: {
        OR: [
          ...(awb ? [{ awbCode: String(awb) }] : []),
          ...(clientOrderId
            ? [
                { shipmentNumber: String(clientOrderId) },
                { bharatshipOrderId: String(clientOrderId) },
                { id: String(clientOrderId) },
              ]
            : []),
        ],
      },
      include: {
        masterOrder: {
          include: { shipments: true },
        },
      },
    });

    if (!shipment) {
      return NextResponse.json({
        success: true,
        message: 'Shipment not found for BharatShip callback identifier.',
      });
    }

    const rawCode = root?.status_code ?? root?.status_id ?? root?.state_code ?? body?.status_code;
    const rawTitle =
      root?.current_status ||
      root?.status_title ||
      root?.status_label ||
      (typeof root?.status === 'string' ? root.status : '') ||
      body?.status ||
      '';

    const mapped = normalizeBharatShipStatus(rawCode, rawTitle);
    const normalizedStatus = mapped.normalizedStatus;
    const rtoSubStatus = mapped.rtoStatus;

    const scans: any[] = Array.isArray(root?.scans)
      ? root.scans
      : Array.isArray(root?.activities)
        ? root.activities
        : [];
    const latestScan = scans.length > 0 ? scans[scans.length - 1] : null;
    const eventTime = latestScan?.date
      ? new Date(latestScan.date)
      : root?.timestamp
        ? new Date(root.timestamp)
        : new Date();
    const activity = String(
      latestScan?.activity ||
        latestScan?.remark ||
        root?.remark ||
        mapped.title ||
        normalizedStatus,
    );
    const eventLocation = latestScan?.location || root?.location || null;
    const courierName = root?.courier_name || root?.courier || shipment.courierName || null;

    const transitionCheck = RtoService.validateTransition(shipment.status, normalizedStatus);
    if (!transitionCheck.allowed) {
      return NextResponse.json({
        success: true,
        message: `Illegal transition ignored: ${transitionCheck.reason}`,
      });
    }

    const eventHash = crypto
      .createHash('md5')
      .update(`BS_${shipment.id}_${normalizedStatus}_${eventTime.toISOString()}_${activity}`)
      .digest('hex');

    const existingEvent = await prisma.shipmentTrackingEvent.findUnique({
      where: { eventId: eventHash },
    });

    if (existingEvent) {
      return NextResponse.json({ success: true, message: 'Duplicate event already processed.' });
    }

    if (rtoSubStatus === 'RTO_DELIVERED' || normalizedStatus === 'RTO_DELIVERED') {
      await prisma.shipmentTrackingEvent.create({
        data: {
          shipmentId: shipment.id,
          eventId: eventHash,
          status: 'RTO_DELIVERED',
          activity,
          location: eventLocation,
          eventTimestamp: eventTime,
          rawData: body,
        },
      });

      const rtoResult = await RtoService.processRtoDelivered({
        shipmentId: shipment.id,
        rtoReason: activity,
      });

      TrackingService.clearCache();

      return NextResponse.json({
        success: true,
        message: 'BharatShip RTO delivered processed successfully.',
        data: rtoResult,
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.shipmentTrackingEvent.create({
        data: {
          shipmentId: shipment.id,
          eventId: eventHash,
          status: normalizedStatus,
          activity,
          location: eventLocation,
          eventTimestamp: eventTime,
          rawData: body,
        },
      });

      const isCod =
        shipment.paymentMethod === 'COD' || shipment.masterOrder.paymentMethod === 'COD';
      const updateData: any = {
        status: normalizedStatus,
        trackingStatus: normalizedStatus,
      };

      if (awb && !shipment.awbCode) updateData.awbCode = String(awb);
      if (courierName && !shipment.courierName) updateData.courierName = String(courierName);
      if (normalizedStatus === 'DELIVERED') {
        updateData.deliveredAt = eventTime;
        if (isCod) {
          updateData.codRemittanceStatus = 'REMITTANCE_PENDING';
        }
      }
      if (normalizedStatus === 'IN_TRANSIT' && !shipment.shippedAt) {
        updateData.shippedAt = eventTime;
      }
      if (normalizedStatus === 'CANCELLED') {
        updateData.cancelledAt = eventTime;
      }
      if (rtoSubStatus === 'RTO_INITIATED' || normalizedStatus === 'RTO') {
        updateData.rtoStatus = 'RTO_INITIATED';
        if (!shipment.rtoInitiatedAt) updateData.rtoInitiatedAt = eventTime;
      }
      if (rtoSubStatus === 'RTO_IN_TRANSIT') {
        updateData.rtoStatus = 'RTO_IN_TRANSIT';
        if (!shipment.rtoInTransitAt) updateData.rtoInTransitAt = eventTime;
      }

      await tx.shipment.update({
        where: { id: shipment.id },
        data: updateData,
      });

      if (shipment.vendorOrderId) {
        const isDelivered = normalizedStatus === 'DELIVERED';
        const isCancelled = normalizedStatus === 'CANCELLED';
        const isRto = normalizedStatus === 'RTO' || normalizedStatus.startsWith('RTO_');
        const isUndelivered = normalizedStatus === 'UNDELIVERED';

        let voShippingStatus: any = 'IN_TRANSIT';
        if (isDelivered) voShippingStatus = 'DELIVERED';
        else if (isCancelled) voShippingStatus = 'CANCELLED';
        else if (isRto) voShippingStatus = 'RTO_INITIATED';
        else if (isUndelivered) voShippingStatus = 'UNDELIVERED';

        await tx.vendorOrder
          .update({
            where: { id: shipment.vendorOrderId },
            data: {
              shippingStatus: voShippingStatus,
              ...(isDelivered ? { status: 'DELIVERED' } : {}),
              ...(isCancelled ? { status: 'CANCELLED' } : {}),
            },
          })
          .catch(() => {});
      }

      const allShipments = shipment.masterOrder.shipments.map((s) =>
        s.id === shipment.id ? { ...s, status: normalizedStatus } : s,
      );
      const aggregatedOrderStatus =
        StatusAggregatorService.calculateMasterOrderStatus(allShipments);

      await tx.order.update({
        where: { id: shipment.masterOrderId },
        data: {
          orderStatus: aggregatedOrderStatus,
          ...(aggregatedOrderStatus === 'DELIVERED' ? { shippingStatus: 'DELIVERED' } : {}),
          ...(isCod && (aggregatedOrderStatus === 'DELIVERED' || normalizedStatus === 'DELIVERED')
            ? { paymentStatus: 'PAID' }
            : {}),
        },
      });
    });

    TrackingService.clearCache();

    OrderEmailNotificationService.notifyOrderStatusChanged(
      shipment.masterOrderId,
      normalizedStatus,
      {
        trackingNumber: awb || shipment.awbCode || undefined,
        courierName: courierName || undefined,
      },
    ).catch(() => {});

    if (normalizedStatus === 'DELIVERED') {
      LoyaltyService.processOrderDelivered(shipment.masterOrderId).catch(() => {});
      Founding50Service.processMasterOrderDelivered(shipment.masterOrderId).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      message: 'BharatShip tracking webhook processed successfully.',
      data: {
        shipmentNumber: shipment.shipmentNumber,
        status: normalizedStatus,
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
