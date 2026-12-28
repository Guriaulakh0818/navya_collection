import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SettlementService } from '@/backend/services/settlement.service';
import { ReverseShipmentService } from '@/backend/services/shipping/reverse-shipment.service';
import { encodeCode128Bars, generateCode128Svg } from '@/shared/utils/barcode-code128';

const mockPrisma = vi.hoisted(() => ({
  shipment: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  orderItem: {
    updateMany: vi.fn(),
  },
  vendorOrder: {
    findFirst: vi.fn(),
  },
  sellerSettlement: {
    findUnique: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  },
  shop: {
    findUnique: vi.fn(),
  },
  returnRequest: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  returnAuditLog: {
    create: vi.fn(),
  },
  sellerDebit: {
    findMany: vi.fn(),
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/backend/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/backend/services/contribution.service', () => ({
  ContributionService: {
    recordOrderContribution: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('BharatShip Flow Gap Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.sellerDebit.findMany.mockResolvedValue([]);
    mockPrisma.orderItem.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.shipment.update.mockResolvedValue({});
  });

  describe('Code 128 Barcode Generator', () => {
    it('encodes AWB and Sub-Order IDs into distinct valid Code-128 bar sequences', () => {
      const awb = encodeCode128Bars('DLV847291045');
      const subOrder = encodeCode128Bars('NC-500100-1234-K5N3');

      expect(awb.bars.length).toBeGreaterThan(20);
      expect(subOrder.bars.length).toBeGreaterThan(20);
      expect(awb.totalWidth).toBeLessThan(subOrder.totalWidth);
      expect(awb.sanitizedValue).toBe('DLV847291045');
    });

    it('renders crisp SVG barcode markup containing rect primitives and accessible aria-label', () => {
      const svg = generateCode128Svg('NC-5001-V1', { height: 42 });
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toContain('aria-label="Barcode NC-5001-V1"');
      expect(svg).toContain('<rect ');
    });
  });

  describe('Reverse Return Status Mapping & Monotonic Guard', () => {
    it('maps BharatShip tracking statuses accurately to ReturnStatus stages', () => {
      expect(ReverseShipmentService.mapBharatShipStatusToReturnStatus('PICKUP_SCHEDULED')).toBe(
        'PICKUP_INITIATED',
      );
      expect(ReverseShipmentService.mapBharatShipStatusToReturnStatus('IN_TRANSIT')).toBe(
        'IN_TRANSIT',
      );
      expect(ReverseShipmentService.mapBharatShipStatusToReturnStatus('OUT_FOR_DELIVERY')).toBe(
        'IN_TRANSIT',
      );
      expect(ReverseShipmentService.mapBharatShipStatusToReturnStatus('DELIVERED')).toBe(
        'RECEIVED',
      );
      expect(ReverseShipmentService.mapBharatShipStatusToReturnStatus('RTO')).toBeNull();
    });

    it('prevents regressing ReturnRequest status once already RECEIVED', async () => {
      mockPrisma.returnRequest.findFirst.mockResolvedValue({
        id: 'ret_1',
        userId: 'usr_1',
        status: 'RECEIVED',
        reverseAwbCode: 'REV-AWB-1',
      });

      const res = await ReverseShipmentService.updateReverseTrackingStatus({
        reverseAwb: 'REV-AWB-1',
        status: 'IN_TRANSIT',
      });

      expect(res.success).toBe(true);
      expect(res.changed).toBe(false);
      expect(mockPrisma.returnRequest.update).not.toHaveBeenCalled();
    });
  });

  describe('Per-Shipment Settlement Delivery Hook', () => {
    it('starts T+7 settlement window only for the delivered shipment vendor order', async () => {
      const deliveryTime = new Date('2026-12-20T10:00:00Z');

      mockPrisma.shipment.findUnique.mockResolvedValue({
        id: 'shp_1',
        masterOrderId: 'ord_1',
        shopId: 'shop_1',
        deliveredAt: null,
        masterOrder: { id: 'ord_1', userId: 'cust_1' },
        vendorOrder: {
          id: 'vo_1',
          shopId: 'shop_1',
          totalAmount: 1050,
          totalMrp: 1050,
          commissionAmount: 105,
          sellerBasePayout: 895,
          sellerGstAmount: 50,
          sellerGstStatus: 'REGISTERED',
          vendorPayoutAmount: 945,
          couponFundingType: null,
          allocatedCouponAmount: 0,
        },
      });

      mockPrisma.sellerSettlement.findUnique.mockResolvedValue({
        id: 'set_1',
        status: 'PENDING_SETTLEMENT',
      });

      await SettlementService.onShipmentDelivered('shp_1', deliveryTime);

      expect(mockPrisma.sellerSettlement.update).toHaveBeenCalledTimes(1);
      const updateArg = mockPrisma.sellerSettlement.update.mock.calls[0][0];
      expect(updateArg.where.id).toBe('set_1');
      expect(updateArg.data.deliveryDate).toEqual(deliveryTime);
      expect(updateArg.data.settlementEligibilityDate).toEqual(
        new Date(deliveryTime.getTime() + 7 * 24 * 60 * 60 * 1000),
      );
      expect(updateArg.data.status).toBe('PENDING_SETTLEMENT');
    });
  });
});
