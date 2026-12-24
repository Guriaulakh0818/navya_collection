import { Prisma } from '@prisma/client';

import { ensureProductShowcaseSchema } from '@/backend/lib/product-showcase-schema-guard';
import { prisma } from '@/lib/prisma';
import {
  canSellerDeliverToState,
  getSellerDeliveryScope,
  isShopGstRegistered,
} from '@/shared/utils/gst-eligibility';
import { expandProductsForStorefront } from '@/shared/utils/product-showcase';

import { ProductRepository } from '../repositories/product.repository';
import {
  CreateProductInput,
  GetProductQueryParams,
  UpdateProductInput,
} from '../schemas/product.schema';

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface ServiceResponse<T = any> {
  success: boolean;
  message: string;
  statusCode: number;
  data?: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export class ProductService {
  /**
   * Creates a new product with unique SKU, Slug generation, and Category verification.
   */
  static async createProduct(input: CreateProductInput): Promise<ServiceResponse> {
    try {
      // 1. Verify Category Existence (with graceful fallback for offline/seed mode)
      try {
        const category = await prisma.category.findUnique({
          where: { id: input.categoryId },
        });

        if (!category && process.env.NODE_ENV === 'production') {
          return {
            success: false,
            message: `Category with ID '${input.categoryId}' does not exist.`,
            statusCode: 400,
          };
        }
      } catch {
        // Fallback for offline mode
      }

      // 2. Check SKU Uniqueness (if SKU is explicitly provided)
      if (input.sku) {
        const existingSku = await ProductRepository.findBySku(input.sku);
        if (existingSku) {
          return {
            success: false,
            message: `Product with SKU '${input.sku.toUpperCase()}' already exists.`,
            statusCode: 409,
          };
        }
      }

      // 3. Compute and Check Slug Uniqueness
      let computedSlug = input.slug ? slugify(input.slug) : slugify(input.name);
      const existingSlug = await ProductRepository.findBySlug(computedSlug);
      if (existingSlug) {
        computedSlug = `${computedSlug}-${Date.now().toString(36)}`;
      }

      // 4. Create Product via Repository
      const product = await ProductRepository.create(input, computedSlug);

      return {
        success: true,
        message: 'Product created successfully.',
        statusCode: 201,
        data: product,
      };
    } catch (error: any) {
      console.error('[PRODUCT_SERVICE_CREATE_ERROR]', error);
      return {
        success: false,
        message: error.message || 'Failed to create product.',
        statusCode: 500,
      };
    }
  }

  /**
   * Fetches paginated, sorted, and filtered products list.
   */
  static async getProducts(params: GetProductQueryParams): Promise<ServiceResponse> {
    try {
      const {
        page,
        limit,
        search,
        category,
        status,
        isFeatured,
        isNewArrival,
        minPrice,
        maxPrice,
        sortBy,
        sortOrder,
      } = params;

      await ensureProductShowcaseSchema().catch(() => {});

      const skip = (page - 1) * limit;
      const where: Prisma.ProductWhereInput = {};

      // Status filter
      if (status) {
        where.status = status;
      }

      // Featured & New Arrival filters
      if (isFeatured !== undefined) where.isFeatured = isFeatured;
      if (isNewArrival !== undefined) where.isNewArrival = isNewArrival;

      // Category filter (support categoryId, categorySlug, or parent category hierarchy)
      if (category) {
        where.OR = [
          { categoryId: category },
          { category: { slug: category } },
          { category: { parentId: category } },
          { category: { parent: { slug: category } } },
        ];
      }

      // Search filter (by Product Name or SKU)
      if (search) {
        const searchCondition: Prisma.ProductWhereInput = {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { sku: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
          ],
        };

        if (where.OR) {
          where.AND = [{ OR: where.OR }, searchCondition];
          delete where.OR;
        } else {
          where.OR = searchCondition.OR;
        }
      }

      // Price Range filter
      if (minPrice !== undefined || maxPrice !== undefined) {
        where.price = {
          ...(minPrice !== undefined ? { gte: new Prisma.Decimal(minPrice) } : {}),
          ...(maxPrice !== undefined ? { lte: new Prisma.Decimal(maxPrice) } : {}),
        };
      }

      // Shop filter (multi-tenant isolation)
      if (params.shopId) {
        where.shopId = params.shopId;
      }

      const targetCustomerState = (params.customerState || params.state || '').trim();
      if (targetCustomerState) {
        const stateCondition: Prisma.ProductWhereInput = {
          OR: [
            { shopId: null },
            {
              shop: {
                OR: [
                  { AND: [{ gstin: { not: null } }, { gstin: { not: '' } }] },
                  {
                    sellerProfile: {
                      is: { AND: [{ gstin: { not: null } }, { gstin: { not: '' } }] },
                    },
                  },
                ],
              },
            },
            {
              shop: {
                state: { equals: targetCustomerState, mode: 'insensitive' },
              },
            },
          ],
        };
        if (Array.isArray(where.AND)) {
          where.AND.push(stateCondition);
        } else if (where.AND) {
          where.AND = [where.AND, stateCondition];
        } else {
          where.AND = [stateCondition];
        }
      }

      const orderBy: Prisma.ProductOrderByWithRelationInput = {
        [sortBy]: sortOrder,
      };

      const [rawProducts, total] = await Promise.all([
        ProductRepository.findMany(where, skip, limit, orderBy),
        ProductRepository.count(where),
      ]);

      const filteredByState = targetCustomerState
        ? rawProducts.filter(
            (p: any) => !p.shop || canSellerDeliverToState(p.shop, targetCustomerState).allowed,
          )
        : rawProducts;

      const products = expandProductsForStorefront(
        filteredByState.map((p: any) =>
          p.shop
            ? {
                ...p,
                shop: {
                  ...p.shop,
                  gstin: undefined,
                  sellerProfile: undefined,
                  hasGst: isShopGstRegistered(p.shop),
                  deliveryScope: getSellerDeliveryScope(p.shop),
                },
              }
            : p,
        ),
      );

      const totalPages = Math.ceil(total / limit) || 1;

      return {
        success: true,
        message: 'Products retrieved successfully.',
        statusCode: 200,
        data: products,
        meta: {
          page,
          limit,
          total,
          totalPages,
        },
      };
    } catch (error: any) {
      console.error('[PRODUCT_SERVICE_GET_ALL_ERROR]', error);
      return {
        success: false,
        message: 'Failed to retrieve products.',
        statusCode: 500,
      };
    }
  }

  /**
   * Fetches product details by ID or Slug.
   */
  static async getProductByIdOrSlug(idOrSlug: string): Promise<ServiceResponse> {
    try {
      const product = await ProductRepository.findByIdOrSlug(idOrSlug);

      if (!product) {
        return {
          success: false,
          message: `Product '${idOrSlug}' not found.`,
          statusCode: 404,
        };
      }

      return {
        success: true,
        message: 'Product retrieved successfully.',
        statusCode: 200,
        data: product,
      };
    } catch (error: any) {
      console.error('[PRODUCT_SERVICE_GET_BY_ID_ERROR]', error);
      return {
        success: false,
        message: 'Failed to retrieve product details.',
        statusCode: 500,
      };
    }
  }

  /**
   * Updates an existing product.
   */
  static async updateProduct(id: string, input: UpdateProductInput): Promise<ServiceResponse> {
    try {
      const existingProduct = await ProductRepository.findByIdOrSlug(id, true);

      if (!existingProduct) {
        return {
          success: false,
          message: `Product with ID '${id}' not found.`,
          statusCode: 404,
        };
      }

      // Check Category if updated
      if (input.categoryId) {
        try {
          const category = await prisma.category.findUnique({
            where: { id: input.categoryId },
          });
          if (!category && process.env.NODE_ENV === 'production') {
            return {
              success: false,
              message: `Category with ID '${input.categoryId}' does not exist.`,
              statusCode: 400,
            };
          }
        } catch {
          // Ignore for offline fallback
        }
      }

      // Check SKU uniqueness if updated
      if (input.sku && input.sku.toUpperCase() !== existingProduct.sku) {
        const skuConflict = await ProductRepository.findBySku(input.sku, id);
        if (skuConflict) {
          return {
            success: false,
            message: `Product with SKU '${input.sku.toUpperCase()}' already exists.`,
            statusCode: 409,
          };
        }
      }

      // Preserve existing indexed product URL slug on title edits unless slug is explicitly changed
      let computedSlug: string | undefined = undefined;
      if (input.slug) {
        computedSlug = slugify(input.slug);
        if (computedSlug !== existingProduct.slug) {
          const slugConflict = await ProductRepository.findBySlug(computedSlug, id);
          if (slugConflict) {
            computedSlug = `${computedSlug}-${Date.now().toString(36)}`;
          }
        }
      }

      const updatedProduct = await ProductRepository.update(id, input, computedSlug);

      return {
        success: true,
        message: 'Product updated successfully.',
        statusCode: 200,
        data: updatedProduct,
      };
    } catch (error: any) {
      console.error('[PRODUCT_SERVICE_UPDATE_ERROR]', error);
      return {
        success: false,
        message: error.message || 'Failed to update product.',
        statusCode: 500,
      };
    }
  }

  /**
   * Soft deletes a product by setting deletedAt timestamp.
   */
  static async deleteProduct(id: string): Promise<ServiceResponse> {
    try {
      const existingProduct = await ProductRepository.findByIdOrSlug(id);

      if (!existingProduct) {
        return {
          success: false,
          message: `Product with ID '${id}' not found.`,
          statusCode: 404,
        };
      }

      await ProductRepository.softDelete(id);

      return {
        success: true,
        message: 'Product deleted successfully (soft delete).',
        statusCode: 200,
      };
    } catch (error: any) {
      console.error('[PRODUCT_SERVICE_DELETE_ERROR]', error);
      return {
        success: false,
        message: 'Failed to delete product.',
        statusCode: 500,
      };
    }
  }
}
