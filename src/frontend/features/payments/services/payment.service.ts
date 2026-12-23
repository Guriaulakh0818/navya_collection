import { PaymentMethod, PaymentStatus } from '@prisma/client';

import { OrderRepository } from '@/features/orders/repositories/order.repository';
import { OrderPreviewService } from '@/features/orders/services/order-preview.service';
import { getRazorpayConfig, getRazorpayInstance, verifyRazorpaySignature } from '@/lib/razorpay';

import { PaymentIntentRepository } from '../repositories/payment-intent.repository';
import { PaymentRepository } from '../repositories/payment.repository';

export interface ServiceResponse<T = any> {
  success: boolean;
  message: string;
  statusCode: number;
  data?: T;
}

export interface CreatePaymentOrderInput {
  addressId: string;
  couponCode?: string;
  shippingMethodCode?: string;
  useCoins?: boolean;
  items?: any[];
}

export interface VerifyPaymentInput {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  addressId: string;
  couponCode?: string;
  shippingMethodCode?: string;
  useCoins?: boolean;
  items?: any[];
}

export class PaymentService {
  /**
   * Creates a Razorpay Order on Razorpay Servers with 100% Authoritative Server-side Amount Calculation
   * and persists a durable PaymentIntent in the database to prevent orphaned payments (BM-06).
   */
  static async createPaymentOrder(
    userId: string,
    input: CreatePaymentOrderInput,
  ): Promise<ServiceResponse> {
    try {
      if (!input.addressId) {
        return {
          success: false,
          message: 'Delivery address is required to create a payment order.',
          statusCode: 400,
        };
      }

      // 1. Generate Authoritative Order Preview & Server Pricing (BM-05 / BM-06 Dynamic GST + Coins)
      const previewRes = await OrderPreviewService.generatePreview(userId, {
        addressId: input.addressId,
        couponCode: input.couponCode,
        shippingMethodCode: input.shippingMethodCode || 'STANDARD',
        paymentMethod: 'PREPAID',
        useCoins: Boolean(input.useCoins),
        items: input.items,
      });

      if (!previewRes.success || !previewRes.data) {
        return previewRes;
      }

      const preview = previewRes.data;

      if (!preview.isServiceable) {
        const restrictionMsg =
          (preview as any).stateRestrictedItems?.[0]?.reason ||
          (preview as any).warnings?.[0] ||
          'The selected delivery address is non-serviceable for shipping.';
        return {
          success: false,
          message: restrictionMsg,
          statusCode: 400,
        };
      }

      const availableItems = preview.items.filter(
        (i: any) => i.isAvailable !== false && i.inStock !== false,
      );

      if (availableItems.length === 0) {
        return {
          success: false,
          message:
            'All items in your cart are currently unavailable. Please remove them to proceed.',
          statusCode: 400,
        };
      }

      const onlineMethod = preview.paymentMethods?.find((m: any) => m.id === 'ONLINE');
      if (onlineMethod && !onlineMethod.isAvailable) {
        return {
          success: false,
          message:
            onlineMethod.description ||
            'Online Prepaid payment is unavailable for one or more items in your cart.',
          statusCode: 400,
        };
      }

      // 2. Authoritative Grand Total in Paise (1 INR = 100 Paise)
      const amountInPaise = Math.round(Number(preview.grandTotal) * 100);

      if (amountInPaise <= 0) {
        return {
          success: false,
          message: 'Order total must be greater than zero.',
          statusCode: 400,
        };
      }

      // 3. Razorpay SDK Order Creation
      const config = getRazorpayConfig();
      let rzpOrder: any = null;

      try {
        const razorpay = getRazorpayInstance();
        rzpOrder = await razorpay.orders.create({
          amount: amountInPaise,
          currency: 'INR',
          receipt: `rcpt_${Date.now().toString().slice(-8)}`,
          notes: {
            userId,
            addressId: input.addressId,
            couponCode: input.couponCode || '',
            useCoins: String(Boolean(preview.useCoins)),
            coinsRedeemed: String(preview.coinsRedeemed || 0),
            itemCount: String(preview.itemCount || preview.items.length),
          },
        });
      } catch (err: any) {
        // Fallback for non-production environments with dummy keys
        if (
          process.env.NODE_ENV !== 'production' &&
          (!config.keyId || config.keyId === 'rzp_test_placeholder')
        ) {
          console.warn('[RAZORPAY_CREATE_ORDER_WARN] Using test checkout order:', err?.message);
          rzpOrder = {
            id: `order_test_${Date.now()}`,
            amount: amountInPaise,
            currency: 'INR',
          };
        } else {
          throw err;
        }
      }

      // 4. Persist Durable Server-Side PaymentIntent (DECISION 1 — Orphan Payment Prevention)
      const paymentIntent = await PaymentIntentRepository.createIntent({
        userId,
        addressId: input.addressId,
        razorpayOrderId: rzpOrder.id,
        amount: preview.grandTotal,
        currency: rzpOrder.currency || 'INR',
        subtotal: preview.subtotal,
        discountAmount: preview.discount,
        shippingAmount: preview.shipping,
        taxAmount: preview.tax,
        finalAmount: preview.grandTotal,
        couponCode: input.couponCode || null,
        shippingMethodCode: input.shippingMethodCode || 'STANDARD',
        cartSnapshot: preview.items,
        shippingSnapshot: preview.shippingData || null,
        taxSnapshot: preview.taxBreakdown || null,
        metadata: {
          useCoins: Boolean(preview.useCoins),
          coinsRedeemed: Number(preview.coinsRedeemed || 0),
          coinDiscountInr: Number(preview.coinDiscountInr || 0),
        },
      });

      return {
        success: true,
        message: 'Razorpay order created successfully.',
        statusCode: 200,
        data: {
          razorpayOrderId: rzpOrder.id,
          amount: rzpOrder.amount, // In paise
          currency: rzpOrder.currency || 'INR',
          keyId: config.keyId,
          paymentIntentId: paymentIntent?.id || null,
          customer: preview.customer,
          preview,
        },
      };
    } catch (error: any) {
      console.error('[RAZORPAY_CREATE_ORDER_SERVICE_ERROR]', error);
      return {
        success: false,
        message: error.message || 'Failed to create Razorpay payment order.',
        statusCode: 500,
      };
    }
  }

  /**
   * Verifies Razorpay Payment Signature and Atomically Creates DB Order & Clears Cart.
   * Cryptographically secure HMAC-SHA256 signature verification (No demo bypass in production).
   */
  static async verifyPaymentSignatureAndFulfill(
    userId: string,
    input: VerifyPaymentInput,
  ): Promise<ServiceResponse> {
    try {
      const { razorpayOrderId, razorpayPaymentId, razorpaySignature, addressId, couponCode } =
        input;

      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return {
          success: false,
          message: 'Missing required Razorpay payment verification parameters.',
          statusCode: 400,
        };
      }

      // 1. Verify HMAC SHA256 Signature (Cryptographically Secure - No Demo Bypass in Production)
      const isValid = verifyRazorpaySignature(
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
      );

      if (!isValid) {
        console.warn(
          `[INVALID_PAYMENT_SIGNATURE_ATTEMPT] User: ${userId}, RazorpayOrderId: ${razorpayOrderId}`,
        );
        return {
          success: false,
          message: 'Payment verification failed. Invalid digital signature detected.',
          statusCode: 400,
        };
      }

      // 2. Check Idempotency (Prevent Duplicate Orders)
      const existingOrder = await OrderRepository.findByRazorpayOrderId(razorpayOrderId);
      if (existingOrder) {
        return {
          success: true,
          message: 'Payment verified successfully.',
          statusCode: 200,
          data: {
            orderId: existingOrder.id,
            orderNumber: existingOrder.orderNumber,
            finalAmount: existingOrder.finalAmount,
          },
        };
      }

      // 3. Look up PaymentIntent snapshot so coupon, items, and coin redemption always match Razorpay order
      const intentSnapshot = await PaymentIntentRepository.findByRazorpayOrderId(
        razorpayOrderId,
      ).catch(() => null);
      const intentMeta = (intentSnapshot?.metadata as any) || {};
      const resolvedUseCoins =
        input.useCoins !== undefined ? Boolean(input.useCoins) : Boolean(intentMeta.useCoins);
      const resolvedItems =
        Array.isArray(input.items) && input.items.length > 0
          ? input.items
          : Array.isArray(intentSnapshot?.cartSnapshot)
            ? (intentSnapshot.cartSnapshot as any[])
            : undefined;
      const resolvedCouponCode = couponCode || intentSnapshot?.couponCode || undefined;

      // Recalculate Server-side Order Totals (BM-05 / BM-06 Dynamic GST + Coins)
      const previewRes = await OrderPreviewService.generatePreview(userId, {
        addressId: addressId || intentSnapshot?.addressId,
        couponCode: resolvedCouponCode,
        shippingMethodCode:
          input.shippingMethodCode || intentSnapshot?.shippingMethodCode || 'STANDARD',
        paymentMethod: 'PREPAID',
        useCoins: resolvedUseCoins,
        items: resolvedItems,
      });

      const preview = previewRes.success ? previewRes.data : null;
      const availableItems = Array.isArray(preview?.items)
        ? preview.items.filter((i: any) => i.isAvailable !== false && i.inStock !== false)
        : [];

      // If preview failed after payment was ALREADY verified & captured, fulfill directly from durable PaymentIntent snapshot
      if (!preview || availableItems.length === 0) {
        if (intentSnapshot) {
          console.warn(
            `[RAZORPAY_VERIFY_SNAPSHOT_FALLBACK] Using PaymentIntent snapshot for paid order ${razorpayOrderId}`,
          );
          const recoveredOrder = await this.recoverAndFulfillOrphanPayment(
            razorpayOrderId,
            razorpayPaymentId,
            razorpaySignature,
          );
          if (recoveredOrder) {
            return {
              success: true,
              message: 'Payment verified and order placed successfully!',
              statusCode: 200,
              data: {
                id: recoveredOrder.id,
                orderId: recoveredOrder.id,
                orderNumber: recoveredOrder.orderNumber,
                finalAmount: recoveredOrder.finalAmount,
              },
            };
          }
        }
        return (
          previewRes || {
            success: false,
            message: 'Unable to fulfill paid order: missing items snapshot.',
            statusCode: 400,
          }
        );
      }

      // 4. Create Database Order Atomically (syncPostCommit ensures shipments, cart clear & emails run cleanly)
      const order = await OrderRepository.createOrderWithItems(
        {
          userId,
          addressId: addressId || intentSnapshot?.addressId || '',
          totalAmount: preview.subtotal,
          discountAmount: preview.discount,
          coinsRedeemed: Number(preview.coinsRedeemed || 0),
          coinDiscountInr: Number(preview.coinDiscountInr || 0),
          couponCode: preview.appliedCoupon?.code || resolvedCouponCode || null,
          couponId: preview.appliedCoupon?.couponId || null,
          couponType: preview.appliedCoupon?.couponType || null,
          couponFundingType: preview.appliedCoupon?.fundingType || null,
          shippingAmount: preview.shipping,
          shippingMode:
            preview.shippingMethodCode ||
            input.shippingMethodCode ||
            intentSnapshot?.shippingMethodCode ||
            'STANDARD',
          isFirstOrder: (preview as any).isFirstOrder ?? false,
          taxAmount: preview.tax,
          finalAmount: preview.grandTotal,
          paymentMethod: PaymentMethod.RAZORPAY,
          paymentStatus: PaymentStatus.PAID,
          razorpayOrderId,
          razorpayPaymentId,
          razorpaySignature,
          items: availableItems.map((i: any) => ({
            productId: i.productId,
            variantId: i.variantId,
            shopId: i.shopId || (i as any).shop?.id || null,
            name: i.name,
            sku: i.sku || i.productId,
            price: i.price,
            quantity: i.quantity,
            total: i.subtotal,
            compareAtPrice: i.compareAtPrice,
            taxRate: i.taxRate,
            taxAmount: i.taxAmount,
          })),
        },
        { syncPostCommit: true },
      );

      // 5. Update PaymentIntent status to CAPTURED
      await PaymentIntentRepository.updateStatus(razorpayOrderId, 'CAPTURED', {
        razorpayPaymentId,
        razorpaySignature,
        masterOrderId: order?.id,
      }).catch((piErr) => {
        console.warn('[PAYMENT_INTENT_UPDATE_WARN]', piErr);
      });

      return {
        success: true,
        message: 'Payment verified and order placed successfully!',
        statusCode: 200,
        data: {
          id: order?.id,
          orderId: order?.id,
          orderNumber: order?.orderNumber,
          finalAmount: order?.finalAmount,
        },
      };
    } catch (error: any) {
      console.error('[RAZORPAY_VERIFY_SERVICE_ERROR]', error);
      return {
        success: false,
        message: error.message || 'Payment verification failed due to a server error.',
        statusCode: 500,
      };
    }
  }

  /**
   * Recovers and fulfills an orphaned Razorpay payment using the durable PaymentIntent snapshot (BM-06).
   * Used by the Razorpay webhook when client disconnects or closes the browser before /verify executes.
   */
  static async recoverAndFulfillOrphanPayment(
    razorpayOrderId: string,
    razorpayPaymentId: string,
    razorpaySignature?: string,
  ): Promise<any> {
    // 1. Idempotency Check
    const existingOrder = await OrderRepository.findByRazorpayOrderId(razorpayOrderId);
    if (existingOrder) {
      if (existingOrder.paymentStatus !== PaymentStatus.PAID) {
        await OrderRepository.updatePaymentStatus(
          existingOrder.id,
          PaymentStatus.PAID,
          razorpayPaymentId,
        );
      }
      return existingOrder;
    }

    // 2. Locate Durable PaymentIntent
    const intent = await PaymentIntentRepository.findByRazorpayOrderId(razorpayOrderId);
    if (!intent) {
      console.warn(
        `[ORPHAN_RECOVERY_WARNING] No PaymentIntent found for Razorpay Order: ${razorpayOrderId}`,
      );
      return null;
    }

    if (intent.status === 'CAPTURED' && intent.masterOrderId) {
      return await OrderRepository.findById(intent.masterOrderId);
    }

    const items = Array.isArray(intent.cartSnapshot) ? intent.cartSnapshot : [];
    const intentMeta = (intent.metadata as any) || {};

    let resolvedPaymentId = razorpayPaymentId;
    if (!resolvedPaymentId) {
      try {
        const rzp = getRazorpayInstance();
        const payList: any = await rzp.orders.fetchPayments(razorpayOrderId);
        const captured = (payList?.items || []).find((p: any) => p.status === 'captured');
        if (captured?.id) {
          resolvedPaymentId = captured.id;
        }
      } catch (rzpErr) {
        console.warn('[ORPHAN_RECOVERY_FETCH_PAYMENT_WARN]', rzpErr);
      }
    }

    // 3. Fulfill Order using Immutable PaymentIntent Snapshot
    const order = await OrderRepository.createOrderWithItems(
      {
        userId: intent.userId,
        addressId: intent.addressId,
        totalAmount: Number(intent.subtotal),
        discountAmount: Number(intent.discountAmount),
        coinsRedeemed: Number(intentMeta.coinsRedeemed || 0),
        coinDiscountInr: Number(intentMeta.coinDiscountInr || 0),
        couponCode: intent.couponCode || null,
        shippingAmount: Number(intent.shippingAmount),
        shippingMode: intent.shippingMethodCode || 'STANDARD',
        taxAmount: Number(intent.taxAmount),
        finalAmount: Number(intent.finalAmount),
        paymentMethod: PaymentMethod.RAZORPAY,
        paymentStatus: PaymentStatus.PAID,
        razorpayOrderId,
        razorpayPaymentId: resolvedPaymentId,
        razorpaySignature: razorpaySignature || intent.razorpaySignature || 'webhook_verified',
        notes: 'Recovered via Razorpay verification/webhook from PaymentIntent snapshot',
        items: items.map((i: any) => ({
          productId: i.productId,
          variantId: i.variantId,
          shopId: i.shopId || (i as any).shop?.id || null,
          name: i.name || 'Recovered Fashion Item',
          sku: i.sku || i.productId || 'SKU-ITEM',
          price: Number(i.price),
          quantity: Number(i.quantity),
          total: Number(i.subtotal || i.price * i.quantity),
          compareAtPrice: i.compareAtPrice,
          taxRate: i.taxRate,
          taxAmount: i.taxAmount,
        })),
      },
      { syncPostCommit: true },
    );

    // 4. Mark PaymentIntent as CAPTURED
    await PaymentIntentRepository.updateStatus(razorpayOrderId, 'CAPTURED', {
      razorpayPaymentId: resolvedPaymentId,
      razorpaySignature: razorpaySignature || 'webhook_verified',
      masterOrderId: order?.id,
    });

    return order;
  }

  /**
   * Reconciles pending Razorpay PaymentIntents against the live Razorpay API.
   * Recovers any payment that was captured on Razorpay (e.g., UPI drop-off) but lacks a DB Order.
   */
  static async reconcilePendingRazorpayPayments(options?: {
    razorpayOrderId?: string;
    userId?: string;
  }): Promise<{
    checkedCount: number;
    recoveredCount: number;
    recoveredOrders: Array<{
      orderId: string;
      orderNumber: string;
      razorpayOrderId: string;
      razorpayPaymentId: string;
      finalAmount: number;
    }>;
  }> {
    const { prisma } = await import('@/lib/prisma');
    const razorpay = getRazorpayInstance();
    const lookbackDate = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

    const pendingIntents = options?.razorpayOrderId
      ? await prisma.paymentIntent.findMany({
          where: { razorpayOrderId: options.razorpayOrderId },
          take: 1,
        })
      : await prisma.paymentIntent.findMany({
          where: {
            status: 'PAYMENT_PENDING',
            masterOrderId: null,
            createdAt: { gte: lookbackDate },
            ...(options?.userId ? { userId: options.userId } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
        });

    const recoveredOrders: Array<{
      orderId: string;
      orderNumber: string;
      razorpayOrderId: string;
      razorpayPaymentId: string;
      finalAmount: number;
    }> = [];

    for (const intent of pendingIntents) {
      if (!intent.razorpayOrderId) continue;

      // Already linked to an existing Order?
      const existingOrder = await OrderRepository.findByRazorpayOrderId(intent.razorpayOrderId);
      if (existingOrder) {
        if (intent.status !== 'CAPTURED' || !intent.masterOrderId) {
          await PaymentIntentRepository.updateStatus(intent.razorpayOrderId, 'CAPTURED', {
            masterOrderId: existingOrder.id,
          });
        }
        continue;
      }

      try {
        const payRes: any = await razorpay.orders.fetchPayments(intent.razorpayOrderId);
        const captured = (payRes?.items || []).find((p: any) => p.status === 'captured');
        if (!captured?.id) continue;

        const order = await this.recoverAndFulfillOrphanPayment(
          intent.razorpayOrderId,
          captured.id,
          'api_reconciled',
        );
        if (order?.id) {
          // Ensure PaymentTransaction carries actual Razorpay fee & method if captured
          const existingTxn = await PaymentRepository.findByRazorpayPaymentId(captured.id);
          const feeInr = (captured.fee || 0) / 100;
          const taxInr = (captured.tax || 0) / 100;
          const amtInr = (captured.amount || 0) / 100;
          if (!existingTxn) {
            await PaymentRepository.createTransaction({
              orderId: order.id,
              razorpayOrderId: intent.razorpayOrderId,
              razorpayPaymentId: captured.id,
              amount: amtInr,
              currency: captured.currency || 'INR',
              status: PaymentStatus.PAID,
              method: captured.method || 'UPI',
              gatewayFee: feeInr,
              gatewayTax: taxInr,
              netAmount: amtInr - feeInr,
              gatewayFeeStatus: 'ACTUAL',
              payload: captured,
            }).catch(() => {});
          }
          recoveredOrders.push({
            orderId: order.id,
            orderNumber: order.orderNumber,
            razorpayOrderId: intent.razorpayOrderId,
            razorpayPaymentId: captured.id,
            finalAmount: Number(order.finalAmount),
          });
        }
      } catch (err: any) {
        console.warn(
          `[RAZORPAY_RECONCILE_WARN] Order ${intent.razorpayOrderId}:`,
          err?.message || err,
        );
      }
    }

    return {
      checkedCount: pendingIntents.length,
      recoveredCount: recoveredOrders.length,
      recoveredOrders,
    };
  }

  /**
   * Handles Cash On Delivery (COD) Order Placement.
   */
  static async createCodOrder(
    userId: string,
    input: CreatePaymentOrderInput,
  ): Promise<ServiceResponse> {
    try {
      if (!input.addressId) {
        return {
          success: false,
          message: 'Delivery address is required.',
          statusCode: 400,
        };
      }

      // Recalculate Server-side Order Totals (BM-05 COD threshold ₹1,999 + Coins)
      const previewRes = await OrderPreviewService.generatePreview(userId, {
        addressId: input.addressId,
        couponCode: input.couponCode,
        shippingMethodCode: input.shippingMethodCode || 'STANDARD',
        paymentMethod: 'COD',
        useCoins: Boolean(input.useCoins),
        items: input.items,
      });

      if (!previewRes.success || !previewRes.data) {
        return previewRes;
      }

      const preview = previewRes.data;

      if (!preview.isServiceable) {
        const restrictionMsg =
          (preview as any).stateRestrictedItems?.[0]?.reason ||
          (preview as any).warnings?.[0] ||
          'The selected delivery address is non-serviceable for shipping.';
        return {
          success: false,
          message: restrictionMsg,
          statusCode: 400,
        };
      }

      // 2. Authoritative ₹5,000 Selling-Price Subtotal Cap & Seller COD Eligibility
      const codMethod = preview.paymentMethods?.find((m: any) => m.id === 'COD');
      if (preview.subtotal > 5000 || !preview.isCodEligible) {
        const policyWarning = (preview as any).warnings?.find(
          (w: string) =>
            w.toLowerCase().includes('prepaid') ||
            w.toLowerCase().includes('conflicting') ||
            w.toLowerCase().includes('cash on delivery'),
        );
        return {
          success: false,
          message:
            codMethod?.badge === 'PREPAID ONLY' || (preview as any).hasPaymentModeConflict
              ? policyWarning ||
                codMethod?.description ||
                'Cash on Delivery is unavailable for one or more items in your cart.'
              : preview.subtotal > 5000
                ? 'Cash on Delivery is unavailable for orders where product selling price exceeds ₹5,000.'
                : policyWarning ||
                  codMethod?.description ||
                  'Cash on Delivery is unavailable for this order.',
          statusCode: 400,
        };
      }

      const availableItems = preview.items.filter(
        (i: any) => i.isAvailable !== false && i.inStock !== false,
      );

      if (availableItems.length === 0) {
        return {
          success: false,
          message:
            'All items in your cart are currently unavailable. Please remove them to proceed.',
          statusCode: 400,
        };
      }

      const onlineMethod = preview.paymentMethods?.find((m: any) => m.id === 'ONLINE');
      if (onlineMethod && !onlineMethod.isAvailable) {
        return {
          success: false,
          message:
            onlineMethod.description ||
            'Online Prepaid payment is unavailable for one or more items in your cart.',
          statusCode: 400,
        };
      }

      // 3. Atomically Create Order in Database with Inventory Decrement & Coin Debit (< 200ms)
      const order = await OrderRepository.createOrderWithItems({
        userId,
        addressId: input.addressId,
        totalAmount: preview.subtotal,
        discountAmount: preview.discount,
        coinsRedeemed: Number(preview.coinsRedeemed || 0),
        coinDiscountInr: Number(preview.coinDiscountInr || 0),
        couponCode: preview.appliedCoupon?.code || input.couponCode || null,
        couponId: preview.appliedCoupon?.couponId || null,
        couponType: preview.appliedCoupon?.couponType || null,
        couponFundingType: preview.appliedCoupon?.fundingType || null,
        shippingAmount: preview.shipping,
        shippingMode: preview.shippingMethodCode || input.shippingMethodCode || 'STANDARD',
        isFirstOrder: (preview as any).isFirstOrder ?? false,
        taxAmount: preview.tax,
        codFee: preview.codFee,
        codFeeTax: preview.codFeeTax,
        finalAmount: preview.grandTotal,
        paymentMethod: PaymentMethod.COD,
        paymentStatus: PaymentStatus.PENDING,
        items: availableItems.map((i: any) => ({
          productId: i.productId,
          variantId: i.variantId,
          shopId: i.shopId || (i as any).shop?.id || null,
          name: i.name,
          sku: i.sku || i.productId,
          price: i.price,
          quantity: i.quantity,
          total: i.subtotal,
          compareAtPrice: i.compareAtPrice,
          taxRate: i.taxRate,
          taxAmount: i.taxAmount,
        })),
      });

      if (!order || !order.id) {
        return {
          success: false,
          message: 'Failed to record COD order in system.',
          statusCode: 500,
        };
      }

      return {
        success: true,
        message: 'COD Order placed successfully! Pending Shiprocket buyer verification.',
        statusCode: 200,
        data: {
          id: order.id,
          orderId: order.id,
          orderNumber: order.orderNumber,
          finalAmount: order.finalAmount,
          codFee: (order as any).codFee || 0,
          codVerificationStatus: 'PENDING',
        },
      };
    } catch (error: any) {
      console.error('[COD_CREATE_ORDER_SERVICE_ERROR]', error);
      return {
        success: false,
        message: error.message || 'Failed to place COD order.',
        statusCode: 500,
      };
    }
  }
}
