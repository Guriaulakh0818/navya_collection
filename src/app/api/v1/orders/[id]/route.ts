import { NextResponse } from 'next/server';

import { ensureSellerComplianceSchema } from '@/backend/lib/seller-schema-guard';
import { getCurrentUser } from '@/backend/lib/session';
import { OrderRepository } from '@/features/orders/repositories/order.repository';
import { isShopGstRegistered } from '@/shared/utils/gst-eligibility';
import { resolveEffectiveProductTaxRate } from '@/shared/utils/product-gst';

/**
 * GET /api/v1/orders/[id]
 *
 * Fetches order details by Order ID or Order Number with strict authorization.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: idOrNumber } = await params;
    if (!idOrNumber) {
      return NextResponse.json(
        { success: false, message: 'Order ID or Number is required.' },
        { status: 400 },
      );
    }

    const currentUser = await getCurrentUser(undefined, request);
    if (!currentUser) {
      return NextResponse.json(
        { success: false, message: 'Authentication required to view order details.' },
        { status: 401 },
      );
    }

    await ensureSellerComplianceSchema();

    const order = await OrderRepository.findByIdOrNumber(idOrNumber);

    if (!order) {
      return NextResponse.json({ success: false, message: 'Order not found.' }, { status: 404 });
    }

    // Authorization Check: Allow if user is order owner, an Admin, or a Seller fulfilling this order
    const isAdmin = ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'SUPERVISOR'].includes(currentUser.role);
    const isSellerForOrder =
      currentUser.role === 'SELLER' &&
      (order.vendorOrders || []).some((vo: any) => vo.shop?.ownerId === currentUser.id);
    const isOwner = order.userId === currentUser.id;

    if (!isOwner && !isAdmin && !isSellerForOrder) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. You do not have permission to view this order.' },
        { status: 403 },
      );
    }

    const hasOfd =
      order.shippingStatus === 'OUT_FOR_DELIVERY' ||
      order.shipments?.some((s: any) => s.status === 'OUT_FOR_DELIVERY');

    let uiStatus = 'Processing';
    if (order.orderStatus === 'DELIVERED') uiStatus = 'Delivered';
    else if (order.orderStatus === 'CANCELLED') uiStatus = 'Cancelled';
    else if (order.orderStatus === 'RTO' || order.orderStatus === 'RETURNED')
      uiStatus = order.orderStatus === 'RTO' ? 'RTO' : 'Returned';
    else if (hasOfd) uiStatus = 'Out for Delivery';
    else if (order.orderStatus === 'SHIPPED') uiStatus = 'Shipped';
    else if (order.orderStatus === 'CONFIRMED') uiStatus = 'Confirmed';

    const formattedOrder = {
      id: order.id,
      orderNumber: order.orderNumber,
      date: order.createdAt.toISOString(),
      status: uiStatus,
      total: Number(order.finalAmount),
      subtotal: Number(order.totalAmount),
      tax: Number(order.taxAmount || 0),
      discount: Number(order.discountAmount || 0),
      shipping: Number(order.shippingAmount),
      codFee: Number((order as any).codFee || 0),
      paymentMethod:
        order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Online Payment (Razorpay)',
      paymentStatus: order.paymentStatus,
      items: order.items.map((item: any) => {
        const matchedVendorShop = (order.vendorOrders || []).find(
          (vo: any) => vo.shopId === item.shopId,
        )?.shop;
        const itemSellerHasGst =
          item.sellerGstStatus === 'REGISTERED' || isShopGstRegistered(matchedVendorShop);
        const resolvedTaxRate = resolveEffectiveProductTaxRate({
          sellerHasGst: itemSellerHasGst,
          storedTaxRate:
            item.taxRate !== null && item.taxRate !== undefined && Number(item.taxRate) > 0
              ? Number(item.taxRate)
              : item.product?.taxRate,
          name: item.name,
          price: Number(item.price),
        });
        const resolvedTaxAmount =
          item.taxAmount !== null && item.taxAmount !== undefined && Number(item.taxAmount) > 0
            ? Number(item.taxAmount)
            : itemSellerHasGst
              ? Math.round(
                  (Number(item.total) -
                    Math.round(((Number(item.total) * 100) / (100 + resolvedTaxRate)) * 100) /
                      100) *
                    100,
                ) / 100
              : 0;

        return {
          id: item.id,
          productId: item.productId,
          shopId: item.shopId || null,
          name: item.name,
          hsnCode: item.product?.hsnCode || null,
          taxRate: resolvedTaxRate,
          taxAmount: resolvedTaxAmount,
          sellerGstStatus:
            item.sellerGstStatus || (itemSellerHasGst ? 'REGISTERED' : 'UNREGISTERED'),
          price: Number(item.price),
          quantity: item.quantity,
          total: Number(item.total),
          policyType: item.policyType || 'RETURN_AND_REPLACEMENT',
          returnAllowed: item.returnAllowed ?? true,
          returnWindowDays: item.returnWindowDays ?? 3,
          replacementAllowed: item.replacementAllowed ?? true,
          replacementWindowDays: item.replacementWindowDays ?? 7,
          deliveredAt: item.deliveredAt?.toISOString() || null,
          image:
            item.product?.images?.[0]?.imageUrl ||
            'https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=800',
        };
      }),
      sellers: (order.vendorOrders || [])
        .map((vo: any) => vo.shop)
        .filter(Boolean)
        .map((shop: any) => ({
          id: shop.id,
          name: shop.name,
          fullAddress: shop.fullAddress || shop.sellerProfile?.businessAddress || '',
          city: shop.city || shop.sellerProfile?.city || '',
          state: shop.state || shop.sellerProfile?.state || 'Haryana',
          pincode: shop.pincode || shop.sellerProfile?.pincode || '',
          gstin: shop.gstin || shop.sellerProfile?.gstin || null,
          enrollmentId: shop.enrollmentId || shop.sellerProfile?.enrollmentId || null,
          digitalSignatureUrl:
            shop.digitalSignatureUrl || shop.sellerProfile?.digitalSignatureUrl || null,
        })),
      address: order.address
        ? {
            name: order.address.fullName,
            mobile: order.address.mobile,
            line1: order.address.addressLine1,
            line2: order.address.addressLine2,
            city: order.address.city,
            state: order.address.state,
            pincode: order.address.pincode,
          }
        : null,
      shipments: (order.shipments || []).map((shp: any) => {
        const provider = shp.logisticsProvider || 'BHARATSHIP';
        return {
          id: shp.id,
          shipmentNumber: shp.shipmentNumber,
          shopName: shp.shop?.name || 'Jiivaa Boutique',
          shopCode: shp.shop?.shopCode || null,
          status: shp.status,
          trackingStatus: shp.trackingStatus,
          courierName: shp.courierName || 'Standard Courier',
          awbCode: shp.awbCode || null,
          logisticsProvider: provider,
          bharatshipOrderId: shp.bharatshipOrderId || null,
          trackingUrl:
            provider === 'SHIPROCKET' && shp.awbCode
              ? `https://shiprocket.co/tracking/${shp.awbCode}`
              : null,
          pickupCity: (shp.pickupAddressSnapshot as any)?.city || shp.shop?.city || 'Jaipur Hub',
          itemCount: shp.itemCount,
          items: (shp.items || []).map((itm: any) => ({
            id: itm.id,
            name: itm.name,
            sku: itm.sku,
            size: itm.size,
            color: itm.color,
            price: Number(itm.price),
            quantity: itm.quantity,
            total: Number(itm.total),
          })),
          trackingEvents: (shp.trackingEvents || []).map((te: any) => ({
            id: te.id,
            status: te.status,
            activity: te.activity,
            location: te.location,
            timestamp: te.eventTimestamp.toISOString(),
          })),
        };
      }),
      trackingEvents: [
        {
          id: 't1',
          title: 'Order Placed',
          description: 'Your order has been placed and confirmed successfully.',
          timestamp: order.createdAt.toISOString(),
          status: 'completed',
        },
        {
          id: 't2',
          title: 'Processing',
          description: 'Our warehouse team is preparing your items.',
          timestamp: order.createdAt.toISOString(),
          status: 'active',
        },
      ],
    };

    return NextResponse.json({
      success: true,
      data: formattedOrder,
    });
  } catch (error: any) {
    console.error('[GET_ORDER_DETAIL_API_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to fetch order details.' },
      { status: 500 },
    );
  }
}
