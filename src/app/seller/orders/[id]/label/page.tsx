'use client';

import { Printer, Truck } from 'lucide-react';
import { use, useEffect, useState } from 'react';

import { encodeCode128Bars } from '@/shared/utils/barcode-code128';

function Code128Barcode({ value, height = 44 }: { value: string; height?: number }) {
  const encoded = encodeCode128Bars(value);
  return (
    <svg
      viewBox={`0 0 ${encoded.totalWidth} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Barcode ${encoded.sanitizedValue}`}
      className="w-full bg-white"
      style={{ height: `${height}px`, shapeRendering: 'crispEdges' }}
    >
      <rect x="0" y="0" width={encoded.totalWidth} height={height} fill="#ffffff" />
      <g fill="#000000">
        {encoded.bars.map((bar, idx) => (
          <rect key={idx} x={bar.x} y={0} width={bar.width} height={height} />
        ))}
      </g>
    </svg>
  );
}

interface LabelPageProps {
  params: Promise<{ id: string }>;
}

export default function PrintableShippingLabelPage({ params }: LabelPageProps) {
  const { id } = use(params);
  const [order, setOrder] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchOrder() {
      try {
        const res = await fetch(`/api/v1/seller/orders/${id}`);
        const data = await res.json();
        if (data.success) {
          setOrder(data.data);
        }
      } catch (err) {
        console.error('Failed to load shipping label order:', err);
      } finally {
        setIsLoading(false);
      }
    }
    fetchOrder();
  }, [id]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white text-slate-900 p-8 flex items-center justify-center">
        <p className="text-sm font-semibold">Generating 4x6 Shipping Label...</p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-white text-slate-900 p-8 text-center">
        <p className="text-sm text-red-600 font-bold">
          Order not found for Shipping Label generation.
        </p>
      </div>
    );
  }

  const shop = order.shop || {};
  const masterOrder = order.masterOrder || {};
  const address = masterOrder.address || {};
  const user = masterOrder.user || {};
  const resolvedAwb = String(order.awbCode || order.shipments?.[0]?.awbCode || '').trim();
  const courierName =
    order.courierName || order.shipments?.[0]?.courierName || 'BharatShip Partner Courier';
  const subOrderNumber = order.vendorOrderNumber || order.id;

  return (
    <div className="min-h-screen bg-white text-slate-900 p-6 flex flex-col items-center justify-center font-sans space-y-6">
      {/* Print Action Header */}
      <div className="flex items-center justify-between w-full max-w-md border-b pb-4 print:hidden">
        <div className="flex items-center gap-2">
          <Truck className="w-5 h-5 text-orange" />
          <h1 className="text-sm font-bold text-slate-900">4x6 Shipping Label Preview</h1>
        </div>

        <button
          onClick={() => window.print()}
          className="px-4 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-xl font-bold text-xs flex items-center gap-2 transition-all shadow-md"
        >
          <Printer className="w-4 h-4" /> Print Label
        </button>
      </div>

      {/* 4x6 SHIPPING LABEL CONTAINER */}
      <div className="w-[380px] border-2 border-slate-900 rounded-xl p-5 space-y-4 shadow-xl bg-white font-mono text-xs">
        {/* Top Shipping Courier Badge */}
        <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 gap-2">
          <div>
            <span className="font-extrabold text-sm uppercase block tracking-wider">
              JiivaaKart Logistics
            </span>
            <span className="text-[10px] text-slate-600 font-sans block">{courierName}</span>
          </div>
          <span className="px-3 py-1 bg-slate-900 text-white font-extrabold text-xs rounded shrink-0">
            {masterOrder.paymentMethod || 'PREPAID'}
          </span>
        </div>

        {/* Real Scannable Barcodes: AWB + Sub-Order ID */}
        <div className="text-center py-2 border-b-2 border-slate-900 space-y-2">
          {resolvedAwb ? (
            <div className="space-y-1 px-2">
              <Code128Barcode value={resolvedAwb} height={46} />
              <p className="font-extrabold text-sm tracking-wider">AWB: {resolvedAwb}</p>
            </div>
          ) : (
            <div className="px-2 py-2 border border-dashed border-amber-600 bg-amber-50 text-amber-900 rounded text-[11px] font-sans font-bold">
              AWB Pending — Courier allocation awaited on BharatShip
            </div>
          )}
          <div className="pt-2 border-t border-dashed border-slate-300 px-5 space-y-1">
            <Code128Barcode value={subOrderNumber} height={28} />
            <p className="text-[10px] text-slate-700 font-bold tracking-wide">
              SUB-ORDER: {subOrderNumber}
            </p>
          </div>
        </div>

        {/* Deliver To Address */}
        <div className="border-b-2 border-slate-900 pb-3 space-y-1 font-sans">
          <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">
            DELIVER TO:
          </span>
          <p className="font-extrabold text-slate-900 text-sm">{address.name || user.name}</p>
          <p className="text-xs text-slate-800">{address.street || address.addressLine1}</p>
          <p className="text-xs font-bold text-slate-900">
            {address.city}, {address.state} - {address.pincode}
          </p>
          <p className="text-xs text-slate-800">
            Phone: <strong>{address.phone || user.mobile}</strong>
          </p>
        </div>

        {/* Return Address / Seller Info */}
        <div className="space-y-1 font-sans text-[11px]">
          <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">
            RETURN / SHIPPER:
          </span>
          <p className="font-bold text-slate-900">{shop.name || 'Boutique Merchant'}</p>
          <p className="text-slate-600 text-[10px]">
            {shop.city || 'Hisar'}, {shop.state || 'Haryana'}, India
          </p>
        </div>
      </div>
    </div>
  );
}
