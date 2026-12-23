import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PaymentService } from '../../src/frontend/features/payments/services/payment.service';

const mockFindOrderByRzp = vi.fn();
const mockFindIntentByRzp = vi.fn();
const mockUpdateIntentStatus = vi.fn();
const mockCreateOrderWithItems = vi.fn();
const mockGeneratePreview = vi.fn();
const mockVerifySignature = vi.fn();

vi.mock('@/lib/razorpay', () => ({
  getRazorpayConfig: () => ({
    keyId: 'rzp_live_test',
    keySecret: 'secret',
    webhookSecret: 'whsec',
  }),
  getRazorpayInstance: () => ({
    orders: {
      fetchPayments: vi
        .fn()
        .mockResolvedValue({ items: [{ id: 'pay_123', status: 'captured', amount: 49800 }] }),
    },
  }),
  verifyRazorpaySignature: (...args: any[]) => mockVerifySignature(...args),
}));

vi.mock('@/features/orders/repositories/order.repository', () => ({
  OrderRepository: {
    findByRazorpayOrderId: (...args: any[]) => mockFindOrderByRzp(...args),
    createOrderWithItems: (...args: any[]) => mockCreateOrderWithItems(...args),
    updatePaymentStatus: vi.fn(),
  },
}));

vi.mock('@/features/payments/repositories/payment-intent.repository', () => ({
  PaymentIntentRepository: {
    findByRazorpayOrderId: (...args: any[]) => mockFindIntentByRzp(...args),
    updateStatus: (...args: any[]) => mockUpdateIntentStatus(...args),
    createIntent: vi.fn(),
  },
}));

vi.mock('@/features/orders/services/order-preview.service', () => ({
  OrderPreviewService: {
    generatePreview: (...args: any[]) => mockGeneratePreview(...args),
  },
}));

describe('Razorpay Verification & Orphan Recovery Resilience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fulfills paid order from PaymentIntent snapshot when OrderPreviewService fails post-capture', async () => {
    mockVerifySignature.mockReturnValue(true);
    mockFindOrderByRzp.mockResolvedValue(null);
    mockFindIntentByRzp.mockResolvedValue({
      id: 'pi_1',
      userId: 'u_1',
      addressId: 'addr_1',
      razorpayOrderId: 'order_123',
      subtotal: 449,
      discountAmount: 0,
      shippingAmount: 49,
      taxAmount: 0,
      finalAmount: 498,
      couponCode: null,
      shippingMethodCode: 'STANDARD',
      cartSnapshot: [
        {
          productId: 'p_1',
          variantId: 'v_1',
          shopId: 's_1',
          name: 'Derby Shoes',
          price: 449,
          quantity: 1,
          subtotal: 449,
        },
      ],
      metadata: { coinsRedeemed: 0, coinDiscountInr: 0 },
    });
    mockGeneratePreview.mockResolvedValue({
      success: false,
      message: 'Temporary preview error',
      statusCode: 400,
    });
    mockCreateOrderWithItems.mockResolvedValue({
      id: 'ord_1',
      orderNumber: 'NC-123456-7890',
      finalAmount: 498,
    });
    mockUpdateIntentStatus.mockResolvedValue({});

    const res = await PaymentService.verifyPaymentSignatureAndFulfill('u_1', {
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_123',
      razorpaySignature: 'sig_valid',
      addressId: 'addr_1',
    });

    expect(res.success).toBe(true);
    expect(res.data?.orderId).toBe('ord_1');
    expect(res.data?.id).toBe('ord_1');
    expect(res.data?.orderNumber).toBe('NC-123456-7890');
    expect(mockCreateOrderWithItems).toHaveBeenCalledTimes(1);
    expect(mockCreateOrderWithItems.mock.calls[0][1]).toEqual({ syncPostCommit: true });
  });
});
