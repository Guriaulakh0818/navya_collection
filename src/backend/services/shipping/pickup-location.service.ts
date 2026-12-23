import { bharatshipClient } from '@/backend/lib/bharatship';
import { ensureBharatShipShippingSchema } from '@/backend/lib/shipping-schema-guard';
import { shiprocketClient } from '@/backend/lib/shiprocket';
import { prisma } from '@/lib/prisma';
import { BHARATSHIP_CONFIG } from '@/shared/config/bharatship';
import { LOGISTICS_PROVIDER_CONFIG } from '@/shared/config/logistics-provider';

import { SHIPROCKET_CONSTANTS } from './constants';
import { ShiprocketLogger } from './logger';

export interface CreatePickupLocationInput {
  shopId: string;
  name: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  pincode: string;
  country?: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  isPrimary?: boolean;
}

function normalizeIndianState(rawState: string): string {
  const clean = (rawState || '').trim().toLowerCase();
  if (clean.startsWith('har') || clean === 'hr') return 'Haryana';
  if (clean.startsWith('pun') || clean === 'pb') return 'Punjab';
  if (clean.startsWith('del') || clean === 'dl') return 'Delhi';
  if (clean.startsWith('raj') || clean === 'rj') return 'Rajasthan';
  if (clean.startsWith('uttar p') || clean === 'up') return 'Uttar Pradesh';
  if (clean.startsWith('uttarak') || clean.startsWith('uttaranchal') || clean === 'uk')
    return 'Uttarakhand';
  if (clean.startsWith('mah') || clean === 'mh') return 'Maharashtra';
  if (clean.startsWith('guj') || clean === 'gj') return 'Gujarat';
  if (clean.startsWith('him') || clean === 'hp') return 'Himachal Pradesh';
  if (clean.startsWith('jam') || clean === 'jk') return 'Jammu and Kashmir';
  if (clean.startsWith('cha') || clean === 'ch') return 'Chandigarh';
  if (clean.startsWith('bih') || clean === 'br') return 'Bihar';
  if (clean.startsWith('mad') || clean === 'mp') return 'Madhya Pradesh';
  if (clean.startsWith('wes') || clean === 'wb') return 'West Bengal';
  if (clean.startsWith('kar') || clean === 'ka') return 'Karnataka';
  if (clean.startsWith('tel') || clean === 'ts' || clean === 'tg') return 'Telangana';
  if (clean.startsWith('tam') || clean === 'tn') return 'Tamil Nadu';
  if (clean.startsWith('and') || clean === 'ap') return 'Andhra Pradesh';
  if (clean.startsWith('ker') || clean === 'kl') return 'Kerala';
  if (clean.startsWith('odi') || clean.startsWith('ori') || clean === 'od' || clean === 'or')
    return 'Odisha';
  if (clean.startsWith('ass') || clean === 'as') return 'Assam';
  if (clean.startsWith('goa') || clean === 'ga') return 'Goa';
  if (clean.startsWith('jha') || clean === 'jh') return 'Jharkhand';
  if (clean.startsWith('chh') || clean === 'cg' || clean === 'ct') return 'Chhattisgarh';
  return rawState?.trim() || 'Haryana';
}

export type BharatShipWarehouseType = 'Home' | 'Work' | 'Warehouse' | 'Other';

/**
 * Generates a BharatShip-compliant unique `warehouse_name`:
 * - 5 to 20 characters long
 * - Matches /^[a-zA-Z0-9\s_-]+$/
 */
export function buildBharatShipWarehouseName(params: {
  existingName?: string | null;
  shopName?: string | null;
  shopId: string;
  pickupLocationId: string;
}): string {
  const existing = (params.existingName || '').replace(/[^a-zA-Z0-9\s_-]/g, '').trim();
  if (existing.length >= 5 && existing.length <= 20) {
    return existing;
  }

  const slugPrefix = (params.shopName || 'JK')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8);
  const idSuffix = `${params.shopId.slice(-4)}${params.pickupLocationId.slice(-4)}`
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();

  const raw = `${slugPrefix || 'JKSHOP'}_${idSuffix}`.slice(0, 20);
  return raw.length >= 5 ? raw : raw.padEnd(5, '0');
}

function extractNumericWarehouseId(respData: any): string | null {
  const candidate =
    respData?.warehouse_id ??
    respData?.pickup_address_id ??
    respData?.id ??
    respData?.data?.warehouse_id ??
    respData?.data?.pickup_address_id ??
    respData?.data?.id ??
    respData?.warehouse?.id ??
    null;
  if (candidate === null || candidate === undefined) return null;
  const digits = String(candidate).replace(/\D/g, '');
  return digits.length > 0 ? digits : null;
}

export interface BharatShipWarehouseEntry {
  id: string;
  warehouseName: string;
  warehouseType?: string;
  pincode: string;
  address?: string;
  number: string;
  name?: string;
  raw?: any;
}

export class PickupLocationService {
  /**
   * Fetches all registered warehouses from GET /api/v1/warehouse-list.
   */
  static async listBharatShipWarehouses(): Promise<{
    success: boolean;
    message: string;
    warehouses: BharatShipWarehouseEntry[];
    raw?: any;
  }> {
    try {
      const response = await bharatshipClient.get(BHARATSHIP_CONFIG.endpoints.WAREHOUSE_LIST);
      const respData = response.data || {};
      const listRaw: any[] = Array.isArray(respData)
        ? respData
        : Array.isArray(respData.data)
          ? respData.data
          : Array.isArray(respData.warehouses)
            ? respData.warehouses
            : Array.isArray(respData.data?.warehouses)
              ? respData.data.warehouses
              : [];

      const warehouses: BharatShipWarehouseEntry[] = listRaw
        .map((w: any) => ({
          id: String(w.id ?? w.warehouse_id ?? w.pickup_address_id ?? '').replace(/\D/g, ''),
          warehouseName: String(w.warehouse_name ?? w.name ?? '').trim(),
          warehouseType: w.warehouse_type || undefined,
          pincode: String(w.pincode || '')
            .replace(/\D/g, '')
            .slice(0, 6),
          address: w.address || undefined,
          number: String(w.number || w.phone || '')
            .replace(/\D/g, '')
            .slice(-10),
          name: w.name || undefined,
          raw: w,
        }))
        .filter((w) => Boolean(w.id));

      return {
        success: true,
        message: 'Fetched BharatShip warehouse list successfully.',
        warehouses,
        raw: respData,
      };
    } catch (error: any) {
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        'Failed to fetch BharatShip warehouses.';
      return {
        success: false,
        message: msg,
        warehouses: [],
      };
    }
  }

  /**
   * Finds a matching registered warehouse from BharatShip by name or pincode+phone.
   */
  static async findMatchingBharatShipWarehouse(params: {
    warehouseName?: string | null;
    pincode?: string | null;
    phone?: string | null;
  }): Promise<BharatShipWarehouseEntry | null> {
    const res = await this.listBharatShipWarehouses();
    if (!res.success || res.warehouses.length === 0) return null;

    const cleanName = (params.warehouseName || '').trim().toLowerCase();
    const cleanPin = (params.pincode || '').replace(/\D/g, '').slice(0, 6);
    const cleanPhone = (params.phone || '').replace(/\D/g, '').slice(-10);

    if (cleanName) {
      const byName = res.warehouses.find((w) => w.warehouseName.toLowerCase() === cleanName);
      if (byName) return byName;
    }

    if (cleanPin && cleanPhone) {
      const byPinAndPhone = res.warehouses.find(
        (w) => w.pincode === cleanPin && w.number === cleanPhone,
      );
      if (byPinAndPhone) return byPinAndPhone;
    }

    return null;
  }

  /**
   * Registers a pickup location with BharatShip via POST /api/v1/create-warehouse.
   */
  static async registerWithBharatShip(
    pickupLocationId: string,
    warehouseType: BharatShipWarehouseType = 'Warehouse',
  ): Promise<{
    success: boolean;
    message: string;
    warehouseName?: string;
    warehouseId?: string | null;
    data?: any;
  }> {
    try {
      await ensureBharatShipShippingSchema();

      const location = await prisma.pickupLocation.findUnique({
        where: { id: pickupLocationId },
        include: { shop: { include: { owner: true, sellerProfile: true } } },
      });

      if (!location) {
        return { success: false, message: 'Pickup location not found.' };
      }

      if (!process.env.BHARATSHIP_EMAIL || !process.env.BHARATSHIP_PASSWORD) {
        return {
          success: false,
          message: 'BharatShip credentials not configured in environment.',
        };
      }

      const warehouseName = buildBharatShipWarehouseName({
        existingName: location.bharatshipWarehouseName,
        shopName: location.shop?.name,
        shopId: location.shopId,
        pickupLocationId: location.id,
      });

      const cleanPincode = (location.pincode || location.shop?.pincode || '')
        .replace(/\D/g, '')
        .slice(0, 6);
      if (!/^\d{6}$/.test(cleanPincode)) {
        return {
          success: false,
          message: `Invalid 6-digit pincode for warehouse '${warehouseName}'.`,
        };
      }

      const rawPhone =
        location.contactPhone || location.shop?.phone || location.shop?.owner?.mobile || '';
      const cleanNumber = rawPhone.replace(/\D/g, '').slice(-10);
      if (!/^\d{10}$/.test(cleanNumber)) {
        return {
          success: false,
          message: `Invalid 10-digit contact number for warehouse '${warehouseName}'.`,
        };
      }

      const contactName = (
        location.contactName ||
        location.shop?.owner?.name ||
        location.shop?.name ||
        'Store Manager'
      ).trim();

      const fullAddress = [
        location.addressLine1 || location.shop?.fullAddress,
        location.addressLine2,
        location.city || location.shop?.city,
        location.state || location.shop?.state,
      ]
        .filter(Boolean)
        .join(', ')
        .trim();

      const payload = {
        warehouse_name: warehouseName,
        warehouse_type: warehouseType,
        pincode: cleanPincode,
        address: fullAddress || 'Main Market Road',
        number: cleanNumber,
        name: contactName || 'Store Manager',
      };

      const response = await bharatshipClient.post(
        BHARATSHIP_CONFIG.endpoints.CREATE_WAREHOUSE,
        payload,
      );
      const respData = response.data || {};
      const respMsg = String(respData.message || '').toLowerCase();
      const isOk =
        (response.status === 200 || response.status === 201) &&
        respData.status !== false &&
        respData.success !== false;

      let extractedWarehouseId =
        extractNumericWarehouseId(respData) || location.bharatshipWarehouseId || null;

      if (isOk || respMsg.includes('already exist')) {
        if (!extractedWarehouseId) {
          const matched = await this.findMatchingBharatShipWarehouse({
            warehouseName,
            pincode: cleanPincode,
            phone: cleanNumber,
          });
          if (matched?.id) {
            extractedWarehouseId = matched.id;
          }
        }

        await prisma.pickupLocation.update({
          where: { id: location.id },
          data: {
            bharatshipWarehouseName: warehouseName,
            ...(extractedWarehouseId ? { bharatshipWarehouseId: extractedWarehouseId } : {}),
            bharatshipStatus: 'CONNECTED',
            bharatshipResponse: respData,
          },
        });

        if (location.isPrimary || !location.shop?.bharatshipWarehouseName) {
          await prisma.shop.update({
            where: { id: location.shopId },
            data: {
              bharatshipWarehouseName: warehouseName,
              ...(extractedWarehouseId ? { bharatshipWarehouseId: extractedWarehouseId } : {}),
            },
          });
        }

        return {
          success: true,
          message: respData.message || 'Warehouse registered on BharatShip successfully.',
          warehouseName,
          warehouseId: extractedWarehouseId,
          data: respData,
        };
      }

      await prisma.pickupLocation.update({
        where: { id: location.id },
        data: {
          bharatshipWarehouseName: warehouseName,
          bharatshipStatus: 'FAILED',
          bharatshipResponse: respData,
        },
      });

      return {
        success: false,
        message: respData.message || 'Failed to register warehouse on BharatShip.',
        warehouseName,
        data: respData,
      };
    } catch (error: any) {
      const errResponse = error?.response?.data || {};
      const rawErrMsg =
        errResponse?.message ||
        (typeof errResponse?.errors === 'object' ? JSON.stringify(errResponse.errors) : '') ||
        error?.message ||
        'BharatShip warehouse creation failed.';
      const errMsg = String(rawErrMsg).toLowerCase();

      if (errMsg.includes('already exist')) {
        const location = await prisma.pickupLocation
          .findUnique({ where: { id: pickupLocationId }, include: { shop: true } })
          .catch(() => null);
        const warehouseName = location
          ? buildBharatShipWarehouseName({
              existingName: location.bharatshipWarehouseName,
              shopName: location.shop?.name,
              shopId: location.shopId,
              pickupLocationId: location.id,
            })
          : undefined;

        const matched = location
          ? await this.findMatchingBharatShipWarehouse({
              warehouseName,
              pincode: location.pincode || location.shop?.pincode,
              phone: location.contactPhone || location.shop?.phone,
            })
          : null;
        const recoveredId =
          extractNumericWarehouseId(errResponse) ||
          matched?.id ||
          location?.bharatshipWarehouseId ||
          null;

        await prisma.pickupLocation
          .update({
            where: { id: pickupLocationId },
            data: {
              ...(warehouseName ? { bharatshipWarehouseName: warehouseName } : {}),
              ...(recoveredId ? { bharatshipWarehouseId: recoveredId } : {}),
              bharatshipStatus: 'CONNECTED',
              bharatshipResponse: errResponse,
            },
          })
          .catch(() => {});

        if (
          location &&
          recoveredId &&
          (location.isPrimary || !location.shop?.bharatshipWarehouseId)
        ) {
          await prisma.shop
            .update({
              where: { id: location.shopId },
              data: {
                ...(warehouseName ? { bharatshipWarehouseName: warehouseName } : {}),
                bharatshipWarehouseId: recoveredId,
              },
            })
            .catch(() => {});
        }

        return {
          success: true,
          message: 'Warehouse already exists on BharatShip and is now connected.',
          warehouseName,
          warehouseId: recoveredId,
          data: errResponse,
        };
      }

      await prisma.pickupLocation
        .update({
          where: { id: pickupLocationId },
          data: {
            bharatshipStatus: 'FAILED',
            bharatshipResponse: {
              ...(typeof errResponse === 'object' ? errResponse : {}),
              message: rawErrMsg,
            },
          },
        })
        .catch(() => {});

      return {
        success: false,
        message: rawErrMsg,
        data: errResponse,
      };
    }
  }

  /**
   * Registers pickup location with the active primary logistics provider (BharatShip),
   * optionally falling back to Shiprocket if LOGISTICS_AUTO_FALLBACK=true.
   */
  static async registerWithPrimaryProvider(pickupLocationId: string): Promise<{
    success: boolean;
    message: string;
    provider?: string;
    data?: any;
  }> {
    if (LOGISTICS_PROVIDER_CONFIG.primary === 'BHARATSHIP') {
      const primaryRes = await this.registerWithBharatShip(pickupLocationId);
      if (primaryRes.success) {
        return { ...primaryRes, provider: 'BHARATSHIP' };
      }
      if (LOGISTICS_PROVIDER_CONFIG.autoFallbackEnabled) {
        const fallbackRes = await this.registerWithShiprocket(pickupLocationId);
        return { ...fallbackRes, provider: 'SHIPROCKET' };
      }
      return { ...primaryRes, provider: 'BHARATSHIP' };
    }

    const srRes = await this.registerWithShiprocket(pickupLocationId);
    return { ...srRes, provider: 'SHIPROCKET' };
  }

  /**
   * Registers a Navya Pickup Location with Shiprocket via the official `/settings/company/addpickup` API.
   */
  static async registerWithShiprocket(pickupLocationId: string): Promise<{
    success: boolean;
    message: string;
    data?: any;
  }> {
    try {
      const location = await prisma.pickupLocation.findUnique({
        where: { id: pickupLocationId },
        include: { shop: { include: { owner: true, sellerProfile: true } } },
      });

      if (!location) {
        return { success: false, message: 'Pickup location not found.' };
      }

      // Check credentials configured
      if (!process.env.SHIPROCKET_EMAIL || !process.env.SHIPROCKET_PASSWORD) {
        ShiprocketLogger.warn(
          '[PICKUP_REGISTRATION_SKIPPED] Shiprocket credentials not configured.',
        );
        return {
          success: false,
          message: 'Shiprocket credentials not configured in environment.',
        };
      }

      // Clean pickup nickname (alphanumeric and hyphens/underscores only, max 30 chars)
      const rawPickupName =
        location.shiprocketPickupName || location.locationCode || `PKP_${location.id.slice(-6)}`;
      const shiprocketPickupName = rawPickupName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30);

      // Clean contact name - prioritize primary seller account owner name
      const rawContactName =
        location.shop?.owner?.name ||
        location.shop?.bankAccountHolder ||
        location.contactName ||
        location.shop?.sellerProfile?.legalName ||
        location.shop?.name ||
        'Store Manager';
      const contactName = rawContactName.trim().slice(0, 50) || 'Store Manager';

      // Keep local pickup location contact name synchronized with owner name
      if (location.contactName !== contactName) {
        await prisma.pickupLocation
          .update({
            where: { id: location.id },
            data: { contactName },
          })
          .catch(() => {});
      }

      // Solution 1: Central Logistics SPOC Phone & Email (Shiprocket Master Account)
      // Using the central verified phone on Shiprocket bypasses OTP prompts to sellers,
      // keeping pickup locations automatically verified.
      const masterPhone = (
        process.env.SHIPROCKET_LOGISTICS_PHONE ||
        process.env.NEXT_PUBLIC_SUPPORT_PHONE ||
        '8901422923'
      )
        .replace(/\D/g, '')
        .slice(-10);

      const masterEmail =
        process.env.SHIPROCKET_LOGISTICS_EMAIL ||
        process.env.SHIPROCKET_EMAIL ||
        'navyacollection45@gmail.com';

      // Seller's direct local contact for courier pickup boy
      const rawSellerPhone =
        location.contactPhone || location.shop?.phone || location.shop?.owner?.mobile || '';
      const sellerDirectPhone = rawSellerPhone.replace(/\D/g, '').slice(-10);

      // Clean street address (Shiprocket strictly requires House no / Shop no / Flat no / Road no)
      let rawAddress = (location.addressLine1 || location.shop?.fullAddress || '').trim();
      const hasHouseOrRoad =
        /\b(shop|house|flat|plot|block|ward|no|h\.no|st|street|road|rd|bazar|bazaar|market|gali|lane)\b/i.test(
          rawAddress,
        ) || /\d/.test(rawAddress);

      if (!rawAddress) {
        rawAddress = 'Shop No. 1, Main Market Road';
      } else if (!hasHouseOrRoad) {
        rawAddress = `Shop No. 1, Main Road, ${rawAddress}`;
      } else if (rawAddress.length < 10) {
        rawAddress = `Shop No. 1, ${rawAddress}, Main Road`;
      }

      // Embed seller direct contact in address_2 so courier pickup agent sees it on physical manifest
      const shopContactTag = sellerDirectPhone
        ? `Shop Contact: ${contactName} (${sellerDirectPhone})`
        : `Shop Incharge: ${contactName}`;

      let cleanAddress2 = (location.addressLine2 || '').trim();
      if (!cleanAddress2) {
        cleanAddress2 = shopContactTag;
      } else if (sellerDirectPhone && !cleanAddress2.includes(sellerDirectPhone)) {
        cleanAddress2 = `${cleanAddress2}, ${shopContactTag}`.slice(0, 190);
      }

      const cleanCity = (location.city || location.shop?.city || 'Hisar').trim();
      const cleanState = normalizeIndianState(location.state || location.shop?.state || 'Haryana');
      const cleanPincode = (location.pincode || location.shop?.pincode || '125001')
        .replace(/\D/g, '')
        .slice(0, 6);

      const payload = {
        pickup_location: shiprocketPickupName,
        name: `JiivaaKart - ${contactName}`.slice(0, 50),
        email: masterEmail,
        phone: masterPhone,
        address: rawAddress.trim(),
        address_2: cleanAddress2,
        city: cleanCity,
        state: cleanState,
        country: 'India',
        pin_code: cleanPincode,
      };

      ShiprocketLogger.info(
        `[SHIPROCKET_ADD_PICKUP_REQUEST] Registering: ${shiprocketPickupName}`,
        undefined,
        payload,
      );

      const response = await shiprocketClient.post('/settings/company/addpickup', payload);
      const isSuccess = response.status === 200 || response.status === 201;
      const respData = response.data || {};
      const respMsg = (respData.message || respData.success || '').toString().toLowerCase();

      // Verify if successful or already exists
      if (isSuccess && respData.success !== false) {
        await prisma.pickupLocation.update({
          where: { id: location.id },
          data: {
            shiprocketPickupName,
            shiprocketStatus: 'CONNECTED',
            shiprocketResponse: respData,
          },
        });

        // Also update primary pickup name on Shop for quick lookup
        if (location.isPrimary || !location.shop?.shiprocketPickupName) {
          await prisma.shop.update({
            where: { id: location.shopId },
            data: { shiprocketPickupName },
          });
        }

        return {
          success: true,
          message: respData.message || 'Pickup location registered with Shiprocket successfully.',
          data: respData,
        };
      }

      // If already exists on Shiprocket
      if (respMsg.includes('already exists') || respMsg.includes('already added')) {
        await prisma.pickupLocation.update({
          where: { id: location.id },
          data: {
            shiprocketPickupName,
            shiprocketStatus: 'CONNECTED',
            shiprocketResponse: respData,
          },
        });

        return {
          success: true,
          message: 'Pickup location is already registered on Shiprocket.',
          data: respData,
        };
      }

      // Failed response from Shiprocket
      await prisma.pickupLocation.update({
        where: { id: location.id },
        data: {
          shiprocketStatus: 'FAILED',
          shiprocketResponse: respData,
        },
      });

      return {
        success: false,
        message: respData.message || 'Failed to register pickup location with Shiprocket.',
        data: respData,
      };
    } catch (error: any) {
      const errResponse = error.response?.data || {};
      const rawErrMsg =
        errResponse?.message ||
        (typeof errResponse?.errors === 'object' ? JSON.stringify(errResponse.errors) : '') ||
        error.message ||
        '';
      const errMsg = rawErrMsg.toLowerCase();

      ShiprocketLogger.error('[SHIPROCKET_ADD_PICKUP_ERROR]', undefined, {
        error: error.message,
        response: errResponse,
      });

      // ONLY treat as CONNECTED if Shiprocket explicitly confirms it already exists
      if (errMsg.includes('already exists') || errMsg.includes('already added')) {
        await prisma.pickupLocation
          .update({
            where: { id: pickupLocationId },
            data: {
              shiprocketStatus: 'CONNECTED',
              shiprocketResponse: errResponse || { note: 'Already registered on Shiprocket' },
            },
          })
          .catch(() => {});

        return {
          success: true,
          message: 'Pickup location already exists on Shiprocket and is now connected.',
          data: errResponse,
        };
      }

      let detailedMsg = errResponse.message || error.message;
      if (errResponse.errors) {
        if (typeof errResponse.errors === 'string') {
          detailedMsg += ` (${errResponse.errors})`;
        } else if (typeof errResponse.errors === 'object') {
          const errorDetails = Object.entries(errResponse.errors)
            .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
            .join('; ');
          detailedMsg += ` - ${errorDetails}`;
        }
      }

      await prisma.pickupLocation
        .update({
          where: { id: pickupLocationId },
          data: {
            shiprocketStatus: 'FAILED',
            shiprocketResponse: {
              ...(typeof errResponse === 'object' ? errResponse : {}),
              message: detailedMsg,
              error: error.message,
            },
          },
        })
        .catch(() => {});

      return {
        success: false,
        message: detailedMsg || 'Error registering pickup location with Shiprocket.',
        data: errResponse,
      };
    }
  }

  /**
   * Syncs and registers pickup locations for all shops in the database.
   */
  static async syncAllShopPickupLocations(): Promise<{
    success: boolean;
    totalShops: number;
    synced: number;
    failed: number;
    details: Array<{ shopName: string; locationCode: string; status: string; message: string }>;
  }> {
    const shops = await prisma.shop.findMany({
      where: { deletedAt: null },
      include: { pickupLocations: true },
    });

    const results: Array<{
      shopName: string;
      locationCode: string;
      status: string;
      message: string;
    }> = [];
    let syncedCount = 0;
    let failedCount = 0;

    for (const shop of shops) {
      let primaryLocation =
        shop.pickupLocations.find((p) => p.isPrimary) || shop.pickupLocations[0];

      // If shop has no pickup location record, create one from shop profile
      if (!primaryLocation) {
        const shopCode = shop.shopCode || `SHOP_${shop.id.slice(-6).toUpperCase()}`;
        const locationCode = `${shopCode}-PKP1`;

        primaryLocation = await prisma.pickupLocation.create({
          data: {
            shopId: shop.id,
            locationCode,
            name: `${shop.name} Warehouse`,
            addressLine1: shop.fullAddress || 'Main Market Road',
            city: shop.city || 'Hisar',
            state: shop.state || 'Haryana',
            pincode: shop.pincode || '125001',
            country: 'India',
            contactName: shop.bankAccountHolder || shop.name || 'Store Manager',
            contactPhone: shop.phone || '9053883125',
            contactEmail: shop.email || 'seller@jiivaakart.com',
            isPrimary: true,
            status: 'ACTIVE',
            shiprocketPickupName: locationCode,
            shiprocketStatus: 'PENDING',
          },
        });
      }

      // Register with primary logistics provider (BharatShip primary, Shiprocket secondary)
      const regRes = await this.registerWithPrimaryProvider(primaryLocation.id);
      if (regRes.success) {
        syncedCount++;
        results.push({
          shopName: shop.name,
          locationCode: primaryLocation.locationCode,
          status: 'CONNECTED',
          message: regRes.message,
        });
      } else {
        failedCount++;
        results.push({
          shopName: shop.name,
          locationCode: primaryLocation.locationCode,
          status: 'FAILED',
          message: regRes.message,
        });
      }
    }

    return {
      success: failedCount === 0,
      totalShops: shops.length,
      synced: syncedCount,
      failed: failedCount,
      details: results,
    };
  }

  /**
   * Syncs and registers the pickup location for a single shop in the database.
   */
  static async syncShopPickupLocation(shopId: string): Promise<{
    success: boolean;
    message: string;
    pickupLocation?: any;
    data?: any;
  }> {
    const shop = await prisma.shop.findUnique({
      where: { id: shopId },
      include: { pickupLocations: true, owner: true, sellerProfile: true },
    });

    if (!shop) {
      return { success: false, message: 'Shop not found.' };
    }

    let primaryLocation = shop.pickupLocations.find((p) => p.isPrimary) || shop.pickupLocations[0];

    const contactName =
      shop.owner?.name ||
      shop.bankAccountHolder ||
      shop.pickupLocations?.[0]?.contactName ||
      shop.sellerProfile?.legalName ||
      shop.name ||
      'Store Manager';

    if (primaryLocation) {
      primaryLocation = await prisma.pickupLocation.update({
        where: { id: primaryLocation.id },
        data: {
          name: `${shop.name} Hub`,
          addressLine1: shop.fullAddress || primaryLocation.addressLine1 || 'Main Market Road',
          city: shop.city || primaryLocation.city || 'Hisar',
          state: shop.state || primaryLocation.state || 'Haryana',
          pincode: shop.pincode || primaryLocation.pincode || '125001',
          contactName,
          contactPhone:
            shop.phone || shop.owner?.mobile || primaryLocation.contactPhone || '9053883125',
          contactEmail:
            shop.email ||
            shop.owner?.email ||
            primaryLocation.contactEmail ||
            'seller@jiivaakart.com',
        },
      });
    } else {
      const shopCode = shop.shopCode || `SHOP_${shop.id.slice(-6).toUpperCase()}`;
      const locationCode = `${shopCode}-PKP1`;

      primaryLocation = await prisma.pickupLocation.create({
        data: {
          shopId: shop.id,
          locationCode,
          name: `${shop.name} Hub`,
          addressLine1: shop.fullAddress || 'Main Market Road',
          city: shop.city || 'Hisar',
          state: shop.state || 'Haryana',
          pincode: shop.pincode || '125001',
          country: 'India',
          contactName,
          contactPhone: shop.phone || shop.owner?.mobile || '9053883125',
          contactEmail: shop.email || shop.owner?.email || 'seller@jiivaakart.com',
          isPrimary: true,
          status: 'ACTIVE',
          shiprocketPickupName: locationCode,
          shiprocketStatus: 'PENDING',
        },
      });
    }

    const regRes = await this.registerWithPrimaryProvider(primaryLocation.id);
    return {
      success: regRes.success,
      message: regRes.message,
      pickupLocation: primaryLocation,
      data: regRes.data,
    };
  }

  /**
   * Creates a new branch pickup location for a seller shop and registers it.
   */
  static async createPickupLocation(input: CreatePickupLocationInput) {
    const shop = await prisma.shop.findUnique({
      where: { id: input.shopId },
      include: { pickupLocations: true },
    });

    if (!shop) {
      throw new Error('Shop not found.');
    }

    const shopCode = shop.shopCode || `JIIVAA-SHOP-${shop.id.slice(-6).toUpperCase()}`;
    const nextIndex = (shop.pickupLocations?.length || 0) + 1;
    const locationCode = `${shopCode}-PKP${nextIndex}`;

    // If marked as primary, reset existing primary locations
    if (input.isPrimary) {
      await prisma.pickupLocation.updateMany({
        where: { shopId: input.shopId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    const pickupLocation = await prisma.pickupLocation.create({
      data: {
        shopId: input.shopId,
        locationCode,
        name: input.name,
        addressLine1: input.addressLine1,
        addressLine2: input.addressLine2,
        city: input.city,
        state: input.state,
        pincode: input.pincode,
        country: input.country || 'India',
        contactName: input.contactName,
        contactPhone: input.contactPhone,
        contactEmail: input.contactEmail,
        isPrimary: input.isPrimary ?? shop.pickupLocations.length === 0,
        status: 'ACTIVE',
        shiprocketPickupName: locationCode,
        shiprocketStatus: 'PENDING',
      },
    });

    // Attempt background registration with primary logistics provider (BharatShip)
    this.registerWithPrimaryProvider(pickupLocation.id).catch((err) => {
      console.warn('[BACKGROUND_PICKUP_REGISTRATION_FAILED]', err);
    });

    return pickupLocation;
  }
}
