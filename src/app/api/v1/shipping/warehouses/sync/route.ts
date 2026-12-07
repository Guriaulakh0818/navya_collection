import { NextResponse } from 'next/server';

import { getAdminUser } from '@/backend/lib/session';
import { ensureBharatShipShippingSchema } from '@/backend/lib/shipping-schema-guard';
import { PickupLocationService } from '@/backend/services/shipping/pickup-location.service';
import { prisma } from '@/lib/prisma';

/**
 * GET /api/v1/shipping/warehouses/sync
 * Admin overview of BharatShip warehouses & local PickupLocation connection status.
 */
export async function GET() {
  try {
    const admin = await getAdminUser();
    if (
      !admin ||
      !['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes(String(admin.role).toUpperCase())
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    await ensureBharatShipShippingSchema();

    const [locations, remote] = await Promise.all([
      prisma.pickupLocation.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          shopId: true,
          locationCode: true,
          bharatshipWarehouseId: true,
          bharatshipWarehouseName: true,
          bharatshipStatus: true,
          shop: { select: { name: true, city: true, state: true, pincode: true } },
        },
      }),
      PickupLocationService.listBharatShipWarehouses(),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        localSummary: {
          total: locations.length,
          connected: locations.filter((l) => l.bharatshipStatus === 'CONNECTED').length,
          pending: locations.filter((l) => l.bharatshipStatus === 'PENDING').length,
          failed: locations.filter((l) => l.bharatshipStatus === 'FAILED').length,
        },
        localLocations: locations,
        remoteWarehouses: remote.warehouses,
        remoteFetchSuccess: remote.success,
        remoteMessage: remote.message,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to check warehouse sync status.' },
      { status: 500 },
    );
  }
}

/**
 * POST /api/v1/shipping/warehouses/sync
 * Admin bulk action: registers & links all existing seller pickup locations on BharatShip.
 */
export async function POST() {
  try {
    const admin = await getAdminUser();
    if (!admin || !['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(String(admin.role).toUpperCase())) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin access required.' },
        { status: 403 },
      );
    }

    await ensureBharatShipShippingSchema();
    const syncResult = await PickupLocationService.syncAllShopPickupLocations();

    return NextResponse.json(
      {
        success: syncResult.success,
        message: `Synced ${syncResult.synced} of ${syncResult.totalShops} shop pickup locations.`,
        data: syncResult,
      },
      { status: 200 },
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to sync warehouses with BharatShip.' },
      { status: 500 },
    );
  }
}
