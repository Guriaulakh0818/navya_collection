import { Metadata } from 'next';

import { AdminSellerProductEditor } from '@/frontend/features/admin/components/AdminSellerProductEditor';

export const metadata: Metadata = {
  title: 'List Product for Seller Shop | JiivaaKart Admin',
  description:
    'Create and publish a full product listing with variants, multi-images, and AI description directly under a verified seller shop.',
};

export default async function AdminNewSellerProductPage({
  searchParams,
}: {
  searchParams?: Promise<{ shopId?: string }>;
}) {
  const resolved = (await searchParams) || {};
  const shopId = typeof resolved.shopId === 'string' ? resolved.shopId.trim() : '';

  return <AdminSellerProductEditor initialShopId={shopId || undefined} />;
}
