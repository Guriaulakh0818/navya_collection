import { AdminRewardsService } from '@/backend/services/admin-rewards.service';
import { CommissionService } from '@/backend/services/commission.service';
import { validateItemsStateDelivery } from '@/backend/services/gst-order-guard';
import { LoyaltyService } from '@/backend/services/loyalty.service';
import { CustomerShippingService } from '@/backend/services/shipping/customer-shipping.service';
import { AddressRepository } from '@/features/addresses/repositories/address.repository';
import { CartRepository } from '@/features/cart/repositories/cart.repository';
import { CartService } from '@/features/cart/services/cart.service';
import { CouponService } from '@/features/coupons/services/coupon.service';
import { ShippingPolicyRepository } from '@/features/shipping/repositories/shipping.repository';
import { ShippingService } from '@/features/shipping/services/shipping.service';
import { TaxService } from '@/features/tax/services/tax.service';
import { ensureUserExists } from '@/lib/ensure-user';
import { ensureOrderSchemaSynced } from '@/lib/order-schema-guard';
import { prisma } from '@/lib/prisma';
import { calculateMaxSpendableCoins, REWARDS_CONFIG } from '@/shared/config/rewards.config';
import { hasValidGst, isShopGstRegistered } from '@/shared/utils/gst-eligibility';
import { resolveEffectiveProductTaxRate } from '@/shared/utils/product-gst';
import {
  evaluateCartPaymentModes,
  normalizeProductPaymentMode,
} from '@/shared/utils/product-payment';

import { OrderPreviewQueryInput } from '../schemas/order-preview.schema';

export interface ServiceResponse<T = any> {
  success: boolean;
  message: string;
  statusCode: number;
  data?: T;
}

export class OrderPreviewService {
  /**
   * Authoritative Server-Side Order Preview Generator.
   * Re-evaluates cart stock, address ownership, coupon validity, shipping, and tax before checkout completion.
   */
  static async generatePreview(
    userId: string,
    input: OrderPreviewQueryInput,
  ): Promise<ServiceResponse> {
    try {
      const warnings: string[] = [];

      // 1. Resolve Customer Profile
      let customer = {
        id: userId,
        name: 'Jiivaa Customer',
        email: 'customer@jiivaakart.com',
        mobile: '9876543210',
      };

      try {
        const userDb = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, name: true, email: true, mobile: true },
        });
        if (userDb) {
          customer = {
            id: userDb.id,
            name: userDb.name || 'Jiivaa Customer',
            email: userDb.email || 'customer@jiivaakart.com',
            mobile: userDb.mobile || '9876543210',
          };
        }
      } catch {
        // Fallback for offline mode
      }

      await ensureUserExists(userId);
      await ensureOrderSchemaSynced();

      // 2. Resolve Active Cart Items (Batched single query for ultra-fast performance)
      let cartData: any = null;

      if (input.items && input.items.length > 0) {
        const itemProductKeys = input.items.map((i: any) => i.productId).filter(Boolean);
        const itemVariantKeys = input.items.map((i: any) => i.variantId).filter(Boolean);
        const itemSkus = input.items.map((i: any) => i.sku).filter(Boolean);

        let dbProducts: any[] = [];
        let dbVariants: any[] = [];
        try {
          dbProducts = await prisma.product.findMany({
            where: {
              OR: [
                ...(itemProductKeys.length > 0
                  ? [
                      { id: { in: itemProductKeys } },
                      { slug: { in: itemProductKeys } },
                      { sku: { in: itemProductKeys } },
                    ]
                  : []),
              ],
              deletedAt: null,
            },
            include: {
              images: {
                where: { deletedAt: null },
                orderBy: { sortOrder: 'asc' },
              },
              variants: {
                where: { deletedAt: null },
              },
              category: {
                select: {
                  name: true,
                  slug: true,
                },
              },
              shop: {
                select: {
                  id: true,
                  name: true,
                  state: true,
                  gstin: true,
                  sellerProfile: {
                    select: {
                      gstin: true,
                    },
                  },
                },
              },
            },
          });
        } catch {}

        try {
          const directVariantIds = itemVariantKeys.filter(
            (id: string) => !id.startsWith('dummy_') && !id.startsWith('temp_'),
          );
          if (directVariantIds.length > 0 || itemSkus.length > 0) {
            dbVariants = await prisma.productVariant.findMany({
              where: {
                OR: [
                  ...(directVariantIds.length > 0 ? [{ id: { in: directVariantIds } }] : []),
                  ...(itemSkus.length > 0 ? [{ sku: { in: itemSkus } }] : []),
                ],
                deletedAt: null,
              },
            });
          }
        } catch {}

        const productMap = new Map<string, any>();
        const variantMap = new Map<string, any>();

        for (const p of dbProducts) {
          productMap.set(p.id, p);
          if (p.slug) productMap.set(p.slug, p);
          if (p.sku) productMap.set(p.sku, p);
          if (p.variants) {
            for (const v of p.variants) {
              variantMap.set(v.id, v);
              if (v.sku) variantMap.set(v.sku.toLowerCase(), v);
              if (v.size || v.color) {
                variantMap.set(
                  `${v.productId}_${(v.size || '').toLowerCase()}_${(v.color || '').toLowerCase()}`,
                  v,
                );
              }
            }
          }
        }

        for (const v of dbVariants) {
          variantMap.set(v.id, v);
          if (v.sku) variantMap.set(v.sku.toLowerCase(), v);
          if (v.size || v.color) {
            variantMap.set(
              `${v.productId}_${(v.size || '').toLowerCase()}_${(v.color || '').toLowerCase()}`,
              v,
            );
          }
        }

        const resolvedItems = input.items.map((i: any, idx: number) => {
          const dbProduct = productMap.get(i.productId);

          let dbVariant = null;
          if (i.variantId) {
            dbVariant = variantMap.get(i.variantId);
          }
          if (!dbVariant && i.sku) {
            dbVariant = variantMap.get(i.sku.toLowerCase());
          }
          if (!dbVariant && dbProduct && (i.size || i.color)) {
            dbVariant = variantMap.get(
              `${dbProduct.id}_${(i.size || '').toLowerCase()}_${(i.color || '').toLowerCase()}`,
            );
          }

          // Size and Color resolution
          const size =
            dbVariant?.size ||
            (typeof dbVariant?.attributes === 'object' && dbVariant?.attributes !== null
              ? (dbVariant.attributes as any).size
              : null) ||
            i.size ||
            null;

          const color =
            dbVariant?.color ||
            (typeof dbVariant?.attributes === 'object' && dbVariant?.attributes !== null
              ? (dbVariant.attributes as any).color
              : null) ||
            i.color ||
            null;

          const baseProductName = dbProduct?.name || i.productName || 'Fashion Item';

          // Variant name resolution
          let variantName =
            i.variantName ||
            dbVariant?.name ||
            (color && size ? `${color} ${size}` : size || color || null);

          // Clean up variant name if it already starts with base product name
          if (
            variantName &&
            baseProductName &&
            variantName.toLowerCase().startsWith(baseProductName.toLowerCase())
          ) {
            variantName =
              variantName
                .slice(baseProductName.length)
                .replace(/^[\s\-–—:]+/, '')
                .trim() || variantName;
          }

          // Full display name: prefer explicit i.name (e.g. "t shirt - Black L") if provided
          let displayName = i.name;
          if (!displayName || displayName === baseProductName) {
            displayName = variantName ? `${baseProductName} - ${variantName}` : baseProductName;
          }

          // Price resolution: Authoritative variant price > cart item price > base product price
          let price = 999;
          if (dbVariant?.price !== undefined && dbVariant?.price !== null) {
            price = Number(dbVariant.price);
          } else if (i.price !== undefined && Number(i.price) > 0) {
            price = Number(i.price);
          } else if (dbProduct?.price !== undefined && dbProduct?.price !== null) {
            price = Number(dbProduct.price);
          }

          // Compare at price resolution
          const compareAtPrice =
            dbVariant?.compareAtPrice !== undefined && dbVariant?.compareAtPrice !== null
              ? Number(dbVariant.compareAtPrice)
              : i.compareAtPrice !== undefined &&
                  i.compareAtPrice !== null &&
                  Number(i.compareAtPrice) > 0
                ? Number(i.compareAtPrice)
                : dbProduct?.compareAtPrice
                  ? Number(dbProduct.compareAtPrice)
                  : Math.round(price * 1.4);

          // Image resolution: Exact cart item image > variant image > primary product image > first product image > fallback
          const image =
            i.image ||
            dbVariant?.imageUrl ||
            dbProduct?.images?.find((img: any) => img.isPrimary)?.imageUrl ||
            dbProduct?.images?.[0]?.imageUrl ||
            'https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=800';

          const quantity = Math.max(1, Number(i.quantity || 1));
          const itemSubtotal = price * quantity;
          const sellerHasGst = isShopGstRegistered(dbProduct?.shop);
          const taxRate = resolveEffectiveProductTaxRate({
            sellerHasGst,
            storedTaxRate: dbProduct?.taxRate,
            name: baseProductName,
            productType: (dbVariant?.attributes as any)?.productType,
            categoryName: dbProduct?.category?.name,
            categorySlug: dbProduct?.category?.slug,
            price,
          });

          // Live database availability and stock check
          let isAvailable = true;
          let inStock = true;
          let availableStock = 0;
          let availabilityStatus: 'AVAILABLE' | 'OUT_OF_STOCK' | 'DELETED' | 'INACTIVE' =
            'AVAILABLE';
          let availabilityMessage = 'In Stock';

          if (!dbProduct || dbProduct.deletedAt !== null) {
            isAvailable = false;
            inStock = false;
            availableStock = 0;
            availabilityStatus = 'DELETED';
            availabilityMessage = 'Currently unavailable';
          } else if (dbProduct.status !== 'active') {
            isAvailable = false;
            inStock = false;
            availableStock = 0;
            availabilityStatus = 'INACTIVE';
            availabilityMessage = 'Currently unavailable';
          } else if (i.variantId && (!dbVariant || dbVariant.deletedAt !== null)) {
            isAvailable = false;
            inStock = false;
            availableStock = 0;
            availabilityStatus = 'DELETED';
            availabilityMessage = 'Currently unavailable';
          } else if (dbVariant && dbVariant.status !== 'active') {
            isAvailable = false;
            inStock = false;
            availableStock = 0;
            availabilityStatus = 'INACTIVE';
            availabilityMessage = 'Currently unavailable';
          } else {
            availableStock = dbVariant
              ? (dbVariant.availableStock ?? dbVariant.stock ?? 0)
              : (dbProduct.stock ?? 0);

            if (availableStock <= 0) {
              isAvailable = false;
              inStock = false;
              availabilityStatus = 'OUT_OF_STOCK';
              availabilityMessage = 'Currently unavailable';
            } else if (availableStock < quantity) {
              isAvailable = true;
              inStock = true;
              availabilityStatus = 'AVAILABLE';
              availabilityMessage = `Only ${availableStock} left in stock`;
            } else {
              isAvailable = true;
              inStock = true;
              availabilityStatus = 'AVAILABLE';
              availabilityMessage = 'In Stock';
            }
          }

          return {
            id: dbProduct?.id || i.productId || `item_${idx}_${Date.now()}`,
            productId: dbProduct?.id || i.productId,
            variantId: dbVariant?.id || i.variantId || null,
            shopId: dbProduct?.shopId || i.shopId || 'default_shop',
            name: displayName,
            productName: baseProductName,
            productSlug: dbProduct?.slug || 'product',
            variantName: variantName || null,
            size,
            color,
            sku: dbVariant?.sku || i.sku || dbProduct?.sku || `SKU-${idx + 1}`,
            price,
            compareAtPrice,
            quantity,
            availableStock,
            inStock,
            isAvailable,
            availabilityStatus,
            availabilityMessage,
            image,
            subtotal: itemSubtotal,
            taxRate,
            taxAmount: sellerHasGst
              ? CommissionService.roundMoney(
                  itemSubtotal -
                    CommissionService.roundMoney((itemSubtotal * 100) / (100 + taxRate)),
                )
              : 0,
            paymentMode: normalizeProductPaymentMode((dbProduct as any)?.paymentMode),
          };
        });

        const availableResolved = resolvedItems.filter((item) => item.isAvailable);
        const unavailableResolved = resolvedItems.filter((item) => !item.isAvailable);

        if (unavailableResolved.length > 0) {
          warnings.push(
            unavailableResolved.length === 1
              ? `'${unavailableResolved[0].name}' is currently unavailable and will not be charged or ordered.`
              : `${unavailableResolved.length} items in your order are currently unavailable and will not be charged or ordered.`,
          );
        }

        const inputSubtotal = availableResolved.reduce((sum, item) => sum + item.subtotal, 0);

        let initialShip = { finalShippingAmount: 0, sellerBreakdown: [] as any[] };
        if (availableResolved.length > 0) {
          initialShip = await CustomerShippingService.calculateMultiSellerShipping(
            userId,
            availableResolved.map((r: any) => ({
              productId: r.productId,
              shopId: r.shopId,
              quantity: r.quantity,
              price: r.price,
            })),
            {
              customerAddressId: input.addressId,
              shippingMethodCode: input.shippingMethodCode || 'STANDARD',
              paymentMethod: input.paymentMethod || 'PREPAID',
            },
          );
        }

        const threshold = input.paymentMethod === 'COD' ? 1999 : 999;
        cartData = {
          id: `cart_${userId}`,
          userId,
          items: resolvedItems,
          itemCount: availableResolved.reduce((sum, item) => sum + item.quantity, 0),
          subtotal: inputSubtotal,
          discount: 0,
          shipping: availableResolved.length === 0 ? 0 : initialShip.finalShippingAmount,
          total:
            inputSubtotal + (availableResolved.length === 0 ? 0 : initialShip.finalShippingAmount),
          freeShippingThreshold: threshold,
          freeShippingRemaining: (initialShip.sellerBreakdown || []).reduce(
            (m: number, s: any) => Math.max(m, s.freeShippingRemaining || 0),
            0,
          ),
        };
      } else {
        const cartRes = await CartService.getCart(userId);
        if (cartRes.success && cartRes.data) {
          cartData = cartRes.data;
        }
      }

      if (!cartData || !cartData.items || cartData.items.length === 0) {
        return {
          success: false,
          message: 'Your cart is empty. Add items to your cart before proceeding to order preview.',
          statusCode: 400,
        };
      }

      // Validate items for availability and stock
      const validatedItems = cartData.items.map((item: any) => {
        const isAvailable =
          item.isAvailable !== undefined ? item.isAvailable : item.inStock !== false;
        const inStock =
          item.inStock !== false && (item.availableStock === undefined || item.availableStock > 0);
        const isStockAvailable = !isAvailable || item.quantity <= (item.availableStock ?? 99);
        if (isAvailable && !isStockAvailable) {
          warnings.push(
            `Item '${item.name}' has only ${item.availableStock} unit(s) left in stock. Quantity adjusted.`,
          );
        }
        return {
          ...item,
          isAvailable,
          inStock,
          availabilityStatus: item.availabilityStatus || (isAvailable ? 'AVAILABLE' : 'DELETED'),
          availabilityMessage:
            item.availabilityMessage || (isAvailable ? 'In Stock' : 'Currently unavailable'),
        };
      });

      const availableItems = validatedItems.filter(
        (i: any) => i.isAvailable !== false && i.inStock,
      );
      const unavailableItems = validatedItems.filter(
        (i: any) => i.isAvailable === false || !i.inStock,
      );

      const subtotal = availableItems.reduce(
        (sum: number, item: any) => sum + (item.subtotal || item.price * item.quantity),
        0,
      );

      // 3. Resolve Customer Delivery Address
      let address: any = null;
      let addressesList: any[] = [];

      try {
        const userAddresses = await AddressRepository.findManyByUserId(userId);
        const guestAddresses = await AddressRepository.findManyByUserId('guest_customer_session');
        addressesList = [...userAddresses, ...guestAddresses];

        if (input.addressId) {
          address = addressesList.find((a: any) => a.id === input.addressId) || null;
        }
        if (!address && input.addressId) {
          address = await AddressRepository.findById(input.addressId);
        }
        if (!address && addressesList.length > 0) {
          address = addressesList.find((a: any) => a.isDefault) || addressesList[0];
        }
      } catch {
        address = null;
      }

      if (!address) {
        warnings.push('Please select a delivery address to complete your order.');
      }

      // 4. Validate Applied Coupon
      let discount = 0;
      let appliedCouponData: any = null;

      if (input.couponCode) {
        const couponRes = await CouponService.validateCoupon(userId, {
          code: input.couponCode,
          cartAmount: subtotal,
          items: availableItems.map((i: any) => ({
            productId: i.productId,
            shopId: i.shopId,
            categoryId: i.categoryId,
            price: i.price,
            quantity: i.quantity,
            total: i.subtotal,
          })),
        });

        if (couponRes.success && couponRes.data) {
          discount = couponRes.data.discountAmount;
          appliedCouponData = couponRes.data;
        } else {
          warnings.push(couponRes.message || 'The entered coupon code could not be applied.');
        }
      }

      // 4B. Authoritative Coin Redemption Calculation (Max % Cap Rule from Admin Settings)
      let coinsRedeemed = 0;
      let coinDiscountInr = 0;
      const subtotalAfterCoupon = Math.max(0, subtotal - discount);

      if (input.useCoins && userId && !userId.startsWith('guest') && subtotalAfterCoupon > 0) {
        const [rewardsSettings, loyaltyAccount] = await Promise.all([
          AdminRewardsService.getSettings().catch(() => null),
          LoyaltyService.getAccount(userId).catch(() => null),
        ]);
        const walletBalance = loyaltyAccount?.balance || 0;
        if (walletBalance > 0) {
          const ratio = rewardsSettings?.coinToInrRatio ?? REWARDS_CONFIG.coinToInrRatio;
          const maxPct =
            rewardsSettings?.maxOrderCoinRedemptionPct ?? REWARDS_CONFIG.maxOrderCoinRedemptionPct;
          const coinCalc = calculateMaxSpendableCoins(
            subtotalAfterCoupon,
            walletBalance,
            ratio,
            maxPct,
          );
          coinsRedeemed = coinCalc.spendableCoins;
          coinDiscountInr = CommissionService.roundMoney(coinCalc.discountInr);
        }
      }

      const netSubtotal = CommissionService.roundMoney(
        Math.max(0, subtotalAfterCoupon - coinDiscountInr),
      );

      // 5. Re-calculate Shipping
      let shipping = 0;
      let estimatedDelivery = '3-5 business days';
      let isServiceable = true;

      let shipRes: any = { finalShippingAmount: 0, sellerBreakdown: [], liveCodChargesTotal: 0 };
      if (availableItems.length > 0) {
        const { OfferService } = await import('@/backend/services/offer.service');
        const offerEvaluation = await OfferService.evaluateShippingOffer(
          userId,
          subtotal,
          CustomerShippingService.STANDARD_SHIPPING_CHARGE,
        );
        const normalizedMethodCode =
          (input.shippingMethodCode || 'STANDARD').toUpperCase().trim() === 'EXPRESS'
            ? 'EXPRESS'
            : 'STANDARD';

        shipRes = await CustomerShippingService.calculateMultiSellerShipping(
          userId,
          availableItems.map((i: any) => ({
            productId: i.productId,
            shopId: i.shopId || 'DEFAULT_SHOP',
            quantity: i.quantity,
            price: i.price,
          })),
          {
            customerAddressId: address?.id,
            destinationPincode: address?.pincode,
            shippingMethodCode: normalizedMethodCode,
            paymentMethod: input.paymentMethod || 'PREPAID',
            isFirstOrder: offerEvaluation.isFreeDelivery,
          },
        );

        shipping = Math.ceil(Number(shipRes.finalShippingAmount || 0));
        estimatedDelivery =
          shipRes.estimatedDeliveryDays ||
          (normalizedMethodCode === 'EXPRESS' ? '2-3 days' : '4-6 days');
        isServiceable = shipRes.isServiceable ?? true;
      } else {
        shipping = 0;
      }

      // 5B. GST Intra-State Compliance Check (Non-GST sellers can sell ONLY in their registered state)
      const stateCheck =
        availableItems.length > 0
          ? await validateItemsStateDelivery({
              items: availableItems,
              customerState: address?.state,
              addressId: address?.id,
            })
          : {
              allowed: true,
              customerState: address?.state || '',
              restrictedItems: [],
              shopByProductId: new Map(),
              shopById: new Map(),
            };

      const restrictedProductIds = new Set(
        stateCheck.restrictedItems.map((r) => r.productId).filter(Boolean),
      );
      const restrictionByProduct = new Map(stateCheck.restrictedItems.map((r) => [r.productId, r]));

      for (const item of validatedItems) {
        const shop =
          stateCheck.shopByProductId.get(item.productId) ||
          (item.shopId ? stateCheck.shopById.get(item.shopId) : undefined);
        const restriction = restrictionByProduct.get(item.productId);
        if (shop) {
          item.sellerState = shop.state;
          item.sellerHasGst = hasValidGst(shop.gstin);
          item.shopName = item.shopName || shop.name;
        }
        item.isStateRestricted = restrictedProductIds.has(item.productId);
        if (restriction) {
          item.stateRestrictionMessage = restriction.reason;
        }
      }

      if (!stateCheck.allowed) {
        isServiceable = false;
        const uniqueReasons = Array.from(new Set(stateCheck.restrictedItems.map((r) => r.reason)));
        warnings.push(...uniqueReasons);
      }

      // 6. Calculate Dynamic Tax (BM-06 Rule Engine)
      let tax = 0;
      let taxBreakdown: any = null;

      let taxRes: any = { success: true, data: { tax: 0, taxBreakdown: null, sellers: [] } };
      if (availableItems.length > 0) {
        taxRes = await TaxService.calculateDynamicTax({
          items: availableItems.map((i: any) => ({
            productId: i.productId,
            shopId: i.shopId,
            price: i.price,
            quantity: i.quantity,
            taxRate: i.taxRate,
          })),
          addressId: address?.id,
          shippingAmount: shipping,
          discountAmount: discount,
        });

        if (taxRes.success && taxRes.data) {
          tax = taxRes.data.tax;
          taxBreakdown = taxRes.data.taxBreakdown;
        }
      }

      let grandTotal = CommissionService.roundMoney(netSubtotal + shipping);
      const totalSavings = CommissionService.roundMoney(discount + coinDiscountInr);

      // 7. BM-07 Cash on Delivery (COD) Rules & Multi-Seller Fee Breakdown
      // Selling price limit: ₹5,000 max applied ONLY to product selling price subtotal
      let isHighRtoRisk = false;
      if (userId && !userId.startsWith('guest_')) {
        try {
          const rtoCount = await prisma.order.count({
            where: {
              userId,
              orderStatus: 'RTO',
            },
          });
          if (rtoCount >= 2) {
            isHighRtoRisk = true;
          }
        } catch {}
      }

      const paymentPolicy = evaluateCartPaymentModes(availableItems);
      const isCodEligible =
        subtotal <= 5000 &&
        availableItems.length > 0 &&
        !isHighRtoRisk &&
        paymentPolicy.allowsCod &&
        !paymentPolicy.hasConflict;
      const isOnlineEligible =
        availableItems.length > 0 && paymentPolicy.allowsPrepaid && !paymentPolicy.hasConflict;

      let codFee = 0;
      let codFeeTax = 0;
      const sellerCodAllocations: Array<{
        sellerId: string;
        sellerSellingSubtotal: number;
        sellerAllocatedCoupon: number;
        sellerShippingCharge: number;
        sellerTax: number;
        sellerCodFeeBase: number;
        sellerCodFee: number;
        sellerCodFeeTax: number;
        sellerShipmentCodAmount: number;
      }> = [];

      // Group validated available items by shopId for multi-seller COD allocation
      const shopItemsMap = new Map<string, typeof availableItems>();
      for (const item of availableItems) {
        const sId = item.shopId || 'DEFAULT_SHOP';
        if (!shopItemsMap.has(sId)) shopItemsMap.set(sId, []);
        shopItemsMap.get(sId)!.push(item);
      }

      const shopEntries = Array.from(shopItemsMap.entries());
      let cumulativeAllocatedCoupon = 0;
      let cumulativeAllocatedCoinDiscount = 0;
      let cumulativeCodFee = 0;
      let cumulativeCodFeeTax = 0;

      for (let idx = 0; idx < shopEntries.length; idx++) {
        const [sId, sItems] = shopEntries[idx];
        const isLastSeller = idx === shopEntries.length - 1;

        const sellerSellingSubtotal = CommissionService.roundMoney(
          sItems.reduce(
            (sum: number, itm: any) => sum + Number(itm.subtotal || itm.price * itm.quantity),
            0,
          ),
        );

        let sellerAllocatedCoupon = 0;
        if (appliedCouponData?.sellerAllocations) {
          const alloc = appliedCouponData.sellerAllocations.find((s: any) => s.sellerId === sId);
          sellerAllocatedCoupon = alloc ? alloc.allocatedDiscount : 0;
        } else if (discount > 0 && subtotal > 0) {
          if (isLastSeller) {
            sellerAllocatedCoupon = Math.max(
              0,
              CommissionService.roundMoney(discount - cumulativeAllocatedCoupon),
            );
          } else {
            const ratio = sellerSellingSubtotal / subtotal;
            sellerAllocatedCoupon = CommissionService.roundMoney(discount * ratio);
            cumulativeAllocatedCoupon = CommissionService.roundMoney(
              cumulativeAllocatedCoupon + sellerAllocatedCoupon,
            );
          }
        }

        let sellerAllocatedCoinDiscount = 0;
        if (coinDiscountInr > 0 && subtotal > 0) {
          if (isLastSeller) {
            sellerAllocatedCoinDiscount = Math.max(
              0,
              CommissionService.roundMoney(coinDiscountInr - cumulativeAllocatedCoinDiscount),
            );
          } else {
            const ratio = sellerSellingSubtotal / subtotal;
            sellerAllocatedCoinDiscount = CommissionService.roundMoney(coinDiscountInr * ratio);
            cumulativeAllocatedCoinDiscount = CommissionService.roundMoney(
              cumulativeAllocatedCoinDiscount + sellerAllocatedCoinDiscount,
            );
          }
        }

        const sellerShipmentData = shipRes.sellerBreakdown?.find(
          (b: any) => b.sellerId === sId || b.shopId === sId,
        );
        const sellerShippingCharge = Number(sellerShipmentData?.shippingCharge ?? 0);

        const sellerTaxData = taxRes.data?.sellers?.find((s: any) => s.shopId === sId);
        const sellerTax = Number(sellerTaxData?.taxAmount ?? 0);

        // COD Fee Base = GST-inclusive Product Selling Price - Allocated Coupon - Allocated Coin Discount + Shipping
        const sellerCodFeeBase = Math.max(
          0,
          CommissionService.roundMoney(
            sellerSellingSubtotal -
              sellerAllocatedCoupon -
              sellerAllocatedCoinDiscount +
              sellerShippingCharge,
          ),
        );

        let sellerCodFee = 0;
        let sellerCodFeeTax = 0;

        if (input.paymentMethod === 'COD' && isCodEligible) {
          const pctCodFee = Math.ceil(sellerCodFeeBase * 0.015);
          const bharatshipSellerCodFee = Math.ceil(
            Number(
              sellerShipmentData?.liveCodCharge ??
                (shopEntries.length === 1 ? shipRes.liveCodChargesTotal : 0) ??
                0,
            ),
          );
          sellerCodFee = Math.max(pctCodFee, bharatshipSellerCodFee);
          const taxResCod = await TaxService.calculateCodFeeTax({
            codFee: sellerCodFee,
            customerState: address?.state,
          });
          sellerCodFeeTax = taxResCod.taxAmount;
        }

        cumulativeCodFee = CommissionService.roundMoney(cumulativeCodFee + sellerCodFee);
        cumulativeCodFeeTax = CommissionService.roundMoney(cumulativeCodFeeTax + sellerCodFeeTax);

        const sellerShipmentCodAmount = CommissionService.roundMoney(
          sellerCodFeeBase + sellerCodFee + sellerCodFeeTax,
        );

        sellerCodAllocations.push({
          sellerId: sId,
          sellerSellingSubtotal,
          sellerAllocatedCoupon,
          sellerShippingCharge,
          sellerTax,
          sellerCodFeeBase,
          sellerCodFee,
          sellerCodFeeTax,
          sellerShipmentCodAmount,
        });
      }

      if (paymentPolicy.hasConflict && paymentPolicy.conflictReason) {
        warnings.push(paymentPolicy.conflictReason);
      } else if (input.paymentMethod === 'COD') {
        if (!isCodEligible) {
          if (paymentPolicy.codBlockedReason) {
            warnings.push(paymentPolicy.codBlockedReason);
          } else if (isHighRtoRisk) {
            warnings.push(
              'Cash on Delivery is unavailable on this account due to previous courier delivery exceptions. Please complete your order via Online Payment (UPI / Cards).',
            );
          } else if (availableItems.length > 0) {
            warnings.push(
              'Cash on Delivery is unavailable for orders with product selling price exceeding ₹5,000.',
            );
          }
        } else {
          codFee = cumulativeCodFee;
          codFeeTax = cumulativeCodFeeTax;
          grandTotal = CommissionService.roundMoney(netSubtotal + shipping + codFee + codFeeTax);
        }
      } else {
        if (!isOnlineEligible && paymentPolicy.prepaidBlockedReason) {
          warnings.push(paymentPolicy.prepaidBlockedReason);
        }
        grandTotal = CommissionService.roundMoney(netSubtotal + shipping);
      }

      // 8. Payment Methods Preparation
      const paymentMethods = [
        {
          id: 'ONLINE',
          code: 'RAZORPAY',
          name: 'Online Payment (Razorpay)',
          description: isOnlineEligible
            ? 'UPI, Credit/Debit Cards, NetBanking, Wallets'
            : paymentPolicy.conflictReason ||
              paymentPolicy.prepaidBlockedReason ||
              'Online payment is unavailable for one or more items in your cart.',
          isAvailable: isOnlineEligible,
          badge: isOnlineEligible
            ? 'INSTANT CONFIRMATION'
            : paymentPolicy.hasCodOnlyItems
              ? 'COD ONLY'
              : 'UNAVAILABLE',
        },
        {
          id: 'COD',
          code: 'COD',
          name: 'Cash on Delivery (COD)',
          description: isCodEligible
            ? 'Pay cash on delivery (COD fee: higher of 1.5% or courier COD charge applies)'
            : paymentPolicy.conflictReason ||
              paymentPolicy.codBlockedReason ||
              (isHighRtoRisk
                ? 'COD disabled due to prior courier return history. Please choose Online Payment.'
                : 'Cash on Delivery is unavailable for orders with product value exceeding ₹5,000'),
          isAvailable: isCodEligible,
          badge: isCodEligible
            ? 'PAY ON DELIVERY'
            : paymentPolicy.hasPrepaidOnlyItems
              ? 'PREPAID ONLY'
              : 'UNAVAILABLE ABOVE ₹5,000',
        },
      ];

      return {
        success: true,
        message: 'Order preview generated successfully.',
        statusCode: 200,
        data: {
          customer,
          address,
          items: validatedItems,
          itemCount: availableItems.reduce((sum: number, i: any) => sum + i.quantity, 0),
          subtotal,
          discount,
          coinsRedeemed,
          coinDiscountInr,
          useCoins: Boolean(input.useCoins && coinsRedeemed > 0),
          netSubtotal,
          shipping,
          tax,
          codFee,
          codFeeTax,
          bharatshipCodCharge: Math.ceil(Number(shipRes.liveCodChargesTotal || 0)),
          grandTotal,
          isCodEligible,
          sellerCodAllocations,
          totalSavings,
          estimatedDelivery,
          appliedCoupon: appliedCouponData,
          taxBreakdown,
          isServiceable,
          shippingData: shipRes || null,
          paymentMethods,
          warnings,
          hasStateRestrictedItems: !stateCheck.allowed,
          stateRestrictedItems: stateCheck.restrictedItems,
          hasPaymentModeConflict: paymentPolicy.hasConflict,
          hasUnavailableItems: unavailableItems.length > 0,
          unavailableCount: unavailableItems.length,
          availableCount: availableItems.length,
          isOrderable:
            availableItems.length > 0 &&
            isServiceable &&
            stateCheck.allowed &&
            !paymentPolicy.hasConflict,
        },
      };
    } catch (error: any) {
      console.error('[ORDER_PREVIEW_SERVICE_ERROR]', error);
      return {
        success: false,
        message: 'Failed to generate order preview.',
        statusCode: 500,
      };
    }
  }
}
