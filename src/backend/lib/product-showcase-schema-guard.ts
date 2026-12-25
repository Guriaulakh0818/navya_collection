import { prisma } from '@/lib/prisma';
import { getEffectiveProductStock } from '@/shared/utils/product-showcase';
import { generateBoostCardTitles } from '@/shared/utils/showcase-title-generator';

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

/**
 * Computes smart default showcase config (`BY_COLOR`, `3x Boost`, or Both) for a product.
 * Used both on new product approval and Admin 1-Click Smart Expand.
 */
export function buildSmartShowcaseUpdateForProduct(
  product: any,
  minStockThreshold = 30,
  targetBoostCount = 3,
): {
  variantShowcaseMode?: 'BY_COLOR';
  boostSplitCount?: number;
  boostConfig?: { minStockThreshold: number; slots: Array<{ title: string; imageUrl: string }> };
} | null {
  if (!product) return null;
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const images = Array.isArray(product.images) ? product.images : [];
  const galleryUrls: string[] = Array.from(
    new Set(
      [
        ...images.map((img: any) => String(img?.imageUrl || img?.url || '').trim()),
        ...variants.map((v: any) => String(v?.imageUrl || '').trim()),
      ].filter(Boolean),
    ),
  );

  const inStockColors = new Set(
    variants
      .filter((v: any) => Number(v.availableStock ?? v.stock ?? 0) > 0)
      .map((v: any) =>
        String(v.color || '')
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean),
  );

  const effectiveStock = getEffectiveProductStock(product);
  const enableColorSplit = inStockColors.size > 1;
  const enableBoost =
    effectiveStock >= minStockThreshold && (galleryUrls.length >= 2 || enableColorSplit);

  if (!enableColorSplit && !enableBoost) return null;

  const updatePayload: any = {};
  if (enableColorSplit) {
    updatePayload.variantShowcaseMode = 'BY_COLOR';
  }
  if (enableBoost) {
    const existingSlots = Array.isArray(product.boostConfig?.slots)
      ? product.boostConfig.slots
      : [];
    const generatedTitles = generateBoostCardTitles(product, targetBoostCount);
    const slots = generatedTitles.map((autoTitle, idx) => ({
      title: String(existingSlots[idx]?.title || '').trim() || autoTitle,
      imageUrl:
        String(existingSlots[idx]?.imageUrl || '').trim() ||
        galleryUrls[idx % Math.max(1, galleryUrls.length)] ||
        '',
    }));
    updatePayload.boostSplitCount = targetBoostCount;
    updatePayload.boostConfig = {
      minStockThreshold: Math.max(5, Number(product.boostConfig?.minStockThreshold ?? 5)),
      slots,
    };
  }

  return updatePayload;
}

/**
 * Automatically enables Color Split and/or High-Stock Boost when an Admin approves a product.
 */
export async function applySmartShowcaseOnProductApproval(
  dbClient: any,
  productId: string,
): Promise<void> {
  try {
    await ensureProductShowcaseSchema().catch(() => {});
    const product = await dbClient.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        name: true,
        stock: true,
        fabric: true,
        occasion: true,
        boostConfig: true,
        category: { select: { name: true, slug: true } },
        images: {
          select: { imageUrl: true },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          take: 6,
        },
        variants: {
          where: { deletedAt: null, status: 'active' },
          select: { color: true, stock: true, availableStock: true, imageUrl: true },
        },
      },
    });
    const smartUpdate = buildSmartShowcaseUpdateForProduct(product, 30, 3);
    if (smartUpdate && Object.keys(smartUpdate).length > 0) {
      await dbClient.product.update({
        where: { id: productId },
        data: smartUpdate,
      });
    }
  } catch (err: any) {
    console.warn('[AUTO_SHOWCASE_ON_APPROVE_WARN]', err?.message || err);
  }
}
