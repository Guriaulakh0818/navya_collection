import { checkShopsCheckoutTurnoverAllowed } from '@/backend/services/turnover-compliance.service';
import { prisma } from '@/lib/prisma';
import {
  canSellerDeliverToState,
  isShopGstRegistered,
  resolveShopEffectiveGstin,
} from '@/shared/utils/gst-eligibility';

export interface GstCheckItemInput {
  productId?: string | null;
  shopId?: string | null;
  name?: string | null;
}

export interface StateRestrictedItemDetail {
  productId: string;
  name: string;
  shopId: string;
  shopName: string;
  sellerState: string;
  customerState: string;
  reason: string;
}

export interface GstOrderDeliveryCheckResult {
  allowed: boolean;
  customerState: string;
  restrictedItems: StateRestrictedItemDetail[];
  shopByProductId: Map<string, { id: string; name: string; state: string; gstin: string | null }>;
  shopById: Map<string, { id: string; name: string; state: string; gstin: string | null }>;
}

/**
 * Validates all items in a cart/order against Indian GST intra-state compliance:
 * - Sellers WITH valid GSTIN -> Pan-India delivery allowed.
 * - Sellers WITHOUT valid GSTIN -> Allowed ONLY when customer delivery state matches shop.state.
 */
export async function validateItemsStateDelivery(params: {
  items: GstCheckItemInput[];
  customerState?: string | null;
  addressId?: string | null;
  requireKnownCustomerStateForNonGst?: boolean;
}): Promise<GstOrderDeliveryCheckResult> {
  let customerState = (params.customerState || '').trim();

  if (!customerState && params.addressId) {
    try {
      const addr = await prisma.address.findUnique({
        where: { id: params.addressId },
        select: { state: true },
      });
      if (addr?.state) {
        customerState = addr.state.trim();
      }
    } catch {
      // Ignore address lookup failure
    }
  }

  const productIds = Array.from(
    new Set(
      params.items
        .map((i) => i.productId)
        .filter((id): id is string =>
          Boolean(id && !id.startsWith('dummy_') && !id.startsWith('temp_')),
        ),
    ),
  );

  const explicitShopIds = Array.from(
    new Set(
      params.items
        .map((i) => i.shopId)
        .filter((id): id is string =>
          Boolean(id && id !== 'DEFAULT_SHOP' && id !== 'default_shop' && id !== 'default-shop'),
        ),
    ),
  );

  const shopByProductId = new Map<
    string,
    { id: string; name: string; state: string; gstin: string | null }
  >();
  const shopById = new Map<
    string,
    { id: string; name: string; state: string; gstin: string | null }
  >();

  if (productIds.length > 0) {
    try {
      const dbProducts = await prisma.product.findMany({
        where: { id: { in: productIds } },
        select: {
          id: true,
          shop: {
            select: {
              id: true,
              name: true,
              state: true,
              gstin: true,
              sellerProfile: { select: { gstin: true } },
            },
          },
        },
      });
      for (const p of dbProducts) {
        if (p.shop) {
          const resolvedShop = {
            id: p.shop.id,
            name: p.shop.name,
            state: p.shop.state,
            gstin: resolveShopEffectiveGstin(p.shop),
          };
          shopByProductId.set(p.id, resolvedShop);
          shopById.set(p.shop.id, resolvedShop);
        }
      }
    } catch {
      // Non-fatal DB error fallback
    }
  }

  const missingShopIds = explicitShopIds.filter((id) => !shopById.has(id));
  if (missingShopIds.length > 0) {
    try {
      const dbShops = await prisma.shop.findMany({
        where: { id: { in: missingShopIds } },
        select: {
          id: true,
          name: true,
          state: true,
          gstin: true,
          sellerProfile: { select: { gstin: true } },
        },
      });
      for (const s of dbShops) {
        shopById.set(s.id, {
          id: s.id,
          name: s.name,
          state: s.state,
          gstin: resolveShopEffectiveGstin(s),
        });
      }
    } catch {
      // Non-fatal DB error fallback
    }
  }

  const restrictedItems: StateRestrictedItemDetail[] = [];

  for (const item of params.items) {
    const pId = item.productId || '';
    const shop =
      (pId ? shopByProductId.get(pId) : undefined) ||
      (item.shopId ? shopById.get(item.shopId) : undefined);

    if (!shop || isShopGstRegistered(shop)) {
      continue;
    }

    const check = canSellerDeliverToState(shop, customerState, {
      requireKnownCustomerStateForNonGst: params.requireKnownCustomerStateForNonGst,
    });

    if (!check.allowed) {
      restrictedItems.push({
        productId: pId,
        name: item.name || 'Product',
        shopId: shop.id,
        shopName: shop.name,
        sellerState: check.sellerState || shop.state,
        customerState,
        reason: check.reason || 'Currently your area is unserviceable.',
      });
    }
  }

  if (params.requireKnownCustomerStateForNonGst && restrictedItems.length === 0) {
    const turnoverCheck = await checkShopsCheckoutTurnoverAllowed(Array.from(shopById.keys()));
    if (!turnoverCheck.allowed && turnoverCheck.blockedShop) {
      restrictedItems.push({
        productId: '',
        name: turnoverCheck.blockedShop.shopName,
        shopId: turnoverCheck.blockedShop.shopId,
        shopName: turnoverCheck.blockedShop.shopName,
        sellerState: turnoverCheck.blockedShop.state,
        customerState,
        reason: 'Currently your area is unserviceable for online ordering.',
      });
    }
  }

  return {
    allowed: restrictedItems.length === 0,
    customerState,
    restrictedItems,
    shopByProductId,
    shopById,
  };
}
