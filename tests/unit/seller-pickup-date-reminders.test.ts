import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PATCH as sellerOrdersPatch } from '@/app/api/v1/seller/orders/route';
import { OrderEmailNotificationService } from '@/backend/services/order-email.service';

const mocks = vi.hoisted(() => ({
  vendorOrderFindUnique: vi.fn(),
  vendorOrderFindMany: vi.fn(),
  vendorOrderUpdate: vi.fn(),
  shipmentFindFirst: vi.fn(),
  shipmentUpdateMany: vi.fn(),
  orderUpdateMany: vi.fn(),
  axiosPost: vi.fn(),
  sendSMS: vi.fn(),
  getCurrentUser: vi.fn(),
  ensureOrderSchemaSynced: vi.fn(),
}));

vi.mock('axios', () => ({
  default: {
    post: mocks.axiosPost,
    create: vi.fn(() => ({
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() },
      },
      get: vi.fn(),
      post: vi.fn(),
    })),
  },
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    vendorOrder: {
      findUnique: mocks.vendorOrderFindUnique,
      findMany: mocks.vendorOrderFindMany,
      update: mocks.vendorOrderUpdate,
    },
    shipment: {
      findFirst: mocks.shipmentFindFirst,
      updateMany: mocks.shipmentUpdateMany,
    },
    order: {
      updateMany: mocks.orderUpdateMany,
    },
  },
}));

vi.mock('@/frontend/features/notifications/services/sms.service', () => ({
  SmsService: {
    sendSMS: mocks.sendSMS,
  },
}));

vi.mock('@/backend/lib/order-schema-guard', () => ({
  ensureOrderSchemaSynced: mocks.ensureOrderSchemaSynced,
}));

vi.mock('@/backend/lib/session', () => ({
  ADMIN_SESSION_COOKIE_NAME: 'admin_session',
  SESSION_COOKIE_NAME: 'user_session',
  getCurrentUser: mocks.getCurrentUser,
}));

describe('Seller Shipping Date, Admin Sync & Email/SMS Reminders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.BREVO_API_KEY = 'test-brevo-key';
    mocks.ensureOrderSchemaSynced.mockResolvedValue(undefined);
    mocks.axiosPost.mockResolvedValue({ data: { messageId: 'msg_1' } });
    mocks.sendSMS.mockResolvedValue({ success: true });
    mocks.vendorOrderUpdate.mockResolvedValue({});
    mocks.shipmentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.orderUpdateMany.mockResolvedValue({ count: 1 });
  });

  it('sends both Email and SMS reminder to seller when shipping date is missing', async () => {
    mocks.vendorOrderFindUnique.mockResolvedValue({
      id: 'vo_1',
      vendorOrderNumber: 'NC-100-V1',
      masterOrder: { id: 'ord_1', orderNumber: 'NC-100', createdAt: new Date() },
      shop: {
        name: 'WUGO',
        email: 'wugo@example.com',
        phone: '9876543210',
        owner: { id: 'sel_1', name: 'Wugo Owner', email: 'wugo@example.com', mobile: '9876543210' },
        pickupLocations: [{ city: 'Agra', pincode: '282001' }],
      },
      items: [{ name: 'Mens Derby Shoes', quantity: 1 }],
    });

    const result = await OrderEmailNotificationService.sendSellerShippingDateReminder('vo_1');

    expect(result.success).toBe(true);
    expect(result.emailSent).toBe(true);
    expect(result.smsSent).toBe(true);
    expect(mocks.axiosPost).toHaveBeenCalledTimes(1);
    expect(mocks.sendSMS).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientMobile: '9876543210',
      }),
    );
    expect(mocks.vendorOrderUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'vo_1' },
      }),
    );
  });

  it('cadence notifies active pending orders without shipping date', async () => {
    mocks.vendorOrderFindMany.mockResolvedValue([{ id: 'vo_1' }]);
    mocks.vendorOrderFindUnique.mockResolvedValue({
      id: 'vo_1',
      vendorOrderNumber: 'NC-100-V1',
      masterOrder: { id: 'ord_1', orderNumber: 'NC-100', createdAt: new Date() },
      shop: {
        name: 'WUGO',
        email: 'wugo@example.com',
        phone: '9876543210',
        owner: { id: 'sel_1', name: 'Wugo Owner', email: 'wugo@example.com', mobile: '9876543210' },
        pickupLocations: [],
      },
      items: [{ name: 'Derby Shoes', quantity: 1 }],
    });

    const res = await OrderEmailNotificationService.notifyPendingSellerShippingDates();

    expect(res.checkedCount).toBe(1);
    expect(res.remindedCount).toBe(1);
  });

  it('updates VendorOrder, Shipment pickupScheduledDate, and Master Order when seller sets shipping date', async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 'sel_1', role: 'SELLER' });
    mocks.shipmentFindFirst.mockResolvedValue({
      id: 'shp_1',
      vendorOrderId: 'vo_1',
      masterOrderId: 'ord_1',
      status: 'CREATED',
      shop: { ownerId: 'sel_1' },
      masterOrder: { shipments: [] },
    });
    mocks.vendorOrderFindUnique.mockResolvedValue({
      id: 'vo_1',
      masterOrderId: 'ord_1',
      status: 'CONFIRMED',
      shop: { ownerId: 'sel_1' },
    });
    const futureDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    mocks.vendorOrderUpdate.mockResolvedValue({
      id: 'vo_1',
      sellerShippingDate: new Date(futureDate),
      sellerPickupSlot: '10:00 AM - 02:00 PM',
      status: 'PROCESSING',
      shippingStatus: 'PICKUP_SCHEDULED',
    });

    const req = new Request('http://localhost/api/v1/seller/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vendorOrderId: 'vo_1',
        action: 'SET_SHIPPING_DATE',
        shippingDate: futureDate,
        pickupSlot: '10:00 AM - 02:00 PM',
      }),
    });

    const res = await sellerOrdersPatch(req as any);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.shipmentUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { vendorOrderId: 'vo_1' },
        data: expect.objectContaining({
          status: 'PICKUP_SCHEDULED',
        }),
      }),
    );
    expect(mocks.orderUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'ord_1' }),
        data: expect.objectContaining({
          orderStatus: 'PROCESSING',
          shippingStatus: 'PICKUP_SCHEDULED',
        }),
      }),
    );
  });
});
