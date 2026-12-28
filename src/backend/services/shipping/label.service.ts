import { shiprocketClient } from '@/backend/lib/shiprocket';
import { prisma } from '@/lib/prisma';
import { LOGISTICS_PROVIDER_CONFIG } from '@/shared/config/logistics-provider';

import { BharatShipOrderService } from './bharatship-order.service';
import { SHIPROCKET_CONSTANTS } from './constants';
import { ShiprocketLogger } from './logger';
import type { GenerateLabelOptions, ShippingLabelResult, StandardShippingResponse } from './types';

export class LabelService {
  /**
   * Generates or retrieves a downloadable PDF shipping label for a Shipment.
   * Persists labelUrl in database for instant printing.
   */
  static async generateLabelForShipment(
    shipmentIdOrNumber: string,
    options?: GenerateLabelOptions,
  ): Promise<StandardShippingResponse<ShippingLabelResult>> {
    try {
      ShiprocketLogger.info(
        `[LABEL_GENERATE_INIT] Generating label for shipment: ${shipmentIdOrNumber}`,
      );

      const shipment = await prisma.shipment.findFirst({
        where: {
          OR: [{ id: shipmentIdOrNumber }, { shipmentNumber: shipmentIdOrNumber }],
        },
        include: {
          masterOrder: {
            include: {
              address: true,
              user: { select: { name: true, mobile: true } },
            },
          },
          vendorOrder: { select: { vendorOrderNumber: true } },
          shop: { select: { name: true, city: true, state: true, pincode: true } },
          items: { select: { quantity: true } },
        },
      });

      if (!shipment) {
        return this.generateLabelForOrder(shipmentIdOrNumber, options);
      }

      let activeShipment = shipment;
      const isBharatShip =
        activeShipment.logisticsProvider === 'BHARATSHIP' ||
        Boolean(activeShipment.bharatshipOrderId) ||
        (LOGISTICS_PROVIDER_CONFIG.primary === 'BHARATSHIP' &&
          !activeShipment.shiprocketShipmentId);

      // Backfill AWB/courier if BharatShip returned `waybill` / `courierName` in stored response
      if (isBharatShip && !activeShipment.awbCode && activeShipment.bharatshipResponse) {
        const stored: any = activeShipment.bharatshipResponse;
        const recoveredAwb =
          stored?.waybill ||
          stored?.awb ||
          stored?.awb_no ||
          stored?.data?.waybill ||
          stored?.data?.awb ||
          null;
        const recoveredCourier =
          stored?.courierName ||
          stored?.courier_name ||
          stored?.courier ||
          stored?.data?.courierName ||
          null;
        if (recoveredAwb) {
          await prisma.shipment.update({
            where: { id: activeShipment.id },
            data: {
              awbCode: String(recoveredAwb),
              ...(recoveredCourier ? { courierName: String(recoveredCourier) } : {}),
            },
          });
          if (activeShipment.vendorOrderId) {
            await prisma.vendorOrder
              .update({
                where: { id: activeShipment.vendorOrderId },
                data: {
                  awbCode: String(recoveredAwb),
                  ...(recoveredCourier ? { courierName: String(recoveredCourier) } : {}),
                },
              })
              .catch(() => {});
          }
        }
      }

      let fulfillErrorMessage: string | undefined;

      if (
        (isBharatShip && !activeShipment.awbCode) ||
        (!isBharatShip && (!activeShipment.shiprocketShipmentId || !activeShipment.awbCode))
      ) {
        // Auto-fulfill on demand
        const { MultiSellerShipmentService } = await import('./multi-seller-shipment.service');
        const fulfillRes = await MultiSellerShipmentService.autoFulfillShipment(activeShipment.id);
        if (!fulfillRes.success && fulfillRes.message) {
          fulfillErrorMessage = fulfillRes.message;
        }
        if (fulfillRes.success && (fulfillRes as any).labelUrl) {
          return {
            success: true,
            message: 'Shipping label generated successfully via automated pipeline.',
            statusCode: 200,
            data: {
              orderId: activeShipment.masterOrderId,
              orderNumber: activeShipment.shipmentNumber,
              vendorOrderNumber:
                activeShipment.vendorOrder?.vendorOrderNumber || activeShipment.shipmentNumber,
              shiprocketShipmentId: String(activeShipment.shiprocketShipmentId || 'AUTO'),
              awbCode: fulfillRes.awbCode || 'N/A',
              courierName: fulfillRes.courierName || 'Standard Courier',
              labelUrl: (fulfillRes as any).labelUrl,
              downloadUrl: (fulfillRes as any).labelUrl,
              generatedAt: new Date().toISOString(),
              isStoredUrl: false,
              isDevFallback: false,
            },
          };
        }
        const reloaded = await prisma.shipment.findUnique({
          where: { id: activeShipment.id },
          include: {
            masterOrder: {
              include: {
                address: true,
                user: { select: { name: true, mobile: true } },
              },
            },
            vendorOrder: { select: { vendorOrderNumber: true } },
            shop: { select: { name: true, city: true, state: true, pincode: true } },
            items: { select: { quantity: true } },
          },
        });
        if (reloaded) activeShipment = reloaded;
      }

      if (isBharatShip && !activeShipment.awbCode) {
        return {
          success: false,
          message:
            fulfillErrorMessage || 'AWB code is not assigned yet for this BharatShip shipment.',
          statusCode: 400,
        };
      }

      if (!isBharatShip && !activeShipment.shiprocketShipmentId) {
        return {
          success: false,
          message: 'Shipment has not been registered on Shiprocket yet.',
          statusCode: 400,
        };
      }

      const deliverySnap: any = activeShipment.deliveryAddressSnapshot || {};
      const pickupSnap: any = activeShipment.pickupAddressSnapshot || {};
      const addr: any = activeShipment.masterOrder?.address || {};
      const totalItemsCount =
        activeShipment.items?.reduce((sum, i) => sum + Number(i.quantity || 1), 0) || 1;
      const vendorOrderNumber =
        activeShipment.vendorOrder?.vendorOrderNumber || activeShipment.shipmentNumber;

      const labelMetadata = {
        customerName:
          deliverySnap.fullName || addr.fullName || activeShipment.masterOrder?.user?.name,
        customerCity: deliverySnap.city || addr.city,
        customerAddress:
          [
            deliverySnap.addressLine1 || addr.addressLine1,
            deliverySnap.addressLine2 || addr.addressLine2,
            deliverySnap.city || addr.city,
            deliverySnap.state || addr.state,
            deliverySnap.pincode || addr.pincode,
          ]
            .filter(Boolean)
            .join(', ') || undefined,
        customerPhone:
          deliverySnap.mobile || addr.mobile || activeShipment.masterOrder?.user?.mobile,
        sellerName: pickupSnap.shopName || activeShipment.shop?.name,
        sellerCity:
          [
            pickupSnap.city || activeShipment.shop?.city,
            pickupSnap.state || activeShipment.shop?.state,
            pickupSnap.pincode || activeShipment.shop?.pincode,
          ]
            .filter(Boolean)
            .join(', ') || undefined,
        totalAmount: Number(
          activeShipment.codAmount ||
            activeShipment.sellerSubtotal ||
            activeShipment.masterOrder?.finalAmount ||
            0,
        ),
        paymentMethod: activeShipment.paymentMethod || activeShipment.masterOrder?.paymentMethod,
        itemsCount: totalItemsCount,
      };

      // Return stored labelUrl if present and not forceRefresh
      if (activeShipment.labelUrl && !options?.forceRefresh) {
        return {
          success: true,
          message: 'Shipping label retrieved successfully.',
          statusCode: 200,
          data: {
            ...labelMetadata,
            orderId: activeShipment.masterOrderId,
            orderNumber: activeShipment.shipmentNumber,
            vendorOrderNumber,
            shiprocketShipmentId:
              activeShipment.shiprocketShipmentId ||
              activeShipment.bharatshipOrderId ||
              'BHARATSHIP',
            awbCode: activeShipment.awbCode || 'N/A',
            courierName: activeShipment.courierName || 'Standard Courier',
            labelUrl: activeShipment.labelUrl,
            downloadUrl: activeShipment.labelUrl,
            generatedAt: activeShipment.updatedAt.toISOString(),
            isStoredUrl: true,
            isDevFallback: false,
          },
        };
      }

      let labelUrl: string | undefined;
      if (isBharatShip && activeShipment.awbCode) {
        const bsLabel = await BharatShipOrderService.getOrderLabelByAwb(activeShipment.awbCode);
        if (!bsLabel.success || !bsLabel.labelUrl) {
          return {
            success: false,
            message: bsLabel.message || 'Failed to retrieve shipping label from BharatShip.',
            statusCode: 502,
          };
        }
        labelUrl = bsLabel.labelUrl;
      } else {
        // Call Shiprocket Label API (Secondary)
        const response = await shiprocketClient.post(
          SHIPROCKET_CONSTANTS.ENDPOINTS.GENERATE_LABEL,
          {
            shipment_id: [
              Number(activeShipment.shiprocketShipmentId) || activeShipment.shiprocketShipmentId,
            ],
          },
        );

        labelUrl =
          response.data?.label_url ||
          response.data?.response?.label_url ||
          response.data?.data?.label_url;

        if (!labelUrl) {
          return {
            success: false,
            message: response.data?.message || 'Failed to retrieve shipping label from Shiprocket.',
            statusCode: 502,
          };
        }
      }

      // Update Shipment record
      await prisma.shipment.update({
        where: { id: activeShipment.id },
        data: { labelUrl },
      });

      if (activeShipment.vendorOrderId) {
        await prisma.vendorOrder
          .update({
            where: { id: activeShipment.vendorOrderId },
            data: { labelUrl },
          })
          .catch(() => {});
      }

      return {
        success: true,
        message: 'Shipping label generated successfully.',
        statusCode: 200,
        data: {
          ...labelMetadata,
          orderId: activeShipment.masterOrderId,
          orderNumber: activeShipment.shipmentNumber,
          vendorOrderNumber,
          shiprocketShipmentId:
            activeShipment.shiprocketShipmentId || activeShipment.bharatshipOrderId || 'BHARATSHIP',
          awbCode: activeShipment.awbCode || 'N/A',
          courierName: activeShipment.courierName || 'Standard Courier',
          labelUrl,
          downloadUrl: labelUrl,
          generatedAt: new Date().toISOString(),
          isStoredUrl: false,
          isDevFallback: false,
        },
      };
    } catch (error: any) {
      ShiprocketLogger.error('[LABEL_GENERATE_ERROR]', undefined, { error: error.message });
      return {
        success: false,
        message: error.message || 'Error generating shipping label.',
        statusCode: 500,
      };
    }
  }

  /**
   * Universal Order / Shipment / VendorOrder Label Helper
   */
  static async generateLabelForOrder(
    orderIdOrNumber: string,
    options?: GenerateLabelOptions,
  ): Promise<StandardShippingResponse<ShippingLabelResult>> {
    // 1. Direct Shipment search
    const directShipment = await prisma.shipment.findFirst({
      where: {
        OR: [
          { id: orderIdOrNumber },
          { shipmentNumber: orderIdOrNumber },
          { vendorOrderId: orderIdOrNumber },
        ],
      },
    });

    if (directShipment) {
      return this.generateLabelForShipment(directShipment.id, options);
    }

    // 2. VendorOrder lookup
    const vendorOrder = await prisma.vendorOrder.findFirst({
      where: {
        OR: [{ id: orderIdOrNumber }, { vendorOrderNumber: orderIdOrNumber }],
      },
      include: { shipments: true },
    });

    if (vendorOrder) {
      if (vendorOrder.shipments?.[0]) {
        return this.generateLabelForShipment(vendorOrder.shipments[0].id, options);
      }
      // If vendor order exists but has no shipments yet, auto-create shipments
      const { MultiSellerShipmentService } = await import('./multi-seller-shipment.service');
      const createdShipments = await MultiSellerShipmentService.createShipmentsForOrder(
        vendorOrder.masterOrderId,
      );
      const matching =
        createdShipments.find((s) => s.vendorOrderId === vendorOrder.id) || createdShipments[0];
      if (matching) {
        return this.generateLabelForShipment(matching.id, options);
      }
    }

    // 3. Master Order lookup
    const order = await prisma.order.findFirst({
      where: { OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }] },
      include: { shipments: true },
    });

    if (!order) {
      // Demo / Offline Preview Fallback:
      // Supports instant printing & verification for demo vendor orders (ord_01, ord_02, ord_03)
      if (
        orderIdOrNumber.startsWith('ord_') ||
        orderIdOrNumber.startsWith('demo_') ||
        process.env.NODE_ENV !== 'production'
      ) {
        const demoAwb =
          orderIdOrNumber === 'ord_01'
            ? 'SR-DELIV-882910'
            : orderIdOrNumber === 'ord_02'
              ? 'SR-BLUEDART-991204'
              : 'SR-DELHIV-901234';

        const demoCustomer =
          orderIdOrNumber === 'ord_01'
            ? {
                name: 'Jatin Dreamrs',
                city: 'Rupnagar',
                address: 'Ward No 4, Anandpur Sahib Road, Rupnagar, Punjab - 140001',
                phone: '+91 98888 23145',
              }
            : orderIdOrNumber === 'ord_02'
              ? {
                  name: 'Priya Sharma',
                  city: 'Jaipur',
                  address: 'Plot 42, Malviya Nagar, Jaipur, Rajasthan - 302017',
                  phone: '+91 97722 55431',
                }
              : {
                  name: 'Ananya Verma',
                  city: 'Karnal',
                  address: 'Sector 14, Urban Estate, Karnal, Haryana - 132001',
                  phone: '+91 94160 88219',
                };

        const demoNumber =
          orderIdOrNumber === 'ord_01'
            ? 'NC-157100-7206-k5n3'
            : orderIdOrNumber === 'ord_02'
              ? 'NC-505188-8929-k5n3'
              : `NC-ORD-${orderIdOrNumber}`;

        const demoAmount =
          orderIdOrNumber === 'ord_01' ? 18999 : orderIdOrNumber === 'ord_02' ? 9499 : 4999;

        return {
          success: true,
          message: 'Shipping label generated successfully (Preview Mode).',
          statusCode: 200,
          data: {
            orderId: orderIdOrNumber,
            orderNumber: demoNumber,
            shiprocketShipmentId: 'SR-DEMO-998822',
            awbCode: demoAwb,
            courierName: 'Delhivery Surface Express',
            labelUrl: `/api/v1/shipping/label/${orderIdOrNumber}?preview=true`,
            downloadUrl: `/api/v1/shipping/label/${orderIdOrNumber}?download=true`,
            generatedAt: new Date().toISOString(),
            isStoredUrl: false,
            isDevFallback: true,
            customerName: demoCustomer.name,
            customerCity: demoCustomer.city,
            customerAddress: demoCustomer.address,
            customerPhone: demoCustomer.phone,
            sellerName: 'JiivaaKart Partner Store',
            sellerCity: 'Fatehabad, Haryana - 125050',
            totalAmount: demoAmount,
            paymentMethod: 'PREPAID',
            itemsCount: orderIdOrNumber === 'ord_01' ? 2 : 1,
          },
        };
      }

      return { success: false, message: 'Order or shipment not found.', statusCode: 404 };
    }

    if (!order.shipments || order.shipments.length === 0) {
      const { MultiSellerShipmentService } = await import('./multi-seller-shipment.service');
      const createdShipments = await MultiSellerShipmentService.createShipmentsForOrder(order.id);
      if (createdShipments && createdShipments.length > 0) {
        return this.generateLabelForShipment(createdShipments[0].id, options);
      }
      return { success: false, message: 'No shipments found for this order.', statusCode: 404 };
    }

    return this.generateLabelForShipment(order.shipments[0].id, options);
  }

  /**
   * Retrieves label details for a shipment or order.
   */
  static async getLabelDetails(orderIdOrNumber: string) {
    return this.generateLabelForOrder(orderIdOrNumber, { forceRefresh: false });
  }
}
