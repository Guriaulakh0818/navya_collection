import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { POST } from '@/app/api/v1/admin/catalog/sync/route';
import { catalogSeed } from '@/config/production-catalog-seed';

const mockPrisma = vi.hoisted(() => ({
  user: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  shop: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
  },
  product: {
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
  },
  productImage: {
    findMany: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
  },
  productVariant: {
    findMany: vi.fn(),
  },
  category: {
    findMany: vi.fn(),
  },
  $executeRawUnsafe: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/backend/lib/session', () => ({
  getAdminUser: vi.fn().mockResolvedValue({ id: 'admin_1', role: 'OWNER' }),
}));

describe('Catalog Sync Protection (Prevent Resurrecting Deleted Products)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.user.findFirst.mockResolvedValue({ id: 'u_1', email: 'test@example.com' });
    mockPrisma.user.findMany.mockResolvedValue([{ id: 'u_1', email: 'test@example.com' }]);
    mockPrisma.shop.findFirst.mockResolvedValue({
      id: 'cmui9v6ob0004cuzeht6sh5em',
      slug: 'navya-collection',
      ownerId: 'u_1',
      description: 'Existing shop',
    });
    mockPrisma.shop.findMany.mockResolvedValue([
      { id: 'cmui9v6ob0004cuzeht6sh5em', slug: 'navya-collection', name: 'Navya Collection' },
    ]);
    mockPrisma.productImage.findMany.mockResolvedValue([]);
    mockPrisma.productVariant.findMany.mockResolvedValue([]);
    mockPrisma.category.findMany.mockResolvedValue([
      { id: 'cat_men_shirts', slug: 'men-shirts', name: 'Shirts' },
    ]);
    mockPrisma.product.count.mockResolvedValue(1);
    mockPrisma.shop.count.mockResolvedValue(1);
  });

  it('rejects unconfirmed POST requests to /api/v1/admin/catalog/sync', async () => {
    const req = new NextRequest('http://localhost/api/v1/admin/catalog/sync', {
      method: 'POST',
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.success).toBe(false);
    expect(json.message).toMatch(/explicit confirmation/i);
    expect(mockPrisma.product.create).not.toHaveBeenCalled();
    expect(mockPrisma.product.update).not.toHaveBeenCalled();
  });

  it('never un-deletes soft-deleted products or overwrites existing shops/products when confirmed', async () => {
    // Seed products already exist in DB — some active, some soft-deleted
    mockPrisma.product.findMany.mockResolvedValue(
      catalogSeed.products.map((p, idx) => ({
        id: p.id,
        slug: p.slug,
        sku: p.sku,
        deletedAt: idx % 2 === 0 ? new Date('2026-12-01T00:00:00.000Z') : null,
      })),
    );

    const req = new NextRequest(
      'http://localhost/api/v1/admin/catalog/sync?confirm=true&offset=0&limit=50',
      { method: 'POST' },
    );

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.stats.productsSynced).toBe(0);
    expect(mockPrisma.shop.update).not.toHaveBeenCalled();
    expect(mockPrisma.product.create).not.toHaveBeenCalled();
    expect(mockPrisma.product.update).not.toHaveBeenCalled();
    expect(mockPrisma.productImage.updateMany).not.toHaveBeenCalled();
  });
});
