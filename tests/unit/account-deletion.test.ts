import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { DELETE, GET } from '@/app/api/v1/account/route';

const mockGetCurrentUser = vi.hoisted(() => vi.fn());
const mockClearAuthCookie = vi.hoisted(() => vi.fn());
const mockExecuteRawUnsafe = vi.hoisted(() => vi.fn());

const mockTx = vi.hoisted(() => ({
  customerProfile: { deleteMany: vi.fn() },
  userSession: { deleteMany: vi.fn() },
  session: { deleteMany: vi.fn() },
  account: { deleteMany: vi.fn() },
  cart: { deleteMany: vi.fn() },
  wishlist: { deleteMany: vi.fn() },
  notification: { deleteMany: vi.fn() },
  review: { deleteMany: vi.fn() },
  shopReview: { deleteMany: vi.fn() },
  otpVerification: { deleteMany: vi.fn() },
  otpToken: { deleteMany: vi.fn() },
  address: { deleteMany: vi.fn(), updateMany: vi.fn() },
  user: { update: vi.fn() },
}));

const mockPrisma = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
  },
  $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
  $executeRawUnsafe: mockExecuteRawUnsafe,
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/backend/lib/session', () => ({
  ADMIN_SESSION_COOKIE_NAME: 'navya_admin_session',
  SESSION_COOKIE_NAME: 'navya_session',
  SESSION_HINT_COOKIE_NAME: 'jk_logged_in',
  clearAuthCookie: mockClearAuthCookie,
  getCurrentUser: mockGetCurrentUser,
}));

describe('Account Deletion API (/api/v1/account)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockClearAuthCookie.mockResolvedValue(undefined);
    mockExecuteRawUnsafe.mockResolvedValue(0);
  });

  it('rejects unauthenticated GET and DELETE calls with 401', async () => {
    mockGetCurrentUser.mockResolvedValue(null);

    const getRes = await GET(new NextRequest('http://localhost:3000/api/v1/account'));
    const delRes = await DELETE(
      new NextRequest('http://localhost:3000/api/v1/account', { method: 'DELETE' }),
    );

    expect(getRes.status).toBe(401);
    expect(delRes.status).toBe(401);
  });

  it('blocks admin self-deletion with 403', async () => {
    mockGetCurrentUser.mockResolvedValue({ id: 'adm_1', role: 'ADMIN' });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'adm_1',
      role: 'ADMIN',
      email: 'admin@jiivaakart.com',
      mobile: '9876543210',
      deletedAt: null,
      ownedShops: [],
      _count: { orders: 0 },
    });

    const res = await DELETE(
      new NextRequest('http://localhost:3000/api/v1/account', { method: 'DELETE' }),
    );

    expect(res.status).toBe(403);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('blocks deletion for active boutique sellers with 409', async () => {
    mockGetCurrentUser.mockResolvedValue({ id: 'sel_1', role: 'SELLER' });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'sel_1',
      role: 'SELLER',
      email: 'seller@boutique.in',
      mobile: '9876543211',
      deletedAt: null,
      ownedShops: [{ id: 'shp_1', status: 'APPROVED' }],
      _count: { orders: 2 },
    });

    const res = await DELETE(
      new NextRequest('http://localhost:3000/api/v1/account', { method: 'DELETE' }),
    );

    expect(res.status).toBe(409);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('anonymizes customer PII, retains order-linked GST state/pincode, and clears sessions on DELETE', async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: 'usr_123',
      role: 'USER',
      email: 'ananya@example.com',
      phone: '9876543210',
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'usr_123',
      role: 'USER',
      email: 'ananya@example.com',
      mobile: '9876543210',
      deletedAt: null,
      ownedShops: [],
      _count: { orders: 3 },
    });

    const res = await DELETE(
      new NextRequest('http://localhost:3000/api/v1/account', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer mobile_jwt_token' },
      }),
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.retainedOrdersCount).toBe(3);
    expect(json.retainedGstInvoices).toBe(true);

    // Personal tables purged
    expect(mockTx.customerProfile.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'usr_123' },
    });
    expect(mockTx.userSession.deleteMany).toHaveBeenCalledWith({ where: { userId: 'usr_123' } });
    expect(mockTx.cart.deleteMany).toHaveBeenCalledWith({ where: { userId: 'usr_123' } });
    expect(mockTx.wishlist.deleteMany).toHaveBeenCalledWith({ where: { userId: 'usr_123' } });
    expect(mockTx.review.deleteMany).toHaveBeenCalledWith({ where: { userId: 'usr_123' } });

    // Order-linked addresses keep city/state/pincode while scrubbing recipient contact info
    expect(mockTx.address.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'usr_123',
        OR: [{ orders: { some: {} } }, { paymentIntents: { some: {} } }],
      },
      data: expect.objectContaining({
        fullName: 'Deleted User',
        mobile: '0000000000',
        addressLine1: 'Anonymized (Account Deleted)',
        addressLine2: null,
        isDefault: false,
      }),
    });

    // User PII anonymized without breaking Order/GST FKs
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: 'usr_123' },
      data: expect.objectContaining({
        name: 'Deleted User',
        email: null,
        mobile: null,
        avatar: null,
        password: null,
        approvalStatus: 'DELETED',
      }),
    });

    expect(mockClearAuthCookie).toHaveBeenCalledTimes(1);
    expect(mockExecuteRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('push_subscriptions'),
      'usr_123',
    );
  });
});
