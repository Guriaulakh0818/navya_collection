import { Prisma } from '@prisma/client';

import { resolveValidCategoryId } from '@/backend/lib/category-resolver';
import { generateParentSku, generateVariantSku } from '@/backend/lib/sku-generator';
import { Founding50Service } from '@/backend/services/founding-50.service';
import { prisma } from '@/lib/prisma';

import { CreateProductInput, UpdateProductInput } from '../schemas/product.schema';

export class ProductRepository {
  /**
   * Finds products matching filter criteria with pagination and sorting.
   */
  static async findMany(
    where: Prisma.ProductWhereInput,
    skip: number,
    take: number,
    orderBy: Prisma.ProductOrderByWithRelationInput,
  ) {
    try {
      await Founding50Service.ensureSchema();

      const shopApprovalCondition: Prisma.ProductWhereInput = {
        OR: [
          { shopId: null },
          {
            shop: {
              status: 'APPROVED',
              deletedAt: null,
            },
          },
        ],
      };

      const baseConditions: Prisma.ProductWhereInput[] = [
        { status: 'active', deletedAt: null },
        shopApprovalCondition,
      ];

      if (Object.keys(where).length > 0) {
        baseConditions.push(where);
      }

      return await prisma.product.findMany({
        where: {
          AND: baseConditions,
        },
        skip,
        take,
        orderBy,
        include: {
          category: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
          shop: {
            select: {
              id: true,
              name: true,
              slug: true,
              isFoundingSeller: true,
              foundingSlotNumber: true,
              city: true,
              state: true,
              gstin: true,
              sellerProfile: { select: { gstin: true } },
              logo: true,
              banner: true,
              verificationBadge: true,
            },
          },
          images: {
            take: 2,
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          },
          variants: {
            where: {
              deletedAt: null,
            },
          },
        },
      });
    } catch (err: any) {
      console.error('[ProductRepository.findMany error]:', err?.message || err);
      return [];
    }
  }

  /**
   * Counts total products matching filter criteria for pagination metadata.
   */
  static async count(where: Prisma.ProductWhereInput): Promise<number> {
    try {
      await Founding50Service.ensureSchema();

      const shopApprovalCondition: Prisma.ProductWhereInput = {
        OR: [
          { shopId: null },
          {
            shop: {
              status: 'APPROVED',
              deletedAt: null,
            },
          },
        ],
      };

      const baseConditions: Prisma.ProductWhereInput[] = [
        { status: 'active', deletedAt: null },
        shopApprovalCondition,
      ];

      if (Object.keys(where).length > 0) {
        baseConditions.push(where);
      }

      return await prisma.product.count({
        where: {
          AND: baseConditions,
        },
      });
    } catch (err: any) {
      console.error('[ProductRepository.count error]:', err?.message || err);
      return 0;
    }
  }

  /**
   * Finds a single product by ID or Slug.
   */
  static async findByIdOrSlug(idOrSlug: string, allowPending = false) {
    try {
      await Founding50Service.ensureSchema();

      return await prisma.product.findFirst({
        where: {
          OR: [{ id: idOrSlug }, { slug: idOrSlug }],
          ...(allowPending ? {} : { status: 'active' }),
          deletedAt: null,
          AND: [
            {
              OR: [
                { shopId: null },
                {
                  shop: {
                    status: 'APPROVED',
                    deletedAt: null,
                  },
                },
              ],
            },
          ],
        },
        include: {
          category: true,
          shop: {
            select: {
              id: true,
              name: true,
              slug: true,
              state: true,
              gstin: true,
              sellerProfile: { select: { gstin: true } },
              isClosed: true,
              closedReason: true,
              closedUntil: true,
              vacationMessage: true,
            },
          },
          images: {
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          },
          variants: {
            where: {
              deletedAt: null,
            },
          },
          reviews: {
            take: 5,
            orderBy: {
              createdAt: 'desc',
            },
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  avatar: true,
                },
              },
            },
          },
        },
      });
    } catch (err: any) {
      console.error('[ProductRepository.findByIdOrSlug error]:', err?.message || err);
      return null;
    }
  }

  /**
   * Finds product by SKU to verify uniqueness.
   */
  static async findBySku(sku: string, excludeId?: string) {
    const formattedSku = sku.toUpperCase();
    try {
      return await prisma.product.findFirst({
        where: {
          sku: formattedSku,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
      });
    } catch {
      return null;
    }
  }

  /**
   * Finds product by Slug to verify uniqueness.
   */
  static async findBySlug(slug: string, excludeId?: string) {
    const formattedSlug = slug.toLowerCase();
    try {
      return await prisma.product.findFirst({
        where: {
          slug: formattedSlug,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
      });
    } catch {
      return null;
    }
  }

  /**
   * Creates a new product with images and variants in Prisma PostgreSQL.
   */
  static async create(data: CreateProductInput, computedSlug: string) {
    const { images = [], variants = [], ...productData } = data;

    const validCatId = await resolveValidCategoryId(productData.categoryId);
    const parentSku =
      productData.sku && productData.sku.trim().length > 0
        ? productData.sku.trim().toUpperCase()
        : await generateParentSku();

    try {
      return await prisma.product.create({
        data: {
          name: productData.name,
          slug: computedSlug,
          sku: parentSku,
          description: productData.description,
          price: new Prisma.Decimal(productData.price),
          compareAtPrice: productData.compareAtPrice
            ? new Prisma.Decimal(productData.compareAtPrice)
            : null,
          costPrice: productData.costPrice ? new Prisma.Decimal(productData.costPrice) : null,
          stock: productData.stock,
          lowStockThreshold: productData.lowStockThreshold ?? 5,
          status: productData.status ?? 'active',
          isFeatured: productData.isFeatured ?? false,
          isNewArrival: productData.isNewArrival ?? true,
          category: { connect: { id: validCatId } },
          images: {
            create: (() => {
              const all = [...images];
              const pIdx = all.findIndex((img) => img.isPrimary);
              if (pIdx > 0) {
                const [prim] = all.splice(pIdx, 1);
                all.unshift(prim);
              }
              return all.map((img, index) => ({
                imageUrl: img.url,
                altText: img.alt || `Product Image ${index + 1}`,
                isPrimary: index === 0,
                sortOrder: index,
              }));
            })(),
          },
          variants: {
            create: variants.map((v, index) => ({
              name:
                (v.name || `${productData.name} - ${v.color || ''} ${v.size || ''}`).trim() ||
                'Variant',
              sku:
                v.sku && v.sku.trim().length > 0
                  ? v.sku.trim().toUpperCase()
                  : generateVariantSku(parentSku, v.color, v.size, index),
              price: new Prisma.Decimal(v.price),
              stock: v.stock,
              size: v.size || null,
              color: v.color || null,
            })),
          },
        },
        include: {
          category: true,
          shop: true,
          images: true,
          variants: true,
        },
      });
    } catch (err: any) {
      throw new Error(`Failed to create product: ${err.message}`);
    }
  }

  /**
   * Updates an existing product.
   */
  static async update(id: string, data: UpdateProductInput, computedSlug?: string) {
    const { images, variants, ...productData } = data;

    try {
      const updatePayload: Prisma.ProductUpdateInput = {};

      if (productData.name !== undefined) updatePayload.name = productData.name;
      if (computedSlug !== undefined) updatePayload.slug = computedSlug;
      if (productData.sku !== undefined && productData.sku)
        updatePayload.sku = productData.sku.toUpperCase();
      if (productData.description !== undefined)
        updatePayload.description = productData.description;
      if (productData.price !== undefined)
        updatePayload.price = new Prisma.Decimal(productData.price);
      if (productData.compareAtPrice !== undefined)
        updatePayload.compareAtPrice = productData.compareAtPrice
          ? new Prisma.Decimal(productData.compareAtPrice)
          : null;
      if (productData.costPrice !== undefined)
        updatePayload.costPrice = productData.costPrice
          ? new Prisma.Decimal(productData.costPrice)
          : null;
      if (productData.stock !== undefined) updatePayload.stock = productData.stock;
      if (productData.lowStockThreshold !== undefined)
        updatePayload.lowStockThreshold = productData.lowStockThreshold;
      if (productData.status !== undefined) updatePayload.status = productData.status;
      if (productData.isFeatured !== undefined) updatePayload.isFeatured = productData.isFeatured;
      if (productData.isNewArrival !== undefined)
        updatePayload.isNewArrival = productData.isNewArrival;
      if (productData.categoryId !== undefined) {
        const validCatId = await resolveValidCategoryId(productData.categoryId);
        updatePayload.category = { connect: { id: validCatId } };
      }

      if (images !== undefined) {
        updatePayload.images = {
          deleteMany: {},
          create: images.map((img, index) => ({
            imageUrl: img.url,
            altText: img.alt || `Product Image ${index + 1}`,
            isPrimary: img.isPrimary || index === 0,
            sortOrder: img.sortOrder ?? index,
          })),
        };
      }

      if (variants !== undefined) {
        const existingProd = await prisma.product.findUnique({
          where: { id },
          select: { sku: true, name: true },
        });
        const parentSku = existingProd?.sku || 'NVC-000000';

        updatePayload.variants = {
          deleteMany: {},
          create: variants.map((v, index) => ({
            name:
              (
                v.name ||
                `${productData.name || existingProd?.name || 'Product'} - ${v.color || ''} ${v.size || ''}`
              ).trim() || 'Variant',
            sku:
              v.sku && v.sku.trim().length > 0
                ? v.sku.trim().toUpperCase()
                : generateVariantSku(parentSku, v.color, v.size, index),
            price: new Prisma.Decimal(v.price),
            stock: v.stock,
            size: v.size || null,
            color: v.color || null,
          })),
        };
      }

      return await prisma.product.update({
        where: { id },
        data: updatePayload,
        include: {
          category: true,
          images: true,
          variants: true,
        },
      });
    } catch {
      throw new Error(`Product ${id} not found.`);
    }
  }

  /**
   * Performs soft deletion of a product by setting deletedAt timestamp.
   */
  static async softDelete(id: string) {
    try {
      return await prisma.product.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          status: 'archived',
        },
      });
    } catch {
      return null;
    }
  }

  /**
   * Restores a soft-deleted product.
   */
  static async restore(id: string) {
    try {
      return await prisma.product.update({
        where: { id },
        data: {
          deletedAt: null,
          status: 'active',
        },
      });
    } catch {
      return null;
    }
  }

  /**
   * Resolves a safe SEO 308 redirect path for removed/archived or duplicate-suffixed product slugs
   * so Google Search Console avoids 404 errors when catalog items are discontinued or deduplicated.
   */
  static async findFallbackRedirectTarget(idOrSlug: string): Promise<string | null> {
    try {
      await Founding50Service.ensureSchema();

      // 1. Check if the slug belongs to an archived/soft-deleted product with a live category or shop
      const archived = await prisma.product.findFirst({
        where: {
          OR: [{ id: idOrSlug }, { slug: idOrSlug }],
        },
        select: {
          category: {
            select: { slug: true, status: true, deletedAt: true },
          },
          shop: {
            select: { slug: true, status: true, deletedAt: true },
          },
        },
      });

      if (archived) {
        if (
          archived.category?.slug &&
          archived.category.status === 'active' &&
          !archived.category.deletedAt
        ) {
          return `/category/${archived.category.slug}`;
        }
        if (
          archived.shop?.slug &&
          archived.shop.status === 'APPROVED' &&
          !archived.shop.deletedAt
        ) {
          return `/shop/${archived.shop.slug}`;
        }
      }

      // 2. If slug ends with a duplicate numeric suffix (e.g. -1, -2), redirect to the active base slug if present
      const strippedSlug = idOrSlug.replace(/-\d+$/, '');
      if (strippedSlug && strippedSlug !== idOrSlug) {
        const activeBase = await prisma.product.findFirst({
          where: {
            slug: strippedSlug,
            status: 'active',
            deletedAt: null,
            OR: [{ shopId: null }, { shop: { status: 'APPROVED', deletedAt: null } }],
          },
          select: { slug: true },
        });
        if (activeBase?.slug) {
          return `/product/${activeBase.slug}`;
        }
      }

      return null;
    } catch {
      return null;
    }
  }
}
