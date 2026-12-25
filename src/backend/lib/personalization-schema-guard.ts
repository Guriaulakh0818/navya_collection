import { prisma } from '@/lib/prisma';

const globalForPersonalization = globalThis as unknown as {
  __personalizationSchemaSynced?: boolean;
  __personalizationSchemaPromise?: Promise<void> | null;
};

/**
 * Idempotently creates `user_browse_interests` for tracking product views,
 * search keywords, daily retargeting email caps, and opt-outs.
 */
export async function ensurePersonalizationSchema(force = false): Promise<void> {
  if (globalForPersonalization.__personalizationSchemaSynced && !force) return;
  if (globalForPersonalization.__personalizationSchemaPromise && !force) {
    return globalForPersonalization.__personalizationSchemaPromise;
  }

  globalForPersonalization.__personalizationSchemaPromise = (async () => {
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "user_browse_interests" (
          "id" TEXT PRIMARY KEY,
          "user_id" TEXT,
          "visitor_id" TEXT NOT NULL UNIQUE,
          "keywords" JSONB NOT NULL DEFAULT '[]'::jsonb,
          "categories" JSONB NOT NULL DEFAULT '[]'::jsonb,
          "recent_product_ids" JSONB NOT NULL DEFAULT '[]'::jsonb,
          "email_opt_out" BOOLEAN NOT NULL DEFAULT false,
          "emails_sent_today" INTEGER NOT NULL DEFAULT 0,
          "emails_sent_date" TEXT,
          "last_emailed_at" TIMESTAMP WITH TIME ZONE,
          "last_pushed_at" TIMESTAMP WITH TIME ZONE,
          "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_user_browse_interests_user_id"
          ON "user_browse_interests"("user_id");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_user_browse_interests_emailed"
          ON "user_browse_interests"("email_opt_out", "last_emailed_at");
      `);
      globalForPersonalization.__personalizationSchemaSynced = true;
    } catch (err: any) {
      console.warn('[PERSONALIZATION_SCHEMA_WARN]', err?.message || err);
    } finally {
      globalForPersonalization.__personalizationSchemaPromise = null;
    }
  })();

  return globalForPersonalization.__personalizationSchemaPromise;
}
