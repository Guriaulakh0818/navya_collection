import { prisma } from '@/lib/prisma';

let complianceSchemaSynced = false;
let syncPromise: Promise<void> | null = null;

/**
 * Idempotently ensures compliance columns (`udyamNumber`) exist in PostgreSQL
 * on `seller_profiles` and `shops`, preventing Prisma P2022 errors on production
 * environments where `prisma db push` runs asynchronously after deploy.
 */
export async function ensureSellerComplianceSchema(): Promise<void> {
  if (complianceSchemaSynced) return;
  if (syncPromise) return syncPromise;

  syncPromise = (async () => {
    try {
      try {
        await prisma.$queryRawUnsafe(`SELECT "udyamNumber" FROM "shops" LIMIT 1`);
        await prisma.$queryRawUnsafe(`SELECT "udyamNumber" FROM "seller_profiles" LIMIT 1`);
        complianceSchemaSynced = true;
        return;
      } catch {
        // Column missing — execute idempotent DDL below
      }

      await prisma.$executeRawUnsafe(
        `ALTER TABLE "seller_profiles" ADD COLUMN IF NOT EXISTS "udyamNumber" TEXT`,
      );
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "shops" ADD COLUMN IF NOT EXISTS "udyamNumber" TEXT`,
      );
      complianceSchemaSynced = true;
    } catch (error) {
      console.warn('⚠️ Non-fatal ensureSellerComplianceSchema warning:', error);
    } finally {
      syncPromise = null;
    }
  })();

  return syncPromise;
}
