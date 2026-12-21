import { prisma } from '@/lib/prisma';
import { generateUniqueReferralCode, REWARDS_CONFIG } from '@/shared/config/rewards.config';

import { AdminRewardsService } from './admin-rewards.service';

export interface ReferralFriendRecord {
  id: string;
  friendName: string;
  friendUserId?: string;
  status: 'JOINED' | 'ORDER_PLACED' | 'DELIVERED_REWARDED' | 'ACTIVE';
  ordersCount: number;
  coinsAwarded: number;
  date: string;
}

export interface ReferralProfileData {
  userId: string;
  referralCode: string;
  shareUrl: string;
  whatsAppShareText: string;
  stats: {
    totalClicks: number;
    friendsJoined: number;
    successfulOrders: number;
    totalCoinsEarned: number;
    totalEarnedInr: number;
  };
  friends: ReferralFriendRecord[];
}

export interface ResolvedReferralInfo {
  valid: boolean;
  code: string;
  referrerUserId?: string;
  referrerName: string;
  discountInr: number;
  minOrderInr: number;
}

export class ReferralService {
  private static clickCounts = new Map<string, number>();
  private static tablesInitialized = false;

  /**
   * Lazily ensure PostgreSQL storage tables exist for persistent tracking
   */
  public static async ensureTables(): Promise<void> {
    if (this.tablesInitialized) return;
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS referral_clicks (
          code VARCHAR(100) PRIMARY KEY,
          clicks INTEGER NOT NULL DEFAULT 0,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS user_referral_codes (
          user_id VARCHAR(100) PRIMARY KEY,
          code VARCHAR(100) UNIQUE NOT NULL,
          user_name VARCHAR(255),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS referral_events (
          id VARCHAR(100) PRIMARY KEY,
          referrer_code VARCHAR(100) NOT NULL,
          referrer_user_id VARCHAR(100),
          friend_user_id VARCHAR(100),
          friend_name VARCHAR(255) NOT NULL,
          status VARCHAR(50) NOT NULL DEFAULT 'JOINED',
          coins_awarded INTEGER NOT NULL DEFAULT 100,
          orders_count INTEGER NOT NULL DEFAULT 0,
          date_label VARCHAR(100) NOT NULL DEFAULT 'Today',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Backward-compatible schema evolution for existing DBs (individual statements to avoid prepared statement multi-command error)
      await prisma
        .$executeRawUnsafe(
          `ALTER TABLE referral_events ADD COLUMN IF NOT EXISTS referrer_user_id VARCHAR(100);`,
        )
        .catch(() => {});
      await prisma
        .$executeRawUnsafe(
          `ALTER TABLE referral_events ADD COLUMN IF NOT EXISTS friend_user_id VARCHAR(100);`,
        )
        .catch(() => {});
      await prisma
        .$executeRawUnsafe(
          `ALTER TABLE referral_events ADD COLUMN IF NOT EXISTS orders_count INTEGER NOT NULL DEFAULT 0;`,
        )
        .catch(() => {});

      await prisma
        .$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_referral_events_code ON referral_events(referrer_code);`,
        )
        .catch(() => {});
      await prisma
        .$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_referral_events_friend_user ON referral_events(friend_user_id);`,
        )
        .catch(() => {});
      await prisma
        .$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_referral_events_referrer_user ON referral_events(referrer_user_id);`,
        )
        .catch(() => {});
      await prisma
        .$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_user_referral_codes_code ON user_referral_codes(code);`,
        )
        .catch(() => {});

      this.tablesInitialized = true;
    } catch (err) {
      console.warn('[ReferralService] DB table ensureTables fallback:', err);
    }
  }

  /**
   * Deterministically generate unique referral code: <NAME_SLUG><SHORT_HASH>
   */
  public static generateCode(userId: string, nameOrMobile?: string): string {
    return generateUniqueReferralCode(userId, nameOrMobile);
  }

  /**
   * Register or persist user's referral code into user_referral_codes lookup table
   */
  public static async registerUserCode(
    userId: string,
    code: string,
    userName?: string,
  ): Promise<void> {
    if (!userId || !code) return;
    const cleanCode = code
      .trim()
      .toUpperCase()
      .replace(/^JIIVAA-/, '');
    try {
      await this.ensureTables();
      await prisma.$executeRawUnsafe(
        `INSERT INTO user_referral_codes (user_id, code, user_name, created_at)
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id) DO UPDATE SET
           code = EXCLUDED.code,
           user_name = COALESCE(EXCLUDED.user_name, user_referral_codes.user_name)`,
        userId,
        cleanCode,
        userName || 'Jiivaa Shopper',
      );
    } catch (err) {
      console.warn('[ReferralService] registerUserCode db fallback:', err);
    }
  }

  /**
   * Find referrer user by code (supports with or without JIIVAA- prefix)
   */
  public static async findReferrer(code: string): Promise<{
    userId: string;
    userName: string;
    code: string;
  } | null> {
    const raw = (code || '').trim().toUpperCase();
    const clean = raw.replace(/^JIIVAA-/, '');
    if (!clean) return null;

    try {
      await this.ensureTables();
      const rows: any = await prisma.$queryRawUnsafe(
        `SELECT user_id as "userId", user_name as "userName", code
         FROM user_referral_codes
         WHERE UPPER(code) = $1 OR UPPER(code) = $2
         LIMIT 1`,
        clean,
        `JIIVAA-${clean}`,
      );

      if (Array.isArray(rows) && rows.length > 0) {
        return {
          userId: String(rows[0].userId),
          userName: String(rows[0].userName || 'A Boutique Friend'),
          code: String(rows[0].code),
        };
      }

      // Paginate through DB users cleanly so user #501+ codes resolve too, then cache into user_referral_codes
      let cursorId: string | undefined = undefined;
      while (true) {
        const dbUsers: any = await (prisma as any).user.findMany({
          take: 500,
          ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
          orderBy: { id: 'asc' },
          select: { id: true, name: true, mobile: true },
        });
        if (!Array.isArray(dbUsers) || dbUsers.length === 0) break;

        for (const u of dbUsers) {
          const genCode = generateUniqueReferralCode(u.id, u.name || u.mobile);
          if (genCode.toUpperCase() === clean || genCode.toUpperCase() === `JIIVAA-${clean}`) {
            const cleanGen = genCode.replace(/^JIIVAA-/, '').toUpperCase();
            await this.registerUserCode(u.id, cleanGen, u.name || 'Jiivaa Shopper').catch(() => {});
            return {
              userId: u.id,
              userName: u.name || 'A Boutique Friend',
              code: cleanGen,
            };
          }
        }

        if (dbUsers.length < 500) break;
        cursorId = dbUsers[dbUsers.length - 1].id;
      }
    } catch (err) {
      console.warn('[ReferralService] findReferrer fallback:', err);
    }

    return null;
  }

  /**
   * Check if a given code is a valid referral coupon format (<NAME_SLUG><SHORT_HASH> or JIIVAA-*)
   */
  public static isValidReferralCode(code: string): boolean {
    const clean = (code || '')
      .trim()
      .toUpperCase()
      .replace(/^JIIVAA-/, '');
    return clean.length >= 5 && /^[A-Z0-9]+$/.test(clean);
  }

  /**
   * Authoritatively resolve a referral code against real registered users & live rewards settings.
   * Rejects fake/non-existent codes cleanly (valid: false).
   */
  public static async resolveReferrerAsync(code: string): Promise<ResolvedReferralInfo> {
    const clean = (code || '')
      .trim()
      .toUpperCase()
      .replace(/^JIIVAA-/, '');
    const settings = await AdminRewardsService.getSettings().catch(() => null);
    const discountInr =
      settings?.referralRefereeDiscountInr ?? REWARDS_CONFIG.referralRefereeDiscountInr;
    const minOrderInr =
      settings?.referralRefereeMinOrderInr ?? REWARDS_CONFIG.referralRefereeMinOrderInr;

    if (!this.isValidReferralCode(code)) {
      return {
        valid: false,
        code: clean,
        referrerName: 'Unknown Referrer',
        discountInr,
        minOrderInr,
      };
    }

    const found = await this.findReferrer(clean);
    if (found) {
      return {
        valid: true,
        code: found.code.replace(/^JIIVAA-/, '').toUpperCase(),
        referrerUserId: found.userId,
        referrerName: found.userName,
        discountInr,
        minOrderInr,
      };
    }

    return {
      valid: false,
      code: clean,
      referrerName: 'Unknown Referrer',
      discountInr,
      minOrderInr,
    };
  }

  /**
   * Synchronous helper — never marks unverified codes as valid without DB lookup.
   */
  public static resolveReferrer(code: string): ResolvedReferralInfo {
    const clean = (code || '')
      .trim()
      .toUpperCase()
      .replace(/^JIIVAA-/, '');
    const settings = AdminRewardsService.getSettingsSync();
    return {
      valid: false,
      code: clean,
      referrerName: 'Unknown Referrer',
      discountInr: settings.referralRefereeDiscountInr ?? REWARDS_CONFIG.referralRefereeDiscountInr,
      minOrderInr: settings.referralRefereeMinOrderInr ?? REWARDS_CONFIG.referralRefereeMinOrderInr,
    };
  }

  /**
   * Record a real link click for a referral code
   */
  public static async recordClick(code: string): Promise<number> {
    const clean = (code || '')
      .trim()
      .toUpperCase()
      .replace(/^JIIVAA-/, '');
    if (!clean) return 0;
    const current = this.clickCounts.get(clean) || 0;
    const updated = current + 1;
    this.clickCounts.set(clean, updated);

    try {
      await this.ensureTables();
      await prisma.$executeRawUnsafe(
        `INSERT INTO referral_clicks (code, clicks, updated_at)
         VALUES ($1, 1, CURRENT_TIMESTAMP)
         ON CONFLICT (code) DO UPDATE SET
           clicks = referral_clicks.clicks + 1,
           updated_at = CURRENT_TIMESTAMP`,
        clean,
      );
    } catch (err) {
      console.warn('[ReferralService] recordClick db fallback:', err);
    }

    return updated;
  }

  /**
   * Record when an authenticated new friend applies / signs up via a valid referral code.
   *
   * Economic Flow (Anti-Abuse):
   * 1. Requires valid existing referrer in DB and no prior orders for friend.
   * 2. Records attribution in referral_events (coins_awarded = 0 until friend's 1st delivered order).
   * 3. Friend gets Flat ₹discountInr OFF directly on their 1st order via checkout coupon validation (no double-dipping).
   * 4. Referrer receives configured referralReferrerBonusCoins once the friend's 1st order is DELIVERED.
   */
  public static async recordFriendJoined(params: {
    code: string;
    friendName: string;
    friendUserId?: string;
  }): Promise<{
    success: boolean;
    message: string;
    coinsCredited?: number;
    discountInr?: number;
  }> {
    const { code, friendName, friendUserId } = params;
    const clean = (code || '')
      .trim()
      .toUpperCase()
      .replace(/^JIIVAA-/, '');
    if (!clean) {
      return { success: false, message: 'Please provide a valid referral code.' };
    }

    // Require authenticated non-guest user ID
    if (!friendUserId || friendUserId.startsWith('guest')) {
      return {
        success: false,
        message: 'Please sign up or log in to apply your friend invite code.',
      };
    }

    await this.ensureTables();
    const settings = await AdminRewardsService.getSettings().catch(() => null);
    const discountInr =
      settings?.referralRefereeDiscountInr ?? REWARDS_CONFIG.referralRefereeDiscountInr;
    const minOrderInr =
      settings?.referralRefereeMinOrderInr ?? REWARDS_CONFIG.referralRefereeMinOrderInr;

    // 1. Strictly resolve real referrer from DB (reject dummy/non-existent codes)
    const referrer = await this.findReferrer(clean);
    if (!referrer || !referrer.userId) {
      return {
        success: false,
        message: 'Invalid referral code. No matching JiivaaKart member found.',
      };
    }
    const referrerUserId = referrer.userId;

    // Self-referral prevention
    if (friendUserId === referrerUserId) {
      return {
        success: false,
        message: 'Aap apna khud ka referral code use nahi kar sakte.',
      };
    }

    // Prevent existing customers who already placed orders from claiming a welcome invite
    const priorOrdersCount = await prisma.order
      .count({
        where: {
          userId: friendUserId,
          orderStatus: { notIn: ['CANCELLED', 'RTO'] },
        },
      })
      .catch(() => 0);

    if (priorOrdersCount > 0) {
      return {
        success: false,
        message: 'Referral welcome discount sirf new users ke 1st order ke liye valid hai.',
      };
    }

    // Check if referee has already linked a referral
    const [existingClaims, existingLedger]: any = await Promise.all([
      prisma
        .$queryRawUnsafe(
          `SELECT id FROM referral_events WHERE friend_user_id = $1 LIMIT 1`,
          friendUserId,
        )
        .catch(() => []),
      prisma
        .$queryRawUnsafe(
          `SELECT id FROM user_coins_ledger WHERE user_id = $1 AND reference = $2 LIMIT 1`,
          friendUserId,
          `ref_welcome_${friendUserId}`,
        )
        .catch(() => []),
    ]);

    if (
      (Array.isArray(existingClaims) && existingClaims.length > 0) ||
      (Array.isArray(existingLedger) && existingLedger.length > 0)
    ) {
      return {
        success: false,
        message: 'Aapne pehle hi referral welcome offer claim kar liya hai.',
      };
    }

    const cleanFriendName = (friendName || 'New Friend').trim();

    // 2. Save attribution into referral_events (no unverified coins before delivery)
    try {
      await prisma.$executeRawUnsafe(
        `INSERT INTO referral_events (
           id, referrer_code, referrer_user_id, friend_user_id, friend_name,
           status, coins_awarded, orders_count, date_label, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, 'JOINED', 0, 0, 'Joined', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         ON CONFLICT (id) DO NOTHING`,
        `ref_event_${friendUserId}`,
        referrer.code.replace(/^JIIVAA-/, '').toUpperCase(),
        referrerUserId,
        friendUserId,
        cleanFriendName,
      );
    } catch (err) {
      console.warn('[ReferralService] recordFriendJoined db fallback:', err);
    }

    return {
      success: true,
      message: `🎉 Invite linked! Code ${referrer.code.replace(/^JIIVAA-/, '')} se apne 1st order (₹${minOrderInr}+) par Flat ₹${discountInr} OFF paayein!`,
      coinsCredited: 0,
      discountInr,
    };
  }

  /**
   * Attempts to link an incoming referral code during OTP or Google sign-in.
   * Works for both brand-new signups and existing zero-order accounts while keeping
   * login unblocked if the account is ineligible.
   */
  public static async tryAttributeOnSignIn(params: {
    rawCode?: string | null;
    userId: string;
    userName?: string | null;
  }): Promise<{ linked: boolean; code?: string; message?: string }> {
    const clean = (params.rawCode || '')
      .trim()
      .toUpperCase()
      .replace(/^JIIVAA-/, '');
    if (!clean || !this.isValidReferralCode(clean) || !params.userId) {
      return { linked: false };
    }

    const res = await this.recordFriendJoined({
      code: clean,
      friendName: params.userName || 'Friend',
      friendUserId: params.userId,
    }).catch(() => null);

    if (!res) {
      return { linked: false };
    }

    return {
      linked: Boolean(res.success),
      code: res.success ? clean : undefined,
      message: res.message,
    };
  }

  /**
   * Complete referral rewards when referee's order is DELIVERED.
   * Reads live AdminRewardsService settings and supports attribution either via referral_events
   * OR directly from Order.couponCode (if friend applied referrer's code at checkout without /claim).
   */
  public static async recordFriendDeliveredOrder(
    friendUserId: string,
    orderId: string,
    orderNumber?: string,
  ): Promise<void> {
    if (!friendUserId || !orderId) return;

    try {
      await this.ensureTables();
      const settings = await AdminRewardsService.getSettings().catch(() => null);
      const firstOrderCoins =
        settings?.referralReferrerBonusCoins ?? REWARDS_CONFIG.referralReferrerFirstOrderCoins;
      const repeatOrderCoins = REWARDS_CONFIG.referralReferrerRepeatOrderCoins;
      const coinToInrRatio = settings?.coinToInrRatio ?? REWARDS_CONFIG.coinToInrRatio;

      // Check idempotency: avoid awarding bonus twice for the same delivered order
      const ledgerCheck: any = await prisma
        .$queryRawUnsafe(
          `SELECT id FROM user_coins_ledger WHERE reference = $1 LIMIT 1`,
          `ref_delivered_${orderId}`,
        )
        .catch(() => []);

      if (Array.isArray(ledgerCheck) && ledgerCheck.length > 0) {
        return; // Already processed
      }

      // Lookup referral event for this friend
      let events: any = await prisma
        .$queryRawUnsafe(
          `SELECT id, referrer_code as "referrerCode", referrer_user_id as "referrerUserId",
                  friend_name as "friendName", coins_awarded as "coinsAwarded",
                  orders_count as "ordersCount"
           FROM referral_events
           WHERE friend_user_id = $1
           ORDER BY created_at ASC
           LIMIT 1`,
          friendUserId,
        )
        .catch(() => []);

      // Auto-link attribution if friend applied referrer's couponCode directly at checkout
      if (!Array.isArray(events) || events.length === 0) {
        const orderRow = await prisma.order
          .findUnique({
            where: { id: orderId },
            select: { couponCode: true, user: { select: { name: true, email: true } } },
          })
          .catch(() => null);

        if (orderRow?.couponCode) {
          const referrer = await this.findReferrer(orderRow.couponCode);
          if (referrer && referrer.userId !== friendUserId) {
            const fName = orderRow.user?.name || orderRow.user?.email || 'Jiivaa Friend';
            await prisma
              .$executeRawUnsafe(
                `INSERT INTO referral_events (
                   id, referrer_code, referrer_user_id, friend_user_id, friend_name,
                   status, coins_awarded, orders_count, date_label, created_at, updated_at
                 ) VALUES ($1, $2, $3, $4, $5, 'JOINED', 0, 0, 'Joined', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                 ON CONFLICT (id) DO NOTHING`,
                `ref_event_${friendUserId}`,
                referrer.code.replace(/^JIIVAA-/, '').toUpperCase(),
                referrer.userId,
                friendUserId,
                fName,
              )
              .catch(() => {});

            events = await prisma
              .$queryRawUnsafe(
                `SELECT id, referrer_code as "referrerCode", referrer_user_id as "referrerUserId",
                        friend_name as "friendName", coins_awarded as "coinsAwarded",
                        orders_count as "ordersCount"
                 FROM referral_events
                 WHERE friend_user_id = $1
                 ORDER BY created_at ASC
                 LIMIT 1`,
                friendUserId,
              )
              .catch(() => []);
          }
        }
      }

      if (!Array.isArray(events) || events.length === 0) {
        return;
      }

      const event = events[0];
      const referrerUserId = event.referrerUserId;
      const currentOrdersCount = Number(event.ordersCount || 0);
      const currentCoinsAwarded = Number(event.coinsAwarded || 0);
      const friendName = event.friendName || 'Friend';
      const orderRef = orderNumber || orderId.slice(0, 8);

      if (currentOrdersCount === 0) {
        const rewardInr = Math.round(firstOrderCoins * coinToInrRatio);
        if (referrerUserId && firstOrderCoins > 0) {
          await AdminRewardsService.recordCoinTransaction({
            userId: referrerUserId,
            amount: firstOrderCoins,
            type: 'REFERRAL_BONUS',
            reference: `ref_delivered_${orderId}`,
            description: `Referral Reward: ${firstOrderCoins} Coins (₹${rewardInr}) for ${friendName}'s 1st delivered order (#${orderRef})!`,
          });
        }

        await prisma.$executeRawUnsafe(
          `UPDATE referral_events
           SET orders_count = 1,
               coins_awarded = $1,
               status = 'DELIVERED_REWARDED',
               date_label = '1st Order Delivered',
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $2`,
          currentCoinsAwarded + firstOrderCoins,
          event.id,
        );
      } else {
        if (referrerUserId && repeatOrderCoins > 0) {
          await AdminRewardsService.recordCoinTransaction({
            userId: referrerUserId,
            amount: repeatOrderCoins,
            type: 'REFERRAL_BONUS',
            reference: `ref_delivered_${orderId}`,
            description: `Referral Perk: +${repeatOrderCoins} coins for ${friendName}'s delivered order (#${orderRef})`,
          });
        }

        await prisma.$executeRawUnsafe(
          `UPDATE referral_events
           SET orders_count = orders_count + 1,
               coins_awarded = $1,
               status = 'ACTIVE',
               date_label = 'Delivered',
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $2`,
          currentCoinsAwarded + repeatOrderCoins,
          event.id,
        );
      }
    } catch (err) {
      console.warn('[ReferralService] recordFriendDeliveredOrder error:', err);
    }
  }

  /**
   * Get Referral Profile & Stats for an authenticated user (guests never receive a dummy code).
   */
  public static async getProfile(
    userId: string,
    originUrl = 'http://localhost:3000',
    userName?: string,
    codeOverride?: string,
  ): Promise<ReferralProfileData> {
    if (!userId || userId.startsWith('guest')) {
      return {
        userId: 'guest',
        referralCode: '',
        shareUrl: `${originUrl}/referral`,
        whatsAppShareText: '',
        stats: {
          totalClicks: 0,
          friendsJoined: 0,
          successfulOrders: 0,
          totalCoinsEarned: 0,
          totalEarnedInr: 0,
        },
        friends: [],
      };
    }

    const settings = await AdminRewardsService.getSettings().catch(() => null);
    const coinToInrRatio = settings?.coinToInrRatio ?? REWARDS_CONFIG.coinToInrRatio;
    const discountInr =
      settings?.referralRefereeDiscountInr ?? REWARDS_CONFIG.referralRefereeDiscountInr;

    const candidateUserIds = new Set<string>([userId]);

    // Determine clean uppercase deterministic referral code for authenticated user
    let referralCode = (codeOverride || '')
      .trim()
      .replace(/^JIIVAA-/, '')
      .toUpperCase();
    if (!referralCode) {
      referralCode = this.generateCode(userId, userName)
        .replace(/^JIIVAA-/, '')
        .toUpperCase();
    }

    const shareUrl = `${originUrl}/r/${referralCode}`;
    const whatsAppShareText = REWARDS_CONFIG.getWhatsAppShareText(
      referralCode,
      shareUrl,
      discountInr,
    );

    const primaryUserId = userId;
    await this.registerUserCode(primaryUserId, referralCode, userName).catch(() => {});

    let clicks = this.clickCounts.get(referralCode) || 0;
    const friendsMap = new Map<string, ReferralFriendRecord>();

    try {
      await this.ensureTables();

      // 1. Query clicks
      const clicksRows: any = await prisma
        .$queryRawUnsafe(
          `SELECT clicks FROM referral_clicks WHERE UPPER(code) = UPPER($1) OR UPPER(code) = UPPER($2) LIMIT 1`,
          referralCode,
          `JIIVAA-${referralCode}`,
        )
        .catch(() => []);
      if (
        Array.isArray(clicksRows) &&
        clicksRows.length > 0 &&
        typeof clicksRows[0].clicks === 'number'
      ) {
        clicks = Math.max(clicks, Number(clicksRows[0].clicks));
      }

      // 2. Query referral_events by authenticated user ID (plus exact code)
      const codeEvents: any = await prisma
        .$queryRawUnsafe(
          `SELECT id, friend_name as "friendName", friend_user_id as "friendUserId",
                  status, coins_awarded as "coinsAwarded", orders_count as "ordersCount",
                  date_label as "date"
           FROM referral_events
           WHERE referrer_user_id = $1 OR UPPER(referrer_code) = UPPER($2) OR UPPER(referrer_code) = UPPER($3)
           ORDER BY created_at DESC
           LIMIT 50`,
          primaryUserId,
          referralCode,
          `JIIVAA-${referralCode}`,
        )
        .catch(() => []);

      if (Array.isArray(codeEvents)) {
        for (const r of codeEvents) {
          const key = (r.friendUserId ? String(r.friendUserId) : String(r.id)).toLowerCase();
          friendsMap.set(key, {
            id: String(r.id),
            friendName: String(r.friendName || 'Jiivaa Friend'),
            friendUserId: r.friendUserId ? String(r.friendUserId) : undefined,
            status: (r.status || 'JOINED') as ReferralFriendRecord['status'],
            ordersCount: Number(r.ordersCount || 0),
            coinsAwarded: Number(r.coinsAwarded || 0),
            date: String(r.date || 'Today'),
          });
        }
      }

      // 3. Reconcile with user_coins_ledger for this user only (skipping ref_welcome_ referee credits)
      for (const uid of Array.from(candidateUserIds)) {
        const ledgerRows: any = await prisma
          .$queryRawUnsafe(
            `SELECT id, amount, type, reference, description, created_at as "createdAt"
             FROM user_coins_ledger
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT 100`,
            uid,
          )
          .catch(() => []);

        if (Array.isArray(ledgerRows) && ledgerRows.length > 0) {
          for (const tx of ledgerRows) {
            const desc = String(tx.description || '');
            const type = String(tx.type || '');
            const ref = String(tx.reference || '');

            const isReferralTx =
              type === 'REFERRAL_BONUS' ||
              ref.startsWith('ref_join_') ||
              ref.startsWith('ref_delivered_') ||
              desc.toLowerCase().includes('joined via your code');

            if (!isReferralTx || ref.startsWith('ref_welcome_')) continue;

            let friendName = 'Jiivaa Friend';
            const joinMatch = desc.match(/Friend\s+(.+?)\s+joined/i);
            const orderMatch = desc.match(/bonus for\s+(.+?)'s\s+1st delivered order/i);
            const repeatMatch = desc.match(/for\s+(.+?)'s\s+delivered order/i);
            if (joinMatch && joinMatch[1]) {
              friendName = joinMatch[1].trim();
            } else if (orderMatch && orderMatch[1]) {
              friendName = orderMatch[1].trim();
            } else if (repeatMatch && repeatMatch[1]) {
              friendName = repeatMatch[1].trim();
            }

            const friendUserId = ref.startsWith('ref_join_')
              ? ref.replace('ref_join_', '')
              : undefined;
            const isDelivered =
              ref.startsWith('ref_delivered_') || desc.toLowerCase().includes('delivered order');
            const status: ReferralFriendRecord['status'] = isDelivered
              ? 'DELIVERED_REWARDED'
              : 'JOINED';
            const ordersCount = isDelivered ? 1 : 0;
            const coinsAwarded = Number(tx.amount || 0);
            const dateLabel = tx.createdAt
              ? new Date(tx.createdAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Recently';

            const key = (friendUserId || String(tx.id)).toLowerCase();
            const existing = friendsMap.get(key);

            if (existing) {
              if (isDelivered) {
                existing.status = 'DELIVERED_REWARDED';
                existing.ordersCount = Math.max(existing.ordersCount, 1);
              }
              existing.coinsAwarded = Math.max(existing.coinsAwarded, coinsAwarded);
            } else {
              friendsMap.set(key, {
                id: String(tx.id),
                friendName,
                friendUserId,
                status,
                ordersCount,
                coinsAwarded,
                date: dateLabel,
              });
            }
          }
        }
      }
    } catch (err) {
      console.warn('[ReferralService] getProfile db query fallback:', err);
    }

    const friends = Array.from(friendsMap.values());
    const successfulOrders = friends.reduce((sum, f) => sum + (f.ordersCount || 0), 0);
    const totalCoinsEarned = friends.reduce((sum, f) => sum + (f.coinsAwarded || 0), 0);

    return {
      userId: primaryUserId,
      referralCode,
      shareUrl,
      whatsAppShareText,
      stats: {
        totalClicks: clicks,
        friendsJoined: friends.length,
        successfulOrders,
        totalCoinsEarned,
        totalEarnedInr: Math.round(totalCoinsEarned * coinToInrRatio),
      },
      friends,
    };
  }
}
