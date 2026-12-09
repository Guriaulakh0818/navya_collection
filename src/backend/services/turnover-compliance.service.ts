import axios from 'axios';

import { prisma } from '@/lib/prisma';
import {
  evaluateTurnoverCompliance,
  hasValidGst,
  type TurnoverComplianceStatus,
} from '@/shared/utils/gst-eligibility';

export interface ShopTurnoverReport {
  shopId: string;
  shopName: string;
  state: string;
  hasGst: boolean;
  status: TurnoverComplianceStatus;
  fySalesInr: number;
  warnThresholdInr: number;
  blockThresholdInr: number;
  isSpecialState: boolean;
  percentOfCap: number;
  financialYearLabel: string;
}

/**
 * Returns the start date of the current Indian Financial Year (April 1st).
 */
export function getIndianFinancialYearStart(reference = new Date()): {
  fyStart: Date;
  label: string;
} {
  const year = reference.getUTCFullYear();
  const month = reference.getUTCMonth(); // 0-indexed: 3 = April
  const startYear = month >= 3 ? year : year - 1;
  return {
    fyStart: new Date(Date.UTC(startYear, 3, 1, 0, 0, 0, 0)),
    label: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
  };
}

/**
 * Calculates a seller shop's current Financial Year turnover and evaluates GST registration limits
 * (₹35–40L standard states, ₹18–20L special category states).
 */
export async function getShopFyTurnoverReport(
  shopId: string,
  options?: { dispatchAlerts?: boolean },
): Promise<ShopTurnoverReport | null> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: {
      id: true,
      name: true,
      state: true,
      gstin: true,
      ownerId: true,
      email: true,
      owner: { select: { id: true, name: true, email: true } },
      sellerProfile: { select: { gstin: true, state: true } },
    },
  });

  if (!shop) return null;

  const { fyStart, label } = getIndianFinancialYearStart();

  const agg = await prisma.orderItem.aggregate({
    where: {
      shopId: shop.id,
      order: {
        createdAt: { gte: fyStart },
        deletedAt: null,
        orderStatus: { notIn: ['CANCELLED', 'RETURNED', 'RTO'] },
        paymentStatus: { notIn: ['FAILED', 'REFUNDED'] },
      },
    },
    _sum: {
      total: true,
    },
  });

  const fySalesInr = Number(agg._sum?.total || 0);
  const effectiveGstin = shop.gstin || shop.sellerProfile?.gstin;
  const effectiveState = shop.state || shop.sellerProfile?.state || '';
  const hasGst = hasValidGst(effectiveGstin);

  const evaluation = evaluateTurnoverCompliance({
    state: effectiveState,
    fySalesInr,
    hasGst,
  });

  if (options?.dispatchAlerts && !hasGst && evaluation.status !== 'OK') {
    await maybeDispatchTurnoverAlert({
      userId: shop.ownerId,
      email: shop.owner?.email || shop.email,
      sellerName: shop.owner?.name,
      shopName: shop.name,
      state: effectiveState,
      financialYearLabel: label,
      ...evaluation,
    }).catch(() => {});
  }

  return {
    shopId: shop.id,
    shopName: shop.name,
    state: effectiveState,
    hasGst,
    ...evaluation,
    financialYearLabel: label,
  };
}

async function maybeDispatchTurnoverAlert(params: {
  userId: string;
  email?: string | null;
  sellerName?: string | null;
  shopName: string;
  state: string;
  financialYearLabel: string;
  status: TurnoverComplianceStatus;
  fySalesInr: number;
  warnThresholdInr: number;
  blockThresholdInr: number;
}) {
  const alertTitle =
    params.status === 'LIMIT_REACHED'
      ? `🚫 GST Registration Required (${params.financialYearLabel})`
      : `⚠️ Turnover Approaching GST Limit (${params.financialYearLabel})`;

  const existing = await prisma.notification
    .findFirst({
      where: {
        userId: params.userId,
        title: alertTitle,
      },
      select: { id: true },
    })
    .catch(() => null);

  if (existing) return;

  const salesStr = `₹${Math.round(params.fySalesInr).toLocaleString('en-IN')}`;
  const capStr = `₹${Math.round(params.blockThresholdInr).toLocaleString('en-IN')}`;

  await prisma.notification.create({
    data: {
      userId: params.userId,
      type: 'SYSTEM',
      channel: 'IN_APP',
      title: alertTitle,
      message:
        params.status === 'LIMIT_REACHED'
          ? `Your non-GST store "${params.shopName}" has reached ${salesStr} in ${params.financialYearLabel} (threshold ${capStr} for ${params.state || 'your state'}). Upload an active GSTIN immediately to keep receiving orders.`
          : `Your store "${params.shopName}" has reached ${salesStr} in ${params.financialYearLabel}, close to the ${capStr} GST registration limit. Please apply for GSTIN soon to avoid order restrictions.`,
      link: '/seller/shop',
    },
  });

  const apiKey = process.env.BREVO_API_KEY;
  if (apiKey && params.email) {
    await axios
      .post(
        'https://api.brevo.com/v3/smtp/email',
        {
          sender: {
            name: 'JiivaaKart Compliance',
            email: process.env.BREVO_SENDER_EMAIL || 'noreply@jiivaakart.com',
          },
          to: [{ email: params.email, name: params.sellerName || params.shopName }],
          subject: `${alertTitle} — ${params.shopName}`,
          htmlContent: `<p>Namaste <strong>${params.sellerName || 'Partner'}</strong>,</p><p>Your store <strong>${params.shopName}</strong> has recorded <strong>${salesStr}</strong> in sales during ${params.financialYearLabel} against the GST threshold of <strong>${capStr}</strong>.</p><p>Please upload your active GSTIN in Seller Dashboard → Shop Settings to avoid any disruption.</p>`,
        },
        { headers: { 'api-key': apiKey, 'Content-Type': 'application/json' }, timeout: 8000 },
      )
      .catch(() => {});
  }
}

/**
 * Checkout guard: checks whether any non-GST shop in an order has exceeded its FY GST turnover cap.
 */
export async function checkShopsCheckoutTurnoverAllowed(shopIds: string[]): Promise<{
  allowed: boolean;
  blockedShop?: ShopTurnoverReport;
  reason?: string;
}> {
  const uniqueIds = Array.from(new Set(shopIds.filter(Boolean)));
  for (const id of uniqueIds) {
    const report = await getShopFyTurnoverReport(id, { dispatchAlerts: true }).catch(() => null);
    if (report && !report.hasGst && report.status === 'LIMIT_REACHED') {
      const capLakhs = Math.round(report.blockThresholdInr / 100000);
      return {
        allowed: false,
        blockedShop: report,
        reason: `"${report.shopName}" has crossed the ₹${capLakhs} Lakh annual non-GST turnover threshold and must upload a valid GSTIN before accepting new orders.`,
      };
    }
  }
  return { allowed: true };
}
