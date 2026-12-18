import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminRewardsService } from '../../src/backend/services/admin-rewards.service';
import { ReferralService } from '../../src/backend/services/referral.service';
import { CouponRepository } from '../../src/frontend/features/coupons/repositories/coupon.repository';
import { CouponService } from '../../src/frontend/features/coupons/services/coupon.service';
import { prisma } from '../../src/lib/prisma';
import { calculateMaxSpendableCoins } from '../../src/shared/config/rewards.config';

describe('Refer & Earn Security, Attribution & Coin Cap Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('never generates a dummy referral code or stats for unauthenticated guests', async () => {
    const profile = await ReferralService.getProfile('guest', 'https://jiivaakart.com');
    expect(profile.userId).toBe('guest');
    expect(profile.referralCode).toBe('');
    expect(profile.friends).toEqual([]);
    expect(profile.stats.totalCoinsEarned).toBe(0);

    const anonProfile = await ReferralService.getProfile('guest-user-default');
    expect(anonProfile.referralCode).toBe('');
  });

  it('rejects fake or dummy referral codes like JIIVA82E / FAKE999 during resolution', async () => {
    vi.spyOn(AdminRewardsService, 'getSettings').mockResolvedValue({
      coinToInrRatio: 0.1,
      spendToCoinRatio: 10,
      maxOrderCoinRedemptionPct: 25,
      signupBonusCoins: 0,
      reviewBonusCoins: 1,
      firstOrderBonusCoins: 0,
      referralRefereeDiscountInr: 50,
      referralRefereeMinOrderInr: 999,
      referralReferrerBonusCoins: 500,
      tierValidityYears: 3,
    });
    vi.spyOn(ReferralService, 'findReferrer').mockResolvedValue(null);

    const res = await ReferralService.resolveReferrerAsync('JIIVA82E');
    expect(res.valid).toBe(false);
    expect(res.referrerUserId).toBeUndefined();
    expect(res.minOrderInr).toBe(999);
    expect(res.discountInr).toBe(50);

    const syncRes = ReferralService.resolveReferrer('FRIEND50');
    expect(syncRes.valid).toBe(false);
  });

  it('rejects self-referrals, unauthenticated guests, and repeat buyers in recordFriendJoined', async () => {
    vi.spyOn(ReferralService, 'ensureTables').mockResolvedValue(undefined);
    vi.spyOn(AdminRewardsService, 'getSettings').mockResolvedValue({
      coinToInrRatio: 0.1,
      spendToCoinRatio: 10,
      maxOrderCoinRedemptionPct: 25,
      signupBonusCoins: 0,
      reviewBonusCoins: 1,
      firstOrderBonusCoins: 0,
      referralRefereeDiscountInr: 50,
      referralRefereeMinOrderInr: 999,
      referralReferrerBonusCoins: 500,
      tierValidityYears: 3,
    });

    const guestRes = await ReferralService.recordFriendJoined({
      code: 'GURVI3FA',
      friendName: 'Guest',
      friendUserId: undefined,
    });
    expect(guestRes.success).toBe(false);

    vi.spyOn(ReferralService, 'findReferrer').mockResolvedValue({
      userId: 'user-owner-1',
      userName: 'Gurvi',
      code: 'GURVI3FA',
    });

    const selfRes = await ReferralService.recordFriendJoined({
      code: 'GURVI3FA',
      friendName: 'Gurvi',
      friendUserId: 'user-owner-1',
    });
    expect(selfRes.success).toBe(false);

    vi.spyOn(prisma.order, 'count').mockResolvedValue(1);
    const repeatBuyerRes = await ReferralService.recordFriendJoined({
      code: 'GURVI3FA',
      friendName: 'Returning Buyer',
      friendUserId: 'user-friend-2',
    });
    expect(repeatBuyerRes.success).toBe(false);
    expect(repeatBuyerRes.message).toContain('1st order');
  });

  it('enforces real-referrer check, auth, self-referral block, and 1st-order check on referral coupons', async () => {
    vi.spyOn(CouponRepository, 'findByCode').mockResolvedValue(null);

    // 1. Fake / non-existent code rejected
    vi.spyOn(ReferralService, 'resolveReferrerAsync').mockResolvedValueOnce({
      valid: false,
      code: 'FAKE999',
      referrerName: 'Unknown Referrer',
      discountInr: 50,
      minOrderInr: 499,
    });
    const fakeCouponRes = await CouponService.validateCoupon('user-2', {
      code: 'FAKE999',
      cartAmount: 1000,
    });
    expect(fakeCouponRes.success).toBe(false);
    expect(fakeCouponRes.statusCode).toBe(404);

    // 2. Guest user cannot apply a valid referral coupon
    vi.spyOn(ReferralService, 'resolveReferrerAsync').mockResolvedValue({
      valid: true,
      code: 'GURVI3FA',
      referrerUserId: 'user-1',
      referrerName: 'Gurvi',
      discountInr: 50,
      minOrderInr: 499,
    });
    const guestCouponRes = await CouponService.validateCoupon('', {
      code: 'GURVI3FA',
      cartAmount: 1000,
    });
    expect(guestCouponRes.success).toBe(false);
    expect(guestCouponRes.statusCode).toBe(401);

    // 3. Self-referral rejected
    const selfCouponRes = await CouponService.validateCoupon('user-1', {
      code: 'GURVI3FA',
      cartAmount: 1000,
    });
    expect(selfCouponRes.success).toBe(false);
    expect(selfCouponRes.statusCode).toBe(400);

    // 4. Returning buyer rejected (1st order only)
    vi.spyOn(prisma.order, 'count').mockResolvedValueOnce(2);
    const repeatCouponRes = await CouponService.validateCoupon('user-2', {
      code: 'GURVI3FA',
      cartAmount: 1000,
    });
    expect(repeatCouponRes.success).toBe(false);
    expect(repeatCouponRes.statusCode).toBe(400);

    // 5. Eligible new buyer gets exact live discount when cart >= minOrderInr
    vi.spyOn(prisma.order, 'count').mockResolvedValueOnce(0);
    vi.spyOn(CouponRepository, 'countUserUsages').mockResolvedValueOnce(0);
    const validCouponRes = await CouponService.validateCoupon('user-2', {
      code: 'GURVI3FA',
      cartAmount: 1000,
    });
    expect(validCouponRes.success).toBe(true);
    expect(validCouponRes.data?.discountAmount).toBe(50);
  });

  it('caps redeemable coins to configured percentage and coin ratio', () => {
    const calc = calculateMaxSpendableCoins(1000, 5000, 0.1, 25);
    expect(calc.maxDiscountInr).toBe(250);
    expect(calc.spendableCoins).toBe(2500);
    expect(calc.discountInr).toBe(250);

    const limitedWallet = calculateMaxSpendableCoins(1000, 300, 0.1, 25);
    expect(limitedWallet.spendableCoins).toBe(300);
    expect(limitedWallet.discountInr).toBe(30);
  });
});
