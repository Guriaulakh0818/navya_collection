import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { GET as getAdminSellers } from '../../src/app/api/v1/admin/sellers/route';
import { GET as getAdminShops } from '../../src/app/api/v1/admin/shops/route';
import { resolveShopTaxSummary } from '../../src/shared/utils/gst-eligibility';

const {
  mockGetAdminUser,
  mockEnsureCompliance,
  mockShopCount,
  mockShopFindMany,
  mockAuditLogFindMany,
} = vi.hoisted(() => ({
  mockGetAdminUser: vi.fn(),
  mockEnsureCompliance: vi.fn().mockResolvedValue(undefined),
  mockShopCount: vi.fn().mockResolvedValue(3),
  mockShopFindMany: vi.fn(),
  mockAuditLogFindMany: vi.fn(),
}));

vi.mock('@/backend/lib/session', () => ({
  getAdminUser: mockGetAdminUser,
}));

vi.mock('@/backend/lib/seller-schema-guard', () => ({
  ensureSellerComplianceSchema: mockEnsureCompliance,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    shop: {
      count: mockShopCount,
      findMany: mockShopFindMany,
    },
    auditLog: {
      findMany: mockAuditLogFindMany,
    },
  },
}));

describe('Admin Tax & Enrolment ID Tracking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAdminUser.mockResolvedValue({ id: 'admin-1', role: 'OWNER' });
  });

  it('resolves GST, ENROLMENT, and MISSING tax summary across Shop and SellerProfile', () => {
    const gstShop = resolveShopTaxSummary({
      gstin: '09ABCDE1234F1Z5',
      panNumber: 'ABCDE1234F',
      documents: [{ documentType: 'GST_CERTIFICATE', fileUrl: 'https://cdn.example.com/gst.pdf' }],
    });
    expect(gstShop.taxStatus).toBe('GST');
    expect(gstShop.hasGst).toBe(true);
    expect(gstShop.deliveryScope).toBe('PAN_INDIA');
    expect(gstShop.gstDocumentUrl).toBe('https://cdn.example.com/gst.pdf');

    const enrolShop = resolveShopTaxSummary({
      gstin: null,
      sellerProfile: {
        enrollmentId: '091234567890123',
        enrollmentCertificateUrl: 'https://cdn.example.com/enrol.jpg',
        panNumber: 'FGHIJ5678K',
      },
    });
    expect(enrolShop.taxStatus).toBe('ENROLMENT');
    expect(enrolShop.hasGst).toBe(false);
    expect(enrolShop.hasEnrollmentId).toBe(true);
    expect(enrolShop.enrollmentId).toBe('091234567890123');
    expect(enrolShop.enrollmentCertificateUrl).toBe('https://cdn.example.com/enrol.jpg');
    expect(enrolShop.deliveryScope).toBe('INTRA_STATE');

    const missingShop = resolveShopTaxSummary({ gstin: '', enrollmentId: '' });
    expect(missingShop.taxStatus).toBe('MISSING');
    expect(missingShop.hasGst).toBe(false);
    expect(missingShop.hasEnrollmentId).toBe(false);
  });

  it('returns taxCounts, enrollmentId, lastTaxUpdate, and supports taxStatus filtering in /api/v1/admin/shops', async () => {
    const nowIso = new Date().toISOString();
    mockShopFindMany.mockResolvedValue([
      {
        id: 'shop-gst',
        name: 'WUGO',
        slug: 'wugo',
        city: 'Agra',
        state: 'Uttar Pradesh',
        gstin: '09ABCDE1234F1Z5',
        status: 'APPROVED',
        owner: { name: 'Wugo', email: 'w@example.com', mobile: '9999999999' },
        sellerProfile: {},
        documents: [],
        _count: { products: 5, orderItems: 2 },
      },
      {
        id: 'shop-enrol',
        name: 'Appliance covers hub',
        slug: 'appliance-covers-hub',
        city: 'Noida',
        state: 'Uttar Pradesh',
        enrollmentId: '091234567890123',
        enrollmentCertificateUrl: 'https://cdn.example.com/cert.pdf',
        status: 'APPROVED',
        owner: { name: 'Amit', email: 'a@example.com', mobile: '8888888888' },
        sellerProfile: {},
        documents: [],
        _count: { products: 3, orderItems: 0 },
      },
      {
        id: 'shop-missing',
        name: 'No Tax Boutique',
        slug: 'no-tax',
        city: 'Hisar',
        state: 'Haryana',
        status: 'APPROVED',
        owner: { name: 'Ravi', email: 'r@example.com', mobile: '7777777777' },
        sellerProfile: {},
        documents: [],
        _count: { products: 1, orderItems: 0 },
      },
    ]);

    mockAuditLogFindMany.mockResolvedValue([
      {
        entityId: 'shop-enrol',
        createdAt: nowIso,
        metadata: { newEnrollmentId: '091234567890123', newGstin: null },
      },
    ]);

    const resAll = await getAdminShops(new NextRequest('http://localhost/api/v1/admin/shops'));
    const jsonAll = await resAll.json();
    expect(resAll.status).toBe(200);
    expect(jsonAll.data.taxCounts).toEqual({
      ALL: 3,
      GST: 1,
      ENROLMENT: 1,
      MISSING: 1,
      RECENTLY_UPDATED: 1,
    });

    const resEnrol = await getAdminShops(
      new NextRequest('http://localhost/api/v1/admin/shops?taxStatus=ENROLMENT'),
    );
    const jsonEnrol = await resEnrol.json();
    expect(jsonEnrol.data.shops).toHaveLength(1);
    expect(jsonEnrol.data.shops[0].id).toBe('shop-enrol');
    expect(jsonEnrol.data.shops[0].enrollmentId).toBe('091234567890123');
    expect(jsonEnrol.data.shops[0].lastTaxUpdate?.newEnrollmentId).toBe('091234567890123');
  });

  it('filters sellers by taxStatus and includes taxCounts in /api/v1/admin/sellers', async () => {
    const nowIso = new Date().toISOString();
    mockShopFindMany.mockResolvedValue([
      {
        id: 's1',
        name: 'Shop 1',
        gstin: '06ABCDE1234F1Z2',
        status: 'APPROVED',
        owner: { name: 'Owner 1' },
        sellerProfile: {},
        documents: [],
      },
      {
        id: 's2',
        name: 'Shop 2',
        enrollmentId: '061234567890123',
        status: 'APPROVED',
        owner: { name: 'Owner 2' },
        sellerProfile: {},
        documents: [],
      },
    ]);
    mockAuditLogFindMany.mockResolvedValue([
      {
        entityId: 's2',
        createdAt: nowIso,
        metadata: { newEnrollmentId: '061234567890123' },
      },
    ]);

    const res = await getAdminSellers(
      new NextRequest('http://localhost/api/v1/admin/sellers?taxStatus=RECENTLY_UPDATED'),
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.taxCounts).toEqual({
      ALL: 2,
      GST: 1,
      ENROLMENT: 1,
      MISSING: 0,
      RECENTLY_UPDATED: 1,
    });
    expect(json.data).toHaveLength(1);
    expect(json.data[0].id).toBe('s2');
    expect(json.data[0].taxSummary.taxStatus).toBe('ENROLMENT');
  });
});
