import { Metadata } from 'next';

import { AdminSellerProductEditor } from '@/frontend/features/admin/components/AdminSellerProductEditor';

export const metadata: Metadata = {
  title: 'Edit Shop Product | JiivaaKart Admin',
  description:
    'Edit a seller product listing, variants, photos, pricing, and compliance metadata within its locked shop.',
};

export default async function AdminEditSellerProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <AdminSellerProductEditor productId={id} />;
}
