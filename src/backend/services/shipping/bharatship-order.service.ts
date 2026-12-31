import { OrderStatus, Prisma, ShippingStatus } from '@prisma/client';

import { bharatshipClient } from '@/backend/lib/bharatship';
import { ensureBharatShipShippingSchema } from '@/backend/lib/shipping-schema-guard';
import { prisma } from '@/lib/prisma';
import { BHARATSHIP_CONFIG, formatBharatShipWeight } from '@/shared/config/bharatship';

import { PickupLocationService } from './pickup-location.service';
import { ShippingStatusSyncService } from './shipping-status-sync.service';
import { StatusAggregatorService } from './status-aggregator.service';
import { TrackingService } from './tracking.service';

export interface BharatShipCreateOrderOptions {
  courierCode?: string;
  express?: 'air' | 'surface';
  ewaybillNo?: string | null;
  consigneeGstNumber?: string | null;
  returnAddressId?: number;
  callbackUrl?: string;
  bypassCodVerification?: boolean;
  clientOrderIdOverride?: string;
}

export interface BharatShipRebookOptions extends BharatShipCreateOrderOptions {
  cancelOldAwbFirst?: boolean;
  reason?: string;
  adminUserId?: string;
}

export interface BharatShipOrderDispatchResult {
  success: boolean;
  message: string;
  shipment?: any;
  bharatshipResponse?: any;
  newAwbCode?: string | null;
  oldAwbCode?: string | null;
  rebookClientOrderId?: string;
}

export interface BharatShipRebookHistoryEntry {
  attempt: number;
  clientOrderId: string;
  bharatshipOrderId: string | null;
  awbCode: string | null;
  courierName: string | null;
  previousStatus: string;
  replacedAt: string;
  reason?: string | null;
}

function asBharatShipMetaObject(raw: unknown): Record<string, any> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, any>;
  }
  return {};
}

export function extractSupersededBharatShipRefs(bharatshipResponse: unknown): {
  supersededAwbs: string[];
  supersededClientOrderIds: string[];
  rebookHistory: BharatShipRebookHistoryEntry[];
  rebookAttempt: number;
  rebookClientOrderId: string | null;
} {
  const meta = asBharatShipMetaObject(bharatshipResponse);
  const history: BharatShipRebookHistoryEntry[] = Array.isArray(meta.rebookHistory)
    ? meta.rebookHistory
    : [];
  const awbs = new Set<string>(
    Array.isArray(meta.supersededAwbs) ? meta.supersededAwbs.map(String).filter(Boolean) : [],
  );
  const clientIds = new Set<string>(
    Array.isArray(meta.supersededClientOrderIds)
      ? meta.supersededClientOrderIds.map(String).filter(Boolean)
      : [],
  );

  for (const h of history) {
    if (h?.awbCode) awbs.add(String(h.awbCode));
    if (h?.clientOrderId) clientIds.add(String(h.clientOrderId));
  }

  return {
    supersededAwbs: Array.from(awbs),
    supersededClientOrderIds: Array.from(clientIds),
    rebookHistory: history,
    rebookAttempt: Number(meta.rebookAttempt || 0),
    rebookClientOrderId: meta.rebookClientOrderId ? String(meta.rebookClientOrderId) : null,
  };
}

function extractBharatShipOrderTracking(respData: any): {
  awbCode: string | null;
  courierName: string | null;
} {
  const awbRaw =
    respData?.waybill ||
    respData?.awb ||
    respData?.awb_no ||
    respData?.awbCode ||
    respData?.data?.waybill ||
    respData?.data?.awb ||
    respData?.data?.awb_no ||
    respData?.data?.awbCode ||
    null;
  const courierRaw =
    respData?.courierName ||
    respData?.courier_name ||
    respData?.courier ||
    respData?.data?.courierName ||
    respData?.data?.courier_name ||
    null;
  return {
    awbCode: awbRaw ? String(awbRaw) : null,
    courierName: courierRaw ? String(courierRaw) : null,
  };
}

/**
 * BharatShip Order Creation Service (POST /api/v1/create-order).
 */
export class BharatShipOrderService {
  static async createOrderForShipment(
    shipmentId: string,
    options: BharatShipCreateOrderOptions = {},
  ): Promise<BharatShipOrderDispatchResult> {
    try {
      await ensureBharatShipShippingSchema();

      const shipment = await prisma.shipment.findUnique({
        where: { id: shipmentId },
        include: {
          shop: {
            include: { pickupLocations: true },
          },
          pickupLocation: true,
          masterOrder: {
            include: { address: true, user: true },
          },
          items: {
            include: { product: true, variant: true },
          },
        },
      });

      if (!shipment) {
        return { success: false, message: 'Shipment not found.' };
      }

      if (shipment.bharatshipOrderId) {
        let currentShipment = shipment;
        if (!shipment.awbCode && shipment.bharatshipResponse) {
          const recovered = extractBharatShipOrderTracking(shipment.bharatshipResponse);
          if (recovered.awbCode || recovered.courierName) {
            currentShipment = await prisma.shipment.update({
              where: { id: shipment.id },
              data: {
                ...(recovered.awbCode ? { awbCode: recovered.awbCode } : {}),
                ...(recovered.courierName ? { courierName: recovered.courierName } : {}),
              },
              include: {
                shop: { include: { pickupLocations: true } },
                pickupLocation: true,
                masterOrder: { include: { address: true, user: true } },
                items: { include: { product: true, variant: true } },
              },
            });
            if (shipment.vendorOrderId) {
              await prisma.vendorOrder
                .update({
                  where: { id: shipment.vendorOrderId },
                  data: {
                    ...(recovered.awbCode ? { awbCode: recovered.awbCode } : {}),
                    ...(recovered.courierName ? { courierName: recovered.courierName } : {}),
                  },
                })
                .catch(() => {});
            }
          }
        }
        await ShippingStatusSyncService.syncDispatchToVendorAndMasterOrder(currentShipment.id);
        return {
          success: true,
          message: 'Shipment is already registered with BharatShip.',
          shipment: currentShipment,
        };
      }

      if (!process.env.BHARATSHIP_EMAIL || !process.env.BHARATSHIP_PASSWORD) {
        return {
          success: false,
          message: 'BharatShip credentials not configured.',
          shipment,
        };
      }

      const prep = await this.buildAndSendBharatShipOrder(shipment, options);
      if (!prep.success || !prep.respData) {
        return {
          success: false,
          message: prep.message,
          shipment,
          bharatshipResponse: prep.respData,
        };
      }

      const { bharatshipOrderId, awbCode, courierName, respData } = prep;

      const updated = await prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          logisticsProvider: 'BHARATSHIP',
          bharatshipOrderId,
          bharatshipResponse: respData,
          ...(awbCode ? { awbCode: String(awbCode) } : {}),
          ...(courierName ? { courierName: String(courierName) } : {}),
          status: 'READY_TO_SHIP',
        },
      });

      if (shipment.vendorOrderId && (awbCode || courierName)) {
        await prisma.vendorOrder
          .update({
            where: { id: shipment.vendorOrderId },
            data: {
              ...(awbCode ? { awbCode: String(awbCode) } : {}),
              ...(courierName ? { courierName: String(courierName) } : {}),
            },
          })
          .catch(() => {});
      }

      await ShippingStatusSyncService.syncDispatchToVendorAndMasterOrder(updated.id);

      return {
        success: true,
        message: respData.message || 'Order created on BharatShip successfully.',
        shipment: updated,
        bharatshipResponse: respData,
      };
    } catch (error: any) {
      const errData = error?.response?.data || {};
      const msg =
        errData?.message ||
        (typeof errData?.errors === 'object' ? JSON.stringify(errData.errors) : '') ||
        error?.message ||
        'BharatShip create-order API error.';
      console.error('[BHARATSHIP_CREATE_ORDER_ERROR]', msg, errData);

      return {
        success: false,
        message: msg,
        bharatshipResponse: errData,
      };
    }
  }

  /**
   * Builds the validated BharatShip POST /api/v1/create-order payload and sends it.
   * Shared cleanly between initial dispatch and Admin Rebook (New AWB).
   */
  private static async buildAndSendBharatShipOrder(
    shipment: any,
    options: BharatShipCreateOrderOptions = {},
  ): Promise<{
    success: boolean;
    message: string;
    bharatshipOrderId?: string;
    awbCode?: string | null;
    courierName?: string | null;
    respData?: any;
  }> {
    const isCod = shipment.paymentMethod === 'COD' || shipment.masterOrder?.paymentMethod === 'COD';

    if (
      !options.bypassCodVerification &&
      isCod &&
      shipment.masterOrder?.codVerificationStatus !== 'VERIFIED'
    ) {
      return {
        success: false,
        message: `Cannot dispatch COD shipment: verification status is ${shipment.masterOrder?.codVerificationStatus || 'PENDING'}.`,
      };
    }

    const primaryPickup =
      shipment.pickupLocation ||
      shipment.shop?.pickupLocations?.find((p: any) => p.isPrimary) ||
      shipment.shop?.pickupLocations?.[0];

    let pickupAddressId =
      primaryPickup?.bharatshipWarehouseId || shipment.shop?.bharatshipWarehouseId || null;

    if (!pickupAddressId && primaryPickup?.id) {
      const regRes = await PickupLocationService.registerWithBharatShip(primaryPickup.id);
      pickupAddressId = regRes.warehouseId || null;
    }

    if (!pickupAddressId || !/^\d+$/.test(String(pickupAddressId))) {
      return {
        success: false,
        message:
          'Missing numeric BharatShip pickup_address_id. Please register or sync seller warehouse on BharatShip first.',
      };
    }

    const deliverySnap: any = shipment.deliveryAddressSnapshot || {};
    const rawPhone =
      deliverySnap.mobile ||
      shipment.masterOrder?.address?.mobile ||
      shipment.masterOrder?.user?.mobile ||
      '';
    const cleanPhone = rawPhone.replace(/\D/g, '').slice(-10);
    if (!/^\d{10}$/.test(cleanPhone)) {
      return {
        success: false,
        message: 'Consignee mobile number must be exactly 10 digits.',
      };
    }

    const cleanPincode = String(
      deliverySnap.pincode || shipment.masterOrder?.address?.pincode || '',
    )
      .replace(/\D/g, '')
      .slice(0, 6);
    if (!/^\d{6}$/.test(cleanPincode)) {
      return {
        success: false,
        message: 'Pincode must be exactly 6 digits.',
      };
    }

    const fullName = String(
      deliverySnap.fullName || shipment.masterOrder?.address?.fullName || 'Customer',
    ).trim();
    const fullAddress = [
      deliverySnap.addressLine1 || shipment.masterOrder?.address?.addressLine1,
      deliverySnap.addressLine2 || shipment.masterOrder?.address?.addressLine2,
      deliverySnap.city || shipment.masterOrder?.address?.city,
      deliverySnap.state || shipment.masterOrder?.address?.state,
    ]
      .filter(Boolean)
      .join(', ')
      .trim();

    if (!fullName || !fullAddress) {
      return {
        success: false,
        message: 'Customer full name and delivery address are required.',
      };
    }

    const shipmentItems = shipment.items || [];
    if (shipmentItems.length === 0) {
      return {
        success: false,
        message: 'Shipment has no items.',
      };
    }

    const productSku = shipmentItems.map(
      (i: any) => i.sku || i.variant?.sku || i.product?.sku || '',
    );
    const productName = shipmentItems.map((i: any) => i.name || 'Apparel Item');
    const productHsn = shipmentItems.map(() => '6204');
    const productUnitType = shipmentItems.map(() => 'per_unit');
    const productPrice = shipmentItems.map((i: any) => String(Number(i.price || 0)));
    const productQuantity = shipmentItems.map((i: any) => String(Number(i.quantity || 1)));
    const productTaxPer = shipmentItems.map((i: any) =>
      String(Number(i.price || 0) < 1000 ? 5 : 12),
    );

    const itemsSubtotal = shipmentItems.reduce(
      (sum: number, i: any) => sum + Number(i.price || 0) * Number(i.quantity || 1),
      0,
    );
    const orderAmountNum =
      Math.round(
        (Number(shipment.sellerSubtotal || itemsSubtotal) + Number(shipment.shippingCharge || 0)) *
          100,
      ) / 100;
    const totalAmountNum = isCod ? Number(shipment.codAmount || orderAmountNum) : orderAmountNum;

    const requiresEway = orderAmountNum >= 50000;
    const consignerGst = shipment.shop?.gstin?.trim().toUpperCase() || null;
    const consigneeGst = options.consigneeGstNumber?.trim().toUpperCase() || null;
    const ewaybillNo = options.ewaybillNo?.trim() || null;

    if (requiresEway && (!ewaybillNo || !consignerGst || !consigneeGst)) {
      return {
        success: false,
        message:
          'Ewaybill no, consigner GST, and consignee GST are required when order_amount >= 50000.',
      };
    }

    const courierCode = (options.courierCode || '').trim();
    const courierShipType: 1 | 2 = courierCode ? 1 : 2;
    const shippingModeUpper = String(shipment.shippingMode || 'STANDARD').toUpperCase();
    const express: 'air' | 'surface' =
      options.express ||
      (shippingModeUpper === 'EXPRESS' || shippingModeUpper === 'SAME-DAY' ? 'air' : 'surface');

    const baseAppUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://jiivaakart.com').replace(
      /\/+$/,
      '',
    );
    const callbackUrl = options.callbackUrl ?? `${baseAppUrl}/api/v1/webhooks/logistics`;
    const effectiveClientOrderId = options.clientOrderIdOverride || shipment.shipmentNumber;

    const payload = {
      client_order_id: effectiveClientOrderId,
      pickup_address_id: String(pickupAddressId),
      return_address_id:
        options.returnAddressId && options.returnAddressId > 0 ? options.returnAddressId : 0,
      payment_mode: isCod ? 'COD' : 'PPD',
      phone_number: cleanPhone,
      full_name: fullName,
      full_address: fullAddress,
      pincode: cleanPincode,
      consignee_emailid: deliverySnap.email || shipment.masterOrder?.user?.email || '',
      cod_amount: isCod ? Math.round(Number(shipment.codAmount || totalAmountNum) * 100) / 100 : 0,
      product_sku: productSku,
      product_name: productName,
      product_hsn: productHsn,
      product_unit_type: productUnitType,
      product_price: productPrice,
      product_quantity: productQuantity,
      product_tax_per: productTaxPer,
      total_amount: String(totalAmountNum),
      invoice_number: effectiveClientOrderId,
      order_amount: String(orderAmountNum),
      ewaybill_no: requiresEway ? ewaybillNo : null,
      consignee_gst_number: requiresEway ? consigneeGst : null,
      consigner_gst_number: requiresEway ? consignerGst : null,
      appointment: 'no',
      mps: 'no',
      insurance: 0,
      weight: [String(formatBharatShipWeight(Number(shipment.packageWeight || 0.5)))],
      length: [String(Number(shipment.packageLength || 10))],
      width: [String(Number(shipment.packageBreadth || 10))],
      height: [String(Number(shipment.packageHeight || 10))],
      no_box: ['1'],
      express,
      courier_ship_type: courierShipType,
      ...(courierShipType === 1 ? { courier_code: courierCode } : {}),
      callback_url: callbackUrl,
    };

    const response = await bharatshipClient.post(BHARATSHIP_CONFIG.endpoints.CREATE_ORDER, payload);
    const respData = response.data || {};
    const isOk =
      (response.status === 200 || response.status === 201) &&
      respData.status !== false &&
      respData.success !== false;

    if (!isOk) {
      return {
        success: false,
        message: respData.message || 'BharatShip order creation failed.',
        respData,
      };
    }

    const bharatshipOrderId = String(
      respData.order_id ||
        respData.bharatship_order_id ||
        respData.id ||
        respData.data?.order_id ||
        respData.data?.id ||
        effectiveClientOrderId,
    );
    const { awbCode, courierName } = extractBharatShipOrderTracking(respData);

    return {
      success: true,
      message: respData.message || 'Order created on BharatShip successfully.',
      bharatshipOrderId,
      awbCode,
      courierName,
      respData,
    };
  }

  /**
   * Admin-triggered Rebook / Reorder on BharatShip with a fresh client_order_id & brand-new AWB.
   * Used when an earlier BharatShip order/AWB was cancelled or failed pickup, without requiring
   * the seller to re-confirm the order.
   */
  static async rebookOrderForShipment(
    shipmentId: string,
    options: BharatShipRebookOptions = {},
  ): Promise<BharatShipOrderDispatchResult> {
    try {
      await ensureBharatShipShippingSchema();

      const shipment = await prisma.shipment.findUnique({
        where: { id: shipmentId },
        include: {
          shop: { include: { pickupLocations: true } },
          pickupLocation: true,
          vendorOrder: true,
          masterOrder: { include: { address: true, user: true, shipments: true } },
          items: { include: { product: true, variant: true } },
        },
      });

      if (!shipment) {
        return { success: false, message: 'Shipment not found.' };
      }

      if (['DELIVERED', 'RTO_DELIVERED'].includes(String(shipment.status).toUpperCase())) {
        return {
          success: false,
          message: `Cannot rebook shipment ${shipment.shipmentNumber}: already in terminal state (${shipment.status}).`,
          shipment,
        };
      }

      if (!process.env.BHARATSHIP_EMAIL || !process.env.BHARATSHIP_PASSWORD) {
        return {
          success: false,
          message: 'BharatShip credentials not configured.',
          shipment,
        };
      }

      const oldAwbCode = shipment.awbCode || null;
      const oldBharatshipOrderId = shipment.bharatshipOrderId || null;
      const oldMeta = extractSupersededBharatShipRefs(shipment.bharatshipResponse);
      const previousClientId = oldMeta.rebookClientOrderId || shipment.shipmentNumber;
      const nextAttempt = oldMeta.rebookAttempt + 1;
      const rebookClientOrderId = `${shipment.shipmentNumber}-R${nextAttempt}`;

      // Best-effort cancellation of old active AWB on BharatShip if not already cancelled
      if (
        options.cancelOldAwbFirst !== false &&
        oldAwbCode &&
        String(shipment.status).toUpperCase() !== 'CANCELLED'
      ) {
        await this.cancelOrderByAwb(oldAwbCode).catch(() => null);
      }

      const prep = await this.buildAndSendBharatShipOrder(shipment, {
        ...options,
        bypassCodVerification: options.bypassCodVerification ?? true,
        clientOrderIdOverride: rebookClientOrderId,
      });

      if (!prep.success || !prep.respData || !prep.bharatshipOrderId) {
        return {
          success: false,
          message: prep.message || 'BharatShip rebook request failed.',
          shipment,
          bharatshipResponse: prep.respData,
          oldAwbCode,
          rebookClientOrderId,
        };
      }

      const newAwbCode = prep.awbCode ? String(prep.awbCode) : null;
      const newCourierName = prep.courierName ? String(prep.courierName) : null;

      let newLabelUrl: string | null = null;
      if (newAwbCode) {
        const lblRes = await this.getOrderLabelByAwb(newAwbCode).catch(() => null);
        if (lblRes?.success && lblRes.labelUrl) {
          newLabelUrl = lblRes.labelUrl;
        }
      }

      const historyEntry: BharatShipRebookHistoryEntry = {
        attempt: Math.max(0, nextAttempt - 1),
        clientOrderId: previousClientId,
        bharatshipOrderId: oldBharatshipOrderId,
        awbCode: oldAwbCode,
        courierName: shipment.courierName || null,
        previousStatus: shipment.status,
        replacedAt: new Date().toISOString(),
        reason: options.reason || null,
      };

      const updatedHistory = [...oldMeta.rebookHistory, historyEntry];
      const supersededAwbsSet = new Set<string>(oldMeta.supersededAwbs);
      if (oldAwbCode && oldAwbCode !== newAwbCode) supersededAwbsSet.add(oldAwbCode);
      const supersededClientIdsSet = new Set<string>(oldMeta.supersededClientOrderIds);
      supersededClientIdsSet.add(previousClientId);

      const mergedResponseMeta = {
        ...asBharatShipMetaObject(prep.respData),
        rebookAttempt: nextAttempt,
        rebookClientOrderId,
        rebookHistory: updatedHistory,
        supersededAwbs: Array.from(supersededAwbsSet),
        supersededClientOrderIds: Array.from(supersededClientIdsSet),
      };

      const updatedShipment = await prisma.$transaction(async (tx) => {
        const shp = await tx.shipment.update({
          where: { id: shipment.id },
          data: {
            logisticsProvider: 'BHARATSHIP',
            bharatshipOrderId: prep.bharatshipOrderId!,
            bharatshipResponse: mergedResponseMeta as unknown as Prisma.InputJsonValue,
            awbCode: newAwbCode,
            courierName: newCourierName,
            labelUrl: newLabelUrl,
            status: 'READY_TO_SHIP',
            trackingStatus: 'READY_TO_SHIP',
            cancelledAt: null,
            shippedAt: null,
          },
        });

        // Record tracking event for timeline clarity
        await tx.shipmentTrackingEvent
          .create({
            data: {
              shipmentId: shipment.id,
              eventId: `REBOOK_${shipment.id}_R${nextAttempt}`,
              status: 'READY_TO_SHIP',
              activity: `Admin rebooked on BharatShip (${rebookClientOrderId})${
                oldAwbCode ? ` • Old AWB: ${oldAwbCode}` : ''
              }${newAwbCode ? ` -> New AWB: ${newAwbCode}` : ' • Awaiting AWB assignment'}${
                options.reason ? ` • Note: ${options.reason}` : ''
              }`,
              eventTimestamp: new Date(),
              rawData: mergedResponseMeta as any,
            },
          })
          .catch(() => {});

        // Sync VendorOrder without requiring seller re-confirmation
        if (shipment.vendorOrderId) {
          await tx.vendorOrder
            .update({
              where: { id: shipment.vendorOrderId },
              data: {
                status: OrderStatus.PROCESSING,
                shippingStatus: ShippingStatus.PACKED,
                awbCode: newAwbCode,
                courierName: newCourierName,
                labelUrl: newLabelUrl,
              },
            })
            .catch(() => {});
        }

        // Recompute Master Order status cleanly so CANCELLED order revives to PROCESSING
        const siblingShipments = (shipment.masterOrder?.shipments || []).map((s: any) =>
          s.id === shipment.id ? { ...s, status: 'READY_TO_SHIP' } : s,
        );
        const nextMasterStatus = StatusAggregatorService.calculateMasterOrderStatus(
          siblingShipments.length > 0 ? siblingShipments : [{ status: 'READY_TO_SHIP' }],
        );
        const resolvedMasterStatus =
          nextMasterStatus === OrderStatus.PENDING || nextMasterStatus === OrderStatus.CANCELLED
            ? OrderStatus.PROCESSING
            : nextMasterStatus;

        await tx.order
          .update({
            where: { id: shipment.masterOrderId },
            data: {
              orderStatus: resolvedMasterStatus,
              shippingStatus: ShippingStatus.PACKED,
              awbCode: newAwbCode,
              trackingNumber: newAwbCode,
              courierName: newCourierName,
            },
          })
          .catch(() => {});

        await tx.financialAuditLog
          .create({
            data: {
              entityType: 'SHIPMENT',
              entityId: shipment.id,
              action: 'ADMIN_BHARATSHIP_REBOOK_NEW_AWB',
              performedById: options.adminUserId || null,
              notes: `Admin rebooked ${shipment.shipmentNumber} as ${rebookClientOrderId}. Old AWB: ${oldAwbCode || 'N/A'} -> New AWB: ${newAwbCode || 'Pending'}.`,
              oldValues: {
                bharatshipOrderId: oldBharatshipOrderId,
                awbCode: oldAwbCode,
                status: shipment.status,
              },
              newValues: {
                bharatshipOrderId: prep.bharatshipOrderId,
                awbCode: newAwbCode,
                rebookClientOrderId,
                courierName: newCourierName,
              },
            },
          })
          .catch(() => {});

        return shp;
      });

      TrackingService.clearCache();

      return {
        success: true,
        message: newAwbCode
          ? `Rebooked on BharatShip (${rebookClientOrderId}) with New AWB: ${newAwbCode}`
          : `Rebooked on BharatShip (${rebookClientOrderId})! AWB assignment pending.`,
        shipment: updatedShipment,
        bharatshipResponse: mergedResponseMeta,
        newAwbCode,
        oldAwbCode,
        rebookClientOrderId,
      };
    } catch (error: any) {
      const errData = error?.response?.data || {};
      const msg =
        errData?.message ||
        (typeof errData?.errors === 'object' ? JSON.stringify(errData.errors) : '') ||
        error?.message ||
        'BharatShip rebook API error.';
      console.error('[BHARATSHIP_REBOOK_ORDER_ERROR]', msg, errData);

      return {
        success: false,
        message: msg,
        bharatshipResponse: errData,
      };
    }
  }

  /**
   * Cancels an active BharatShip shipment using POST /api/v1/cancel-order with `{ awb }`.
   */
  static async cancelOrderByAwb(awb: string): Promise<{
    success: boolean;
    message: string;
    data?: any;
  }> {
    try {
      const cleanAwb = String(awb || '').trim();
      if (!cleanAwb) {
        return {
          success: false,
          message: 'Valid AWB number is required to cancel a BharatShip order.',
        };
      }

      const response = await bharatshipClient.post(BHARATSHIP_CONFIG.endpoints.CANCEL_ORDER, {
        awb: cleanAwb,
      });
      const respData = response.data || {};
      const isOk =
        (response.status === 200 || response.status === 201) &&
        respData.status !== false &&
        respData.success !== false;

      if (!isOk) {
        return {
          success: false,
          message: respData.message || `BharatShip cancellation failed for AWB ${cleanAwb}.`,
          data: respData,
        };
      }

      return {
        success: true,
        message: respData.message || `BharatShip order for AWB ${cleanAwb} cancelled successfully.`,
        data: respData,
      };
    } catch (error: any) {
      const errData = error?.response?.data || {};
      const msg =
        errData?.message ||
        (typeof errData?.errors === 'object' ? JSON.stringify(errData.errors) : '') ||
        error?.message ||
        'BharatShip cancel-order API error.';
      console.error('[BHARATSHIP_CANCEL_ORDER_ERROR]', msg, errData);

      return {
        success: false,
        message: msg,
        data: errData,
      };
    }
  }

  /**
   * Fetches shipping label URL / data for a BharatShip order via POST /api/v1/order-label.
   */
  static async getOrderLabelByAwb(awb: string): Promise<{
    success: boolean;
    message: string;
    labelUrl?: string;
    data?: any;
  }> {
    try {
      const cleanAwb = String(awb || '').trim();
      if (!cleanAwb) {
        return {
          success: false,
          message: 'Valid AWB number is required to fetch BharatShip shipping label.',
        };
      }

      const response = await bharatshipClient.post(
        BHARATSHIP_CONFIG.endpoints.ORDER_LABEL,
        { awb: cleanAwb },
        { responseType: 'arraybuffer' },
      );

      const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
      const rawBuffer = Buffer.from(response.data);

      // Case 1: BharatShip returned raw binary PDF directly
      if (contentType.includes('application/pdf') || rawBuffer.slice(0, 4).toString() === '%PDF') {
        const base64Pdf = rawBuffer.toString('base64');
        const labelUrl = `data:application/pdf;base64,${base64Pdf}`;
        return {
          success: true,
          message: 'BharatShip PDF shipping label retrieved successfully.',
          labelUrl,
          data: { contentType, sizeBytes: rawBuffer.length },
        };
      }

      // Case 2: JSON payload containing URL or base64 PDF
      let respData: any = {};
      try {
        respData = JSON.parse(rawBuffer.toString('utf8'));
      } catch {
        respData = {};
      }

      const rawBase64 =
        respData.label_base64 || respData.pdf_base64 || respData.data?.label_base64 || undefined;

      const labelUrl: string | undefined =
        respData.label_url ||
        respData.labelUrl ||
        respData.pdf_url ||
        respData.url ||
        respData.data?.label_url ||
        respData.data?.labelUrl ||
        respData.data?.pdf_url ||
        respData.data?.url ||
        (typeof respData.data === 'string' && respData.data.startsWith('http')
          ? respData.data
          : undefined) ||
        (typeof rawBase64 === 'string' && rawBase64.length > 20
          ? rawBase64.startsWith('data:')
            ? rawBase64
            : `data:application/pdf;base64,${rawBase64}`
          : undefined);

      if (!labelUrl) {
        return {
          success: false,
          message: respData.message || 'BharatShip did not return a downloadable label URL.',
          data: respData,
        };
      }

      return {
        success: true,
        message: respData.message || 'BharatShip shipping label retrieved successfully.',
        labelUrl,
        data: respData,
      };
    } catch (error: any) {
      const errData = error?.response?.data || {};
      const msg =
        errData?.message ||
        (typeof errData?.errors === 'object' ? JSON.stringify(errData.errors) : '') ||
        error?.message ||
        'BharatShip order-label API error.';
      console.error('[BHARATSHIP_ORDER_LABEL_ERROR]', msg, errData);

      return {
        success: false,
        message: msg,
        data: errData,
      };
    }
  }

  /**
   * Creates a reverse pickup shipment on BharatShip via POST /api/v1/create-reverse-order.
   * Note: Unlike forward create-order, reverse-order expects scalar dimension/weight strings
   * and omits payment_mode / no_box.
   */
  static async createReverseOrder(input: {
    clientOrderId: string;
    pickupAddressId: string;
    returnAddressId?: number;
    customerPhone: string;
    customerName: string;
    customerAddress: string;
    customerPincode: string;
    invoiceNumber?: string;
    items: Array<{
      name: string;
      sku?: string;
      hsn?: string;
      price: number;
      quantity: number;
      taxPercent?: number;
    }>;
    totalAmount: number;
    weight?: number;
    length?: number;
    width?: number;
    height?: number;
    express?: 'air' | 'surface';
    courierCode?: string;
    ewaybillNo?: string | null;
    consigneeGstNumber?: string | null;
    consignerGstNumber?: string | null;
    callbackUrl?: string;
  }): Promise<{
    success: boolean;
    message: string;
    orderId?: string;
    awbCode?: string;
    courierName?: string;
    data?: any;
  }> {
    try {
      const cleanPhone = String(input.customerPhone || '')
        .replace(/\D/g, '')
        .slice(-10);
      if (!/^\d{10}$/.test(cleanPhone)) {
        return { success: false, message: 'Customer phone_number must be exactly 10 digits.' };
      }

      const cleanPincode = String(input.customerPincode || '')
        .replace(/\D/g, '')
        .slice(0, 6);
      if (!/^\d{6}$/.test(cleanPincode)) {
        return { success: false, message: 'Customer pincode must be exactly 6 digits.' };
      }

      if (!input.pickupAddressId || !/^\d+$/.test(String(input.pickupAddressId))) {
        return {
          success: false,
          message: 'Numeric BharatShip pickup_address_id is required for reverse order.',
        };
      }

      const totalAmountNum = Math.max(1, Math.round(Number(input.totalAmount || 0) * 100) / 100);
      const requiresEway = totalAmountNum >= 50000;
      const courierCode = (input.courierCode || '').trim();
      const courierShipType: 1 | 2 = courierCode ? 1 : 2;
      const baseAppUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://jiivaakart.com').replace(
        /\/+$/,
        '',
      );

      const payload = {
        client_order_id: input.clientOrderId,
        pickup_address_id: String(input.pickupAddressId),
        return_address_id:
          input.returnAddressId && input.returnAddressId > 0 ? input.returnAddressId : 0,
        phone_number: cleanPhone,
        full_name: (input.customerName || 'Customer').trim(),
        full_address: (input.customerAddress || 'Customer Address').trim(),
        pincode: cleanPincode,
        cod_amount: 0,
        product_sku: input.items.map((i) => i.sku || ''),
        product_name: input.items.map((i) => i.name || 'Return Item'),
        product_hsn: input.items.map((i) => i.hsn || '6204'),
        product_unit_type: input.items.map(() => 'per_unit'),
        product_price: input.items.map((i) => String(Number(i.price || 0))),
        product_quantity: input.items.map((i) => String(Number(i.quantity || 1))),
        product_tax_per: input.items.map((i) =>
          String(i.taxPercent ?? (Number(i.price || 0) < 1000 ? 5 : 12)),
        ),
        total_amount: String(totalAmountNum),
        invoice_number: input.invoiceNumber || input.clientOrderId,
        order_amount: String(totalAmountNum),
        ewaybill_no: requiresEway ? input.ewaybillNo || null : null,
        consignee_gst_number: requiresEway ? input.consigneeGstNumber || null : null,
        consigner_gst_number: requiresEway ? input.consignerGstNumber || null : null,
        appointment: 'no',
        mps: 'no',
        insurance: 0,
        weight: String(formatBharatShipWeight(Number(input.weight || 0.5))),
        length: String(Number(input.length || 10)),
        width: String(Number(input.width || 10)),
        height: String(Number(input.height || 5)),
        express: input.express || 'surface',
        courier_ship_type: courierShipType,
        ...(courierShipType === 1 ? { courier_code: courierCode } : {}),
        callback_url: input.callbackUrl ?? `${baseAppUrl}/api/v1/webhooks/logistics`,
      };

      const response = await bharatshipClient.post(
        BHARATSHIP_CONFIG.endpoints.CREATE_REVERSE_ORDER,
        payload,
      );
      const respData = response.data || {};
      const isOk =
        (response.status === 200 || response.status === 201) &&
        respData.status !== false &&
        respData.success !== false;

      if (!isOk) {
        return {
          success: false,
          message: respData.message || 'BharatShip reverse order creation failed.',
          data: respData,
        };
      }

      const orderId = String(
        respData.order_id || respData.id || respData.data?.order_id || input.clientOrderId,
      );
      const { awbCode, courierName } = extractBharatShipOrderTracking(respData);

      return {
        success: true,
        message: respData.message || 'Reverse pickup order created on BharatShip.',
        orderId,
        awbCode: awbCode ? String(awbCode) : undefined,
        courierName: courierName ? String(courierName) : undefined,
        data: respData,
      };
    } catch (error: any) {
      const errData = error?.response?.data || {};
      const msg =
        errData?.message ||
        (typeof errData?.errors === 'object' ? JSON.stringify(errData.errors) : '') ||
        error?.message ||
        'BharatShip create-reverse-order API error.';
      console.error('[BHARATSHIP_REVERSE_ORDER_ERROR]', msg, errData);

      return {
        success: false,
        message: msg,
        data: errData,
      };
    }
  }
}
