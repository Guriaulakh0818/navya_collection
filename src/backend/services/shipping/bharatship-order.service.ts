import { bharatshipClient } from '@/backend/lib/bharatship';
import { ensureBharatShipShippingSchema } from '@/backend/lib/shipping-schema-guard';
import { prisma } from '@/lib/prisma';
import { BHARATSHIP_CONFIG, formatBharatShipWeight } from '@/shared/config/bharatship';

import { PickupLocationService } from './pickup-location.service';
import { ShippingStatusSyncService } from './shipping-status-sync.service';

export interface BharatShipCreateOrderOptions {
  courierCode?: string;
  express?: 'air' | 'surface';
  ewaybillNo?: string | null;
  consigneeGstNumber?: string | null;
  returnAddressId?: number;
  callbackUrl?: string;
}

export interface BharatShipOrderDispatchResult {
  success: boolean;
  message: string;
  shipment?: any;
  bharatshipResponse?: any;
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

      const isCod =
        shipment.paymentMethod === 'COD' || shipment.masterOrder?.paymentMethod === 'COD';

      if (isCod && shipment.masterOrder?.codVerificationStatus !== 'VERIFIED') {
        return {
          success: false,
          message: `Cannot dispatch COD shipment: verification status is ${shipment.masterOrder?.codVerificationStatus || 'PENDING'}.`,
          shipment,
        };
      }

      // 1. Resolve numeric BharatShip pickup_address_id from PickupLocation / Shop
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
          shipment,
        };
      }

      // 2. Validate & format customer delivery fields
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
          shipment,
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
          shipment,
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
          shipment,
        };
      }

      // 3. Build product arrays
      const shipmentItems = shipment.items || [];
      if (shipmentItems.length === 0) {
        return {
          success: false,
          message: 'Shipment has no items.',
          shipment,
        };
      }

      const productSku = shipmentItems.map((i) => i.sku || i.variant?.sku || i.product?.sku || '');
      const productName = shipmentItems.map((i) => i.name || 'Apparel Item');
      const productHsn = shipmentItems.map(() => '6204');
      const productUnitType = shipmentItems.map(() => 'per_unit');
      const productPrice = shipmentItems.map((i) => String(Number(i.price || 0)));
      const productQuantity = shipmentItems.map((i) => String(Number(i.quantity || 1)));
      const productTaxPer = shipmentItems.map((i) => String(Number(i.price || 0) < 1000 ? 5 : 12));

      const itemsSubtotal = shipmentItems.reduce(
        (sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 1),
        0,
      );
      const orderAmountNum =
        Math.round(
          (Number(shipment.sellerSubtotal || itemsSubtotal) +
            Number(shipment.shippingCharge || 0)) *
            100,
        ) / 100;
      const totalAmountNum = isCod ? Number(shipment.codAmount || orderAmountNum) : orderAmountNum;

      // >= 50,000 statutory GST/E-Waybill guard
      const requiresEway = orderAmountNum >= 50000;
      const consignerGst = shipment.shop?.gstin?.trim().toUpperCase() || null;
      const consigneeGst = options.consigneeGstNumber?.trim().toUpperCase() || null;
      const ewaybillNo = options.ewaybillNo?.trim() || null;

      if (requiresEway && (!ewaybillNo || !consignerGst || !consigneeGst)) {
        return {
          success: false,
          message:
            'Ewaybill no, consigner GST, and consignee GST are required when order_amount >= 50000.',
          shipment,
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

      const payload = {
        client_order_id: shipment.shipmentNumber,
        pickup_address_id: String(pickupAddressId),
        return_address_id:
          options.returnAddressId && options.returnAddressId > 0 ? options.returnAddressId : 0,
        payment_mode: isCod ? 'COD' : 'PPD',
        phone_number: cleanPhone,
        full_name: fullName,
        full_address: fullAddress,
        pincode: cleanPincode,
        consignee_emailid: deliverySnap.email || shipment.masterOrder?.user?.email || '',
        cod_amount: isCod
          ? Math.round(Number(shipment.codAmount || totalAmountNum) * 100) / 100
          : 0,
        product_sku: productSku,
        product_name: productName,
        product_hsn: productHsn,
        product_unit_type: productUnitType,
        product_price: productPrice,
        product_quantity: productQuantity,
        product_tax_per: productTaxPer,
        total_amount: String(totalAmountNum),
        invoice_number: shipment.shipmentNumber,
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

      const response = await bharatshipClient.post(
        BHARATSHIP_CONFIG.endpoints.CREATE_ORDER,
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
          message: respData.message || 'BharatShip order creation failed.',
          bharatshipResponse: respData,
        };
      }

      const bharatshipOrderId = String(
        respData.order_id ||
          respData.bharatship_order_id ||
          respData.id ||
          respData.data?.order_id ||
          respData.data?.id ||
          shipment.shipmentNumber,
      );
      const { awbCode, courierName } = extractBharatShipOrderTracking(respData);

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
