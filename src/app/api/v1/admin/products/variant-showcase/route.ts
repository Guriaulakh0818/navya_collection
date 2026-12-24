import { NextRequest, NextResponse } from 'next/server';

import { ensureProductShowcaseSchema } from '@/backend/lib/product-showcase-schema-guard';
import { getAdminUser } from '@/backend/lib/session';
import { prisma } from '@/lib/prisma';
import {
  expandProductsForStorefront,
  getEffectiveProductStock,
} from '@/shared/utils/product-showcase';

export const dynamic = 'force-dynamic';

const ADMIN_READ_ROLES = ['OWNER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'];
const ADMIN_WRITE_ROLES = ['OWNER', 'ADMIN', 'SUPER_ADMIN'];

function revalidateStorefrontCatalog() {
  try {
    import('next/cache').then(({ revalidatePath, revalidateTag }) => {
      revalidatePath('/');
      revalidatePath('/shop');
      revalidatePath('/category');
      revalidatePath('/search');
      revalidateTag('marketplace-home');
      revalidateTag('products');
    });
  } catch {
    // Non-fatal cache revalidation
  }
}

/**
 * GET /api/v1/admin/products/variant-showcase
 * Lists active marketplace products with variant split and high-stock boost settings.
 */
export async function GET(request: NextRequest) {
  try {
    const admin = await getAdminUser(request);
    if (!admin || !ADMIN_READ_ROLES.includes((admin.role || '').toUpperCase())) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin credentials required.' },
        { status: 403 },
      );
    }

    await ensureProductShowcaseSchema().catch(() => {});

    const { searchParams } = new URL(request.url);
    const tab = (searchParams.get('tab') || 'VARIANTS').toUpperCase();
    const minStock = Math.max(1, parseInt(searchParams.get('minStock') || '30', 10) || 30);
    const shopId = (searchParams.get('shopId') || '').trim();
    const q = (searchParams.get('q') || '').trim();

    const where: any = {
      status: 'active',
      deletedAt: null,
      shop: { status: 'APPROVED', deletedAt: null },
    };
    if (shopId && shopId !== 'ALL') {
      where.shopId = shopId;
    }
    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { sku: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [productsRaw, shops] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: {
          id: true,
          name: true,
          slug: true,
          sku: true,
          price: true,
          compareAtPrice: true,
          stock: true,
          variantShowcaseMode: true,
          boostSplitCount: true,
          boostConfig: true,
          shop: {
            select: { id: true, name: true, slug: true },
          },
          category: {
            select: { id: true, name: true, slug: true },
          },
          images: {
            select: { id: true, imageUrl: true, isPrimary: true, sortOrder: true },
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
            take: 8,
          },
          variants: {
            where: { deletedAt: null, status: 'active' },
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              name: true,
              sku: true,
              size: true,
              color: true,
              price: true,
              compareAtPrice: true,
              stock: true,
              availableStock: true,
              imageUrl: true,
              showAsSeparateCard: true,
              showcaseTitle: true,
              attributes: true,
            },
          },
        },
      }),
      prisma.shop.findMany({
        where: { status: 'APPROVED', deletedAt: null },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    ]);

    const enriched = productsRaw.map((p: any) => {
      const normalized = {
        ...p,
        price: Number(p.price || 0),
        compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
        effectiveStock: getEffectiveProductStock(p),
        variants: (p.variants || []).map((v: any) => ({
          ...v,
          price: v.price !== null && v.price !== undefined ? Number(v.price) : Number(p.price || 0),
          compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
          stock: Number(v.availableStock ?? v.stock ?? 0),
          availableStock: Number(v.availableStock ?? v.stock ?? 0),
        })),
      };
      const storefrontCards = expandProductsForStorefront([normalized]);
      const distinctColors = new Set(
        normalized.variants
          .map((v: any) =>
            String(v.color || v.attributes?.color || '')
              .trim()
              .toLowerCase(),
          )
          .filter(Boolean),
      ).size;

      return {
        ...normalized,
        distinctColorsCount: distinctColors,
        storefrontCardCount: storefrontCards.length,
        previewCards: storefrontCards.map((c: any) => ({
          key: c.showcaseKey || c.id,
          title: c.name,
          imageUrl: c.preselectedImageUrl || c.images?.[0]?.imageUrl || null,
          href: c.showcaseHref,
          badge: c.showcaseBadge || null,
        })),
      };
    });

    const filtered = enriched.filter((p) => {
      if (tab === 'HIGH_STOCK') {
        return p.effectiveStock >= minStock;
      }
      if (tab === 'ACTIVE_SPLITS') {
        return p.variantShowcaseMode !== 'NONE' || p.boostSplitCount > 1;
      }
      return p.variants.length > 0;
    });

    const stats = {
      totalBackendProducts: enriched.length,
      totalStorefrontCards: enriched.reduce((sum, p) => sum + p.storefrontCardCount, 0),
      highStockCount: enriched.filter((p) => p.effectiveStock >= minStock).length,
      activeSplitsCount: enriched.filter(
        (p) => p.variantShowcaseMode !== 'NONE' || p.boostSplitCount > 1,
      ).length,
    };

    return NextResponse.json({
      success: true,
      data: {
        products: filtered,
        shops,
        stats,
      },
    });
  } catch (error: any) {
    console.error('[ADMIN_VARIANT_SHOWCASE_GET_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to load showcase settings.' },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/v1/admin/products/variant-showcase
 * Updates showcase mode, high-stock boost slots, or per-variant card toggles for a product.
 */
export async function PATCH(request: NextRequest) {
  try {
    const admin = await getAdminUser(request);
    if (!admin || !ADMIN_WRITE_ROLES.includes((admin.role || '').toUpperCase())) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin write access required.' },
        { status: 403 },
      );
    }

    await ensureProductShowcaseSchema().catch(() => {});

    const body = await request.json().catch(() => ({}));
    const { productId, variantShowcaseMode, boostSplitCount, boostConfig, variants } = body;

    if (!productId) {
      return NextResponse.json(
        { success: false, message: 'productId is required.' },
        { status: 400 },
      );
    }

    const validModes = ['NONE', 'BY_COLOR', 'CUSTOM'];
    const updateProductData: any = {};

    if (variantShowcaseMode !== undefined) {
      const modeUpper = String(variantShowcaseMode).toUpperCase();
      if (!validModes.includes(modeUpper)) {
        return NextResponse.json(
          { success: false, message: 'Invalid variantShowcaseMode value.' },
          { status: 400 },
        );
      }
      updateProductData.variantShowcaseMode = modeUpper;
    }

    if (boostSplitCount !== undefined) {
      const parsedCount = Math.min(3, Math.max(1, Number(boostSplitCount) || 1));
      updateProductData.boostSplitCount = parsedCount;
    }

    if (boostConfig !== undefined) {
      updateProductData.boostConfig = boostConfig;
    }

    await prisma.$transaction(async (tx) => {
      if (Object.keys(updateProductData).length > 0) {
        await tx.product.update({
          where: { id: productId },
          data: updateProductData,
        });
      }

      if (Array.isArray(variants) && variants.length > 0) {
        for (const v of variants) {
          if (!v?.id) continue;
          await tx.productVariant.updateMany({
            where: { id: v.id, productId },
            data: {
              ...(v.showAsSeparateCard !== undefined
                ? { showAsSeparateCard: Boolean(v.showAsSeparateCard) }
                : {}),
              ...(v.showcaseTitle !== undefined
                ? { showcaseTitle: String(v.showcaseTitle || '').trim() || null }
                : {}),
            },
          });
        }
      }
    });

    revalidateStorefrontCatalog();

    return NextResponse.json({
      success: true,
      message: 'Storefront display settings saved.',
    });
  } catch (error: any) {
    console.error('[ADMIN_VARIANT_SHOWCASE_PATCH_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to update showcase settings.' },
      { status: 500 },
    );
  }
}

/**
 * POST /api/v1/admin/products/variant-showcase
 * Bulk operations:
 * - BULK_SPLIT_BY_COLOR: Set BY_COLOR on all active multi-color products (optionally scoped by shopId)
 * - BULK_BOOST_HIGH_STOCK: Set 2x/3x boost on products with stock >= minStock
 * - RESET_ALL: Reset all products back to single card mode
 */
export async function POST(request: NextRequest) {
  try {
    const admin = await getAdminUser(request);
    if (!admin || !ADMIN_WRITE_ROLES.includes((admin.role || '').toUpperCase())) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Admin write access required.' },
        { status: 403 },
      );
    }

    await ensureProductShowcaseSchema().catch(() => {});
    const body = await request.json().catch(() => ({}));
    const { action, shopId, minStock = 30, boostCount = 3 } = body;

    const baseWhere: any = {
      status: 'active',
      deletedAt: null,
      shop: { status: 'APPROVED', deletedAt: null },
    };
    if (shopId && shopId !== 'ALL') {
      baseWhere.shopId = shopId;
    }

    if (action === 'BULK_SPLIT_BY_COLOR') {
      const products = await prisma.product.findMany({
        where: baseWhere,
        select: {
          id: true,
          variants: {
            where: { deletedAt: null, status: 'active' },
            select: { color: true, availableStock: true, stock: true },
          },
        },
      });

      const multiColorIds = products
        .filter((p) => {
          const colors = new Set(
            p.variants
              .filter((v) => Number(v.availableStock ?? v.stock ?? 0) > 0)
              .map((v) =>
                String(v.color || '')
                  .trim()
                  .toLowerCase(),
              )
              .filter(Boolean),
          );
          return colors.size > 1;
        })
        .map((p) => p.id);

      if (multiColorIds.length > 0) {
        await prisma.product.updateMany({
          where: { id: { in: multiColorIds } },
          data: { variantShowcaseMode: 'BY_COLOR' },
        });
      }

      revalidateStorefrontCatalog();
      return NextResponse.json({
        success: true,
        message: `Enabled Split by Color on ${multiColorIds.length} multi-color product(s).`,
        updatedCount: multiColorIds.length,
      });
    }

    if (action === 'BULK_BOOST_HIGH_STOCK') {
      const targetThreshold = Math.max(1, Number(minStock) || 30);
      const targetBoostCount = Math.min(3, Math.max(2, Number(boostCount) || 3));

      const products = await prisma.product.findMany({
        where: baseWhere,
        select: {
          id: true,
          stock: true,
          variants: {
            where: { deletedAt: null, status: 'active' },
            select: { availableStock: true, stock: true },
          },
        },
      });

      const highStockIds = products
        .filter((p) => getEffectiveProductStock(p) >= targetThreshold)
        .map((p) => p.id);

      if (highStockIds.length > 0) {
        await prisma.product.updateMany({
          where: { id: { in: highStockIds } },
          data: {
            boostSplitCount: targetBoostCount,
          },
        });
      }

      revalidateStorefrontCatalog();
      return NextResponse.json({
        success: true,
        message: `Enabled ${targetBoostCount}x boost on ${highStockIds.length} product(s) with stock >= ${targetThreshold}.`,
        updatedCount: highStockIds.length,
      });
    }

    if (action === 'RESET_ALL') {
      const res = await prisma.product.updateMany({
        where: baseWhere,
        data: { variantShowcaseMode: 'NONE', boostSplitCount: 1 },
      });
      await prisma.productVariant.updateMany({
        where: { product: baseWhere },
        data: { showAsSeparateCard: false },
      });
      revalidateStorefrontCatalog();
      return NextResponse.json({
        success: true,
        message: `Reset storefront display to normal single cards for ${res.count} product(s).`,
        updatedCount: res.count,
      });
    }

    return NextResponse.json({ success: false, message: 'Unknown action.' }, { status: 400 });
  } catch (error: any) {
    console.error('[ADMIN_VARIANT_SHOWCASE_POST_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Bulk action failed.' },
      { status: 500 },
    );
  }
}
