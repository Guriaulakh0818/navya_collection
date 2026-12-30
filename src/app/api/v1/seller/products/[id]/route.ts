import { jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

import { handleApiError } from '@/backend/lib/api-error-handler';
import { resolveValidCategoryId } from '@/backend/lib/category-resolver';
import { ADMIN_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from '@/backend/lib/session';
import { generateVariantSku } from '@/backend/lib/sku-generator';
import { NotificationService } from '@/backend/services/notification.service';
import { prisma } from '@/lib/prisma';
import { isShopGstRegistered } from '@/shared/utils/gst-eligibility';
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

// GET /api/v1/seller/products/[id]
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = await getAuthenticatedUser(request);
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, email: true, mobile: true },
    });

    const isPlatformAdminOrOwner = Boolean(
      user && ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(String(user.role).toUpperCase()),
    );

    const product = await prisma.product.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(isPlatformAdminOrOwner
          ? {}
          : {
              OR: [
                { shop: { ownerId: userId } },
                ...(user?.email ? [{ shop: { email: user.email } }] : []),
                ...(user?.mobile ? [{ shop: { phone: user.mobile } }] : []),
              ],
            }),
      },
      include: {
        images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
        variants: { orderBy: { createdAt: 'asc' } },
        category: true,
        shop: {
          select: {
            id: true,
            name: true,
            slug: true,
            city: true,
            state: true,
            status: true,
            gstin: true,
            enrollmentId: true,
            sellerProfile: { select: { gstin: true } },
          },
        },
      },
    });

    if (!product) {
      return NextResponse.json(
        { success: false, message: 'Product not found or unauthorized.' },
        { status: 404 },
      );
    }

    const firstVariant = product.variants?.[0];
    const variantAttrs = (firstVariant?.attributes as any) || {};
    const shopHasGst = isShopGstRegistered(product.shop);
    const resolvedDisplayTaxRate = shopHasGst
      ? product.taxRate !== null && product.taxRate !== undefined && Number(product.taxRate) > 0
        ? Number(product.taxRate)
        : resolveRecommendedProductGst({
            name: product.name,
            productType: variantAttrs.productType,
            categoryName: product.category?.name,
            categorySlug: product.category?.slug,
            price: Number(product.price),
          }).gstRate
      : 0;

    const mappedProduct = {
      ...product,
      shop: product.shop
        ? {
            ...product.shop,
            hasGst: shopHasGst,
          }
        : product.shop,
      price: Number(product.price),
      compareAtPrice: product.compareAtPrice ? Number(product.compareAtPrice) : 0,
      costPrice: product.costPrice ? Number(product.costPrice) : 0,
      taxRate: resolvedDisplayTaxRate,
      taxGstRate: resolvedDisplayTaxRate,
      stock: Number(product.stock),
      lowStockThreshold: Number(product.lowStockThreshold || 5),
      paymentMode: product.paymentMode || 'BOTH',
      productType: variantAttrs.productType || '',
      attributes: variantAttrs,
      pattern: variantAttrs.pattern || '',
      sleeve: variantAttrs.sleeve || '',
      neck: variantAttrs.neck || '',
      weight: firstVariant?.weight || 500,
      barcode: firstVariant?.barcode || '',
      variants: product.variants.map((v) => {
        const variantImages = normalizeVariantImages(v as any);
        return {
          ...v,
          price: Number(v.price),
          compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : 0,
          stock: Number(v.stock),
          imageUrl: variantImages[0] || v.imageUrl || (v.attributes as any)?.imageUrl || '',
          images: variantImages,
        };
      }),
    };

    return NextResponse.json({ success: true, data: mappedProduct });
  } catch (error: any) {
    return handleApiError(error, 'GET Seller Product by ID');
  }
}

// PUT /api/v1/seller/products/[id]
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = await getAuthenticatedUser(request);
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, email: true, mobile: true },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'User session invalid. Please log in again.' },
        { status: 401 },
      );
    }

    const isPlatformAdminOrOwner = Boolean(
      ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(String(user.role).toUpperCase()),
    );

    const existingProduct = await prisma.product.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(isPlatformAdminOrOwner
          ? {}
          : {
              OR: [
                { shop: { ownerId: userId } },
                ...(user?.email ? [{ shop: { email: user.email } }] : []),
                ...(user?.mobile ? [{ shop: { phone: user.mobile } }] : []),
              ],
            }),
      },
      include: {
        shop: {
          include: {
            owner: { select: { name: true, email: true, mobile: true } },
            sellerProfile: { select: { gstin: true } },
          },
        },
      },
    });

    if (!existingProduct) {
      return NextResponse.json(
        { success: false, message: 'Product not found or unauthorized.' },
        { status: 404 },
      );
    }

    const shop = existingProduct.shop;
    if (!shop) {
      return NextResponse.json(
        { success: false, message: 'Associated seller shop not found.' },
        { status: 404 },
      );
    }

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

    // Cross-shop isolation guard: never allow moving a product to a different shop via update
    if (data.shopId && data.shopId.trim() !== existingProduct.shopId) {
      return NextResponse.json(
        {
          success: false,
          message: `Cross-shop mismatch: this product belongs to "${shop.name}" and cannot be saved under a different shop.`,
        },
        { status: 400 },
      );
    }

    // Check SKU conflict with other products
    // Permanent parent SKU must NOT change on product update
    const parentSku = existingProduct.sku;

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

    const hasVariants = data.variants && data.variants.length > 0;
    const totalStock = hasVariants
      ? data.variants!.reduce((sum, v) => sum + Number(v.stock || 0), 0)
      : Number(data.stock || 0);

    const result = await prisma.$transaction(async (tx) => {
      // 1. Update Product (keep permanent parent SKU intact)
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

      const updatedProduct = await tx.product.update({
        where: { id },
        data: {
          name: data.name,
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
          // Return & Replacement Policy (Section 3)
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

      // 2. Refresh Product Images (keep main gallery clean; fallback to variant photos if gallery is empty)
      const allImages: any[] = data.images ? [...data.images] : [];
      if (allImages.length === 0 && hasVariants && data.variants) {
        data.variants.forEach((v) => {
          normalizeVariantImages(v).forEach((vUrl) => {
            if (!allImages.some((img: any) => img.imageUrl === vUrl)) {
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

      if (data.images && allImages.length > 0) {
        const primaryIdx = allImages.findIndex((img: any) => Boolean(img.isPrimary));
        if (primaryIdx > 0) {
          const [primaryImg] = allImages.splice(primaryIdx, 1);
          allImages.unshift(primaryImg);
        } else if (primaryIdx === -1) {
          allImages[0].isPrimary = true;
        }

        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({
          data: allImages.map((img: any, idx: number) => ({
            productId: id,
            imageUrl: img.imageUrl,
            altText: img.altText || data.name,
            isPrimary: idx === 0,
            sortOrder: idx,
          })),
        });
      }

      // 3. Refresh Variants with Auto-Generated Variant SKUs, Dedicated Multi-Image List & Dynamic Attributes
      if (data.variants) {
        await tx.productVariant.deleteMany({ where: { productId: id } });
        if (hasVariants) {
          await tx.productVariant.createMany({
            data: data.variants.map((v, index) => {
              const variantSku =
                v.sku && v.sku.trim().length > 0
                  ? v.sku.trim()
                  : generateVariantSku(parentSku, v.color, v.size, index);

              const primaryProductImg =
                allImages.find((img: any) => img.isPrimary)?.imageUrl ||
                allImages[0]?.imageUrl ||
                null;
              const variantImages = normalizeVariantImages(v);
              const variantImgUrl = variantImages[0] || primaryProductImg;

              const rawVariantAttrs =
                typeof v.attributes === 'object' && v.attributes !== null
                  ? { ...v.attributes }
                  : {};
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
                productId: id,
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
                attributes:
                  Object.keys(attributesPayload).length > 0 ? attributesPayload : undefined,
                status: 'active',
              };
            }),
          });
        }
      }

      // 4. Audit Log
      const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
      await tx.auditLog.create({
        data: {
          adminId: userId,
          action:
            isPlatformAdminOrOwner && shop.ownerId !== userId
              ? 'ADMIN_PRODUCT_UPDATED_FOR_SHOP'
              : 'PRODUCT_UPDATED',
          entity: 'Product',
          entityId: id,
          metadata: {
            name: data.name,
            sku: data.sku,
            shopId: shop.id,
            shopName: shop.name,
            price: data.price,
            stock: data.stock,
            status: updatedProduct.status,
          },
          ipAddress: clientIp,
        },
      });

      return updatedProduct;
    });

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

    // Dispatch Admin Notification & Email asynchronously (non-blocking)
    if (result.status === 'pending_approval') {
      prisma.category
        .findUnique({
          where: { id: validCategoryId },
          select: { name: true },
        })
        .then((category) => {
          return NotificationService.notifyAdminNewProductSubmission({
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
        })
        .catch((notifErr) => {
          console.warn('⚠️ Non-critical Admin Product Submission Alert Error:', notifErr);
        });
    }

    return NextResponse.json({
      success: true,
      message: 'Product updated successfully!',
      data: result,
    });
  } catch (error: any) {
    console.error('❌ PUT Seller Product Error:', error);
    if (error?.code === 'P2002') {
      const target = Array.isArray(error?.meta?.target) ? error.meta.target.join(', ') : 'field';
      return NextResponse.json(
        {
          success: false,
          message: `Duplicate conflict: A product or variant with this ${target} already exists.`,
        },
        { status: 400 },
      );
    }
    return handleApiError(error, 'PUT Seller Product Error', {
      userMessage: error?.message || 'Server error: please try again after sometime',
    });
  }
}

// DELETE /api/v1/seller/products/[id] (Soft delete)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const userId = await getAuthenticatedUser();
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, email: true, mobile: true },
    });

    const isPlatformAdminOrOwner = Boolean(
      user && ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(String(user.role).toUpperCase()),
    );

    const product = await prisma.product.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(isPlatformAdminOrOwner
          ? {}
          : {
              OR: [
                { shop: { ownerId: userId } },
                ...(user?.email ? [{ shop: { email: user.email } }] : []),
                ...(user?.mobile ? [{ shop: { phone: user.mobile } }] : []),
              ],
            }),
      },
    });

    if (!product) {
      return NextResponse.json(
        { success: false, message: 'Product not found or unauthorized.' },
        { status: 404 },
      );
    }

    await prisma.$transaction(async (tx) => {
      // Soft delete product
      await tx.product.update({
        where: { id },
        data: { deletedAt: new Date() },
      });

      // Audit Log
      const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
      await tx.auditLog.create({
        data: {
          adminId: userId,
          action: 'PRODUCT_DELETED',
          entity: 'Product',
          entityId: id,
          metadata: { name: product.name, sku: product.sku },
          ipAddress: clientIp,
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: `Product "${product.name}" deleted successfully.`,
    });
  } catch (error: any) {
    return handleApiError(error, 'DELETE Seller Product Error');
  }
}

// PATCH /api/v1/seller/products/[id] - Quick Stock Adjustment & Replenishment
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = await getAuthenticatedUser();
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, email: true, mobile: true },
    });

    const isPlatformAdminOrOwner = Boolean(
      user && ['OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(String(user.role).toUpperCase()),
    );

    const product = await prisma.product.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(isPlatformAdminOrOwner
          ? {}
          : {
              OR: [
                { shop: { ownerId: userId } },
                ...(user?.email ? [{ shop: { email: user.email } }] : []),
                ...(user?.mobile ? [{ shop: { phone: user.mobile } }] : []),
              ],
            }),
      },
      include: {
        variants: true,
      },
    });

    if (!product) {
      return NextResponse.json(
        { success: false, message: 'Product not found or unauthorized.' },
        { status: 404 },
      );
    }

    const body = await request.json();
    const { stockDelta, newStock, variantId, variantStockUpdates, status } = body;

    let updatedStock = Number(product.stock);
    let updatedStatus = product.status;
    const updatedVariants: any[] = [];

    await prisma.$transaction(async (tx) => {
      // 0. Update Status if provided (e.g. archive / active / draft)
      if (status && typeof status === 'string') {
        const normalizedStatus = status.toLowerCase();
        const validStatuses = ['active', 'archived', 'draft', 'pending_approval'];
        if (validStatuses.includes(normalizedStatus)) {
          await tx.product.update({
            where: { id },
            data: { status: normalizedStatus },
          });
          updatedStatus = normalizedStatus;
        }
      }

      // 1. If variant-level batch updates are provided
      if (Array.isArray(variantStockUpdates) && variantStockUpdates.length > 0) {
        for (const vUp of variantStockUpdates) {
          const variant = product.variants.find((v) => v.id === vUp.variantId);
          if (variant) {
            const vNewStock =
              vUp.newStock !== undefined
                ? Math.max(0, Number(vUp.newStock))
                : Math.max(0, Number(variant.stock) + Number(vUp.stockDelta || 0));
            const updated = await tx.productVariant.update({
              where: { id: variant.id },
              data: { stock: vNewStock },
            });
            updatedVariants.push(updated);
          }
        }
        const allDbVariants = await tx.productVariant.findMany({
          where: { productId: id },
          select: { stock: true },
        });
        updatedStock = allDbVariants.reduce((sum, v) => sum + Number(v.stock), 0);
        await tx.product.update({
          where: { id },
          data: { stock: updatedStock },
        });
      } else if (variantId) {
        // 2. Specific single variant update
        const variant = product.variants.find((v) => v.id === variantId);
        if (variant) {
          const vNewStock =
            newStock !== undefined
              ? Math.max(0, Number(newStock))
              : Math.max(0, Number(variant.stock) + Number(stockDelta || 0));
          const updated = await tx.productVariant.update({
            where: { id: variant.id },
            data: { stock: vNewStock },
          });
          updatedVariants.push(updated);

          const allDbVariants = await tx.productVariant.findMany({
            where: { productId: id },
            select: { stock: true },
          });
          updatedStock = allDbVariants.reduce((sum, v) => sum + Number(v.stock), 0);
          await tx.product.update({
            where: { id },
            data: { stock: updatedStock },
          });
        }
      } else {
        // 3. Product-level stock update
        const delta = Number(stockDelta || 0);
        updatedStock =
          newStock !== undefined
            ? Math.max(0, Number(newStock))
            : Math.max(0, Number(product.stock) + delta);

        if (product.variants.length > 0) {
          // If variants exist, apply delta to the first variant so variant sum stays synchronized
          const firstVariant = product.variants[0];
          const newVarStock = Math.max(0, Number(firstVariant.stock) + delta);
          await tx.productVariant.update({
            where: { id: firstVariant.id },
            data: { stock: newVarStock },
          });
          const allDbVariants = await tx.productVariant.findMany({
            where: { productId: id },
            select: { stock: true },
          });
          updatedStock = allDbVariants.reduce((sum, v) => sum + Number(v.stock), 0);
        }

        await tx.product.update({
          where: { id },
          data: { stock: updatedStock },
        });
      }

      // Record Audit Log
      const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
      await tx.auditLog.create({
        data: {
          adminId: userId,
          action: 'PRODUCT_STOCK_UPDATED',
          entity: 'Product',
          entityId: id,
          metadata: {
            name: product.name,
            sku: product.sku,
            previousStock: product.stock,
            newStock: updatedStock,
            delta: stockDelta,
          },
          ipAddress: clientIp,
        },
      });
    });

    const actionMessage = status
      ? `Product "${product.name}" status updated to ${updatedStatus}.`
      : `Stock updated successfully for "${product.name}". Current stock: ${updatedStock}`;

    return NextResponse.json({
      success: true,
      message: actionMessage,
      data: {
        id: product.id,
        stock: updatedStock,
        status: updatedStatus,
        variants: updatedVariants,
      },
    });
  } catch (error: any) {
    return handleApiError(error, 'PATCH Seller Product Stock Error');
  }
}
