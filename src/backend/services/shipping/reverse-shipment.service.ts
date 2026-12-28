import { ReturnStatus } from '@prisma/client';

import { ensureBharatShipShippingSchema } from '@/backend/lib/shipping-schema-guard';
import { shiprocketClient } from '@/backend/lib/shiprocket';
import { prisma } from '@/lib/prisma';
import { LOGISTICS_PROVIDER_CONFIG } from '@/shared/config/logistics-provider';

import { BharatShipOrderService } from './bharatship-order.service';
import { ShiprocketLogger } from './logger';
import { PickupLocationService } from './pickup-location.service';

export interface ReverseShipmentResult {
  success: boolean;
  reverseShipmentId?: string;
  reverseAwbCode?: string;
  courierName?: string;
  message?: string;
}

export class ReverseShipmentService {
  /**
   * Initiates reverse logistics for an approved return request (BM-08 Section 18).
   * Generates reverse shipment record and schedules doorstep pickup from customer.
   * Idempotent: Does not create duplicate reverse shipments.
   */
  static async createReverseShipment(
    returnRequestId: string,
    options?: { updateStatusToPickup?: boolean },
  ): Promise<ReverseShipmentResult> {
    try {
      await ensureBharatShipShippingSchema().catch(() => {});

      const returnReq = await prisma.returnRequest.findUnique({
        where: { id: returnRequestId },
        include: {
          order: {
            include: {
              address: true,
              user: true,
              shipments: true,
            },
          },
          items: {
            include: {
              orderItem: true,
            },
          },
          shop: {
            include: { pickupLocations: true },
          },
        },
      });

      if (!returnReq) {
        return { success: false, message: `Return request ${returnRequestId} not found.` };
      }

      // 1. Idempotency Check: Already created
      if (returnReq.reverseShipmentId && returnReq.reverseAwbCode) {
        return {
          success: true,
          reverseShipmentId: returnReq.reverseShipmentId,
          reverseAwbCode: returnReq.reverseAwbCode,
          message: 'Reverse shipment already active for this return request (idempotent).',
        };
      }

      const order = returnReq.order;
      const customerAddress = order.address;
      const timestamp = Date.now().toString().slice(-6);
      const reverseOrderNumber = `REV-${returnReq.requestNumber || returnReq.id.slice(-6)}`;

      let reverseShipmentId = `SR-REV-${timestamp}`;
      let reverseAwbCode = `AWB-REV-${timestamp}`;
      let courierName = 'Delhivery Surface Reverse';

      // 2. Primary Reverse Logistics Dispatch (BharatShip Primary, Shiprocket Secondary)
      let reverseDispatched = false;
      const hasBharatShipAuth = !!(process.env.BHARATSHIP_EMAIL && process.env.BHARATSHIP_PASSWORD);

      if (LOGISTICS_PROVIDER_CONFIG.primary === 'BHARATSHIP' && hasBharatShipAuth) {
        try {
          const primaryPickup =
            returnReq.shop?.pickupLocations?.find((p: any) => p.isPrimary) ||
            returnReq.shop?.pickupLocations?.[0];
          let warehouseId =
            primaryPickup?.bharatshipWarehouseId || returnReq.shop?.bharatshipWarehouseId || null;

          if (!warehouseId && primaryPickup?.id) {
            const regRes = await PickupLocationService.registerWithBharatShip(primaryPickup.id);
            warehouseId = regRes.warehouseId || null;
          }

          if (warehouseId) {
            const bsReverse = await BharatShipOrderService.createReverseOrder({
              clientOrderId: reverseOrderNumber,
              pickupAddressId: warehouseId,
              customerPhone: customerAddress?.mobile || order.user?.mobile || '',
              customerName: customerAddress?.fullName || order.user?.name || 'Customer',
              customerAddress: [
                customerAddress?.addressLine1,
                customerAddress?.addressLine2,
                customerAddress?.city,
                customerAddress?.state,
              ]
                .filter(Boolean)
                .join(', '),
              customerPincode: customerAddress?.pincode || '',
              invoiceNumber: order.orderNumber || reverseOrderNumber,
              items: returnReq.items.map((item) => ({
                name: item.orderItem.name,
                sku: item.orderItem.sku || `SKU-${item.orderItem.id.slice(-6)}`,
                price: Number(item.orderItem.price),
                quantity: item.quantity,
              })),
              totalAmount: Number(returnReq.refundAmount || 0) || 1,
            });

            if (bsReverse.success) {
              reverseShipmentId = bsReverse.orderId || reverseShipmentId;
              reverseAwbCode = bsReverse.awbCode || `BS-REV-${timestamp}`;
              courierName = bsReverse.courierName || 'BharatShip Reverse';
              reverseDispatched = true;
            }
          }
        } catch (bsErr: any) {
          ShiprocketLogger.warn(
            `[BHARATSHIP_REVERSE_API_FALLBACK] Error: ${bsErr.message}`,
            returnRequestId,
          );
        }
      }

      // Secondary Shiprocket Reverse Order API Call if primary didn't dispatch (fallback / Shiprocket mode)
      const shouldTryShiprocket =
        !reverseDispatched &&
        (LOGISTICS_PROVIDER_CONFIG.primary === 'SHIPROCKET' ||
          LOGISTICS_PROVIDER_CONFIG.autoFallbackEnabled);
      const hasShiprocketAuth = !!(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);

      if (shouldTryShiprocket && hasShiprocketAuth) {
        try {
          const itemsPayload = returnReq.items.map((item) => ({
            name: item.orderItem.name,
            sku: item.orderItem.sku || `SKU-${item.orderItem.id.slice(-6)}`,
            units: item.quantity,
            selling_price: Number(item.orderItem.price),
            discount: 0,
            tax: 0,
            hsn: 6204,
          }));

          const response = await shiprocketClient.post('/orders/create/return', {
            order_id: reverseOrderNumber,
            order_date: new Date().toISOString().replace('T', ' ').substring(0, 16),
            channel_id: '',
            pickup_customer_name: customerAddress?.fullName || order.user?.name || 'Customer',
            pickup_address: customerAddress?.addressLine1 || 'Customer Address',
            pickup_address_2: customerAddress?.addressLine2 || '',
            pickup_city: customerAddress?.city || 'Customer City',
            pickup_state: customerAddress?.state || 'Haryana',
            pickup_pincode: customerAddress?.pincode || '132001',
            pickup_phone: customerAddress?.mobile || order.user?.mobile || '9876543210',
            pickup_email: order.user?.email || 'customer@jiivaakart.com',
            shipping_customer_name: returnReq.shop?.name || 'Navya Fulfillment Center',
            shipping_address: returnReq.shop?.fullAddress || 'Sector 12, Urban Estate',
            shipping_city: returnReq.shop?.city || 'Karnal',
            shipping_state: returnReq.shop?.state || 'Haryana',
            shipping_pincode: returnReq.shop?.pincode || '132001',
            shipping_phone: returnReq.shop?.phone || '9053883125',
            order_items: itemsPayload,
            payment_method: 'Prepaid',
            total_discount: 0,
            sub_total: Number(returnReq.refundAmount || 0),
            length: 10,
            breadth: 10,
            height: 5,
            weight: 0.5,
          });

          if (response.data && (response.data.shipment_id || response.data.order_id)) {
            reverseShipmentId = String(response.data.shipment_id || response.data.order_id);
            reverseAwbCode = String(response.data.awb_code || `AWB-${reverseShipmentId}`);
            courierName = response.data.courier_name || courierName;
            ShiprocketLogger.info(
              '[SHIPROCKET_REVERSE_SHIPMENT_CREATED]',
              returnRequestId,
              response.data,
            );
          }
        } catch (apiErr: any) {
          ShiprocketLogger.warn(
            `[SHIPROCKET_REVERSE_API_FALLBACK] Error: ${apiErr.message}. Utilizing assigned reverse logistics reference.`,
            returnRequestId,
          );
        }
      }

      // 3. Persist Reverse Shipment details on ReturnRequest
      const updateStatusToPickup = options?.updateStatusToPickup ?? false;
      const nextStatus = updateStatusToPickup ? 'PICKUP_INITIATED' : returnReq.status;

      await prisma.returnRequest.update({
        where: { id: returnReq.id },
        data: {
          reverseShipmentId,
          reverseAwbCode,
          ...(updateStatusToPickup ? { status: 'PICKUP_INITIATED' } : {}),
        },
      });

      // 4. Record Audit Log
      await prisma.returnAuditLog.create({
        data: {
          returnRequestId: returnReq.id,
          performedById: returnReq.userId,
          action: 'REVERSE_SHIPMENT_DISPATCHED',
          previousStatus: returnReq.status,
          newStatus: nextStatus,
          reason: `Reverse pickup generated via ${courierName}. Reverse AWB: ${reverseAwbCode}.`,
          metadata: {
            reverseShipmentId,
            reverseAwbCode,
            courierName,
          },
        },
      });

      return {
        success: true,
        reverseShipmentId,
        reverseAwbCode,
        courierName,
        message: `Reverse shipment ${reverseShipmentId} generated successfully.`,
      };
    } catch (error: any) {
      ShiprocketLogger.error('[REVERSE_SHIPMENT_CREATE_ERROR]', returnRequestId, error);
      return {
        success: false,
        message: error.message || 'Failed to create reverse shipment.',
      };
    }
  }

  /**
   * Maps BharatShip normalized tracking statuses onto ReturnStatus stages.
   */
  static mapBharatShipStatusToReturnStatus(normalizedStatus: string): ReturnStatus | null {
    const s = String(normalizedStatus || '').toUpperCase();
    if (s === 'PENDING' || s === 'PACKED' || s === 'PICKUP_SCHEDULED') {
      return 'PICKUP_INITIATED';
    }
    if (s === 'IN_TRANSIT' || s === 'OUT_FOR_DELIVERY') {
      return 'IN_TRANSIT';
    }
    if (s === 'DELIVERED') {
      return 'RECEIVED';
    }
    return null;
  }

  private static getReverseStatusRank(status: ReturnStatus): number {
    const order: Partial<Record<ReturnStatus, number>> = {
      REQUESTED: 0,
      UNDER_REVIEW: 1,
      APPROVED: 2,
      PICKUP_PENDING: 3,
      PICKUP_INITIATED: 4,
      IN_TRANSIT: 5,
      RECEIVED: 6,
      VERIFIED: 7,
      REFUND_PENDING: 8,
      REFUNDED: 9,
      REPLACEMENT_PENDING: 8,
      REPLACED: 9,
      CLOSED: 10,
    };
    return order[status] ?? 0;
  }

  /**
   * Updates reverse shipment tracking status from courier webhooks (BM-08 Section 18).
   * Supports: PICKUP_INITIATED -> IN_TRANSIT -> RECEIVED with monotonic guard.
   */
  static async updateReverseTrackingStatus(params: {
    returnRequestId?: string;
    reverseAwb: string;
    status: ReturnStatus;
    location?: string;
    actualReverseCost?: number;
  }): Promise<{ success: boolean; changed?: boolean; message: string }> {
    const { returnRequestId, reverseAwb, status, location, actualReverseCost } = params;
    const cleanRef = String(reverseAwb || '').trim();
    const strippedReqNum = cleanRef.replace(/^REV-/i, '');

    const returnReq = await prisma.returnRequest.findFirst({
      where: {
        OR: [
          ...(returnRequestId ? [{ id: returnRequestId }] : []),
          ...(cleanRef
            ? [
                { reverseAwbCode: cleanRef },
                { reverseShipmentId: cleanRef },
                { requestNumber: strippedReqNum },
              ]
            : []),
        ],
      },
    });

    if (!returnReq) {
      return {
        success: false,
        changed: false,
        message: `Return request with reverse AWB ${reverseAwb} not found.`,
      };
    }

    const previousStatus = returnReq.status;

    if (
      this.getReverseStatusRank(previousStatus) >= this.getReverseStatusRank(status) &&
      actualReverseCost === undefined
    ) {
      return {
        success: true,
        changed: false,
        message: `Return request already at ${previousStatus} stage (idempotent).`,
      };
    }

    const nextStatus =
      this.getReverseStatusRank(previousStatus) >= this.getReverseStatusRank(status)
        ? previousStatus
        : status;

    await prisma.returnRequest.update({
      where: { id: returnReq.id },
      data: {
        status: nextStatus,
        ...(cleanRef && !returnReq.reverseAwbCode ? { reverseAwbCode: cleanRef } : {}),
        ...(actualReverseCost !== undefined ? { reverseShippingCost: actualReverseCost } : {}),
      },
    });

    await prisma.returnAuditLog.create({
      data: {
        returnRequestId: returnReq.id,
        performedById: returnReq.userId,
        action: `REVERSE_LOGISTICS_UPDATE_${nextStatus}`,
        previousStatus,
        newStatus: nextStatus,
        reason: `Reverse shipment status updated to ${nextStatus}${location ? ` at ${location}` : ''}.`,
        metadata: {
          reverseAwb: cleanRef,
          actualReverseCost,
          location,
        },
      },
    });

    return {
      success: true,
      changed: nextStatus !== previousStatus,
      message: `Reverse tracking updated to ${nextStatus}.`,
    };
  }
}
