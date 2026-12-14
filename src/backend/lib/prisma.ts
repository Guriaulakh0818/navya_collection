import { PrismaClient } from '@prisma/client';

import { validateEnvironment } from '../security/env.config';

// Guarantee that database environment safety guards are active
validateEnvironment();

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  productPaymentColumnSynced?: boolean;
  productPaymentColumnPromise?: Promise<void> | null;
};

function attachProductPaymentGuard(client: PrismaClient): PrismaClient {
  if (typeof (client as any).$use !== 'function') return client;

  (client as any).$use(async (params: any, next: (p: any) => Promise<any>) => {
    if (
      params.model === 'Product' &&
      !globalForPrisma.productPaymentColumnSynced &&
      params.action !== 'executeRaw' &&
      params.action !== 'queryRaw'
    ) {
      if (!globalForPrisma.productPaymentColumnPromise) {
        globalForPrisma.productPaymentColumnPromise = (async () => {
          try {
            await client.$queryRawUnsafe(`SELECT "paymentMode" FROM "products" LIMIT 1`);
            globalForPrisma.productPaymentColumnSynced = true;
          } catch {
            try {
              await client.$executeRawUnsafe(
                `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "paymentMode" TEXT NOT NULL DEFAULT 'BOTH';`,
              );
              globalForPrisma.productPaymentColumnSynced = true;
            } catch (ddlErr) {
              console.warn('[PRISMA_PRODUCT_PAYMENT_GUARD_WARN]', ddlErr);
            }
          } finally {
            globalForPrisma.productPaymentColumnPromise = null;
          }
        })();
      }
      await globalForPrisma.productPaymentColumnPromise;
    }
    return next(params);
  });

  return client;
}

export const prisma = globalForPrisma.prisma ?? attachProductPaymentGuard(new PrismaClient());

// Persist Prisma singleton globally across warm lambda containers and dev HMR
// to strictly prevent PostgreSQL connection pool exhaustion and memory leaks.
globalForPrisma.prisma = prisma;
