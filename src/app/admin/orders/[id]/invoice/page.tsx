'use client';

import React, { use } from 'react';

import { PrintableGstInvoiceView } from '@/frontend/features/orders/components/printable-gst-invoice-view';

interface AdminInvoicePageProps {
  params: Promise<{ id: string }>;
}

export default function AdminOrderInvoicePage({ params }: AdminInvoicePageProps) {
  const { id } = use(params);
  return (
    <PrintableGstInvoiceView
      vendorOrderId={id}
      backHref="/admin/orders"
      backLabel="Back to Marketplace Orders"
      useAdminToken
    />
  );
}
