import { jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

import { handleApiError } from '@/backend/lib/api-error-handler';
import { resolveValidCategoryId } from '@/backend/lib/category-resolver';
import { ADMIN_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from '@/backend/lib/session';
import { generateParentSku, generateVariantSku } from '@/backend/lib/sku-generator';
import { NotificationService } from '@/backend/services/notification.service';
import { PushNotificationService } from '@/backend/services/push-notification.service';
import { prisma } from '@/lib/prisma';
import { doIndianNamesMatch, isShopGstRegistered } from '@/shared/utils/gst-eligibility';
import { resolveRecommendedProductGst } from '@/shared/utils/product-gst';
import { resolveAndEnrichProductDetails } from '@/shared/utils/product-metadata-enrichment';
import { normalizeVariantImages } from '@/shared/utils/variant-images';
import {
  enforceReturnPolicy,
  sellerProductSchema,
} from '@/shared/validations/seller-product.schema';

function getJwtSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET || 'navya_collection_jwt_secret_key_2026_min_32chars';
  return new TextEncoder().encode(secret);
}

async function getAuthenticatedUser(request?: NextRequest) {
  const cookieStore = await cookies();
  const host = (
    request?.headers.get('x-forwarded-host') ||
    request?.headers.get('host') ||
    ''
  ).toLowerCase();
  const referer = (request?.headers.get('referer') || '').toLowerCase();
  const isAdminContext = host.startsWith('admin.') || referer.includes('/admin');

  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const adminToken = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  const token = isAdminContext ? adminToken || sessionToken : sessionToken || adminToken;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey());
    return payload.userId as string;
  } catch {
    return null;
  }
}

// GET /api/v1/seller/products - List products for authenticated seller
export async function GET(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUser(request);
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, email: true },
    });

    const isPlatformAdminOrOwner = Boolean(
      user && ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(String(user.role).toUpperCase()),
    );

    const { searchParams } = new URL(request.url);
    const requestedShopId = searchParams.get('shopId');

    let shop = null;
    if (isPlatformAdminOrOwner && requestedShopId && requestedShopId !== 'all') {
      shop = await prisma.shop.findFirst({
        where: { id: requestedShopId, deletedAt: null },
      });
    }

    if (!shop) {
      // 1. Direct match by ownerId or shop email (case-insensitive)
      shop = await prisma.shop.findFirst({
        where: {
          deletedAt: null,
          OR: [
            { ownerId: userId },
            ...(user?.email
              ? [{ email: { equals: user.email, mode: 'insensitive' as const } }]
              : []),
          ],
        },
      });
    }

    if (!shop) {
      // 2. Check User.ownedShops relation
      const userWithShop = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          ownedShops: {
            where: { deletedAt: null },
            take: 1,
          },
        },
      });
      if (userWithShop?.ownedShops?.[0]) {
        shop = userWithShop.ownedShops[0];
      }
    }

    if (!shop && isPlatformAdminOrOwner) {
      // 3. Platform Admin/Owner flagship store access
      shop = await prisma.shop.findFirst({
        where: { slug: 'navya-collection', deletedAt: null },
      });
    }

    if (!shop && !(isPlatformAdminOrOwner && requestedShopId === 'all')) {
      return NextResponse.json(
        { success: false, message: 'Seller shop not found' },
        { status: 404 },
      );
    }

    const status = searchParams.get('status') || 'ALL';
    const stockFilter = searchParams.get('stockFilter');
    const query = (searchParams.get('q') || '').trim().toLowerCase();
    const categoryId = searchParams.get('categoryId');
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '10', 10);
    const skip = (page - 1) * limit;

    const whereCondition: any = {
      deletedAt: null,
    };

    if (shop) {
      whereCondition.shopId = shop.id;
    }

    if (status !== 'ALL') {
      whereCondition.status = { equals: status.toLowerCase(), mode: 'insensitive' };
    }

    if (stockFilter === 'in_stock') {
      whereCondition.stock = { gt: 0 };
    } else if (stockFilter === 'low_stock') {
      whereCondition.stock = { gt: 0, lte: 5 };
    } else if (stockFilter === 'out_of_stock') {
      whereCondition.stock = { lte: 0 };
    }

    if (categoryId) {
      whereCondition.categoryId = categoryId;
    }

    if (query) {
      whereCondition.OR = [
        { name: { contains: query, mode: 'insensitive' } },
        { sku: { contains: query, mode: 'insensitive' } },
        { description: { contains: query, mode: 'insensitive' } },
      ];
    }

    const [products, totalCount] = await Promise.all([
      prisma.product.findMany({
        where: whereCondition,
        include: {
          images: {
            select: { id: true, imageUrl: true, isPrimary: true },
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          },
          variants: true,
          category: { select: { id: true, name: true, slug: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.product.count({ where: whereCondition }),
    ]);

    const shopFilter = shop ? { shopId: shop.id } : {};
    const counts = {
      ALL: await prisma.product.count({ where: { ...shopFilter, deletedAt: null } }),
      active: await prisma.product.count({
        where: { ...shopFilter, status: 'active', deletedAt: null },
      }),
      draft: await prisma.product.count({
        where: { ...shopFilter, status: 'draft', deletedAt: null },
      }),
      pending_approval: await prisma.product.count({
        where: { ...shopFilter, status: 'pending_approval', deletedAt: null },
      }),
      archived: await prisma.product.count({
        where: { ...shopFilter, status: 'archived', deletedAt: null },
      }),
      inStock: await prisma.product.count({
        where: { ...shopFilter, stock: { gt: 0 }, deletedAt: null },
      }),
      lowStock: await prisma.product.count({
        where: { ...shopFilter, stock: { gt: 0, lte: 5 }, deletedAt: null },
      }),
      outOfStock: await prisma.product.count({
        where: { ...shopFilter, stock: { lte: 0 }, deletedAt: null },
      }),
    };

    return NextResponse.json({
      success: true,
      data: products,
      pagination: {
        total: totalCount,
        page,
        limit,
        pages: Math.ceil(totalCount / limit),
      },
      counts,
    });
  } catch (error: any) {
    return handleApiError(error, 'GET Seller Products Error');
  }
}

// POST /api/v1/seller/products - Create new product for seller shop
export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUser(request);
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, email: true },
    });

    const isPlatformAdminOrOwner = Boolean(
      user && ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(String(user.role).toUpperCase()),
    );

    const body = await request.json();
    const validation = sellerProductSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Validation failed',
          errors: validation.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    const data = validation.data;
    const requestedShopId = isPlatformAdminOrOwner ? data.shopId?.trim() || null : null;

    const shopInclude = {
      owner: { select: { name: true, email: true, mobile: true } },
      sellerProfile: {
        select: {
          legalName: true,
          panNumber: true,
          gstin: true,
          bankAccountHolder: true,
          bankAccountNumber: true,
        },
      },
    };

    let shop = null;
    if (requestedShopId) {
      // Strict shop lock: when Admin/Owner targets a specific shop, NEVER fall back to another shop
      shop = await prisma.shop.findFirst({
        where: { id: requestedShopId, deletedAt: null },
        include: shopInclude,
      });

      if (!shop) {
        return NextResponse.json(
          { success: false, message: 'Target seller shop not found.' },
          { status: 404 },
        );
      }

      if (shop.status !== 'APPROVED' && data.status !== 'draft') {
        return NextResponse.json(
          {
            success: false,
            message: `Shop "${shop.name}" is currently ${shop.status}. Only APPROVED shops can publish live listings.`,
          },
          { status: 400 },
        );
      }
    } else {
      shop = await prisma.shop.findFirst({
        where: {
          deletedAt: null,
          OR: [{ ownerId: userId }, ...(user?.email ? [{ email: user.email }] : [])],
        },
        include: shopInclude,
      });

      if (!shop && isPlatformAdminOrOwner) {
        shop = await prisma.shop.findFirst({
          where: { slug: 'navya-collection', deletedAt: null },
          include: shopInclude,
        });
      }
    }

    if (!shop) {
      return NextResponse.json(
        { success: false, message: 'Seller shop not found' },
        { status: 404 },
      );
    }

    // Enforce KYC & PAN-Bank Name Match Gate before activating non-draft product listings
    if (!isPlatformAdminOrOwner && data.status !== 'draft') {
      if (shop.status !== 'APPROVED') {
        return NextResponse.json(
          {
            success: false,
            message: 'Your seller KYC approval must be APPROVED before publishing listings.',
          },
          { status: 403 },
        );
      }
      const panNum = (shop.panNumber || shop.sellerProfile?.panNumber || '').trim();
      const bankAcc = (
        shop.bankAccountNumber ||
        shop.sellerProfile?.bankAccountNumber ||
        ''
      ).trim();
      const legalName = (shop.sellerProfile?.legalName || '').trim();
      const bankHolder = (
        shop.bankAccountHolder ||
        shop.sellerProfile?.bankAccountHolder ||
        ''
      ).trim();

      if (!panNum || !bankAcc) {
        return NextResponse.json(
          {
            success: false,
            message:
              'Complete your PAN and verified Bank Account in Shop KYC before publishing listings.',
          },
          { status: 403 },
        );
      }
      if (legalName && bankHolder && !doIndianNamesMatch(legalName, bankHolder)) {
        return NextResponse.json(
          {
            success: false,
            message: `Listing blocked: PAN Legal Name ('${legalName}') does not match Bank Account Holder Name ('${bankHolder}'). Update Shop KYC to match.`,
          },
          { status: 403 },
        );
      }
    }

    // Generate unique slug
    let baseSlug = data.name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    let uniqueSlug = baseSlug || 'product';
    let counter = 1;
    while (await prisma.product.findUnique({ where: { slug: uniqueSlug } })) {
      uniqueSlug = `${baseSlug}-${counter++}`;
    }

    // Resolve category ID to a guaranteed valid DB category ID
    const primaryTargetId =
      Array.isArray(data.categoryIds) && data.categoryIds.length > 0
        ? data.categoryIds[0]
        : data.categoryId;
    const validCategoryId = await resolveValidCategoryId(primaryTargetId);

    // Compute metaKeywords incorporating all assigned category tags
    let metaKeywordsUpdate = data.metaKeywords || '';
    if (Array.isArray(data.categoryIds) && data.categoryIds.length > 0) {
      const catTags = data.categoryIds.map((c) => c.replace(/[^a-zA-Z0-9_-]/g, '')).filter(Boolean);
      const combined = [
        ...catTags,
        ...(data.metaKeywords ? data.metaKeywords.split(',').map((s) => s.trim()) : []),
      ];
      metaKeywordsUpdate = Array.from(new Set(combined)).join(', ');
    }

    // Atomic transaction for Product, ProductImages, ProductVariants, and AuditLog
    const result = await prisma.$transaction(async (tx) => {
      // Auto-generate permanent parent SKU if not explicitly passed
      const parentSku =
        data.sku && data.sku.trim().length > 0 ? data.sku.trim() : await generateParentSku(tx);

      const hasVariants = data.variants && data.variants.length > 0;
      const totalStock = hasVariants
        ? data.variants!.reduce((sum, v) => sum + Number(v.stock || 0), 0)
        : Number(data.stock || 0);

      // 1. Create Product with Enforced Return/Replacement Policy (Section 3)
      const policy = enforceReturnPolicy(data.returnPolicyType);
      const shopHasGst = isShopGstRegistered(shop);
      const recommendedTax = resolveRecommendedProductGst({
        name: data.name,
        productType: data.productType,
        price: data.price,
      });
      const persistedTaxRate = shopHasGst
        ? data.taxGstRate && Number(data.taxGstRate) > 0
          ? Number(data.taxGstRate)
          : recommendedTax.gstRate
        : 0;
      const persistedHsnCode = data.hsnCode?.trim() || recommendedTax.hsnCode || null;

      const enrichedMetadata = resolveAndEnrichProductDetails({
        title: data.name,
        description: data.description,
        category: data.productType,
        brand: data.brand,
        shopName: shop.name,
        fabric: data.fabric || (data.attributes?.fabric as string),
        pattern: (data as any).pattern || (data.attributes?.pattern as string),
        color: data.color,
        occasion: data.occasion || (data.attributes?.occasion as string),
        variantColors: data.variants?.map((v) => v.color),
        attributes: data.attributes,
      });

      const product = await tx.product.create({
        data: {
          shopId: shop.id,
          name: data.name,
          slug: uniqueSlug,
          sku: parentSku,
          brand: data.brand || null,
          description: enrichedMetadata.description,
          price: data.price,
          compareAtPrice: data.compareAtPrice || null,
          costPrice: data.costPrice || null,
          taxRate: persistedTaxRate,
          hsnCode: persistedHsnCode,
          stock: totalStock,
          lowStockThreshold: data.lowStockThreshold || 5,
          categoryId: validCategoryId,
          status: isPlatformAdminOrOwner
            ? data.status
            : data.status === 'draft'
              ? 'draft'
              : 'pending_approval',
          isFeatured: data.isFeatured,
          gender: data.gender || null,
          fabric:
            data.fabric || (data.attributes?.fabric as string) || enrichedMetadata.material || null,
          color: data.color || enrichedMetadata.color || null,
          fit: data.fit || (data.attributes?.fit as string) || null,
          occasion: data.occasion || (data.attributes?.occasion as string) || null,
          // Return & Replacement Policy
          returnPolicyType: policy.returnPolicyType,
          returnAllowed: policy.returnAllowed,
          returnWindowDays: policy.returnWindowDays,
          replacementAllowed: policy.replacementAllowed,
          replacementWindowDays: policy.replacementWindowDays,
          paymentMode: data.paymentMode || 'BOTH',
          metaTitle: data.metaTitle || null,
          metaDescription: data.metaDescription || enrichedMetadata.metaDescription || null,
          metaKeywords: metaKeywordsUpdate || null,
          focusKeyword: data.focusKeyword || null,
        },
      });

      // 2. Collect & Create Product Images (keep main gallery clean; fallback to variant photos if gallery is empty)
      const allImages = [...(data.images || [])];
      if (allImages.length === 0 && hasVariants) {
        data.variants!.forEach((v) => {
          normalizeVariantImages(v).forEach((vUrl) => {
            if (!allImages.some((img) => img.imageUrl === vUrl)) {
              allImages.push({
                imageUrl: vUrl,
                altText: `${data.name} - ${v.color || 'Variant'}`,
                isPrimary: false,
                sortOrder: allImages.length,
              });
            }
          });
        });
      }

      if (allImages.length > 0) {
        const primaryIdx = allImages.findIndex((img) => Boolean(img.isPrimary));
        if (primaryIdx > 0) {
          const [primaryImg] = allImages.splice(primaryIdx, 1);
          allImages.unshift(primaryImg);
        } else if (primaryIdx === -1) {
          allImages[0].isPrimary = true;
        }

        await tx.productImage.createMany({
          data: allImages.map((img, index) => ({
            productId: product.id,
            imageUrl: img.imageUrl,
            altText: img.altText || data.name,
            isPrimary: index === 0,
            sortOrder: index,
          })),
        });
      }

      // 3. Create Product Variants with Auto-Generated Variant SKUs, Dedicated Multi-Image List & Attributes
      if (hasVariants) {
        await tx.productVariant.createMany({
          data: data.variants!.map((v, index) => {
            const variantSku =
              v.sku && v.sku.trim().length > 0
                ? v.sku.trim()
                : generateVariantSku(parentSku, v.color, v.size, index);

            const primaryProductImg =
              allImages.find((img) => img.isPrimary)?.imageUrl || allImages[0]?.imageUrl || null;
            const variantImages = normalizeVariantImages(v);
            const variantImgUrl = variantImages[0] || primaryProductImg;

            const rawVariantAttrs =
              typeof v.attributes === 'object' && v.attributes !== null ? { ...v.attributes } : {};
            delete rawVariantAttrs.imageUrl;
            delete rawVariantAttrs.images;

            const attributesPayload = {
              ...(data.attributes || {}),
              ...rawVariantAttrs,
              ...(variantImgUrl ? { imageUrl: variantImgUrl } : {}),
              ...(variantImages.length > 0 ? { images: variantImages } : {}),
              ...(v.weight ? { weight: v.weight } : {}),
            };

            return {
              productId: product.id,
              name: `${data.name} - ${v.color || ''} ${v.size || ''}`.trim(),
              sku: variantSku,
              barcode: v.barcode || data.barcode || null,
              price: v.price,
              compareAtPrice: v.compareAtPrice || null,
              stock: Number(v.stock || 0),
              availableStock: Number(v.stock || 0),
              size: v.size || null,
              color: v.color || null,
              imageUrl: variantImgUrl || null,
              weight: v.weight ? Number(v.weight) : null,
              attributes: Object.keys(attributesPayload).length > 0 ? attributesPayload : undefined,
              status: 'active',
            };
          }),
        });
      }

      // 4. Create Audit Log
      const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
      await tx.auditLog.create({
        data: {
          adminId: userId,
          action:
            isPlatformAdminOrOwner && shop.ownerId !== userId
              ? 'ADMIN_PRODUCT_CREATED_FOR_SHOP'
              : 'PRODUCT_CREATED',
          entity: 'Product',
          entityId: product.id,
          metadata: {
            name: product.name,
            sku: product.sku,
            shopId: shop.id,
            shopName: shop.name,
            price: data.price,
            stock: data.stock,
            status: product.status,
            listedByAdmin: isPlatformAdminOrOwner && shop.ownerId !== userId,
          },
          ipAddress: clientIp,
        },
      });

      return product;
    });

    // Purge public marketplace cache cleanly for affected paths (without wiping all category pages)
    if (result.status === 'active') {
      try {
        const { revalidatePath, revalidateTag } = await import('next/cache');
        revalidateTag('marketplace-catalog');
        revalidateTag('marketplace-home');
        revalidatePath('/');
        revalidatePath('/shop');
        if (shop.slug) revalidatePath(`/shop/${shop.slug}`);
        if (result.slug) revalidatePath(`/product/${result.slug}`);
        if (validCategoryId) {
          const cat = await prisma.category
            .findUnique({ where: { id: validCategoryId }, select: { slug: true } })
            .catch(() => null);
          if (cat?.slug) revalidatePath(`/category/${cat.slug}`);
        }
      } catch {
        // Non-fatal cache revalidation fallback
      }
    }

    // Dispatch Admin Notification & Email if product is pending approval
    if (result.status === 'pending_approval') {
      try {
        const category = await prisma.category.findUnique({
          where: { id: validCategoryId },
          select: { name: true },
        });

        await NotificationService.notifyAdminNewProductSubmission({
          productId: result.id,
          productName: result.name,
          sku: result.sku,
          price: Number(result.price),
          stock: Number(result.stock),
          categoryName: category?.name,
          shopName: shop.name,
          sellerName: shop.owner?.name || shop.name,
          sellerEmail: shop.owner?.email || shop.email || '',
          sellerMobile: shop.owner?.mobile || shop.phone || '',
          imageUrl: data.images?.[0]?.imageUrl,
        });
      } catch (notifErr) {
        console.warn('⚠️ Non-critical Admin Product Submission Email Alert Error:', notifErr);
      }
    }

    if (result.status === 'active') {
      PushNotificationService.autoEnqueueProductAdded({
        ...result,
        images: data.images,
        shop,
      } as any).catch(() => {});
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Product created successfully!',
        data: result,
      },
      { status: 201 },
    );
  } catch (error: any) {
    return handleApiError(error, 'POST Create Seller Product Error');
  }
}
