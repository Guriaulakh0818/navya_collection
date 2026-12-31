import { NextRequest, NextResponse } from 'next/server';

import { ensureOrderSchemaSynced } from '@/backend/lib/order-schema-guard';
import { getAdminUser } from '@/backend/lib/session';
import { ensureBharatShipShippingSchema } from '@/backend/lib/shipping-schema-guard';
import { getShiprocketMetrics } from '@/backend/lib/shiprocket';
import { getBharatShipTokenStatus } from '@/backend/services/shipping/bharatship-auth';
import { extractSupersededBharatShipRefs } from '@/backend/services/shipping/bharatship-order.service';
import { ShippingStatusSyncService } from '@/backend/services/shipping/shipping-status-sync.service';
import { prisma } from '@/lib/prisma';
import { BHARATSHIP_CONFIG } from '@/shared/config/bharatship';
import { LOGISTICS_PROVIDER_CONFIG } from '@/shared/config/logistics-provider';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/shipping
 * Returns all marketplace shipments, logistics statistics, and BharatShip/Shiprocket connection health.
 */
export async function GET(request: NextRequest) {
  try {
    const currentUser = await getAdminUser();
    if (
      !currentUser ||
      !['ADMIN', 'SUPER_ADMIN', 'OWNER', 'SUPERVISOR'].includes(
        (currentUser.role || '').toUpperCase(),
      )
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    await Promise.all([
      ensureBharatShipShippingSchema(),
      ensureOrderSchemaSynced().catch(() => {}),
      Promise.race([
        ShippingStatusSyncService.syncIfStale(),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]).catch(() => {}),
    ]);
    const isBharatShipPrimary = LOGISTICS_PROVIDER_CONFIG.primary === 'BHARATSHIP';

    const { searchParams } = new URL(request.url);
    const shopId = searchParams.get('shopId');
    const status = searchParams.get('status');
    const paymentMethod = searchParams.get('paymentMethod');
    const query = (searchParams.get('q') || '').trim();
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '50', 10), 1), 100);

    const where: any = {};

    if (shopId && shopId !== 'ALL') {
      where.shopId = shopId;
    }

    if (status && status !== 'ALL') {
      where.status = status;
    }

    if (paymentMethod && paymentMethod !== 'ALL') {
      where.paymentMethod = paymentMethod;
    }

    if (query) {
      where.OR = [
        { shipmentNumber: { contains: query, mode: 'insensitive' } },
        { awbCode: { contains: query, mode: 'insensitive' } },
        { masterOrder: { orderNumber: { contains: query, mode: 'insensitive' } } },
        { shop: { name: { contains: query, mode: 'insensitive' } } },
        { shop: { shopCode: { contains: query, mode: 'insensitive' } } },
      ];
    }

    // Run Shipments, Shops, and all 6 Counts in parallel for sub-second performance
    const [
      shipments,
      shops,
      totalShipments,
      inTransitCount,
      deliveredCount,
      rtoCount,
      totalPickupLocations,
      connectedPickupLocations,
    ] = await Promise.all([
      prisma.shipment
        .findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          include: {
            shop: {
              select: {
                id: true,
                shopCode: true,
                name: true,
                fullAddress: true,
                city: true,
                state: true,
                pincode: true,
                owner: {
                  select: {
                    id: true,
                    name: true,
                    email: true,
                    mobile: true,
                  },
                },
                pickupLocations: {
                  select: {
                    id: true,
                    locationCode: true,
                    name: true,
                    addressLine1: true,
                    city: true,
                    state: true,
                    pincode: true,
                    contactName: true,
                    contactPhone: true,
                    shiprocketStatus: true,
                    bharatshipWarehouseId: true,
                    bharatshipWarehouseName: true,
                    bharatshipStatus: true,
                    isPrimary: true,
                  },
                },
              },
            },
            masterOrder: {
              select: {
                orderNumber: true,
                paymentStatus: true,
                paymentMethod: true,
                user: { select: { name: true, email: true, mobile: true } },
              },
            },
            vendorOrder: {
              select: {
                id: true,
                vendorOrderNumber: true,
                sellerShippingDate: true,
                sellerPickupSlot: true,
                shippingDateSetAt: true,
                lastSellerReminderAt: true,
              },
            },
            pickupLocation: {
              select: {
                id: true,
                locationCode: true,
                name: true,
                addressLine1: true,
                city: true,
                state: true,
                pincode: true,
                contactName: true,
                contactPhone: true,
                shiprocketStatus: true,
                bharatshipWarehouseId: true,
                bharatshipWarehouseName: true,
                bharatshipStatus: true,
              },
            },
            items: true,
            trackingEvents: {
              orderBy: { eventTimestamp: 'desc' },
              take: 3,
            },
          },
        })
        .catch(() => []),

      prisma.shop
        .findMany({
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            shopCode: true,
            name: true,
            slug: true,
            phone: true,
            email: true,
            fullAddress: true,
            city: true,
            state: true,
            pincode: true,
            bankAccountHolder: true,
            shiprocketPickupName: true,
            bharatshipWarehouseId: true,
            bharatshipWarehouseName: true,
            status: true,
            owner: {
              select: {
                id: true,
                name: true,
                email: true,
                mobile: true,
              },
            },
            sellerProfile: {
              select: {
                businessName: true,
                legalName: true,
              },
            },
            pickupLocations: {
              select: {
                id: true,
                locationCode: true,
                name: true,
                addressLine1: true,
                city: true,
                state: true,
                pincode: true,
                contactName: true,
                contactPhone: true,
                contactEmail: true,
                shiprocketPickupName: true,
                shiprocketStatus: true,
                shiprocketResponse: true,
                bharatshipWarehouseId: true,
                bharatshipWarehouseName: true,
                bharatshipStatus: true,
                bharatshipResponse: true,
                isPrimary: true,
                updatedAt: true,
              },
            },
          },
        })
        .catch(() => []),

      prisma.shipment.count().catch(() => 0),
      prisma.shipment
        .count({
          where: { status: { in: ['IN_TRANSIT', 'SHIPPED', 'OUT_FOR_DELIVERY', 'PICKED_UP'] } },
        })
        .catch(() => 0),
      prisma.shipment
        .count({
          where: { status: 'DELIVERED' },
        })
        .catch(() => 0),
      prisma.shipment
        .count({
          where: { status: { in: ['RTO_INITIATED', 'RTO_DELIVERED', 'RETURNED', 'CANCELLED'] } },
        })
        .catch(() => 0),
      prisma.pickupLocation.count().catch(() => 0),
      prisma.pickupLocation
        .count({
          where: isBharatShipPrimary
            ? { bharatshipStatus: 'CONNECTED' }
            : { shiprocketStatus: 'CONNECTED' },
        })
        .catch(() => 0),
    ]);

    // Enrich shipments with live shop details and primary pickup location
    const enrichedShipments = (shipments || []).map((shp: any) => {
      const activeShop = shp.shop;
      const primaryPickup =
        activeShop?.pickupLocations?.find((p: any) => p.isPrimary) ||
        activeShop?.pickupLocations?.[0] ||
        shp.pickupLocation;

      const shopName = activeShop?.name || (shp.pickupAddressSnapshot as any)?.shopName || 'Shop';
      const shopCode = activeShop?.shopCode || (shp.pickupAddressSnapshot as any)?.shopCode || '';
      const addressLine1 =
        primaryPickup?.addressLine1 ||
        activeShop?.fullAddress ||
        (shp.pickupAddressSnapshot as any)?.addressLine1 ||
        '';
      const city =
        primaryPickup?.city || activeShop?.city || (shp.pickupAddressSnapshot as any)?.city || '';
      const state =
        primaryPickup?.state ||
        activeShop?.state ||
        (shp.pickupAddressSnapshot as any)?.state ||
        '';
      const pincode =
        primaryPickup?.pincode ||
        activeShop?.pincode ||
        (shp.pickupAddressSnapshot as any)?.pincode ||
        '';
      const contactName =
        primaryPickup?.contactName ||
        activeShop?.owner?.name ||
        (shp.pickupAddressSnapshot as any)?.contactName ||
        '';
      const contactPhone =
        primaryPickup?.contactPhone ||
        activeShop?.owner?.mobile ||
        (shp.pickupAddressSnapshot as any)?.contactPhone ||
        '';

      const rebookRefs = extractSupersededBharatShipRefs(shp.bharatshipResponse);

      return {
        ...shp,
        rebookAttempt: rebookRefs.rebookAttempt,
        rebookClientOrderId: rebookRefs.rebookClientOrderId,
        rebookHistory: rebookRefs.rebookHistory,
        createdAt: shp.createdAt ? new Date(shp.createdAt).toISOString() : new Date().toISOString(),
        shop: activeShop
          ? {
              ...activeShop,
              shopCode,
              name: shopName,
              fullAddress: addressLine1,
              city,
              state,
              pincode,
            }
          : null,
        pickupAddressSnapshot: {
          ...(typeof shp.pickupAddressSnapshot === 'object' && shp.pickupAddressSnapshot !== null
            ? shp.pickupAddressSnapshot
            : {}),
          shopName,
          shopCode,
          addressLine1,
          city,
          state,
          pincode,
          contactName,
          contactPhone,
        },
      };
    });

    // Logistics API Connection Health (BharatShip Primary + Shiprocket Secondary)
    const hasCredentials = Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);
    const hasBharatShipCredentials = Boolean(
      process.env.BHARATSHIP_EMAIL && process.env.BHARATSHIP_PASSWORD,
    );
    const metrics = getShiprocketMetrics();
    const bharatshipTokenStatus = getBharatShipTokenStatus();
    const latestTrackingEvent = await prisma.shipmentTrackingEvent
      .findFirst({
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true, status: true },
      })
      .catch(() => null);

    return NextResponse.json({
      success: true,
      data: {
        shipments: enrichedShipments,
        shops: shops || [],
        stats: {
          totalShipments,
          inTransitCount,
          deliveredCount,
          rtoCount,
          totalPickupLocations,
          connectedPickupLocations,
        },
        logisticsHealth: {
          primaryProvider: LOGISTICS_PROVIDER_CONFIG.primary,
          secondaryProvider: LOGISTICS_PROVIDER_CONFIG.secondary,
          autoFallbackEnabled: LOGISTICS_PROVIDER_CONFIG.autoFallbackEnabled,
          primaryLabel: isBharatShipPrimary ? 'BharatShip' : 'Shiprocket',
          webhookEndpoint: isBharatShipPrimary
            ? '/api/v1/webhooks/logistics'
            : '/api/v1/webhooks/shiprocket',
          bharatship: {
            isConfigured: hasBharatShipCredentials,
            status: hasBharatShipCredentials ? 'ACTIVE' : 'PENDING_CREDENTIALS',
            baseUrl: BHARATSHIP_CONFIG.baseUrl,
            lastTrackingSyncAt: latestTrackingEvent?.createdAt?.toISOString() || null,
            lastTrackingStatus: latestTrackingEvent?.status || null,
            ...bharatshipTokenStatus,
          },
          shiprocket: {
            isConfigured: hasCredentials,
            status: hasCredentials ? 'ACTIVE' : 'PENDING_CREDENTIALS',
            metrics,
          },
        },
        shiprocketHealth: {
          isConfigured: isBharatShipPrimary ? hasBharatShipCredentials : hasCredentials,
          status: (isBharatShipPrimary ? hasBharatShipCredentials : hasCredentials)
            ? 'ACTIVE'
            : 'PENDING_CREDENTIALS',
          metrics,
        },
      },
    });
  } catch (error: any) {
    console.error('❌ GET Admin Shipping Error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to load shipping data.' },
      { status: 500 },
    );
  }
}

/**
 * POST /api/v1/admin/shipping
 * Supports administrative actions like syncing all shop pickup locations to Shiprocket.
 */
export async function POST(request: NextRequest) {
  try {
    const currentUser = await getAdminUser();
    if (
      !currentUser ||
      !['ADMIN', 'SUPER_ADMIN', 'OWNER', 'SUPERVISOR'].includes(
        (currentUser.role || '').toUpperCase(),
      )
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const { action, pickupLocationId, shopId } = body;

    const { PickupLocationService } =
      await import('@/backend/services/shipping/pickup-location.service');

    const primaryLabel =
      LOGISTICS_PROVIDER_CONFIG.primary === 'BHARATSHIP' ? 'BharatShip' : 'Shiprocket';

    if (action === 'SYNC_ALL_PICKUP_LOCATIONS') {
      const syncResult = await PickupLocationService.syncAllShopPickupLocations();
      return NextResponse.json({
        success: syncResult.success,
        message: syncResult.success
          ? `Successfully synced all ${syncResult.synced} shop pickup locations to ${primaryLabel}!`
          : `Synced ${syncResult.synced} of ${syncResult.totalShops} pickup locations to ${primaryLabel}. ${syncResult.details?.[0]?.message || 'Some failed.'}`,
        data: syncResult,
      });
    }

    if (action === 'PUSH_SHOP_PICKUP_LOCATION' && shopId) {
      const singleSync = await PickupLocationService.syncShopPickupLocation(shopId);
      return NextResponse.json({
        success: singleSync.success,
        message: singleSync.message,
        data: singleSync,
      });
    }

    if (action === 'REGISTER_PICKUP_LOCATION' && pickupLocationId) {
      const regResult = await PickupLocationService.registerWithPrimaryProvider(pickupLocationId);
      return NextResponse.json(regResult);
    }

    if (action === 'DISPATCH_SHIPMENT' && body.shipmentId) {
      const { MultiSellerShipmentService } =
        await import('@/backend/services/shipping/multi-seller-shipment.service');
      const dispatchResult = await MultiSellerShipmentService.dispatchShipmentToPrimaryProvider(
        body.shipmentId,
        { bypassCodVerification: true },
      );
      return NextResponse.json(dispatchResult);
    }

    if (action === 'REBOOK_SHIPMENT' && body.shipmentId) {
      const { MultiSellerShipmentService } =
        await import('@/backend/services/shipping/multi-seller-shipment.service');
      const expressParam =
        body.express === 'air' || body.express === 'surface' ? body.express : undefined;
      const rebookResult = await MultiSellerShipmentService.rebookShipmentOnBharatShip(
        String(body.shipmentId),
        {
          express: expressParam,
          courierCode: body.courierCode ? String(body.courierCode).trim() : undefined,
          reason: body.reason ? String(body.reason).trim().slice(0, 200) : undefined,
          cancelOldAwbFirst: body.cancelOldAwbFirst !== false,
          bypassCodVerification: true,
          adminUserId: currentUser.id,
        },
      );
      return NextResponse.json(rebookResult, { status: rebookResult.success ? 200 : 400 });
    }

    if (action === 'INITIATE_RTO' && body.shipmentId) {
      const { RtoService } = await import('@/backend/services/shipping/rto.service');
      const initiated = await RtoService.registerRtoInitiated({
        shipmentId: body.shipmentId,
        reason: body.reason,
        rtoShipmentId: body.rtoShipmentId,
      });
      return NextResponse.json({
        success: true,
        message: 'RTO initiated successfully.',
        data: initiated,
      });
    }

    if (action === 'SYNC_TRACKING') {
      if (body.shipmentId) {
        const res = await ShippingStatusSyncService.syncSingleFromBharatShip(
          String(body.shipmentId),
        );
        return NextResponse.json(res, { status: res.success ? 200 : 400 });
      }
      const bulk = await ShippingStatusSyncService.syncActiveBharatShipShipments({ limit: 50 });
      return NextResponse.json({
        success: true,
        message: `Synced ${bulk.checkedCount} active BharatShip shipment(s); updated ${bulk.updatedCount}.`,
        data: bulk,
      });
    }

    return NextResponse.json(
      { success: false, message: 'Unknown action specified.' },
      { status: 400 },
    );
  } catch (error: any) {
    console.error('❌ POST Admin Shipping Error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to execute shipping action.' },
      { status: 500 },
    );
  }
}
