import crypto from 'crypto';
import { OrderStatus, Prisma, ShippingStatus } from '@prisma/client';

import { Founding50Service } from '@/backend/services/founding-50.service';
import { LoyaltyService } from '@/backend/services/loyalty.service';
import { OrderEmailNotificationService } from '@/backend/services/order-email.service';
import { SettlementService } from '@/backend/services/settlement.service';
import { prisma } from '@/lib/prisma';

import {
  BharatShipTrackingService,
  normalizeBharatShipStatus,
} from './bharatship-tracking.service';
import { ReverseShipmentService } from './reverse-shipment.service';
import { RtoService } from './rto.service';
import { StatusAggregatorService } from './status-aggregator.service';
import type { NormalizedTrackingStatus, ShiprocketTrackingCheckpoint } from './types';

export type TrackingSyncSource = 'WEBHOOK' | 'CRON' | 'LIVE_TRACK' | 'DISPATCH' | 'ADMIN_MANUAL';

export interface SyncShipmentUpdateInput {
  shipmentId: string;
  normalizedStatus: NormalizedTrackingStatus;
  rtoStatus?: 'RTO_INITIATED' | 'RTO_IN_TRANSIT' | 'RTO_DELIVERED' | null;
  awbCode?: string | null;
  courierName?: string | null;
  eventTime?: Date;
  activity?: string | null;
  location?: string | null;
  rawData?: unknown;
  checkpoints?: ShiprocketTrackingCheckpoint[];
  source: TrackingSyncSource;
}

export interface SyncShipmentUpdateResult {
  success: boolean;
  changed: boolean;
  skipped?: boolean;
  reason?: string;
  shipmentNumber?: string;
  previousStatus?: string;
  currentStatus?: string;
  vendorOrderStatus?: OrderStatus;
  masterOrderStatus?: OrderStatus;
}

const STATUS_PROGRESSION_RANK: Record<string, number> = {
  PENDING: 0,
  CREATED: 1,
  CONFIRMED: 1,
  PACKED: 2,
  READY_TO_SHIP: 2,
  PICKUP_SCHEDULED: 3,
  PICKED_UP: 4,
  IN_TRANSIT: 4,
  SHIPPED: 4,
  UNDELIVERED: 5,
  OUT_FOR_DELIVERY: 6,
  DELIVERED: 10,
  RTO: 8,
  RTO_INITIATED: 8,
  RTO_IN_TRANSIT: 9,
  RTO_DELIVERED: 10,
  CANCELLED: 10,
  FAILED: 10,
};

let lastThrottledSyncAt = 0;

/**
 * Extracts normalized fields from heterogeneous BharatShip callback payloads.
 */
export function extractBharatShipWebhookPayload(body: any): {
  awb: string | null;
  clientOrderId: string | null;
  rawCode: number | string | undefined;
  rawTitle: string;
  courierName: string | null;
  scans: any[];
  eventTime: Date;
  activity: string;
  location: string | null;
} {
  const root =
    body?.data && typeof body.data === 'object'
      ? body.data
      : body?.tracking && typeof body.tracking === 'object'
        ? body.tracking
        : body || {};

  const awbRaw =
    root?.awb ||
    root?.awb_no ||
    root?.awb_number ||
    root?.waybill ||
    root?.waybill_no ||
    body?.awb ||
    body?.awb_no ||
    body?.awb_number ||
    body?.waybill ||
    null;

  const clientOrderRaw =
    root?.client_order_id ||
    root?.order_id ||
    root?.bharatship_order_id ||
    root?.reference_id ||
    body?.client_order_id ||
    body?.order_id ||
    body?.bharatship_order_id ||
    null;

  const rawCode =
    root?.status_code ??
    root?.status_id ??
    root?.current_status_code ??
    root?.state_code ??
    body?.status_code ??
    body?.status_id;

  const rawTitle = String(
    root?.current_status ||
      root?.status_title ||
      root?.status_label ||
      root?.tracking_status ||
      (typeof root?.status === 'string' ? root.status : '') ||
      (typeof body?.status === 'string' ? body.status : '') ||
      body?.event ||
      '',
  ).trim();

  const scans: any[] = Array.isArray(root?.scans)
    ? root.scans
    : Array.isArray(root?.activities)
      ? root.activities
      : Array.isArray(root?.tracking_data)
        ? root.tracking_data
        : Array.isArray(root?.history)
          ? root.history
          : [];

  const latestScan = scans.length > 0 ? scans[scans.length - 1] : null;
  const parsedTime =
    latestScan?.date || latestScan?.timestamp || root?.timestamp || body?.timestamp;
  const eventTime = parsedTime ? new Date(parsedTime) : new Date();
  const safeEventTime = Number.isNaN(eventTime.getTime()) ? new Date() : eventTime;

  const activity = String(
    latestScan?.activity ||
      latestScan?.remark ||
      latestScan?.instructions ||
      root?.remark ||
      rawTitle ||
      'Tracking update received',
  ).trim();

  const location = latestScan?.location || latestScan?.city || root?.location || null;
  const courierName = root?.courier_name || root?.courier || body?.courier_name || null;

  return {
    awb: awbRaw ? String(awbRaw).trim() : null,
    clientOrderId: clientOrderRaw ? String(clientOrderRaw).trim() : null,
    rawCode,
    rawTitle,
    courierName: courierName ? String(courierName).trim() : null,
    scans,
    eventTime: safeEventTime,
    activity,
    location: location ? String(location).trim() : null,
  };
}

/**
 * Maps a normalized shipment tracking status to VendorOrder.status (OrderStatus enum).
 */
export function mapShippingStatusToVendorOrderStatus(
  normalizedStatus: NormalizedTrackingStatus | string,
  currentVendorStatus?: OrderStatus | string | null,
): OrderStatus {
  const s = String(normalizedStatus || '').toUpperCase();
  const cur = String(currentVendorStatus || 'PENDING').toUpperCase();

  switch (s) {
    case 'DELIVERED':
      return OrderStatus.DELIVERED;
    case 'CANCELLED':
      return OrderStatus.CANCELLED;
    case 'RTO':
    case 'RTO_INITIATED':
    case 'RTO_IN_TRANSIT':
    case 'RTO_DELIVERED':
      return OrderStatus.RTO;
    case 'IN_TRANSIT':
    case 'OUT_FOR_DELIVERY':
    case 'PICKED_UP':
    case 'DISPATCHED':
    case 'SHIPPED':
    case 'UNDELIVERED':
      return OrderStatus.SHIPPED;
    case 'PACKED':
    case 'READY_TO_SHIP':
    case 'PICKUP_SCHEDULED':
    case 'PROCESSING':
      if (['DELIVERED', 'CANCELLED', 'RTO', 'SHIPPED'].includes(cur)) {
        return cur as OrderStatus;
      }
      return OrderStatus.PROCESSING;
    case 'CONFIRMED':
    case 'CREATED':
      if (['DELIVERED', 'CANCELLED', 'RTO', 'SHIPPED', 'PROCESSING'].includes(cur)) {
        return cur as OrderStatus;
      }
      return OrderStatus.CONFIRMED;
    case 'PENDING':
    default:
      if (['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RTO'].includes(cur)) {
        return cur as OrderStatus;
      }
      return OrderStatus.PENDING;
  }
}

/**
 * Maps a normalized tracking status string to Prisma's ShippingStatus enum.
 */
export function mapNormalizedToPrismaShippingStatus(
  normalizedStatus: NormalizedTrackingStatus | string,
): ShippingStatus {
  const s = String(normalizedStatus || '').toUpperCase();
  switch (s) {
    case 'PACKED':
    case 'READY_TO_SHIP':
      return ShippingStatus.PACKED;
    case 'PICKUP_SCHEDULED':
      return ShippingStatus.PICKUP_SCHEDULED;
    case 'IN_TRANSIT':
    case 'PICKED_UP':
    case 'DISPATCHED':
    case 'SHIPPED':
      return ShippingStatus.IN_TRANSIT;
    case 'OUT_FOR_DELIVERY':
      return ShippingStatus.OUT_FOR_DELIVERY;
    case 'DELIVERED':
      return ShippingStatus.DELIVERED;
    case 'UNDELIVERED':
      return ShippingStatus.UNDELIVERED;
    case 'RTO':
      return ShippingStatus.RTO;
    case 'RTO_INITIATED':
      return ShippingStatus.RTO_INITIATED;
    case 'RTO_IN_TRANSIT':
      return ShippingStatus.RTO_IN_TRANSIT;
    case 'RTO_DELIVERED':
      return ShippingStatus.RTO_DELIVERED;
    case 'CANCELLED':
      return ShippingStatus.CANCELLED;
    case 'FAILED':
      return ShippingStatus.FAILED;
    default:
      return ShippingStatus.PENDING;
  }
}

/**
 * Guards against backwards regressions and illegal state transitions.
 */
export function canTransitionShipmentStatus(
  currentStatus: string,
  targetStatus: NormalizedTrackingStatus | string,
): { allowed: boolean; reason?: string } {
  const rtoCheck = RtoService.validateTransition(currentStatus, targetStatus);
  if (!rtoCheck.allowed) {
    return rtoCheck;
  }

  const cur = String(currentStatus || 'PENDING').toUpperCase();
  const tgt = String(targetStatus || 'PENDING').toUpperCase();

  if (cur === tgt) {
    return { allowed: true };
  }

  if (['DELIVERED', 'RTO_DELIVERED', 'CANCELLED'].includes(cur)) {
    return {
      allowed: false,
      reason: `Terminal status ${cur} cannot transition to ${tgt}.`,
    };
  }

  // Allow forward progress, NDR <-> OFD/IN_TRANSIT retries, or RTO initiation
  const curRank = STATUS_PROGRESSION_RANK[cur] ?? 0;
  const tgtRank = STATUS_PROGRESSION_RANK[tgt] ?? 0;

  if (tgtRank < curRank && !(cur === 'UNDELIVERED' && tgt === 'OUT_FOR_DELIVERY')) {
    return {
      allowed: false,
      reason: `Backward regression ${cur} -> ${tgt} blocked.`,
    };
  }

  return { allowed: true };
}

function buildEventId(
  shipmentId: string,
  status: string,
  eventTime: Date,
  activity: string,
): string {
  return crypto
    .createHash('md5')
    .update(`BS_${shipmentId}_${status}_${eventTime.toISOString()}_${activity}`)
    .digest('hex');
}

function buildStatusLabel(status: string): string {
  switch (status.toUpperCase()) {
    case 'CONFIRMED':
      return 'Order Confirmed';
    case 'PACKED':
    case 'PROCESSING':
      return 'Packed & Manifested';
    case 'PICKUP_SCHEDULED':
      return 'Pickup Scheduled';
    case 'IN_TRANSIT':
    case 'SHIPPED':
      return 'Shipped & In Transit';
    case 'OUT_FOR_DELIVERY':
      return 'Out for Delivery';
    case 'DELIVERED':
      return 'Delivered';
    case 'UNDELIVERED':
      return 'Delivery Attempt Failed (NDR)';
    case 'RTO':
    case 'RTO_INITIATED':
      return 'RTO Initiated (Returning to Store)';
    case 'RTO_IN_TRANSIT':
      return 'RTO In Transit to Store';
    case 'RTO_DELIVERED':
      return 'RTO Returned to Store';
    case 'CANCELLED':
      return 'Cancelled';
    default:
      return status;
  }
}

export class ShippingStatusSyncService {
  /**
   * Authoritative 3-table sync (Shipment + VendorOrder + Master Order + Checkpoints + Multi-Party Alerts).
   * Used identically by BharatShip webhook, cron polling, and live tracking checks.
   */
  static async syncShipmentUpdate(
    input: SyncShipmentUpdateInput,
  ): Promise<SyncShipmentUpdateResult> {
    const shipment = await prisma.shipment.findUnique({
      where: { id: input.shipmentId },
      include: {
        vendorOrder: true,
        shop: {
          select: {
            id: true,
            name: true,
            ownerId: true,
            email: true,
            phone: true,
            owner: { select: { id: true, name: true, email: true, mobile: true } },
          },
        },
        masterOrder: {
          include: {
            shipments: true,
            user: { select: { id: true, name: true, email: true, mobile: true } },
          },
        },
      },
    });

    if (!shipment) {
      return { success: false, changed: false, reason: 'Shipment not found.' };
    }

    const previousStatus = shipment.status;
    const transitionCheck = canTransitionShipmentStatus(previousStatus, input.normalizedStatus);
    if (!transitionCheck.allowed) {
      return {
        success: true,
        changed: false,
        skipped: true,
        reason: transitionCheck.reason,
        shipmentNumber: shipment.shipmentNumber,
        previousStatus,
        currentStatus: previousStatus,
      };
    }

    // Fallback lookup if shipment.vendorOrderId was null on legacy/backfilled orders
    const targetVendorOrder =
      shipment.vendorOrder ||
      (await prisma.vendorOrder.findFirst({
        where: {
          masterOrderId: shipment.masterOrderId,
          shopId: shipment.shopId,
        },
      }));

    const eventTime = input.eventTime || new Date();
    const activity = (input.activity || buildStatusLabel(input.normalizedStatus)).trim();
    const eventHash = buildEventId(shipment.id, input.normalizedStatus, eventTime, activity);
    const rtoSubStatus = input.rtoStatus ?? null;

    // 1. Handle RTO_DELIVERED via RtoService (financial, settlement, inventory & refund lifecycle)
    if (rtoSubStatus === 'RTO_DELIVERED' || input.normalizedStatus === 'RTO_DELIVERED') {
      const existingEvent = await prisma.shipmentTrackingEvent.findUnique({
        where: { eventId: eventHash },
      });

      if (!existingEvent) {
        await prisma.shipmentTrackingEvent
          .create({
            data: {
              shipmentId: shipment.id,
              eventId: eventHash,
              status: 'RTO_DELIVERED',
              activity,
              location: input.location || null,
              eventTimestamp: eventTime,
              rawData: (input.rawData as Prisma.InputJsonValue) ?? undefined,
            },
          })
          .catch(() => {});
      }

      if (shipment.status !== 'RTO_DELIVERED') {
        await RtoService.processRtoDelivered({
          shipmentId: shipment.id,
          rtoReason: activity,
        });
      }

      await this.clearTrackingCacheSafe();
      await this.dispatchMultiPartyAlerts({
        shipment,
        vendorOrder: targetVendorOrder,
        previousStatus,
        normalizedStatus: 'RTO_DELIVERED',
        masterOrderStatus: OrderStatus.RTO,
        awbCode: input.awbCode || shipment.awbCode,
        courierName: input.courierName || shipment.courierName,
        activity,
      });

      return {
        success: true,
        changed: previousStatus !== 'RTO_DELIVERED',
        shipmentNumber: shipment.shipmentNumber,
        previousStatus,
        currentStatus: 'RTO_DELIVERED',
        vendorOrderStatus: OrderStatus.RTO,
        masterOrderStatus: OrderStatus.RTO,
      };
    }

    // 2. Determine target statuses across Shipment, VendorOrder & Master Order
    const prismaShippingStatus = mapNormalizedToPrismaShippingStatus(input.normalizedStatus);
    const nextVendorOrderStatus = mapShippingStatusToVendorOrderStatus(
      input.normalizedStatus,
      targetVendorOrder?.status,
    );

    const allShipmentsForMaster = shipment.masterOrder.shipments.map((s) =>
      s.id === shipment.id ? { ...s, status: input.normalizedStatus } : s,
    );
    const aggregatedMasterStatus =
      StatusAggregatorService.calculateMasterOrderStatus(allShipmentsForMaster);

    const statusChanged = previousStatus !== input.normalizedStatus;
    const voChanged = Boolean(
      targetVendorOrder &&
      (targetVendorOrder.status !== nextVendorOrderStatus ||
        targetVendorOrder.shippingStatus !== prismaShippingStatus),
    );
    const masterChanged = shipment.masterOrder.orderStatus !== aggregatedMasterStatus;
    const newAwb = input.awbCode && input.awbCode !== 'N/A' ? String(input.awbCode).trim() : null;
    const newCourier = input.courierName ? String(input.courierName).trim() : null;
    const metadataChanged = Boolean(
      (newAwb && newAwb !== shipment.awbCode) ||
      (newCourier && newCourier !== shipment.courierName),
    );

    // 3. Persist checkpoints + 3-table atomic update
    await prisma.$transaction(async (tx) => {
      const checkpointRows: Array<{
        shipmentId: string;
        eventId: string;
        status: string;
        activity: string;
        location: string | null;
        eventTimestamp: Date;
        rawData?: Prisma.InputJsonValue;
      }> = [];

      if (Array.isArray(input.checkpoints) && input.checkpoints.length > 0) {
        for (const cp of input.checkpoints.slice(0, 30)) {
          const cpTime = cp.date ? new Date(cp.date) : eventTime;
          const validCpTime = Number.isNaN(cpTime.getTime()) ? eventTime : cpTime;
          const cpActivity = String(cp.activity || cp.sr_status_label || cp.status || 'Scan');
          const cpStatus = String(cp.status || input.normalizedStatus);
          checkpointRows.push({
            shipmentId: shipment.id,
            eventId: buildEventId(shipment.id, cpStatus, validCpTime, cpActivity),
            status: cpStatus,
            activity: cpActivity,
            location: cp.location ? String(cp.location) : null,
            eventTimestamp: validCpTime,
          });
        }
      }

      checkpointRows.push({
        shipmentId: shipment.id,
        eventId: eventHash,
        status: input.normalizedStatus,
        activity,
        location: input.location || null,
        eventTimestamp: eventTime,
        ...(input.rawData ? { rawData: input.rawData as Prisma.InputJsonValue } : {}),
      });

      await tx.shipmentTrackingEvent
        .createMany({
          data: checkpointRows,
          skipDuplicates: true,
        })
        .catch(() => {});

      const isCod =
        shipment.paymentMethod === 'COD' || shipment.masterOrder.paymentMethod === 'COD';

      const shipmentUpdate: Prisma.ShipmentUpdateInput = {
        status: input.normalizedStatus,
        trackingStatus: input.normalizedStatus,
      };

      if (newAwb && !shipment.awbCode) {
        shipmentUpdate.awbCode = newAwb;
      }
      if (newCourier && (!shipment.courierName || shipment.courierName === 'Standard Courier')) {
        shipmentUpdate.courierName = newCourier;
      }
      if (
        (input.normalizedStatus === 'IN_TRANSIT' ||
          input.normalizedStatus === 'OUT_FOR_DELIVERY') &&
        !shipment.shippedAt
      ) {
        shipmentUpdate.shippedAt = eventTime;
      }
      if (input.normalizedStatus === 'DELIVERED') {
        if (!shipment.deliveredAt) shipmentUpdate.deliveredAt = eventTime;
        if (isCod) shipmentUpdate.codRemittanceStatus = 'REMITTANCE_PENDING';
      }
      if (input.normalizedStatus === 'CANCELLED' && !shipment.cancelledAt) {
        shipmentUpdate.cancelledAt = eventTime;
      }
      if (rtoSubStatus === 'RTO_INITIATED' || input.normalizedStatus === 'RTO') {
        shipmentUpdate.rtoStatus = 'RTO_INITIATED';
        if (!shipment.rtoInitiatedAt) shipmentUpdate.rtoInitiatedAt = eventTime;
      }
      if (rtoSubStatus === 'RTO_IN_TRANSIT') {
        shipmentUpdate.rtoStatus = 'RTO_IN_TRANSIT';
        if (!shipment.rtoInTransitAt) shipmentUpdate.rtoInTransitAt = eventTime;
      }

      if (statusChanged || metadataChanged) {
        await tx.shipment.update({
          where: { id: shipment.id },
          data: shipmentUpdate,
        });
      }

      if (targetVendorOrder && (voChanged || statusChanged || metadataChanged)) {
        await tx.vendorOrder
          .update({
            where: { id: targetVendorOrder.id },
            data: {
              ...(shipment.vendorOrderId ? {} : { shipments: { connect: { id: shipment.id } } }),
              shippingStatus: prismaShippingStatus,
              status: nextVendorOrderStatus,
              ...(newAwb ? { awbCode: newAwb } : {}),
              ...(newCourier ? { courierName: newCourier } : {}),
            },
          })
          .catch(() => {});
      }

      const masterUpdate: Prisma.OrderUpdateInput = {
        orderStatus: aggregatedMasterStatus,
        shippingStatus: prismaShippingStatus,
      };
      if (newAwb && !shipment.masterOrder.awbCode) {
        masterUpdate.awbCode = newAwb;
        masterUpdate.trackingNumber = newAwb;
      }
      if (newCourier && !shipment.masterOrder.courierName) {
        masterUpdate.courierName = newCourier;
      }
      if (
        isCod &&
        (aggregatedMasterStatus === OrderStatus.DELIVERED || input.normalizedStatus === 'DELIVERED')
      ) {
        masterUpdate.paymentStatus = 'PAID';
      }

      await tx.order.update({
        where: { id: shipment.masterOrderId },
        data: masterUpdate,
      });

      // Set deliveredAt on order items when shipment is delivered (enables return eligibility windows)
      if (input.normalizedStatus === 'DELIVERED') {
        await tx.orderItem
          .updateMany({
            where: {
              orderId: shipment.masterOrderId,
              shopId: shipment.shopId,
              deliveredAt: null,
            },
            data: { deliveredAt: eventTime },
          })
          .catch(() => {});
      }
    });

    if (statusChanged || voChanged || masterChanged || metadataChanged) {
      await this.clearTrackingCacheSafe();
    }

    if (statusChanged) {
      await this.dispatchMultiPartyAlerts({
        shipment,
        vendorOrder: targetVendorOrder,
        previousStatus,
        normalizedStatus: input.normalizedStatus,
        masterOrderStatus: aggregatedMasterStatus,
        awbCode: newAwb || shipment.awbCode,
        courierName: newCourier || shipment.courierName,
        activity,
      });

      if (
        aggregatedMasterStatus === OrderStatus.DELIVERED ||
        input.normalizedStatus === 'DELIVERED'
      ) {
        LoyaltyService.processOrderDelivered(shipment.masterOrderId).catch(() => {});
        Founding50Service.processMasterOrderDelivered(shipment.masterOrderId).catch(() => {});
      }

      if (input.normalizedStatus === 'DELIVERED') {
        SettlementService.onShipmentDelivered(shipment.id, eventTime).catch((err) => {
          console.warn('[SYNC_SHIPMENT_SETTLEMENT_WARN]', err?.message || err);
        });
      }
    } else if (input.normalizedStatus === 'DELIVERED' && !shipment.deliveredAt) {
      SettlementService.onShipmentDelivered(shipment.id, eventTime).catch((err) => {
        console.warn('[SYNC_SHIPMENT_SETTLEMENT_WARN]', err?.message || err);
      });
    }

    return {
      success: true,
      changed: statusChanged || voChanged || masterChanged || metadataChanged,
      shipmentNumber: shipment.shipmentNumber,
      previousStatus,
      currentStatus: input.normalizedStatus,
      vendorOrderStatus: nextVendorOrderStatus,
      masterOrderStatus: aggregatedMasterStatus,
    };
  }

  /**
   * Called immediately after a shipment is created/synced on BharatShip so
   * Order & VendorOrder automatically advance from PENDING -> CONFIRMED/PROCESSING
   * without manual admin intervention.
   */
  static async syncDispatchToVendorAndMasterOrder(shipmentId: string): Promise<void> {
    try {
      const shipment = await prisma.shipment.findUnique({
        where: { id: shipmentId },
        include: {
          vendorOrder: true,
          shop: { select: { id: true, name: true, ownerId: true } },
          masterOrder: {
            include: {
              shipments: true,
              user: { select: { id: true, name: true, email: true } },
            },
          },
        },
      });
      if (!shipment) return;

      const vo =
        shipment.vendorOrder ||
        (await prisma.vendorOrder.findFirst({
          where: { masterOrderId: shipment.masterOrderId, shopId: shipment.shopId },
        }));

      const nextVoStatus = mapShippingStatusToVendorOrderStatus(
        shipment.status || 'READY_TO_SHIP',
        vo?.status,
      );
      const nextShippingStatus = mapNormalizedToPrismaShippingStatus(
        shipment.status === 'READY_TO_SHIP' ? 'PACKED' : shipment.status,
      );

      if (vo) {
        await prisma.vendorOrder
          .update({
            where: { id: vo.id },
            data: {
              status: nextVoStatus,
              shippingStatus: nextShippingStatus,
              ...(shipment.awbCode ? { awbCode: shipment.awbCode } : {}),
              ...(shipment.courierName ? { courierName: shipment.courierName } : {}),
            },
          })
          .catch(() => {});
      }

      const masterStatus = StatusAggregatorService.calculateMasterOrderStatus(
        shipment.masterOrder.shipments,
      );
      const resolvedMasterStatus =
        masterStatus === OrderStatus.PENDING ? OrderStatus.CONFIRMED : masterStatus;

      const prevMasterStatus = shipment.masterOrder.orderStatus;
      await prisma.order
        .update({
          where: { id: shipment.masterOrderId },
          data: {
            orderStatus: resolvedMasterStatus,
            shippingStatus: nextShippingStatus,
            ...(shipment.awbCode && !shipment.masterOrder.awbCode
              ? { awbCode: shipment.awbCode, trackingNumber: shipment.awbCode }
              : {}),
            ...(shipment.courierName && !shipment.masterOrder.courierName
              ? { courierName: shipment.courierName }
              : {}),
          },
        })
        .catch(() => {});

      if (prevMasterStatus !== resolvedMasterStatus) {
        OrderEmailNotificationService.notifyOrderStatusChanged(
          shipment.masterOrderId,
          resolvedMasterStatus,
          {
            trackingNumber: shipment.awbCode || undefined,
            courierName: shipment.courierName || undefined,
          },
        ).catch(() => {});
      }
    } catch (err: any) {
      console.warn('[SYNC_DISPATCH_ORDER_WARN]', err?.message || err);
    }
  }

  /**
   * Syncs a single Shipment or Master Order ID / Order Number live from BharatShip API.
   */
  static async syncSingleFromBharatShip(idOrNumber: string): Promise<{
    success: boolean;
    message: string;
    results: SyncShipmentUpdateResult[];
  }> {
    const shipments = await prisma.shipment.findMany({
      where: {
        OR: [
          { id: idOrNumber },
          { shipmentNumber: idOrNumber },
          { awbCode: idOrNumber },
          { bharatshipOrderId: idOrNumber },
          { masterOrderId: idOrNumber },
          { vendorOrderId: idOrNumber },
          { masterOrder: { orderNumber: idOrNumber } },
        ],
      },
      take: 10,
    });

    if (shipments.length === 0) {
      return { success: false, message: 'No matching shipment found.', results: [] };
    }

    const results: SyncShipmentUpdateResult[] = [];
    for (const shp of shipments) {
      if (!shp.awbCode) {
        results.push({
          success: false,
          changed: false,
          skipped: true,
          reason: 'AWB not yet assigned by BharatShip.',
          shipmentNumber: shp.shipmentNumber,
          currentStatus: shp.status,
        });
        continue;
      }

      const track = await BharatShipTrackingService.trackByAwb(shp.awbCode);
      if (!track.success) {
        results.push({
          success: false,
          changed: false,
          reason: track.message,
          shipmentNumber: shp.shipmentNumber,
          currentStatus: shp.status,
        });
        continue;
      }

      const latestCp = track.checkpoints[0];
      const cpTime = latestCp?.date ? new Date(latestCp.date) : new Date();
      const res = await this.syncShipmentUpdate({
        shipmentId: shp.id,
        normalizedStatus: track.normalizedStatus,
        rtoStatus: track.rtoStatus,
        awbCode: track.awb,
        courierName: track.courierName,
        eventTime: Number.isNaN(cpTime.getTime()) ? new Date() : cpTime,
        activity: latestCp?.activity || track.statusTitle,
        location: latestCp?.location || null,
        checkpoints: track.checkpoints,
        rawData: track.raw,
        source: 'LIVE_TRACK',
      });
      results.push(res);
    }

    const updatedCount = results.filter((r) => r.changed).length;
    return {
      success: results.some((r) => r.success),
      message:
        updatedCount > 0
          ? `Synced ${updatedCount} shipment(s) with latest BharatShip status.`
          : results[0]?.reason || 'All synced shipments are already up to date.',
      results,
    };
  }

  /**
   * Batch polls active non-terminal BharatShip shipments and propagates updates to
   * Shipment, VendorOrder, Order, and notifications.
   */
  static async syncActiveBharatShipShipments(options?: {
    limit?: number;
    minAgeMinutes?: number;
  }): Promise<{
    checkedCount: number;
    updatedCount: number;
    errorsCount: number;
    details: SyncShipmentUpdateResult[];
  }> {
    const limit = Math.min(Math.max(options?.limit ?? 30, 1), 100);
    const minAgeCutoff = options?.minAgeMinutes
      ? new Date(Date.now() - options.minAgeMinutes * 60 * 1000)
      : null;

    const activeShipments = await prisma.shipment.findMany({
      where: {
        awbCode: { not: null },
        status: {
          notIn: ['DELIVERED', 'CANCELLED', 'RTO_DELIVERED'],
        },
        OR: [{ logisticsProvider: 'BHARATSHIP' }, { bharatshipOrderId: { not: null } }],
        ...(minAgeCutoff ? { updatedAt: { lte: minAgeCutoff } } : {}),
      },
      orderBy: { updatedAt: 'asc' },
      take: limit,
    });

    const details: SyncShipmentUpdateResult[] = [];
    let updatedCount = 0;
    let errorsCount = 0;

    // Bounded concurrency (3 parallel tracking requests) to respect BharatShip API limits
    const batchSize = 3;
    for (let i = 0; i < activeShipments.length; i += batchSize) {
      const batch = activeShipments.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async (shp) => {
          try {
            const track = await BharatShipTrackingService.trackByAwb(shp.awbCode!);
            if (!track.success) {
              errorsCount++;
              return {
                success: false,
                changed: false,
                reason: track.message,
                shipmentNumber: shp.shipmentNumber,
                currentStatus: shp.status,
              } satisfies SyncShipmentUpdateResult;
            }

            const latestCp = track.checkpoints[0];
            const cpTime = latestCp?.date ? new Date(latestCp.date) : new Date();
            const syncRes = await this.syncShipmentUpdate({
              shipmentId: shp.id,
              normalizedStatus: track.normalizedStatus,
              rtoStatus: track.rtoStatus,
              awbCode: track.awb,
              courierName: track.courierName,
              eventTime: Number.isNaN(cpTime.getTime()) ? new Date() : cpTime,
              activity: latestCp?.activity || track.statusTitle,
              location: latestCp?.location || null,
              checkpoints: track.checkpoints,
              rawData: track.raw,
              source: 'CRON',
            });
            if (syncRes.changed) updatedCount++;
            return syncRes;
          } catch (err: any) {
            errorsCount++;
            return {
              success: false,
              changed: false,
              reason: err?.message || 'BharatShip tracking poll failed.',
              shipmentNumber: shp.shipmentNumber,
              currentStatus: shp.status,
            } satisfies SyncShipmentUpdateResult;
          }
        }),
      );
      details.push(...batchResults);
    }

    // Also poll active BharatShip reverse pickup ReturnRequests
    const activeReturns = await prisma.returnRequest
      .findMany({
        where: {
          reverseAwbCode: { not: null },
          status: { in: ['PICKUP_INITIATED', 'IN_TRANSIT'] },
        },
        select: {
          id: true,
          requestNumber: true,
          reverseAwbCode: true,
          status: true,
        },
        take: Math.min(limit, 20),
      })
      .catch(() => []);

    for (const ret of activeReturns) {
      if (!ret.reverseAwbCode) continue;
      try {
        const track = await BharatShipTrackingService.trackByAwb(ret.reverseAwbCode);
        if (!track.success) continue;
        const targetReturnStatus = ReverseShipmentService.mapBharatShipStatusToReturnStatus(
          track.normalizedStatus,
        );
        if (!targetReturnStatus) continue;
        const revRes = await ReverseShipmentService.updateReverseTrackingStatus({
          returnRequestId: ret.id,
          reverseAwb: ret.reverseAwbCode,
          status: targetReturnStatus,
          location: track.checkpoints[0]?.location || undefined,
        });
        if (revRes.changed) updatedCount++;
      } catch (revErr: any) {
        console.warn('[BHARATSHIP_REVERSE_SYNC_WARN]', revErr?.message || revErr);
      }
    }

    return {
      checkedCount: activeShipments.length + activeReturns.length,
      updatedCount,
      errorsCount,
      details,
    };
  }

  /**
   * Throttled automatic stale-sync (at most once every 30 minutes per instance).
   * Ensures updates stay fresh even on serverless Hobby plans while avoiding excessive polling CPU.
   */
  static async syncIfStale(maxIntervalMs = 30 * 60 * 1000): Promise<void> {
    const now = Date.now();
    if (now - lastThrottledSyncAt < maxIntervalMs) return;
    lastThrottledSyncAt = now;

    await this.syncActiveBharatShipShipments({ limit: 15, minAgeMinutes: 5 }).catch((err) => {
      console.warn('[BHARATSHIP_THROTTLED_SYNC_WARN]', err?.message || err);
    });
  }

  private static async clearTrackingCacheSafe(): Promise<void> {
    try {
      const { TrackingService } = await import('./tracking.service');
      TrackingService.clearCache();
    } catch {}
  }

  /**
   * Dispatches real-time updates to Customer (Email + In-App), Seller (Email + In-App),
   * and Admin (In-App) when shipment tracking changes.
   */
  private static async dispatchMultiPartyAlerts(params: {
    shipment: any;
    vendorOrder: any;
    previousStatus: string;
    normalizedStatus: string;
    masterOrderStatus: OrderStatus;
    awbCode?: string | null;
    courierName?: string | null;
    activity: string;
  }): Promise<void> {
    const {
      shipment,
      vendorOrder,
      normalizedStatus,
      masterOrderStatus,
      awbCode,
      courierName,
      activity,
    } = params;
    const orderNumber = shipment.masterOrder?.orderNumber || shipment.shipmentNumber;
    const statusLabel = buildStatusLabel(normalizedStatus);
    const awbDisplay = awbCode || 'Pending AWB';

    // 1. Customer Email Notification
    OrderEmailNotificationService.notifyOrderStatusChanged(
      shipment.masterOrderId,
      normalizedStatus,
      {
        trackingNumber: awbCode || undefined,
        courierName: courierName || undefined,
        reason: activity,
      },
    ).catch(() => {});

    // 2. Customer In-App Notification
    if (shipment.masterOrder?.userId) {
      await prisma.notification
        .create({
          data: {
            userId: shipment.masterOrder.userId,
            channel: 'IN_APP',
            type:
              normalizedStatus === 'DELIVERED'
                ? 'DELIVERED'
                : normalizedStatus === 'OUT_FOR_DELIVERY'
                  ? 'OUT_FOR_DELIVERY'
                  : normalizedStatus === 'IN_TRANSIT'
                    ? 'ORDER_SHIPPED'
                    : normalizedStatus === 'CANCELLED'
                      ? 'ORDER_CANCELLED'
                      : 'ORDER_UPDATE',
            title: `Order #${orderNumber}: ${statusLabel}`,
            message: `${activity}${awbCode ? ` (AWB: ${awbDisplay})` : ''}`,
            link: `/account/orders/${orderNumber}`,
            status: 'SENT',
            sentAt: new Date(),
          },
        })
        .catch(() => {});
    }

    // 3. Seller In-App Notification + Milestone Email
    const sellerUserId = shipment.shop?.ownerId || shipment.sellerId;
    const sellerEmail = (shipment.shop?.email || shipment.shop?.owner?.email || '').trim();
    const sellerName = shipment.shop?.name || shipment.shop?.owner?.name || 'Boutique Partner';

    if (sellerUserId) {
      await prisma.notification
        .create({
          data: {
            userId: sellerUserId,
            channel: 'IN_APP',
            type: 'ORDER_UPDATE',
            title: `${vendorOrder?.vendorOrderNumber || orderNumber}: ${statusLabel}`,
            message: `BharatShip update for #${orderNumber}: ${activity}${awbCode ? ` (AWB: ${awbDisplay})` : ''}`,
            link: '/seller/orders',
            status: 'SENT',
            sentAt: new Date(),
          },
        })
        .catch(() => {});
    }

    const sellerEmailMilestones = [
      'PICKUP_SCHEDULED',
      'IN_TRANSIT',
      'OUT_FOR_DELIVERY',
      'UNDELIVERED',
      'DELIVERED',
      'RTO_INITIATED',
      'RTO_IN_TRANSIT',
      'RTO_DELIVERED',
      'CANCELLED',
    ];
    if (sellerEmail && sellerEmailMilestones.includes(normalizedStatus.toUpperCase())) {
      OrderEmailNotificationService.sendTransactionalEmail({
        toEmail: sellerEmail,
        toName: sellerName,
        subject: `🚚 Shipment Update (#${orderNumber}): ${statusLabel}`,
        htmlContent: `
          <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden;">
            <div style="background: #183A73; color: #fff; padding: 18px 22px; border-bottom: 3px solid #F15A25;">
              <h3 style="margin: 0;">BharatShip Live Update — ${sellerName}</h3>
            </div>
            <div style="padding: 20px; font-size: 13px; color: #334155; line-height: 1.5;">
              <p><strong>Order #:</strong> ${orderNumber} (${vendorOrder?.vendorOrderNumber || shipment.shipmentNumber})</p>
              <p><strong>New Status:</strong> <span style="color: #F15A25; font-weight: bold;">${statusLabel}</span></p>
              <p><strong>Courier / AWB:</strong> ${courierName || 'BharatShip Partner'} • ${awbDisplay}</p>
              <p><strong>Latest Scan:</strong> ${activity}</p>
              <div style="margin-top: 18px;">
                <a href="${(process.env.NEXT_PUBLIC_SELLER_URL || 'https://jiivaakart.com/seller').replace(/\/+$/, '')}/orders" style="background: #183A73; color: #fff; text-decoration: none; padding: 10px 20px; border-radius: 999px; font-weight: bold; display: inline-block;">View in Seller Dashboard →</a>
              </div>
            </div>
          </div>
        `,
      }).catch(() => {});
    }

    // 4. Admin In-App Notification on Major Transitions
    const adminMilestones = [
      'IN_TRANSIT',
      'OUT_FOR_DELIVERY',
      'UNDELIVERED',
      'DELIVERED',
      'RTO',
      'RTO_INITIATED',
      'RTO_DELIVERED',
      'CANCELLED',
    ];
    if (adminMilestones.includes(normalizedStatus.toUpperCase())) {
      const admins = await prisma.user
        .findMany({
          where: { role: { in: ['OWNER', 'ADMIN', 'SUPER_ADMIN'] } },
          select: { id: true },
          take: 10,
        })
        .catch(() => []);

      if (admins.length > 0) {
        await prisma.notification
          .createMany({
            data: admins.map((adm) => ({
              userId: adm.id,
              channel: 'IN_APP',
              type: 'ORDER_UPDATE',
              title: `[BharatShip] #${orderNumber} → ${statusLabel}`,
              message: `${sellerName} (${shipment.shipmentNumber}) updated to ${masterOrderStatus}. Scan: ${activity}${awbCode ? ` | AWB: ${awbDisplay}` : ''}`,
              link: '/admin/orders',
              status: 'SENT',
              sentAt: new Date(),
            })),
          })
          .catch(() => {});
      }
    }
  }
}
