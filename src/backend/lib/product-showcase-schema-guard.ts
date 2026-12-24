import { prisma } from '@/lib/prisma';

const globalForShowcaseSchema = globalThis as unknown as {
  __productShowcaseSchemaSynced?: boolean;
  __productShowcaseSchemaPromise?: Promise<void> | null;
};

/**
 * Idempotently adds Admin Variant Showcase & High-Stock Boost columns on `products`
 * and `product_variants` tables so production queries never fail on older schemas.
 */
export async function ensureProductShowcaseSchema(force = false): Promise<void> {
  if (globalForShowcaseSchema.__productShowcaseSchemaSynced && !force) return;
  if (globalForShowcaseSchema.__productShowcaseSchemaPromise && !force) {
    return globalForShowcaseSchema.__productShowcaseSchemaPromise;
  }

  globalForShowcaseSchema.__productShowcaseSchemaPromise = (async () => {
    try {
      await Promise.all([
        prisma
          .$executeRawUnsafe(
            `
            ALTER TABLE "products"
              ADD COLUMN IF NOT EXISTS "variantShowcaseMode" TEXT NOT NULL DEFAULT 'NONE',
              ADD COLUMN IF NOT EXISTS "boostSplitCount" INTEGER NOT NULL DEFAULT 1,
              ADD COLUMN IF NOT EXISTS "boostConfig" JSONB;
          `,
          )
          .catch((err) => console.warn('[PRODUCT_SHOWCASE_ALTER_PRODUCTS_WARN]', err?.message)),
        prisma
          .$executeRawUnsafe(
            `
            ALTER TABLE "product_variants"
              ADD COLUMN IF NOT EXISTS "showAsSeparateCard" BOOLEAN NOT NULL DEFAULT false,
              ADD COLUMN IF NOT EXISTS "showcaseTitle" TEXT;
          `,
          )
          .catch((err) => console.warn('[PRODUCT_SHOWCASE_ALTER_VARIANTS_WARN]', err?.message)),
      ]);
      globalForShowcaseSchema.__productShowcaseSchemaSynced = true;
    } finally {
      globalForShowcaseSchema.__productShowcaseSchemaPromise = null;
    }
  })();

  return globalForShowcaseSchema.__productShowcaseSchemaPromise;
}
