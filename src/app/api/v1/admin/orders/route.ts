import { NextRequest, NextResponse } from 'next/server';

import { ensureOrderSchemaSynced } from '@/backend/lib/order-schema-guard';
import { getAdminUser } from '@/backend/lib/session';
import { Founding50Service } from '@/backend/services/founding-50.service';
import { LoyaltyService } from '@/backend/services/loyalty.service';
import { OrderEmailNotificationService } from '@/backend/services/order-email.service';
import { extractSupersededBharatShipRefs } from '@/backend/services/shipping/bharatship-order.service';
import { MultiSellerShipmentService } from '@/backend/services/shipping/multi-seller-shipment.service';
import { PickupService } from '@/backend/services/shipping/pickup.service';
import { ShippingStatusSyncService } from '@/backend/services/shipping/shipping-status-sync.service';
import { TrackingService } from '@/backend/services/shipping/tracking.service';
import { prisma } from '@/lib/prisma';
import { LOGISTICS_PROVIDER_CONFIG } from '@/shared/config/logistics-provider';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/orders
 * Fetches all real marketplace orders from Prisma DB for Admin Fulfillment & Governance.
 */
export async function GET(request: NextRequest) {
  try {
    const admin = await getAdminUser(request);
    if (
      !admin ||
      !['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes((admin.role || '').toUpperCase())
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin credentials required.' },
        { status: 403 },
      );
    }

    await ensureOrderSchemaSynced().catch(() => {});

    // Auto-sync stale BharatShip shipments (max once per 5 min, 2.5s bound)
    await Promise.race([
      ShippingStatusSyncService.syncIfStale(),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]).catch(() => {});

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim();
    const statusFilter = searchParams.get('status') || 'ALL';
    const pickupFilter = searchParams.get('pickupFilter') || 'ALL';
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '50', 10), 1), 100);
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10), 1);
    const skip = (page - 1) * limit;

    const where: any = {};
    if (statusFilter !== 'ALL') {
      where.orderStatus = statusFilter;
    }
    if (pickupFilter === 'DATE_SET') {
      where.vendorOrders = { some: { sellerShippingDate: { not: null } } };
    } else if (pickupFilter === 'AWAITING_DATE') {
      where.orderStatus = { in: ['PENDING', 'CONFIRMED', 'PROCESSING'] };
      where.vendorOrders = { some: { sellerShippingDate: null } };
    } else if (pickupFilter === 'TODAY') {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date();
      endOfDay.setHours(23, 59, 59, 999);
      where.vendorOrders = {
        some: {
          sellerShippingDate: { gte: startOfDay, lte: endOfDay },
        },
      };
    }
    if (search) {
      where.OR = [
        { orderNumber: { contains: search, mode: 'insensitive' } },
        { user: { name: { contains: search, mode: 'insensitive' } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
        { address: { fullName: { contains: search, mode: 'insensitive' } } },
        { address: { mobile: { contains: search, mode: 'insensitive' } } },
        { items: { some: { name: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    // 1. Fetch aggregate metrics (count and revenue in one consistent query)
    const [orderStats, directCount] = await Promise.all([
      prisma.order
        .aggregate({
          where,
          _count: { id: true },
          _sum: { totalAmount: true },
        })
        .catch((err) => {
          console.warn('⚠️ Order aggregate failed:', err?.message);
          return { _count: { id: 0 }, _sum: { totalAmount: 0 } };
        }),
      prisma.order.count({ where }).catch(() => 0),
    ]);

    // 2. Fetch orders with multi-stage relation fallback
    let ordersList: any[] = [];
    try {
      ordersList = await prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          user: { select: { id: true, name: true, email: true, mobile: true } },
          address: true,
          items: {
            include: {
              shop: { select: { id: true, name: true, slug: true } },
              variant: { select: { size: true, color: true, sku: true, imageUrl: true } },
              product: {
                select: {
                  name: true,
                  images: { take: 1, orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
                },
              },
            },
          },
          vendorOrders: {
            select: {
              id: true,
              vendorOrderNumber: true,
              shopId: true,
              status: true,
              shippingStatus: true,
              sellerShippingDate: true,
              sellerPickupSlot: true,
              shippingDateSetAt: true,
              lastSellerReminderAt: true,
              awbCode: true,
              courierName: true,
              shop: {
                select: {
                  id: true,
                  name: true,
                  fullAddress: true,
                  city: true,
                  state: true,
                  pincode: true,
                  phone: true,
                  email: true,
                  bharatshipWarehouseId: true,
                  pickupLocations: {
                    where: { isPrimary: true },
                    take: 1,
                    select: {
                      id: true,
                      addressLine1: true,
                      city: true,
                      state: true,
                      pincode: true,
                      bharatshipWarehouseId: true,
                      bharatshipStatus: true,
                    },
                  },
                },
              },
            },
          },
          shipments: {
            select: {
              id: true,
              shipmentNumber: true,
              vendorOrderId: true,
              shopId: true,
              status: true,
              trackingStatus: true,
              logisticsProvider: true,
              bharatshipOrderId: true,
              bharatshipResponse: true,
              shiprocketOrderId: true,
              awbCode: true,
              courierName: true,
              pickupScheduledDate: true,
            },
          },
        },
      });
    } catch (err: any) {
      console.warn(
        '⚠️ Full order include failed, attempting fallback with basic items include:',
        err?.message,
      );
      try {
        ordersList = await prisma.order.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit,
          include: {
            user: { select: { id: true, name: true, email: true, mobile: true } },
            address: true,
            items: {
              include: {
                shop: { select: { id: true, name: true, slug: true } },
              },
            },
          },
        });
      } catch (fallbackErr: any) {
        console.warn(
          '⚠️ Secondary order include failed, attempting basic items fetch:',
          fallbackErr?.message,
        );
        try {
          ordersList = await prisma.order.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip,
            take: limit,
            include: {
              user: { select: { id: true, name: true, email: true, mobile: true } },
              address: true,
              items: true,
            },
          });
        } catch {
          ordersList = await prisma.order
            .findMany({
              where,
              orderBy: { createdAt: 'desc' },
              skip,
              take: limit,
            })
            .catch(() => []);
        }
      }
    }

    const totalOrders = Math.max(
      Number(orderStats?._count?.id || directCount || 0),
      ordersList.length,
    );
    const totalRevenueAgg = orderStats;

    const formattedOrders = (ordersList || []).map((o: any) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: o.user?.name || o.address?.fullName || 'Customer',
      customerEmail: o.user?.email || 'N/A',
      customerPhone: o.address?.mobile || o.user?.mobile || 'N/A',
      itemCount: (o.items || []).reduce((sum: number, item: any) => sum + (item.quantity || 1), 0),
      shopNames: Array.from(new Set((o.items || []).map((i: any) => i.shop?.name).filter(Boolean))),
      totalAmount: Number(o.totalAmount || 0),
      discountAmount: Number(o.discountAmount || 0),
      shippingAmount: Number(o.shippingAmount || 0),
      finalAmount: Number(o.finalAmount || o.totalAmount || 0),
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod || 'COD',
      createdAt: o.createdAt ? new Date(o.createdAt).toISOString() : new Date().toISOString(),
      address: o.address
        ? {
            fullName: o.address.fullName,
            mobile: o.address.mobile,
            fullAddress: o.address.addressLine1,
            city: o.address.city,
            state: o.address.state,
            pincode: o.address.pincode,
          }
        : null,
      items: (o.items || []).map((item: any) => ({
        id: item.id,
        productId: item.productId,
        name: item.name || item.product?.name || 'Product',
        sku: item.variant?.sku || item.sku || undefined,
        size: item.variant?.size || undefined,
        color: item.variant?.color || undefined,
        price: Number(item.price || 0),
        quantity: item.quantity,
        total: Number(item.total || Number(item.price || 0) * Number(item.quantity || 1)),
        shopName: item.shop?.name || 'JiivaaKart Boutique',
        imageUrl: item.variant?.imageUrl || item.product?.images?.[0]?.imageUrl || undefined,
      })),
      vendorOrders: (o.vendorOrders || []).map((vo: any) => {
        const linkedShipment = (o.shipments || []).find(
          (s: any) => s.vendorOrderId === vo.id || s.shopId === vo.shopId,
        );
        const primaryPickup = vo.shop?.pickupLocations?.[0];
        return {
          id: vo.id,
          vendorOrderNumber: vo.vendorOrderNumber,
          shopId: vo.shopId,
          shopName: vo.shop?.name || 'JiivaaKart Boutique',
          status: vo.status,
          shippingStatus: vo.shippingStatus,
          sellerShippingDate: vo.sellerShippingDate
            ? new Date(vo.sellerShippingDate).toISOString()
            : linkedShipment?.pickupScheduledDate
              ? new Date(linkedShipment.pickupScheduledDate).toISOString()
              : null,
          sellerPickupSlot: vo.sellerPickupSlot || null,
          shippingDateSetAt: vo.shippingDateSetAt
            ? new Date(vo.shippingDateSetAt).toISOString()
            : null,
          lastSellerReminderAt: vo.lastSellerReminderAt
            ? new Date(vo.lastSellerReminderAt).toISOString()
            : null,
          pickupCity: primaryPickup?.city || vo.shop?.city || '',
          pickupState: primaryPickup?.state || vo.shop?.state || '',
          pickupPincode: primaryPickup?.pincode || vo.shop?.pincode || '',
          pickupAddress: primaryPickup?.addressLine1 || vo.shop?.fullAddress || '',
          hasWarehouse: Boolean(
            primaryPickup?.bharatshipWarehouseId || vo.shop?.bharatshipWarehouseId,
          ),
          shipment: linkedShipment
            ? (() => {
                const rebookRefs = extractSupersededBharatShipRefs(
                  linkedShipment.bharatshipResponse,
                );
                return {
                  id: linkedShipment.id,
                  shipmentNumber: linkedShipment.shipmentNumber,
                  status: linkedShipment.status,
                  logisticsProvider: linkedShipment.logisticsProvider || 'BHARATSHIP',
                  bharatshipOrderId: linkedShipment.bharatshipOrderId || null,
                  shiprocketOrderId: linkedShipment.shiprocketOrderId || null,
                  awbCode: linkedShipment.awbCode || vo.awbCode || null,
                  courierName: linkedShipment.courierName || vo.courierName || null,
                  pickupScheduledDate: linkedShipment.pickupScheduledDate
                    ? new Date(linkedShipment.pickupScheduledDate).toISOString()
                    : null,
                  rebookAttempt: rebookRefs.rebookAttempt,
                  rebookClientOrderId: rebookRefs.rebookClientOrderId,
                  rebookHistory: rebookRefs.rebookHistory,
                };
              })()
            : null,
        };
      }),
    }));

    return NextResponse.json({
      success: true,
      data: {
        stats: {
          totalOrders: Number(totalOrders || 0),
          totalRevenue: Number(totalRevenueAgg?._sum?.totalAmount || 0),
        },
        orders: formattedOrders,
        pagination: {
          page,
          limit,
          total: totalOrders,
          totalPages: Math.ceil(totalOrders / limit),
        },
      },
    });
  } catch (error: any) {
    console.error('❌ GET Admin Orders Error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to fetch orders.' },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/v1/admin/orders
 * Updates status of an order.
 */
export async function PATCH(request: NextRequest) {
  try {
    const admin = await getAdminUser(request);
    if (
      !admin ||
      !['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes((admin.role || '').toUpperCase())
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const { orderId, orderStatus, paymentStatus } = body;

    if (!orderId) {
      return NextResponse.json(
        { success: false, message: 'Order ID is required.' },
        { status: 400 },
      );
    }

    const updateData: any = {};
    if (orderStatus) {
      updateData.orderStatus = orderStatus;
      if (['SHIPPED', 'DELIVERED', 'CANCELLED'].includes(orderStatus)) {
        updateData.shippingStatus = orderStatus;
      } else if (orderStatus === 'PROCESSING') {
        updateData.shippingStatus = 'PACKED';
      }
    }
    if (paymentStatus) updateData.paymentStatus = paymentStatus;

    const updatedOrder = await prisma.order.update({
      where: { id: orderId },
      data: updateData,
    });

    if (orderStatus) {
      const targetShipmentStatus =
        orderStatus === 'DELIVERED'
          ? 'DELIVERED'
          : orderStatus === 'SHIPPED'
            ? 'IN_TRANSIT'
            : orderStatus === 'PROCESSING'
              ? 'PACKED'
              : orderStatus === 'CANCELLED'
                ? 'CANCELLED'
                : orderStatus === 'CONFIRMED'
                  ? 'CONFIRMED'
                  : null;

      await prisma.vendorOrder
        .updateMany({
          where: { masterOrderId: orderId },
          data: {
            status: orderStatus,
            ...(updateData.shippingStatus ? { shippingStatus: updateData.shippingStatus } : {}),
          },
        })
        .catch(() => {});

      if (targetShipmentStatus) {
        await prisma.shipment
          .updateMany({
            where: {
              masterOrderId: orderId,
              status: { notIn: ['DELIVERED', 'CANCELLED', 'RTO_DELIVERED'] },
            },
            data: {
              status: targetShipmentStatus,
              trackingStatus: targetShipmentStatus,
              ...(orderStatus === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
              ...(orderStatus === 'SHIPPED' ? { shippedAt: new Date() } : {}),
            },
          })
          .catch(() => {});
      }

      TrackingService.clearCache();
    }

    // Trigger customer email notification on status change asynchronously
    try {
      if (orderStatus) {
        OrderEmailNotificationService.notifyOrderStatusChanged(orderId, orderStatus).catch(
          () => {},
        );
      }
      if (orderStatus === 'DELIVERED') {
        LoyaltyService.processOrderDelivered(orderId).catch((err) => {
          console.warn('[AdminOrders] Loyalty cashback delivery error:', err);
        });
        Founding50Service.processMasterOrderDelivered(orderId).catch((err) => {
          console.warn('[AdminOrders] Founding 50 delivery milestone error:', err);
        });
      }
    } catch {
      // Non-blocking notification failure
    }

    return NextResponse.json({
      success: true,
      message: `Order #${updatedOrder.orderNumber} updated successfully.`,
      order: updatedOrder,
    });
  } catch (error: any) {
    console.error('❌ PATCH Admin Orders Error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to update order.' },
      { status: 500 },
    );
  }
}

/**
 * POST /api/v1/admin/orders
 * Admin actions:
 * - REMIND_SELLER_SHIPPING_DATE: Sends Brevo Email + SMS reminder to seller
 * - DISPATCH_PICKUP: Dispatches shipment to primary logistics provider (BharatShip / Shiprocket)
 */
export async function POST(request: NextRequest) {
  try {
    const admin = await getAdminUser(request);
    if (
      !admin ||
      !['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes((admin.role || '').toUpperCase())
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    await ensureOrderSchemaSynced().catch(() => {});
    const body = await request.json().catch(() => ({}));
    const { action, vendorOrderId, orderId, shipmentId } = body;

    if (action === 'REMIND_SELLER_SHIPPING_DATE') {
      let targetVendorOrderId = vendorOrderId;
      if (!targetVendorOrderId && orderId) {
        const firstVo = await prisma.vendorOrder.findFirst({
          where: { masterOrderId: orderId },
          select: { id: true },
        });
        targetVendorOrderId = firstVo?.id;
      }

      if (!targetVendorOrderId) {
        return NextResponse.json(
          { success: false, message: 'No vendor order found to notify seller.' },
          { status: 404 },
        );
      }

      const res =
        await OrderEmailNotificationService.sendSellerShippingDateReminder(targetVendorOrderId);
      return NextResponse.json(
        {
          success: res.success,
          message: res.message,
          data: res,
        },
        { status: res.success ? 200 : 400 },
      );
    }

    if (action === 'DISPATCH_PICKUP') {
      let targetShipment = shipmentId
        ? await prisma.shipment.findUnique({ where: { id: shipmentId } })
        : vendorOrderId
          ? await prisma.shipment.findFirst({ where: { vendorOrderId } })
          : orderId
            ? await prisma.shipment.findFirst({ where: { masterOrderId: orderId } })
            : null;

      // Auto-create shipment row if missing
      if (!targetShipment && (orderId || vendorOrderId)) {
        const vo = vendorOrderId
          ? await prisma.vendorOrder.findUnique({
              where: { id: vendorOrderId },
              select: { masterOrderId: true },
            })
          : null;
        const resolvedMasterId = orderId || vo?.masterOrderId;
        if (resolvedMasterId) {
          await MultiSellerShipmentService.createShipmentsForOrder(resolvedMasterId).catch(
            () => [],
          );
          targetShipment = vendorOrderId
            ? await prisma.shipment.findFirst({ where: { vendorOrderId } })
            : await prisma.shipment.findFirst({ where: { masterOrderId: resolvedMasterId } });
        }
      }

      if (!targetShipment) {
        return NextResponse.json(
          { success: false, message: 'No shipment record found for this order.' },
          { status: 404 },
        );
      }

      const dispatchRes = await MultiSellerShipmentService.dispatchShipmentToPrimaryProvider(
        targetShipment.id,
        { bypassCodVerification: true },
      );

      if (dispatchRes?.success && LOGISTICS_PROVIDER_CONFIG.primary === 'SHIPROCKET') {
        const pickupDateStr = targetShipment.pickupScheduledDate
          ? new Date(targetShipment.pickupScheduledDate).toISOString().split('T')[0]
          : undefined;
        await PickupService.schedulePickupForShipment(
          targetShipment.id,
          pickupDateStr ? { pickupDate: pickupDateStr } : undefined,
        ).catch(() => {});
      }

      return NextResponse.json(
        {
          success: Boolean(dispatchRes?.success),
          message:
            dispatchRes?.message ||
            (dispatchRes?.success ? 'Pickup dispatched to courier!' : 'Dispatch failed.'),
          data: dispatchRes,
        },
        { status: dispatchRes?.success ? 200 : 400 },
      );
    }

    if (action === 'REBOOK_BHARATSHIP') {
      let targetShipment = shipmentId
        ? await prisma.shipment.findUnique({ where: { id: shipmentId } })
        : vendorOrderId
          ? await prisma.shipment.findFirst({ where: { vendorOrderId } })
          : orderId
            ? await prisma.shipment.findFirst({ where: { masterOrderId: orderId } })
            : null;

      if (!targetShipment && (orderId || vendorOrderId)) {
        const vo = vendorOrderId
          ? await prisma.vendorOrder.findUnique({
              where: { id: vendorOrderId },
              select: { masterOrderId: true },
            })
          : null;
        const resolvedMasterId = orderId || vo?.masterOrderId;
        if (resolvedMasterId) {
          await MultiSellerShipmentService.createShipmentsForOrder(resolvedMasterId).catch(
            () => [],
          );
          targetShipment = vendorOrderId
            ? await prisma.shipment.findFirst({ where: { vendorOrderId } })
            : await prisma.shipment.findFirst({ where: { masterOrderId: resolvedMasterId } });
        }
      }

      if (!targetShipment) {
        return NextResponse.json(
          { success: false, message: 'No shipment record found for this order.' },
          { status: 404 },
        );
      }

      const expressParam =
        body.express === 'air' || body.express === 'surface' ? body.express : undefined;
      const rebookRes = await MultiSellerShipmentService.rebookShipmentOnBharatShip(
        targetShipment.id,
        {
          express: expressParam,
          courierCode: body.courierCode ? String(body.courierCode).trim() : undefined,
          reason: body.reason ? String(body.reason).trim().slice(0, 200) : undefined,
          cancelOldAwbFirst: body.cancelOldAwbFirst !== false,
          bypassCodVerification: true,
          adminUserId: admin.id,
        },
      );

      return NextResponse.json(
        {
          success: Boolean(rebookRes?.success),
          message:
            rebookRes?.message ||
            (rebookRes?.success
              ? 'Order rebooked on BharatShip with a new AWB!'
              : 'BharatShip rebook failed.'),
          data: rebookRes,
        },
        { status: rebookRes?.success ? 200 : 400 },
      );
    }

    if (action === 'SYNC_BHARATSHIP_TRACKING') {
      if (orderId || shipmentId || vendorOrderId) {
        const targetId = String(shipmentId || orderId || vendorOrderId);
        const res = await ShippingStatusSyncService.syncSingleFromBharatShip(targetId);
        return NextResponse.json(res, { status: res.success ? 200 : 400 });
      }
      const bulk = await ShippingStatusSyncService.syncActiveBharatShipShipments({ limit: 50 });
      return NextResponse.json({
        success: true,
        message: `Synced ${bulk.checkedCount} active shipment(s); ${bulk.updatedCount} updated.`,
        data: bulk,
      });
    }

    return NextResponse.json({ success: false, message: 'Unsupported action.' }, { status: 400 });
  } catch (error: any) {
    console.error('❌ POST Admin Orders Error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to execute admin order action.' },
      { status: 500 },
    );
  }
}
