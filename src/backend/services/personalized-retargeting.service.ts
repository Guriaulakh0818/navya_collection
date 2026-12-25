import crypto from 'node:crypto';

import { ensurePersonalizationSchema } from '@/backend/lib/personalization-schema-guard';
import { OrderEmailNotificationService } from '@/backend/services/order-email.service';
import { PushNotificationService } from '@/backend/services/push-notification.service';
import { prisma } from '@/lib/prisma';
import { optimizeCloudinaryUrl } from '@/shared/utils/cloudinary-url';
import {
  expandInterestTokens,
  scoreProductForInterests,
  type UserBrowseInterests,
} from '@/shared/utils/personalization-ranking';

function getUnsubscribeSecret(): string {
  return process.env.JWT_SECRET || 'navya_collection_jwt_secret_key_2026_min_32chars';
}

export function createUnsubscribeSignature(userId: string): string {
  return crypto
    .createHmac('sha256', getUnsubscribeSecret())
    .update(`unsub:${userId}`)
    .digest('hex')
    .slice(0, 24);
}

export function verifyUnsubscribeSignature(userId: string, signature: string): boolean {
  if (!userId || !signature) return false;
  return signature === createUnsubscribeSignature(userId);
}

function getTodayIstDateString(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export interface RetargetingDispatchSummary {
  success: boolean;
  usersEvaluated: number;
  emailsSent: number;
  pushQueued: number;
  skippedPurchasedOrEmpty: number;
}

export class PersonalizedRetargetingService {
  /**
   * Sends up to 2 personalized style recommendation emails per day (Morning & Evening)
   * plus targeted Web Push & In-App notifications based on each user's browsed/searched items.
   */
  public static async runDailyDigest(options?: {
    maxUsers?: number;
    force?: boolean;
  }): Promise<RetargetingDispatchSummary> {
    await ensurePersonalizationSchema();
    await PushNotificationService.ensureTable();

    const maxUsers = Math.min(100, Math.max(1, options?.maxUsers || 30));
    const todayIst = getTodayIstDateString();
    const force = Boolean(options?.force);

    // 1. Load eligible logged-in users with active recent browse/search interests & email cap (< 2/day)
    const interestRows: any[] = await prisma.$queryRawUnsafe(
      `SELECT ubi.*, u."email", u."name" AS "user_name"
       FROM "user_browse_interests" ubi
       INNER JOIN "users" u ON u."id" = ubi."user_id"
       WHERE ubi."user_id" IS NOT NULL
         AND ubi."email_opt_out" = false
         AND u."deletedAt" IS NULL
         AND u."email" IS NOT NULL
         AND ubi."updated_at" >= NOW() - INTERVAL '14 days'
         AND (
           $1::boolean = true
           OR ubi."emails_sent_date" IS DISTINCT FROM $2
           OR ubi."emails_sent_today" < 2
         )
         AND (
           $1::boolean = true
           OR ubi."last_emailed_at" IS NULL
           OR ubi."last_emailed_at" <= NOW() - INTERVAL '4 hours'
         )
       ORDER BY ubi."updated_at" DESC
       LIMIT $3;`,
      force,
      todayIst,
      maxUsers,
    );

    if (!Array.isArray(interestRows) || interestRows.length === 0) {
      return {
        success: true,
        usersEvaluated: 0,
        emailsSent: 0,
        pushQueued: 0,
        skippedPurchasedOrEmpty: 0,
      };
    }

    // 2. Fetch active in-stock candidate products once for scoring
    const catalogProducts = await prisma.product.findMany({
      where: {
        status: 'active',
        deletedAt: null,
        stock: { gt: 0 },
        shop: { status: 'APPROVED', deletedAt: null },
      },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      take: 180,
      select: {
        id: true,
        name: true,
        slug: true,
        price: true,
        compareAtPrice: true,
        brand: true,
        shop: { select: { name: true } },
        category: { select: { name: true, slug: true } },
        images: {
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          take: 1,
          select: { imageUrl: true },
        },
      },
    });

    if (catalogProducts.length === 0) {
      return {
        success: true,
        usersEvaluated: interestRows.length,
        emailsSent: 0,
        pushQueued: 0,
        skippedPurchasedOrEmpty: interestRows.length,
      };
    }

    let emailsSent = 0;
    let pushQueued = 0;
    let skippedPurchasedOrEmpty = 0;

    for (const row of interestRows) {
      try {
        const userId = String(row.user_id);
        const userEmail = String(row.email || '').trim();
        if (!userEmail || !userEmail.includes('@')) continue;

        const interests: UserBrowseInterests = {
          visitorId: String(row.visitor_id || ''),
          keywords: Array.isArray(row.keywords) ? row.keywords : [],
          categories: Array.isArray(row.categories) ? row.categories : [],
          recentProducts: Array.isArray(row.recent_product_ids) ? row.recent_product_ids : [],
        };

        if (
          interests.keywords.length === 0 &&
          interests.categories.length === 0 &&
          interests.recentProducts.length === 0
        ) {
          skippedPurchasedOrEmpty++;
          continue;
        }

        // Check recently ordered product IDs so we don't keep pushing items they already bought
        const recentOrders = await prisma.orderItem
          .findMany({
            where: {
              order: {
                userId,
                createdAt: { gte: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) },
                orderStatus: { notIn: ['CANCELLED'] },
              },
            },
            select: { productId: true },
            take: 30,
          })
          .catch(() => []);
        const purchasedSet = new Set(recentOrders.map((oi) => oi.productId));

        // Match & rank products
        const rawTopTerm =
          interests.keywords[0]?.term || interests.categories[0]?.name || 'Boutique Styles';
        const topicLabel = rawTopTerm.replace(/\b\w/g, (c) => c.toUpperCase());
        const expandedTokens = expandInterestTokens(rawTopTerm);

        const scored = catalogProducts
          .filter((p) => !purchasedSet.has(p.id))
          .map((p) => {
            let s = scoreProductForInterests(p, interests);
            const hay =
              `${p.name} ${p.category?.name || ''} ${p.category?.slug || ''}`.toLowerCase();
            if (expandedTokens.some((tok) => hay.includes(tok))) {
              s += 15;
            }
            return { product: p, score: s };
          })
          .filter((entry) => entry.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4);

        if (scored.length === 0) {
          skippedPurchasedOrEmpty++;
          continue;
        }

        const topPicks = scored.map((s) => s.product);
        const minPrice = Math.min(...topPicks.map((p) => Number(p.price || 0)));
        const firstPick = topPicks[0];
        const firstImg = optimizeCloudinaryUrl(firstPick.images?.[0]?.imageUrl || null, 500);
        const unsubSig = createUnsubscribeSignature(userId);
        const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://jiivaakart.com';
        const unsubscribeUrl = `${siteUrl}/api/v1/user/interests/unsubscribe?uid=${encodeURIComponent(userId)}&sig=${encodeURIComponent(unsubSig)}`;
        const exploreUrl = `${siteUrl}/shop?q=${encodeURIComponent(rawTopTerm)}`;

        const productCardsHtml = topPicks
          .map((p) => {
            const img = optimizeCloudinaryUrl(p.images?.[0]?.imageUrl || null, 400);
            const price = Number(p.price || 0).toLocaleString('en-IN');
            const compare = p.compareAtPrice ? Number(p.compareAtPrice) : 0;
            const disc =
              compare > Number(p.price || 0)
                ? Math.round(((compare - Number(p.price || 0)) / compare) * 100)
                : 0;
            return `
              <td style="width:50%;padding:6px;vertical-align:top;">
                <a href="${siteUrl}/product/${p.slug}" style="display:block;text-decoration:none;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
                  ${img ? `<img src="${img}" alt="${p.name}" style="width:100%;height:170px;object-fit:contain;background:#f8fafc;display:block;" />` : ''}
                  <div style="padding:10px;">
                    <div style="font-size:12px;font-weight:700;color:#0f2142;line-height:1.3;margin-bottom:4px;">${p.name.slice(0, 52)}</div>
                    <div style="font-size:13px;font-weight:800;color:#f97316;">
                      &#8377;${price}
                      ${disc > 0 ? `<span style="font-size:10px;background:#fef2f2;color:#dc2626;padding:1px 5px;border-radius:4px;margin-left:4px;">${disc}% OFF</span>` : ''}
                    </div>
                  </div>
                </a>
              </td>
            `;
          })
          .reduce<string[]>((rows, cell, idx) => {
            if (idx % 2 === 0) rows.push(`<tr>${cell}`);
            else rows[rows.length - 1] += `${cell}</tr>`;
            if (idx === topPicks.length - 1 && idx % 2 === 0)
              rows[rows.length - 1] += '<td></td></tr>';
            return rows;
          }, [])
          .join('');

        const customerName = String(row.user_name || 'Fashion Lover').split(' ')[0];
        const htmlContent = `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:20px;">
            <div style="background:#0f2142;color:#ffffff;padding:20px 24px;border-radius:14px 14px 0 0;">
              <div style="font-size:11px;font-weight:700;color:#fb923c;letter-spacing:1.2px;text-transform:uppercase;">Picked For You &bull; JiivaaKart</div>
              <h2 style="margin:6px 0 0;font-size:20px;">Hi ${customerName}, Top ${topicLabel} Just for You!</h2>
              <p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">You were checking out ${topicLabel} recently &mdash; fresh boutique styles starting &#8377;${minPrice.toLocaleString('en-IN')}.</p>
            </div>
            <div style="background:#ffffff;padding:16px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 14px 14px;">
              <table style="width:100%;border-collapse:collapse;">${productCardsHtml}</table>
              <div style="text-align:center;margin-top:18px;">
                <a href="${exploreUrl}" style="display:inline-block;padding:12px 28px;background:#f97316;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:800;font-size:13px;">
                  Explore More ${topicLabel} &rarr;
                </a>
              </div>
              <p style="margin-top:20px;padding-top:12px;border-top:1px solid #f1f5f9;font-size:11px;color:#94a3b8;text-align:center;">
                Sent with care by JiivaaKart &bull; <a href="${unsubscribeUrl}" style="color:#64748b;text-decoration:underline;">Unsubscribe</a>
              </p>
            </div>
          </div>
        `;

        const sent = await OrderEmailNotificationService.sendTransactionalEmail({
          toEmail: userEmail,
          toName: row.user_name || 'JiivaaKart Shopper',
          subject: `✨ Picked For You: ${topicLabel} Starting ₹${minPrice.toLocaleString('en-IN')} | JiivaaKart`,
          htmlContent,
        });

        const nextSentCount =
          row.emails_sent_date === todayIst ? Number(row.emails_sent_today || 0) + 1 : 1;

        if (sent) {
          emailsSent++;
          await prisma.$executeRawUnsafe(
            `UPDATE "user_browse_interests"
             SET "emails_sent_today" = $1,
                 "emails_sent_date" = $2,
                 "last_emailed_at" = CURRENT_TIMESTAMP,
                 "updated_at" = CURRENT_TIMESTAMP
             WHERE "id" = $3;`,
            nextSentCount,
            todayIst,
            row.id,
          );
        }

        // Also create In-App notification + 1-to-1 Targeted Web Push
        await prisma.notification
          .create({
            data: {
              userId,
              channel: 'IN_APP',
              type: 'PROMOTION',
              status: 'SENT',
              sentAt: new Date(),
              title: `Top ${topicLabel} Picks For You`,
              message: `Fresh boutique ${topicLabel} starting at ₹${minPrice.toLocaleString('en-IN')}. Tap to view before stock runs out!`,
              link: `/shop?q=${encodeURIComponent(rawTopTerm)}`,
            },
          })
          .catch(() => {});

        const pushRes = await PushNotificationService.enqueueNotification({
          type: 'PROMO',
          title: `✨ Top ${topicLabel} Picks Starting ₹${minPrice.toLocaleString('en-IN')}`,
          body: `${firstPick.name} & more handcrafted ${topicLabel} waiting for you on JiivaaKart.`,
          url: `/shop?q=${encodeURIComponent(rawTopTerm)}`,
          image: firstImg || undefined,
          entityId: `retarget_${userId}_${todayIst}_${nextSentCount}`,
          entityName: topicLabel,
          targetUserId: userId,
          priority: 2,
        }).catch(() => ({ success: false }));

        if (pushRes.success) pushQueued++;
      } catch (userErr) {
        console.warn('[PERSONALIZED_RETARGET_USER_WARN]', userErr);
      }
    }

    return {
      success: true,
      usersEvaluated: interestRows.length,
      emailsSent,
      pushQueued,
      skippedPurchasedOrEmpty,
    };
  }
}
