'use client';

import React, { use } from 'react';

import { PrintableGstInvoiceView } from '@/frontend/features/orders/components/printable-gst-invoice-view';

interface SellerInvoicePageProps {
  params: Promise<{ id: string }>;
}

export default function PrintableInvoicePage({ params }: SellerInvoicePageProps) {
  const { id } = use(params);
  return (
    <PrintableGstInvoiceView
      vendorOrderId={id}
      backHref="/seller/orders"
      backLabel="Back to Vendor Orders"
    />
  );
}
