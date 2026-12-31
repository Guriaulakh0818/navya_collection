import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { POST as bharatShipWebhookPost } from '@/app/api/v1/webhooks/bharatship/route';
import {
  BharatShipOrderService,
  extractSupersededBharatShipRefs,
} from '@/backend/services/shipping/bharatship-order.service';

const mockPrisma = vi.hoisted(() => {
  const txObj: any = {
    shipment: { update: vi.fn() },
    shipmentTrackingEvent: { create: vi.fn() },
    vendorOrder: { update: vi.fn() },
    order: { update: vi.fn() },
    financialAuditLog: { create: vi.fn() },
  };
  return {
    ...txObj,
    shipment: {
      ...txObj.shipment,
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    returnRequest: {
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(txObj)),
    _tx: txObj,
  };
});

const mockBharatshipPost = vi.hoisted(() => vi.fn());
const mockSyncShipmentUpdate = vi.hoisted(() => vi.fn());

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/backend/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/backend/lib/shipping-schema-guard', () => ({
  ensureBharatShipShippingSchema: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/backend/lib/bharatship', () => ({
  bharatshipClient: {
    post: mockBharatshipPost,
  },
}));
vi.mock('@/backend/services/shipping/tracking.service', () => ({
  TrackingService: {
    clearCache: vi.fn(),
  },
}));
vi.mock('@/backend/services/shipping/shipping-status-sync.service', () => ({
  ShippingStatusSyncService: {
    syncDispatchToVendorAndMasterOrder: vi.fn().mockResolvedValue(undefined),
    syncShipmentUpdate: mockSyncShipmentUpdate,
  },
  extractBharatShipWebhookPayload: vi.fn((body: any) => ({
    awb: body?.awb ? String(body.awb) : null,
    clientOrderId: body?.client_order_id ? String(body.client_order_id) : null,
    rawCode: body?.status_code,
    rawTitle: String(body?.status || ''),
    courierName: body?.courier_name || null,
    scans: [],
    eventTime: new Date(),
    activity: String(body?.status || 'Update'),
    location: null,
  })),
}));

function makeBaseShipment(overrides: Record<string, any> = {}) {
  return {
    id: 'shp_1',
    shipmentNumber: 'NAV-SHP-10001-01',
    masterOrderId: 'ord_1',
    vendorOrderId: 'vo_1',
    shopId: 'shop_1',
    status: 'CANCELLED',
    paymentMethod: 'PREPAID',
    sellerSubtotal: 1200,
    shippingCharge: 0,
    codAmount: 0,
    packageWeight: 0.5,
    packageLength: 10,
    packageBreadth: 10,
    packageHeight: 10,
    shippingMode: 'STANDARD',
    bharatshipOrderId: 'BS-OLD-111',
    awbCode: 'OLD_AWB_111',
    courierName: 'Delhivery Surface',
    bharatshipResponse: { order_id: 'BS-OLD-111', waybill: 'OLD_AWB_111' },
    pickupLocation: { id: 'pl_1', isPrimary: true, bharatshipWarehouseId: '12345' },
    shop: {
      id: 'shop_1',
      gstin: null,
      bharatshipWarehouseId: '12345',
      pickupLocations: [{ id: 'pl_1', isPrimary: true, bharatshipWarehouseId: '12345' }],
    },
    vendorOrder: { id: 'vo_1', vendorOrderNumber: 'ORD-10001-V1', status: 'CANCELLED' },
    masterOrder: {
      id: 'ord_1',
      orderNumber: 'ORD-10001',
      paymentMethod: 'PREPAID',
      codVerificationStatus: 'NONE',
      orderStatus: 'CANCELLED',
      address: {
        fullName: 'Riya Sharma',
        mobile: '9876543210',
        addressLine1: 'Model Town',
        city: 'Karnal',
        state: 'Haryana',
        pincode: '132001',
      },
      user: { email: 'riya@example.com', mobile: '9876543210' },
      shipments: [{ id: 'shp_1', status: 'CANCELLED' }],
    },
    deliveryAddressSnapshot: {
      fullName: 'Riya Sharma',
      mobile: '9876543210',
      addressLine1: 'Model Town',
      city: 'Karnal',
      state: 'Haryana',
      pincode: '132001',
      email: 'riya@example.com',
    },
    items: [
      {
        productId: 'prod_1',
        name: 'Cotton Kurti',
        sku: 'JVK-000101',
        price: 1200,
        quantity: 1,
      },
    ],
    ...overrides,
  };
}

describe('Admin BharatShip Rebook (New AWB)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.BHARATSHIP_EMAIL = 'test@jiivaakart.com';
    process.env.BHARATSHIP_PASSWORD = 'secret';

    mockPrisma._tx.shipment.update.mockImplementation(async ({ data }: any) => ({
      id: 'shp_1',
      shipmentNumber: 'NAV-SHP-10001-01',
      ...data,
    }));
    mockPrisma._tx.shipmentTrackingEvent.create.mockResolvedValue({});
    mockPrisma._tx.vendorOrder.update.mockResolvedValue({});
    mockPrisma._tx.order.update.mockResolvedValue({});
    mockPrisma._tx.financialAuditLog.create.mockResolvedValue({});
  });

  it('rebooks a CANCELLED shipment with suffix -R1, stores new AWB, archives old AWB, and revives order to PROCESSING without seller action', async () => {
    mockPrisma.shipment.findUnique.mockResolvedValue(makeBaseShipment());

    mockBharatshipPost.mockImplementation(async (endpoint: string, payload: any) => {
      if (endpoint === '/v1/create-order') {
        expect(payload.client_order_id).toBe('NAV-SHP-10001-01-R1');
        expect(payload.invoice_number).toBe('NAV-SHP-10001-01-R1');
        return {
          status: 200,
          data: {
            status: true,
            order_id: 'BS-NEW-222',
            waybill: 'NEW_AWB_999',
            courier_name: 'Shadowfax Surface',
            message: 'Created',
          },
        };
      }
      if (endpoint === '/v1/order-label') {
        return {
          headers: { 'content-type': 'application/json' },
          data: Buffer.from(
            JSON.stringify({ label_url: 'https://cdn.bharatship.com/label-new-999.pdf' }),
          ),
        };
      }
      return { status: 200, data: {} };
    });

    const res = await BharatShipOrderService.rebookOrderForShipment('shp_1', {
      express: 'surface',
      reason: 'Cancelled on BharatShip portal',
      adminUserId: 'admin_1',
    });

    expect(res.success).toBe(true);
    expect(res.newAwbCode).toBe('NEW_AWB_999');
    expect(res.oldAwbCode).toBe('OLD_AWB_111');
    expect(res.rebookClientOrderId).toBe('NAV-SHP-10001-01-R1');

    // Old AWB was NOT re-cancelled because shipment was already CANCELLED
    expect(mockBharatshipPost).not.toHaveBeenCalledWith('/v1/cancel-order', expect.anything());

    // Shipment updated with new AWB & READY_TO_SHIP
    const shpUpdateCall = mockPrisma._tx.shipment.update.mock.calls[0][0].data;
    expect(shpUpdateCall.awbCode).toBe('NEW_AWB_999');
    expect(shpUpdateCall.bharatshipOrderId).toBe('BS-NEW-222');
    expect(shpUpdateCall.status).toBe('READY_TO_SHIP');
    expect(shpUpdateCall.cancelledAt).toBeNull();

    const refs = extractSupersededBharatShipRefs(shpUpdateCall.bharatshipResponse);
    expect(refs.rebookAttempt).toBe(1);
    expect(refs.rebookClientOrderId).toBe('NAV-SHP-10001-01-R1');
    expect(refs.supersededAwbs).toContain('OLD_AWB_111');
    expect(refs.supersededClientOrderIds).toContain('NAV-SHP-10001-01');

    // VendorOrder revived to PROCESSING with new AWB (seller need not re-confirm)
    expect(mockPrisma._tx.vendorOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'vo_1' },
        data: expect.objectContaining({
          status: 'PROCESSING',
          shippingStatus: 'PACKED',
          awbCode: 'NEW_AWB_999',
        }),
      }),
    );

    // Master order revived out of CANCELLED to PROCESSING
    expect(mockPrisma._tx.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ord_1' },
        data: expect.objectContaining({
          orderStatus: 'PROCESSING',
          awbCode: 'NEW_AWB_999',
        }),
      }),
    );
  });

  it('increments suffix cleanly to -R2 on a second rebook and cancels active previous AWB first', async () => {
    const firstRebookMeta = {
      order_id: 'BS-NEW-222',
      waybill: 'NEW_AWB_999',
      rebookAttempt: 1,
      rebookClientOrderId: 'NAV-SHP-10001-01-R1',
      rebookHistory: [
        {
          attempt: 0,
          clientOrderId: 'NAV-SHP-10001-01',
          bharatshipOrderId: 'BS-OLD-111',
          awbCode: 'OLD_AWB_111',
          courierName: 'Delhivery Surface',
          previousStatus: 'CANCELLED',
          replacedAt: '2026-12-30T10:00:00.000Z',
        },
      ],
      supersededAwbs: ['OLD_AWB_111'],
      supersededClientOrderIds: ['NAV-SHP-10001-01'],
    };

    mockPrisma.shipment.findUnique.mockResolvedValue(
      makeBaseShipment({
        status: 'READY_TO_SHIP',
        bharatshipOrderId: 'BS-NEW-222',
        awbCode: 'NEW_AWB_999',
        bharatshipResponse: firstRebookMeta,
      }),
    );

    mockBharatshipPost.mockImplementation(async (endpoint: string, payload: any) => {
      if (endpoint === '/v1/cancel-order') {
        expect(payload.awb).toBe('NEW_AWB_999');
        return { status: 200, data: { status: true } };
      }
      if (endpoint === '/v1/create-order') {
        expect(payload.client_order_id).toBe('NAV-SHP-10001-01-R2');
        return {
          status: 200,
          data: { status: true, order_id: 'BS-NEW-333', waybill: 'NEW_AWB_333' },
        };
      }
      return { status: 404, data: Buffer.from('{}'), headers: {} };
    });

    const res = await BharatShipOrderService.rebookOrderForShipment('shp_1', {
      express: 'air',
    });

    expect(res.success).toBe(true);
    expect(res.rebookClientOrderId).toBe('NAV-SHP-10001-01-R2');
    expect(res.newAwbCode).toBe('NEW_AWB_333');
    expect(mockBharatshipPost).toHaveBeenCalledWith('/v1/cancel-order', { awb: 'NEW_AWB_999' });

    const refs = extractSupersededBharatShipRefs(res.bharatshipResponse);
    expect(refs.supersededAwbs).toEqual(expect.arrayContaining(['OLD_AWB_111', 'NEW_AWB_999']));
    expect(refs.supersededClientOrderIds).toEqual(
      expect.arrayContaining(['NAV-SHP-10001-01', 'NAV-SHP-10001-01-R1']),
    );
  });

  it('blocks rebooking when shipment is already DELIVERED or RTO_DELIVERED', async () => {
    mockPrisma.shipment.findUnique.mockResolvedValue(makeBaseShipment({ status: 'DELIVERED' }));
    const res = await BharatShipOrderService.rebookOrderForShipment('shp_1');
    expect(res.success).toBe(false);
    expect(res.message).toMatch(/terminal state/i);
    expect(mockBharatshipPost).not.toHaveBeenCalled();
  });

  it('ignores delayed webhook events carrying a superseded old AWB or old client_order_id', async () => {
    mockPrisma.shipment.findFirst.mockResolvedValue({
      id: 'shp_1',
      shipmentNumber: 'NAV-SHP-10001-01',
      awbCode: 'NEW_AWB_999',
      bharatshipOrderId: 'BS-NEW-222',
      bharatshipResponse: {
        rebookAttempt: 1,
        rebookClientOrderId: 'NAV-SHP-10001-01-R1',
        supersededAwbs: ['OLD_AWB_111'],
        supersededClientOrderIds: ['NAV-SHP-10001-01'],
      },
    });

    const req = new NextRequest('http://localhost/api/v1/webhooks/bharatship', {
      method: 'POST',
      body: JSON.stringify({
        awb: 'OLD_AWB_111',
        client_order_id: 'NAV-SHP-10001-01',
        status_code: 6,
        status: 'Cancelled',
      }),
    });

    const response = await bharatShipWebhookPost(req);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.ignored).toBe(true);
    expect(mockSyncShipmentUpdate).not.toHaveBeenCalled();
  });
});
