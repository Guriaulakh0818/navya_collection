import { NextRequest, NextResponse } from 'next/server';

import { ensurePersonalizationSchema } from '@/backend/lib/personalization-schema-guard';
import { getCurrentUser } from '@/backend/lib/session';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

function mergeTimedList<T extends Record<string, any>>(
  existing: T[],
  incoming: T | null,
  matchKey: keyof T,
  maxItems: number,
  incrementCount = false,
): T[] {
  const list = Array.isArray(existing) ? [...existing] : [];
  if (!incoming) return list.slice(0, maxItems);

  const keyVal = String(incoming[matchKey] || '').toLowerCase();
  if (!keyVal) return list.slice(0, maxItems);

  const idx = list.findIndex((item) => String(item[matchKey] || '').toLowerCase() === keyVal);
  if (idx !== -1) {
    const updated = {
      ...list[idx],
      ...incoming,
      ...(incrementCount ? { count: Number(list[idx].count || 1) + 1 } : {}),
    };
    list.splice(idx, 1);
    return [updated, ...list].slice(0, maxItems);
  }
  return [incoming, ...list].slice(0, maxItems);
}

/**
 * GET /api/v1/user/interests
 * Returns stored browse/search interests for the active user or visitorId.
 */
export async function GET(request: NextRequest) {
  try {
    await ensurePersonalizationSchema();
    const user = await getCurrentUser(undefined, request);
    const visitorId = request.nextUrl.searchParams.get('visitorId')?.trim();

    if (!user?.id && !visitorId) {
      return NextResponse.json({ success: true, data: null });
    }

    const rows: any[] = user?.id
      ? await prisma.$queryRawUnsafe(
          `SELECT * FROM "user_browse_interests"
           WHERE "user_id" = $1 OR ($2::text IS NOT NULL AND "visitor_id" = $2)
           ORDER BY "updated_at" DESC
           LIMIT 1;`,
          user.id,
          visitorId || null,
        )
      : await prisma.$queryRawUnsafe(
          `SELECT * FROM "user_browse_interests" WHERE "visitor_id" = $1 LIMIT 1;`,
          visitorId,
        );

    const row = Array.isArray(rows) ? rows[0] : null;
    return NextResponse.json({
      success: true,
      data: row
        ? {
            visitorId: row.visitor_id,
            keywords: row.keywords || [],
            categories: row.categories || [],
            recentProducts: row.recent_product_ids || [],
            emailOptOut: Boolean(row.email_opt_out),
          }
        : null,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to read interests' },
      { status: 500 },
    );
  }
}

/**
 * POST /api/v1/user/interests
 * Records search queries and product views so website feeds & 2x/day notifications adapt automatically.
 */
export async function POST(request: NextRequest) {
  try {
    await ensurePersonalizationSchema();
    const user = await getCurrentUser(undefined, request);
    const body = await request.json().catch(() => ({}));

    const visitorId = String(body.visitorId || '').trim();
    if (!visitorId && !user?.id) {
      return NextResponse.json({ success: false, message: 'visitorId required.' }, { status: 400 });
    }

    const effectiveVisitorId = visitorId || `user_${user!.id}`;
    const nowIso = new Date().toISOString();

    const existingRows: any[] = await prisma.$queryRawUnsafe(
      `SELECT * FROM "user_browse_interests"
       WHERE "visitor_id" = $1 OR ($2::text IS NOT NULL AND "user_id" = $2)
       ORDER BY "updated_at" DESC
       LIMIT 1;`,
      effectiveVisitorId,
      user?.id || null,
    );

    const existing = Array.isArray(existingRows) ? existingRows[0] : null;
    let nextKeywords = Array.isArray(existing?.keywords) ? existing.keywords : [];
    let nextCategories = Array.isArray(existing?.categories) ? existing.categories : [];
    let nextProducts = Array.isArray(existing?.recent_product_ids)
      ? existing.recent_product_ids
      : [];

    const cleanQuery = String(body.query || '')
      .trim()
      .slice(0, 60);
    if (cleanQuery.length >= 2) {
      nextKeywords = mergeTimedList(
        nextKeywords,
        { term: cleanQuery, count: 1, updatedAt: nowIso },
        'term',
        12,
        true,
      );
    }

    const cleanCatSlug = String(body.categorySlug || '').trim();
    const cleanCatName = String(body.categoryName || '').trim();
    if (cleanCatSlug && cleanCatName) {
      nextCategories = mergeTimedList(
        nextCategories,
        { slug: cleanCatSlug, name: cleanCatName, count: 1, updatedAt: nowIso },
        'slug',
        8,
        true,
      );
      if (cleanQuery.length < 2) {
        nextKeywords = mergeTimedList(
          nextKeywords,
          { term: cleanCatName, count: 1, updatedAt: nowIso },
          'term',
          12,
          true,
        );
      }
    }

    const cleanProductId = String(body.productId || '').trim();
    const cleanProductName = String(body.productName || '').trim();
    if (cleanProductId) {
      nextProducts = mergeTimedList(
        nextProducts,
        {
          productId: cleanProductId,
          name: cleanProductName || 'Boutique Style',
          categorySlug: cleanCatSlug || undefined,
          viewedAt: nowIso,
        },
        'productId',
        15,
        false,
      );
    }

    if (existing) {
      await prisma.$executeRawUnsafe(
        `UPDATE "user_browse_interests"
         SET "user_id" = COALESCE($1, "user_id"),
             "keywords" = $2::jsonb,
             "categories" = $3::jsonb,
             "recent_product_ids" = $4::jsonb,
             "updated_at" = CURRENT_TIMESTAMP
         WHERE "id" = $5;`,
        user?.id || null,
        JSON.stringify(nextKeywords),
        JSON.stringify(nextCategories),
        JSON.stringify(nextProducts),
        existing.id,
      );
    } else {
      const id = `int_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      await prisma.$executeRawUnsafe(
        `INSERT INTO "user_browse_interests"
           ("id", "user_id", "visitor_id", "keywords", "categories", "recent_product_ids")
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb)
         ON CONFLICT ("visitor_id") DO UPDATE SET
           "user_id" = COALESCE(EXCLUDED."user_id", "user_browse_interests"."user_id"),
           "keywords" = EXCLUDED."keywords",
           "categories" = EXCLUDED."categories",
           "recent_product_ids" = EXCLUDED."recent_product_ids",
           "updated_at" = CURRENT_TIMESTAMP;`,
        id,
        user?.id || null,
        effectiveVisitorId,
        JSON.stringify(nextKeywords),
        JSON.stringify(nextCategories),
        JSON.stringify(nextProducts),
      );
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to save interest' },
      { status: 500 },
    );
  }
}
