import { prisma } from '@/lib/prisma';

let complianceSchemaSynced = false;
let syncPromise: Promise<void> | null = null;

/**
 * Idempotently ensures seller KYC & tax compliance columns (`udyamNumber`, `enrollmentId`,
 * `enrollmentCertificateUrl`, `cancelledChequeUrl`, `digitalSignatureUrl`) exist in PostgreSQL
 * on `seller_profiles` and `shops`, preventing Prisma P2022 errors on production environments.
 */
export async function ensureSellerComplianceSchema(): Promise<void> {
  if (complianceSchemaSynced) return;
  if (syncPromise) return syncPromise;

  syncPromise = (async () => {
    try {
      try {
        await prisma.$queryRawUnsafe(
          `SELECT "udyamNumber", "enrollmentId", "enrollmentCertificateUrl", "cancelledChequeUrl", "digitalSignatureUrl", "upiId" FROM "shops" LIMIT 1`,
        );
        await prisma.$queryRawUnsafe(
          `SELECT "udyamNumber", "enrollmentId", "enrollmentCertificateUrl", "cancelledChequeUrl", "digitalSignatureUrl", "upiId", "onboardingEncryptedPassword" FROM "seller_profiles" LIMIT 1`,
        );
        complianceSchemaSynced = true;
        return;
      } catch {
        // Column missing — execute idempotent DDL below
      }

      const ddlColumns = [
        'udyamNumber',
        'enrollmentId',
        'enrollmentCertificateUrl',
        'cancelledChequeUrl',
        'digitalSignatureUrl',
        'upiId',
      ];

      for (const col of ddlColumns) {
        await prisma.$executeRawUnsafe(
          `ALTER TABLE "seller_profiles" ADD COLUMN IF NOT EXISTS "${col}" TEXT`,
        );
        await prisma.$executeRawUnsafe(
          `ALTER TABLE "shops" ADD COLUMN IF NOT EXISTS "${col}" TEXT`,
        );
      }

      await prisma.$executeRawUnsafe(
        `ALTER TABLE "seller_profiles" ADD COLUMN IF NOT EXISTS "onboardingEncryptedPassword" TEXT`,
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
