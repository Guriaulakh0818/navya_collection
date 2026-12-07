import { prisma } from '@/lib/prisma';

let shippingSchemaSynced = false;
let syncPromise: Promise<void> | null = null;

/**
 * Idempotently ensures BharatShip shipping columns exist in PostgreSQL
 * on `shops`, `pickup_locations`, and `shipments`.
 */
export async function ensureBharatShipShippingSchema(): Promise<void> {
  if (shippingSchemaSynced) return;
  if (syncPromise) return syncPromise;

  syncPromise = (async () => {
    try {
      try {
        await prisma.$queryRawUnsafe(
          `SELECT "bharatshipWarehouseName", "bharatshipWarehouseId" FROM "shops" LIMIT 1`,
        );
        await prisma.$queryRawUnsafe(
          `SELECT "bharatshipWarehouseName", "bharatshipWarehouseId", "bharatshipStatus" FROM "pickup_locations" LIMIT 1`,
        );
        await prisma.$queryRawUnsafe(
          `SELECT "logisticsProvider", "bharatshipOrderId" FROM "shipments" LIMIT 1`,
        );
        shippingSchemaSynced = true;
        return;
      } catch {
        // Missing columns — proceed with idempotent DDL
      }

      await prisma.$executeRawUnsafe(
        `ALTER TABLE "shops" ADD COLUMN IF NOT EXISTS "bharatshipWarehouseName" TEXT`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "shops" ADD COLUMN IF NOT EXISTS "bharatshipWarehouseId" TEXT`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "pickup_locations" ADD COLUMN IF NOT EXISTS "bharatshipWarehouseName" TEXT`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "pickup_locations" ADD COLUMN IF NOT EXISTS "bharatshipWarehouseId" TEXT`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "pickup_locations" ADD COLUMN IF NOT EXISTS "bharatshipStatus" TEXT DEFAULT 'PENDING'`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "pickup_locations" ADD COLUMN IF NOT EXISTS "bharatshipResponse" JSONB`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "logisticsProvider" TEXT DEFAULT 'BHARATSHIP'`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "bharatshipOrderId" TEXT`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "bharatshipResponse" JSONB`,
      );
      shippingSchemaSynced = true;
    } catch (error) {
      console.warn('⚠️ Non-fatal ensureBharatShipShippingSchema warning:', error);
    } finally {
      syncPromise = null;
    }
  })();

  return syncPromise;
}
