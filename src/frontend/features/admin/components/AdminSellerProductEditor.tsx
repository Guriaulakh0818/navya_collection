'use client';

import { ArrowLeft, Eye } from 'lucide-react';
import Link from 'next/link';

import { SellerProductForm } from '@/frontend/features/seller/components/SellerProductForm';
import { SellerLanguageProvider } from '@/frontend/features/seller/context/SellerLanguageContext';
import { useAdminAuthStore } from '@/stores';

export function AdminSellerProductEditor({
  productId,
  initialShopId,
}: {
  productId?: string;
  initialShopId?: string;
}) {
  const user = useAdminAuthStore((s) => s.user);
  const isSupervisor = String(user?.role || '').toUpperCase() === 'SUPERVISOR';

  if (isSupervisor) {
    return (
      <div className="max-w-3xl mx-auto my-8 p-6 bg-sky-50 border border-sky-200 rounded-2xl space-y-4 text-sky-950">
        <div className="flex items-center gap-2.5 text-sm font-extrabold">
          <Eye className="w-5 h-5 text-sky-600 shrink-0" />
          <span>Supervisor Read-Only Access</span>
        </div>
        <p className="text-xs font-medium leading-relaxed">
          Supervisor accounts cannot create or edit shop products. Only Admin and Owner roles can
          list or update products on behalf of sellers.
        </p>
        <Link
          href="/admin/products"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy text-white text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Product Catalog
        </Link>
      </div>
    );
  }

  return (
    <SellerLanguageProvider>
      <SellerProductForm productId={productId} adminShopMode initialShopId={initialShopId} />
    </SellerLanguageProvider>
  );
}
