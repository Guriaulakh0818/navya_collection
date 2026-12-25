import { OrderStatus, ShippingStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  canTransitionShipmentStatus,
  extractBharatShipWebhookPayload,
  mapNormalizedToPrismaShippingStatus,
  mapShippingStatusToVendorOrderStatus,
  ShippingStatusSyncService,
} from '@/backend/services/shipping/shipping-status-sync.service';

const mockState = vi.hoisted(() => {
  const shipmentUpdate = vi.fn().mockResolvedValue({});
  const vendorOrderUpdate = vi.fn().mockResolvedValue({});
  const vendorOrderFindFirst = vi.fn().mockResolvedValue(null);
  const orderUpdate = vi.fn().mockResolvedValue({});
  const orderItemUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
  const trackingEventCreateMany = vi.fn().mockResolvedValue({ count: 1 });
  const trackingEventFindUnique = vi.fn().mockResolvedValue(null);
  const notificationCreate = vi.fn().mockResolvedValue({});
  const notificationCreateMany = vi.fn().mockResolvedValue({ count: 1 });
  const userFindMany = vi.fn().mockResolvedValue([{ id: 'admin_1' }]);

  const txClient = {
    shipment: { update: shipmentUpdate },
    vendorOrder: { update: vendorOrderUpdate },
    order: { update: orderUpdate },
    orderItem: { updateMany: orderItemUpdateMany },
    shipmentTrackingEvent: { createMany: trackingEventCreateMany },
  };

  return {
    shipmentFindUnique: vi.fn(),
    shipmentUpdate,
    vendorOrderUpdate,
    vendorOrderFindFirst,
    orderUpdate,
    orderItemUpdateMany,
    trackingEventCreateMany,
    trackingEventFindUnique,
    notificationCreate,
    notificationCreateMany,
    userFindMany,
    txClient,
    transaction: vi.fn(async (cb: (tx: typeof txClient) => Promise<unknown>) => cb(txClient)),
    notifyOrderStatusChanged: vi.fn().mockResolvedValue(undefined),
    sendTransactionalEmail: vi.fn().mockResolvedValue(true),
    loyaltyDelivered: vi.fn().mockResolvedValue(undefined),
    foundingDelivered: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock('@/lib/prisma', () => ({
  prisma: {
    shipment: {
      findUnique: mockState.shipmentFindUnique,
      findMany: vi.fn().mockResolvedValue([]),
      update: mockState.shipmentUpdate,
    },
    vendorOrder: {
      findFirst: mockState.vendorOrderFindFirst,
      update: mockState.vendorOrderUpdate,
    },
    order: {
      update: mockState.orderUpdate,
    },
    shipmentTrackingEvent: {
      findUnique: mockState.trackingEventFindUnique,
      create: vi.fn().mockResolvedValue({}),
    },
    notification: {
      create: mockState.notificationCreate,
      createMany: mockState.notificationCreateMany,
    },
    user: {
      findMany: mockState.userFindMany,
    },
    $transaction: mockState.transaction,
  },
}));

vi.mock('@/backend/services/order-email.service', () => ({
  OrderEmailNotificationService: {
    notifyOrderStatusChanged: mockState.notifyOrderStatusChanged,
    sendTransactionalEmail: mockState.sendTransactionalEmail,
  },
}));

vi.mock('@/backend/services/loyalty.service', () => ({
  LoyaltyService: {
    processOrderDelivered: mockState.loyaltyDelivered,
  },
}));

vi.mock('@/backend/services/founding-50.service', () => ({
  Founding50Service: {
    processMasterOrderDelivered: mockState.foundingDelivered,
  },
}));

describe('BharatShip Status Sync & Propagation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('extracts nested BharatShip webhook payload fields cleanly', () => {
    const parsed = extractBharatShipWebhookPayload({
      data: {
        awb_number: 'AWB99887766',
        client_order_id: 'NAV-SHP-123456-01',
        current_status_code: 4,
        current_status: 'In Transit',
        courier_name: 'Delhivery Surface',
        scans: [
          {
            date: '2026-12-25T10:00:00Z',
            activity: 'Arrived at Jaipur Hub',
            location: 'Jaipur, RJ',
          },
        ],
      },
    });

    expect(parsed.awb).toBe('AWB99887766');
    expect(parsed.clientOrderId).toBe('NAV-SHP-123456-01');
    expect(parsed.rawCode).toBe(4);
    expect(parsed.rawTitle).toBe('In Transit');
    expect(parsed.courierName).toBe('Delhivery Surface');
    expect(parsed.activity).toBe('Arrived at Jaipur Hub');
    expect(parsed.location).toBe('Jaipur, RJ');
  });

  it('maps shipment tracking statuses accurately to VendorOrder OrderStatus', () => {
    expect(mapShippingStatusToVendorOrderStatus('PACKED', 'PENDING')).toBe(OrderStatus.PROCESSING);
    expect(mapShippingStatusToVendorOrderStatus('PICKUP_SCHEDULED', 'CONFIRMED')).toBe(
      OrderStatus.PROCESSING,
    );
    expect(mapShippingStatusToVendorOrderStatus('IN_TRANSIT', 'PROCESSING')).toBe(
      OrderStatus.SHIPPED,
    );
    expect(mapShippingStatusToVendorOrderStatus('OUT_FOR_DELIVERY', 'SHIPPED')).toBe(
      OrderStatus.SHIPPED,
    );
    expect(mapShippingStatusToVendorOrderStatus('UNDELIVERED', 'SHIPPED')).toBe(
      OrderStatus.SHIPPED,
    );
    expect(mapShippingStatusToVendorOrderStatus('DELIVERED', 'SHIPPED')).toBe(
      OrderStatus.DELIVERED,
    );
    expect(mapShippingStatusToVendorOrderStatus('RTO_INITIATED', 'SHIPPED')).toBe(OrderStatus.RTO);
    expect(mapNormalizedToPrismaShippingStatus('OUT_FOR_DELIVERY')).toBe(
      ShippingStatus.OUT_FOR_DELIVERY,
    );
  });

  it('prevents invalid backwards regressions while allowing legitimate NDR retries', () => {
    expect(canTransitionShipmentStatus('DELIVERED', 'RTO_INITIATED').allowed).toBe(false);
    expect(canTransitionShipmentStatus('IN_TRANSIT', 'PENDING').allowed).toBe(false);
    expect(canTransitionShipmentStatus('UNDELIVERED', 'OUT_FOR_DELIVERY').allowed).toBe(true);
    expect(canTransitionShipmentStatus('READY_TO_SHIP', 'IN_TRANSIT').allowed).toBe(true);
  });

  it('propagates BharatShip status to Shipment, VendorOrder (fallback match), Master Order, and multi-party alerts', async () => {
    mockState.shipmentFindUnique.mockResolvedValueOnce({
      id: 'shp_1',
      shipmentNumber: 'NAV-SHP-001',
      masterOrderId: 'ord_1',
      vendorOrderId: null,
      shopId: 'shop_1',
      sellerId: 'seller_1',
      status: 'READY_TO_SHIP',
      awbCode: null,
      courierName: null,
      paymentMethod: 'COD',
      shippedAt: null,
      deliveredAt: null,
      cancelledAt: null,
      rtoInitiatedAt: null,
      rtoInTransitAt: null,
      vendorOrder: null,
      shop: {
        id: 'shop_1',
        name: 'WUGO Store',
        ownerId: 'seller_1',
        email: 'seller@wugo.in',
        owner: { id: 'seller_1', name: 'Sneh Lata', email: 'seller@wugo.in', mobile: '9999999999' },
      },
      masterOrder: {
        id: 'ord_1',
        orderNumber: 'NC-100001',
        userId: 'cust_1',
        orderStatus: 'PENDING',
        paymentMethod: 'COD',
        awbCode: null,
        courierName: null,
        shipments: [{ id: 'shp_1', status: 'READY_TO_SHIP' }],
        user: { id: 'cust_1', name: 'Asha', email: 'asha@example.com', mobile: '8888888888' },
      },
    });

    mockState.vendorOrderFindFirst.mockResolvedValueOnce({
      id: 'vo_1',
      vendorOrderNumber: 'NC-100001-SHP1',
      status: OrderStatus.PENDING,
      shippingStatus: ShippingStatus.PENDING,
    });

    const result = await ShippingStatusSyncService.syncShipmentUpdate({
      shipmentId: 'shp_1',
      normalizedStatus: 'DELIVERED',
      awbCode: 'AWB112233',
      courierName: 'Xpressbees',
      activity: 'Delivered to customer',
      source: 'WEBHOOK',
    });

    expect(result.success).toBe(true);
    expect(result.changed).toBe(true);
    expect(result.vendorOrderStatus).toBe(OrderStatus.DELIVERED);
    expect(result.masterOrderStatus).toBe(OrderStatus.DELIVERED);

    expect(mockState.vendorOrderUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'vo_1' },
        data: expect.objectContaining({
          status: OrderStatus.DELIVERED,
          shippingStatus: ShippingStatus.DELIVERED,
          awbCode: 'AWB112233',
          courierName: 'Xpressbees',
        }),
      }),
    );

    expect(mockState.orderUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ord_1' },
        data: expect.objectContaining({
          orderStatus: OrderStatus.DELIVERED,
          shippingStatus: ShippingStatus.DELIVERED,
          paymentStatus: 'PAID',
          awbCode: 'AWB112233',
          trackingNumber: 'AWB112233',
        }),
      }),
    );

    // Multi-party alerts (Customer Email + In-App, Seller Email + In-App, Admin In-App, Rewards)
    expect(mockState.notifyOrderStatusChanged).toHaveBeenCalledWith(
      'ord_1',
      'DELIVERED',
      expect.objectContaining({ trackingNumber: 'AWB112233', courierName: 'Xpressbees' }),
    );
    expect(mockState.notificationCreate).toHaveBeenCalledTimes(2);
    expect(mockState.sendTransactionalEmail).toHaveBeenCalledTimes(1);
    expect(mockState.notificationCreateMany).toHaveBeenCalledTimes(1);
    expect(mockState.loyaltyDelivered).toHaveBeenCalledWith('ord_1');
    expect(mockState.foundingDelivered).toHaveBeenCalledWith('ord_1');
  });
});
