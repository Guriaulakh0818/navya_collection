'use client';

import {
  Bell,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Filter,
  Package,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Tag,
  Truck,
  UploadCloud,
  Video,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { uploadProofMediaFile } from '@/frontend/lib/media-upload';
import { formatPrice } from '@/utils/format-price';

interface PackingProof {
  id: string;
  orderId: string;
  proofType: 'PRODUCT_CONDITION' | 'PACKED_PARCEL';
  mediaUrl: string;
  mediaType: 'IMAGE' | 'VIDEO';
  createdAt: string;
}

export default function SellerOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [trackingOrder, setTrackingOrder] = useState<any | null>(null);
  const [liveTrackData, setLiveTrackData] = useState<any | null>(null);
  const [isLoadingLiveTrack, setIsLoadingLiveTrack] = useState(false);
  const [packDetailOrder, setPackDetailOrder] = useState<any | null>(null);
  const [shippingDateOrder, setShippingDateOrder] = useState<any | null>(null);
  const [shippingDateInput, setShippingDateInput] = useState('');
  const [pickupSlotInput, setPickupSlotInput] = useState('10:00 AM - 02:00 PM');
  const [isSavingShippingDate, setIsSavingShippingDate] = useState(false);

  // Packing Proof Modal State (Section 9, 16)
  const [proofOrder, setProofOrder] = useState<any | null>(null);
  const [proofsList, setProofsList] = useState<PackingProof[]>([]);
  const [isLoadingProofs, setIsLoadingProofs] = useState(false);
  const [selectedProofType, setSelectedProofType] = useState<'PRODUCT_CONDITION' | 'PACKED_PARCEL'>(
    'PRODUCT_CONDITION',
  );
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [proofNotes, setProofNotes] = useState('');
  const [proofUploadError, setProofUploadError] = useState<string | null>(null);
  const [proofUploadSuccess, setProofUploadSuccess] = useState<string | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const playNewOrderSound = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.frequency.setValueAtTime(587.33, now);
      gain1.gain.setValueAtTime(0.12, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.3);
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.frequency.setValueAtTime(880, now + 0.12);
      gain2.gain.setValueAtTime(0.12, now + 0.12);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.12);
      osc2.stop(now + 0.5);
    } catch {}
  }, []);

  const fetchOrders = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const url = new URL('/api/v1/seller/orders', window.location.origin);
      if (activeTab !== 'ALL') url.searchParams.set('status', activeTab);
      if (searchQuery) url.searchParams.set('q', searchQuery);
      url.searchParams.set('_t', Date.now().toString());

      const res = await fetch(url.toString(), {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setOrders(data.data);
      } else {
        setOrders([]);
        if (!data.success && data.message) {
          setErrorMessage(data.message);
        }
      }
    } catch (err: any) {
      console.error('Failed to fetch vendor orders:', err);
      setErrorMessage(err.message || 'Failed to connect to server.');
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, searchQuery]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchOrders();
  };

  const handleUpdateStatus = async (vendorOrderId: string, newStatus: string) => {
    setUpdatingOrderId(vendorOrderId);
    setOrders((prev) =>
      prev.map((o) => (o.id === vendorOrderId ? { ...o, status: newStatus } : o)),
    );

    try {
      const res = await fetch('/api/v1/seller/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorOrderId,
          status: newStatus,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.message || 'Failed to update order status.');
      }
      fetchOrders();
    } catch (err) {
      console.error('Status update failed:', err);
      fetchOrders();
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const openLiveTrackingModal = async (order: any, refresh = true) => {
    setTrackingOrder(order);
    setIsLoadingLiveTrack(true);
    const primaryShipment = order?.shipments?.[0];
    const targetId = primaryShipment?.id || order?.awbCode || order?.id;
    if (!targetId) {
      setLiveTrackData(null);
      setIsLoadingLiveTrack(false);
      return;
    }

    try {
      const res = await fetch(
        `/api/v1/shipping/track/${encodeURIComponent(targetId)}${refresh ? '?refresh=true' : ''}`,
        { cache: 'no-store' },
      );
      const json = await res.json().catch(() => null);
      if (json?.success && json?.data) {
        setLiveTrackData(json.data);
        if (refresh) fetchOrders();
      } else {
        setLiveTrackData(null);
      }
    } catch {
      setLiveTrackData(null);
    } finally {
      setIsLoadingLiveTrack(false);
    }
  };

  const openShippingDateModal = (order: any) => {
    const existing = order?.sellerShippingDate
      ? new Date(order.sellerShippingDate).toISOString().split('T')[0]
      : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    setShippingDateOrder(order);
    setShippingDateInput(existing);
    setPickupSlotInput(order?.sellerPickupSlot || '10:00 AM - 02:00 PM');
  };

  const handleSaveShippingDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shippingDateOrder || !shippingDateInput) return;

    setIsSavingShippingDate(true);
    try {
      const res = await fetch('/api/v1/seller/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorOrderId: shippingDateOrder.id,
          action: 'SET_SHIPPING_DATE',
          shippingDate: shippingDateInput,
          pickupSlot: pickupSlotInput,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        alert(json.message || 'Failed to save shipping date.');
        return;
      }
      setShippingDateOrder(null);
      await fetchOrders();
    } catch (err: any) {
      alert(err?.message || 'Network error while saving shipping date.');
    } finally {
      setIsSavingShippingDate(false);
    }
  };

  const openPackingProofModal = async (order: any) => {
    setProofOrder(order);
    setIsLoadingProofs(true);
    setProofNotes('');
    setProofUploadError(null);
    setProofUploadSuccess(null);
    try {
      const res = await fetch(`/api/v1/seller/orders/${order.id}/packing-proof`);
      const json = await res.json();
      if (json.success && json.data) {
        setProofsList(json.data);
      } else {
        setProofsList([]);
      }
    } catch (err) {
      console.error('Failed to load packing proofs', err);
      setProofsList([]);
    } finally {
      setIsLoadingProofs(false);
    }
  };

  const handleUploadProofFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file || !proofOrder) return;

    setIsUploadingProof(true);
    setProofUploadError(null);
    setProofUploadSuccess(null);
    try {
      // 1. Upload Photo (<=10MB) or Video (<=50MB) to Cloudinary
      const uploaded = await uploadProofMediaFile(file, 'packing_proofs');

      // 2. Persist in SellerPackingProof DB
      const saveRes = await fetch(`/api/v1/seller/orders/${proofOrder.id}/packing-proof`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proofType: selectedProofType,
          mediaUrl: uploaded.url,
          publicId: uploaded.publicId,
          mediaType: uploaded.mediaType,
          notes: proofNotes.trim() || undefined,
        }),
      });

      const saveJson = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok || !saveJson.success) {
        throw new Error(saveJson.message || 'Failed to record packing proof in database.');
      }

      // Add to current proofs list
      setProofsList((prev) => [saveJson.data, ...prev]);
      setProofNotes('');
      setProofUploadSuccess(
        `${selectedProofType === 'PRODUCT_CONDITION' ? 'Product Condition' : 'Packed Parcel'} proof uploaded successfully!`,
      );
    } catch (err: any) {
      console.error('Packing proof upload error', err);
      setProofUploadError(err?.message || 'Failed to upload packing proof.');
    } finally {
      setIsUploadingProof(false);
      inputEl.value = '';
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-navy tracking-tight flex items-center gap-2.5 sm:gap-3">
            <Package className="w-5 h-5 sm:w-6 sm:h-6 text-orange shrink-0" />
            <span>Vendor Orders & Dispatch Center</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1 font-medium leading-relaxed">
            Fulfill orders, record required packing proofs (photos/videos) before dispatch, track
            7-day settlement eligibility, and monitor shipping deductions.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full md:w-auto">
          {/* Sound Alert Toggle */}
          <button
            type="button"
            onClick={() => {
              playNewOrderSound();
              setSoundEnabled(!soundEnabled);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${soundEnabled ? 'bg-orange/10 text-orange border border-orange/20' : 'bg-slate-100 text-slate-400'}`}
            title={soundEnabled ? 'Order Alerts: ON' : 'Order Alerts: OFF'}
          >
            <Bell className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{soundEnabled ? 'Alerts ON' : 'Alerts OFF'}</span>
          </button>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => fetchOrders()}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-navy font-bold rounded-xl text-xs transition-colors cursor-pointer shrink-0"
            title="Refresh Orders"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {/* Search Input */}
          <form onSubmit={handleSearchSubmit} className="relative w-full md:w-80">
            <input
              type="text"
              placeholder="Search Order # or Buyer..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-4 py-2 text-xs text-navy focus:bg-white focus:border-orange focus:outline-none transition-all"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          </form>
        </div>
      </div>

      {/* Error Alert Banner if any */}
      {errorMessage && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between text-xs text-amber-800">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => fetchOrders()}
            className="text-xs font-bold underline cursor-pointer ml-3"
          >
            Retry
          </button>
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { label: 'All Orders', value: 'ALL' },
          { label: 'Pending', value: 'PENDING' },
          { label: 'Confirmed', value: 'CONFIRMED' },
          { label: 'Processing', value: 'PROCESSING' },
          { label: 'Shipped', value: 'SHIPPED' },
          { label: 'Delivered', value: 'DELIVERED' },
          { label: 'Cancelled', value: 'CANCELLED' },
        ].map((tab) => (
          <button
            key={tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === tab.value
                ? 'bg-navy text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Orders Table Container */}
      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="py-20 text-center">
            <div className="w-8 h-8 border-3 border-orange border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-xs font-semibold text-slate-500">Loading orders & settlements...</p>
          </div>
        ) : orders.length === 0 ? (
          <div className="py-20 text-center">
            <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-base font-extrabold text-navy">No Orders Found</p>
            <p className="text-xs text-slate-400 mt-1">There are no orders matching this filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <th className="px-4 py-3.5 border-r border-slate-200">Order #</th>
                  <th className="px-4 py-3.5 border-r border-slate-200">Date</th>
                  <th className="px-4 py-3.5 border-r border-slate-200">Customer</th>
                  <th className="px-4 py-3.5 border-r border-slate-200">Products to Dispatch</th>
                  <th className="px-4 py-3.5 border-r border-slate-200">
                    Commercial &amp; 10% Comm.
                  </th>
                  <th className="px-4 py-3.5 border-r border-slate-200">
                    Settlement (Delivery+7d)
                  </th>
                  <th className="px-4 py-3.5 border-r border-slate-200 text-center">Status</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {orders.map((order) => {
                  const masterOrder = order.masterOrder || {};
                  const user = masterOrder.user || {};
                  const items = order.items || [];
                  const settlement = order.settlement;

                  return (
                    <tr key={order.id} className="hover:bg-slate-50/60 transition-colors">
                      {/* Order Number */}
                      <td className="px-4 py-4 border-r border-slate-200 whitespace-nowrap">
                        <span className="font-extrabold text-navy block">
                          {order.vendorOrderNumber || order.id.slice(0, 8)}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          Master: #{masterOrder.orderNumber}
                        </span>
                        {/* Live Dispatch Countdown Badge */}
                        {['PENDING', 'CONFIRMED', 'PROCESSING'].includes(order.status) && (
                          <div className="mt-1">
                            {(() => {
                              const orderTime = new Date(order.createdAt).getTime();
                              const slaDeadline = orderTime + 24 * 60 * 60 * 1000;
                              const hoursLeft = Math.max(
                                0,
                                (slaDeadline - Date.now()) / (1000 * 60 * 60),
                              );
                              if (hoursLeft <= 0) {
                                return (
                                  <span
                                    title="Order dispatch deadline (24 hours) passed"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-rose-100 text-rose-800 border border-rose-300"
                                  >
                                    ⚠️ Dispatch Delayed
                                  </span>
                                );
                              } else if (hoursLeft < 6) {
                                return (
                                  <span
                                    title="Dispatch required within 6 hours"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300 animate-pulse"
                                  >
                                    ⚡ Dispatch in {Math.round(hoursLeft)}h
                                  </span>
                                );
                              } else {
                                return (
                                  <span
                                    title="Time left to dispatch"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  >
                                    ✓ Dispatch in {Math.round(hoursLeft)}h
                                  </span>
                                );
                              }
                            })()}
                          </div>
                        )}
                      </td>

                      {/* Date */}
                      <td className="px-4 py-4 border-r border-slate-200 text-slate-600 whitespace-nowrap font-medium">
                        <div>{new Date(order.createdAt).toLocaleDateString('en-IN')}</div>
                        {order.sellerShippingDate ? (
                          <div className="mt-1.5 space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <Calendar className="w-3 h-3" />
                              Pickup:{' '}
                              {new Date(order.sellerShippingDate).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                              })}
                            </span>
                            {order.sellerPickupSlot && (
                              <span className="block text-[9px] text-slate-500 font-semibold">
                                {order.sellerPickupSlot}
                              </span>
                            )}
                            {['PENDING', 'CONFIRMED', 'PROCESSING'].includes(order.status) && (
                              <button
                                type="button"
                                onClick={() => openShippingDateModal(order)}
                                className="text-[10px] font-bold text-navy underline hover:text-orange cursor-pointer block"
                              >
                                Change Date
                              </button>
                            )}
                          </div>
                        ) : ['PENDING', 'CONFIRMED', 'PROCESSING'].includes(order.status) ? (
                          <button
                            type="button"
                            onClick={() => openShippingDateModal(order)}
                            className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange/10 hover:bg-orange text-orange hover:text-white border border-orange/30 text-[10px] font-extrabold transition-colors cursor-pointer"
                          >
                            <Calendar className="w-3 h-3" />
                            Set Shipping Date
                          </button>
                        ) : null}
                      </td>

                      {/* Customer */}
                      <td className="px-4 py-4 border-r border-slate-200 whitespace-nowrap font-bold text-navy">
                        {user.name || 'Buyer'}
                        <span className="block text-[10px] text-slate-500 font-mono font-normal">
                          {user.mobile || masterOrder.address?.phone || ''}
                        </span>
                      </td>

                      {/* Products to Dispatch (Thumbnail + Name + Variant + SKU + Qty) */}
                      <td className="px-4 py-4 border-r border-slate-200">
                        <div className="space-y-2.5 min-w-[240px] max-w-sm">
                          {items.map((it: any) => {
                            const thumbUrl =
                              it.variant?.imageUrl || it.product?.images?.[0]?.imageUrl || '';
                            const itemTitle = it.product?.name || it.name || 'Product';
                            const itemSku = it.variant?.sku || it.sku || it.product?.sku || '';
                            const size = it.variant?.size || '';
                            const color = it.variant?.color || '';
                            const productSlug = it.product?.slug;

                            return (
                              <div
                                key={it.id}
                                className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2"
                              >
                                <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0 flex items-center justify-center">
                                  {thumbUrl ? (
                                    <Image
                                      src={thumbUrl}
                                      alt={itemTitle}
                                      width={48}
                                      height={48}
                                      unoptimized
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Package className="w-5 h-5 text-slate-400" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1 space-y-1">
                                  {productSlug ? (
                                    <Link
                                      href={`/product/${productSlug}`}
                                      target="_blank"
                                      className="font-bold text-navy hover:text-orange line-clamp-2 leading-snug block"
                                    >
                                      {itemTitle}
                                    </Link>
                                  ) : (
                                    <span className="font-bold text-slate-900 line-clamp-2 leading-snug block">
                                      {itemTitle}
                                    </span>
                                  )}
                                  <div className="flex flex-wrap items-center gap-1 text-[10px]">
                                    <span className="px-1.5 py-0.5 rounded bg-navy text-white font-extrabold">
                                      Qty: {it.quantity}
                                    </span>
                                    {size && (
                                      <span className="px-1.5 py-0.5 rounded bg-orange/10 text-orange font-bold border border-orange/20">
                                        Size: {size}
                                      </span>
                                    )}
                                    {color && (
                                      <span className="px-1.5 py-0.5 rounded bg-white text-slate-700 font-semibold border border-slate-200">
                                        {color}
                                      </span>
                                    )}
                                    {itemSku && (
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                                        SKU: {itemSku}
                                      </span>
                                    )}
                                  </div>
                                  <span className="inline-block text-[9px] text-slate-500">
                                    Policy: {it.product?.returnPolicyType || 'STANDARD'}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </td>

                      {/* Commercial & 10% Commission (Section 1) */}
                      <td className="px-4 py-4 border-r border-slate-200 font-mono text-xs">
                        <div className="text-slate-900 font-bold">
                          Gross:{' '}
                          {formatPrice(settlement?.grossProductValue || order.totalAmount || 0)}
                        </div>
                        <div className="text-slate-600 text-[11px]">
                          Commission (10% MRP): -
                          {formatPrice(
                            settlement?.commissionAmount ??
                              order.commissionAmount ??
                              (order.totalMrp || order.totalAmount || 0) * 0.1,
                          )}
                        </div>
                        {settlement && settlement.returnShippingDeduction > 0 && (
                          <div className="text-rose-700 text-[10px] font-bold">
                            Return Deduct: -{formatPrice(settlement.returnShippingDeduction)}
                          </div>
                        )}
                      </td>

                      {/* Settlement & Delivery + 7d (Section 2, 16) */}
                      <td className="px-4 py-4 border-r border-slate-200 text-xs">
                        <div className="font-black text-emerald-800 font-mono">
                          Net:{' '}
                          {formatPrice(
                            settlement?.netSettlementAmount ??
                              order.vendorPayoutAmount ??
                              Math.max(0, (order.totalAmount || 0) - (order.commissionAmount || 0)),
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Status:{' '}
                          <span
                            className={`font-bold ${
                              settlement?.status === 'ELIGIBLE_FOR_SETTLEMENT'
                                ? 'text-emerald-700'
                                : settlement?.status === 'ON_HOLD'
                                  ? 'text-rose-700'
                                  : 'text-orange'
                            }`}
                          >
                            {settlement?.status || 'PENDING'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Eligible:{' '}
                          {settlement?.settlementEligibilityDate
                            ? new Date(settlement.settlementEligibilityDate).toLocaleDateString()
                            : 'Delivery + 7d'}
                        </div>
                        {settlement?.holdReason && (
                          <div className="text-[9px] text-rose-600 italic max-w-[150px]">
                            {settlement.holdReason}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-4 border-r border-slate-200 text-center whitespace-nowrap">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                            order.status === 'DELIVERED'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : order.status === 'SHIPPED'
                                ? 'bg-sky-50 text-sky-800 border-sky-300'
                                : order.status === 'RTO'
                                  ? 'bg-purple-50 text-purple-800 border-purple-300'
                                  : order.status === 'CONFIRMED'
                                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                                    : order.status === 'PROCESSING'
                                      ? 'bg-orange/10 text-orange border-orange/30'
                                      : order.status === 'CANCELLED'
                                        ? 'bg-rose-50 text-rose-800 border-rose-300'
                                        : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {order.status}
                        </span>
                        {order.shippingStatus && order.shippingStatus !== 'PENDING' && (
                          <span className="block mt-1 text-[10px] font-bold text-slate-500">
                            Logistics: {String(order.shippingStatus).replace(/_/g, ' ')}
                          </span>
                        )}
                        {(order.awbCode || order.shipments?.[0]?.awbCode) && (
                          <span className="block mt-0.5 text-[10px] font-mono text-navy/70">
                            AWB: {order.awbCode || order.shipments?.[0]?.awbCode}
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {/* View Product & Packing List Modal */}
                          <button
                            onClick={() => setPackDetailOrder(order)}
                            className="p-1.5 inline-flex bg-slate-100 hover:bg-navy/10 text-slate-700 hover:text-navy border border-slate-200 rounded-xl transition-colors shadow-2xs cursor-pointer"
                            title="View Product & Packing Details"
                          >
                            <Eye className="w-4 h-4 text-navy" />
                          </button>

                          {/* Packing Proof Button (Section 9) */}
                          <button
                            onClick={() => openPackingProofModal(order)}
                            className="p-1.5 inline-flex bg-slate-100 hover:bg-orange/10 text-slate-700 hover:text-orange border border-slate-200 rounded-xl transition-colors shadow-2xs cursor-pointer"
                            title="Upload/View Packing Proof (Photo/Video)"
                          >
                            <Camera className="w-4 h-4 text-orange" />
                          </button>

                          {/* Status Transition Select Dropdown */}
                          <div className="relative inline-block">
                            <select
                              value={order.status || 'PENDING'}
                              disabled={updatingOrderId === order.id}
                              onChange={(e) => handleUpdateStatus(order.id, e.target.value)}
                              aria-label="Update vendor order status"
                              className="appearance-none bg-navy hover:bg-slate-800 disabled:opacity-60 border border-slate-700 hover:border-orange rounded-xl pl-2.5 pr-6 py-1.5 text-[11px] font-bold text-orange-200 focus:border-orange focus:outline-none shadow-xs transition-colors cursor-pointer"
                            >
                              <option value="PENDING" className="bg-slate-900 text-white">
                                Pending
                              </option>
                              <option value="CONFIRMED" className="bg-slate-900 text-white">
                                Confirmed
                              </option>
                              <option value="PROCESSING" className="bg-slate-900 text-white">
                                Processing
                              </option>
                              <option value="SHIPPED" className="bg-slate-900 text-white">
                                Shipped
                              </option>
                              <option value="DELIVERED" className="bg-slate-900 text-white">
                                Delivered
                              </option>
                              <option value="CANCELLED" className="bg-slate-900 text-white">
                                Cancelled
                              </option>
                            </select>
                          </div>

                          {/* Print Invoice Button */}
                          <Link
                            href={`/seller/orders/${order.id}/invoice`}
                            target="_blank"
                            className="p-1.5 inline-flex bg-slate-100 hover:bg-navy/10 text-slate-700 hover:text-navy border border-slate-200 rounded-xl transition-colors shadow-2xs"
                            title="Print Tax Invoice"
                          >
                            <FileText className="w-4 h-4 text-navy" />
                          </Link>

                          {/* Print Shipping Label / AWB Sticker */}
                          <a
                            href={`/api/v1/shipping/label/${order.id}?download=true`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 inline-flex bg-slate-100 hover:bg-orange/10 text-slate-700 hover:text-orange border border-slate-200 rounded-xl transition-colors shadow-2xs"
                            title="Download Shipping Label / AWB Sticker PDF"
                          >
                            <Tag className="w-4 h-4 text-orange" />
                          </a>

                          {/* Track Button */}
                          <button
                            onClick={() => openLiveTrackingModal(order, true)}
                            className="p-1.5 inline-flex bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-900 border border-slate-200 rounded-xl transition-colors shadow-2xs cursor-pointer"
                            title="Live Track Shipment (BharatShip)"
                          >
                            <Truck className="w-4 h-4 text-emerald-600" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* PACKING LIST & PRODUCT DETAILS MODAL */}
      {packDetailOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 max-w-2xl w-full space-y-5 shadow-2xl relative">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-extrabold text-navy text-base flex items-center gap-2">
                  <Package className="w-5 h-5 text-orange" />
                  Items to Pack — #{packDetailOrder.vendorOrderNumber || packDetailOrder.id}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono">
                  Master Order: #{packDetailOrder.masterOrder?.orderNumber || 'N/A'} | Status:{' '}
                  {packDetailOrder.status}
                </p>
              </div>
              <button
                onClick={() => setPackDetailOrder(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Shipping Destination */}
            {packDetailOrder.masterOrder?.address && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs space-y-1">
                <p className="font-extrabold uppercase tracking-wider text-slate-500 text-[10px]">
                  Ship To Customer
                </p>
                <p className="font-bold text-navy">
                  {packDetailOrder.masterOrder.address.fullName ||
                    packDetailOrder.masterOrder.user?.name}{' '}
                  (
                  {packDetailOrder.masterOrder.address.mobile ||
                    packDetailOrder.masterOrder.user?.mobile}
                  )
                </p>
                <p className="text-slate-600">
                  {packDetailOrder.masterOrder.address.addressLine1}
                  {packDetailOrder.masterOrder.address.addressLine2
                    ? `, ${packDetailOrder.masterOrder.address.addressLine2}`
                    : ''}
                  , {packDetailOrder.masterOrder.address.city},{' '}
                  {packDetailOrder.masterOrder.address.state} -{' '}
                  {packDetailOrder.masterOrder.address.pincode}
                </p>
              </div>
            )}

            {/* Itemized Pack List */}
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {(packDetailOrder.items || []).map((it: any) => {
                const thumbUrl = it.variant?.imageUrl || it.product?.images?.[0]?.imageUrl || '';
                const itemTitle = it.product?.name || it.name || 'Product';
                const itemSku = it.variant?.sku || it.sku || it.product?.sku || 'N/A';
                return (
                  <div
                    key={it.id}
                    className="flex items-center gap-4 rounded-2xl border border-slate-200 p-3 bg-white"
                  >
                    <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0 flex items-center justify-center">
                      {thumbUrl ? (
                        <Image
                          src={thumbUrl}
                          alt={itemTitle}
                          width={64}
                          height={64}
                          unoptimized
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1 text-xs">
                      <p className="font-extrabold text-navy">{itemTitle}</p>
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-navy text-white font-bold">
                          Qty: {it.quantity}
                        </span>
                        {it.variant?.size && (
                          <span className="px-2 py-0.5 rounded bg-orange/10 text-orange font-bold">
                            Size: {it.variant.size}
                          </span>
                        )}
                        {it.variant?.color && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                            Color: {it.variant.color}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                          SKU: {itemSku}
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono font-bold text-navy text-xs shrink-0">
                      ₹{Number(it.total || it.price * it.quantity).toLocaleString('en-IN')}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t">
              <div className="flex items-center gap-2">
                <Link
                  href={`/seller/orders/${packDetailOrder.id}/invoice`}
                  target="_blank"
                  className="px-3.5 py-2 rounded-xl bg-navy text-white text-xs font-bold hover:bg-navy/90 inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" /> Invoice / Bill of Supply
                </Link>
                <a
                  href={`/api/v1/shipping/label/${packDetailOrder.id}?download=true`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-orange text-white text-xs font-bold hover:bg-orange/90 inline-flex items-center gap-1.5"
                >
                  <Tag className="w-3.5 h-3.5" /> Shipping Label
                </a>
                {['PENDING', 'CONFIRMED', 'PROCESSING'].includes(packDetailOrder.status) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = packDetailOrder;
                      setPackDetailOrder(null);
                      openShippingDateModal(target);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    {packDetailOrder.sellerShippingDate ? 'Update Pickup Date' : 'Set Pickup Date'}
                  </button>
                )}
              </div>
              <Button
                variant="outline"
                onClick={() => setPackDetailOrder(null)}
                className="rounded-xl text-xs font-bold"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* SET SHIPPING / PICKUP DATE MODAL */}
      {shippingDateOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShippingDateOrder(null)}
        >
          <form
            onSubmit={handleSaveShippingDate}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-3xl p-6 max-w-md w-full space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-orange" />
                <div>
                  <h3 className="font-extrabold text-navy text-base">
                    Schedule Shipping / Pickup Date
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono">
                    Order #{shippingDateOrder.vendorOrderNumber || shippingDateOrder.id.slice(0, 8)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShippingDateOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Select the date when your parcel will be packed and ready for courier pickup from your
              store. Admin &amp; logistics will sync this immediately to schedule pickup.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-extrabold text-navy mb-1.5">
                  Shipping / Pickup Date *
                </label>
                <input
                  type="date"
                  required
                  min={new Date().toISOString().split('T')[0]}
                  value={shippingDateInput}
                  onChange={(e) => setShippingDateInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-navy focus:bg-white focus:border-orange focus:outline-none"
                />
                <div className="flex gap-2 mt-2">
                  {[
                    { label: 'Today', offsetDays: 0 },
                    { label: 'Tomorrow', offsetDays: 1 },
                    { label: 'In 2 Days', offsetDays: 2 },
                  ].map((opt) => {
                    const ymd = new Date(Date.now() + opt.offsetDays * 24 * 60 * 60 * 1000)
                      .toISOString()
                      .split('T')[0];
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setShippingDateInput(ymd)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                          shippingDateInput === ymd
                            ? 'bg-orange text-white border-orange'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-navy mb-1.5">
                  Preferred Pickup Slot
                </label>
                <select
                  value={pickupSlotInput}
                  onChange={(e) => setPickupSlotInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-navy focus:bg-white focus:border-orange focus:outline-none"
                >
                  <option value="10:00 AM - 02:00 PM">Morning (10:00 AM - 02:00 PM)</option>
                  <option value="02:00 PM - 06:00 PM">Afternoon (02:00 PM - 06:00 PM)</option>
                  <option value="Anytime (10:00 AM - 07:00 PM)">
                    Anytime (10:00 AM - 07:00 PM)
                  </option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShippingDateOrder(null)}
                className="rounded-xl text-xs font-bold"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSavingShippingDate || !shippingDateInput}
                className="rounded-xl bg-navy hover:bg-navy/90 text-white text-xs font-extrabold cursor-pointer"
              >
                {isSavingShippingDate ? 'Saving...' : 'Confirm Pickup Date'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* PACKING PROOF MODAL (Section 9, 16) */}
      {proofOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 max-w-xl w-full space-y-5 shadow-2xl relative">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Camera className="w-5 h-5 text-orange" />
                <h3 className="font-extrabold text-navy text-base">
                  Packing Proof Evidence — Order #
                  {proofOrder.vendorOrderNumber || proofOrder.id.slice(0, 8)}
                </h3>
              </div>
              <button
                onClick={() => setProofOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Per JiivaaKart marketplace safety policy (Section 9), capture product condition and
              packed parcel proof before dispatch. This protects you in customer return disputes.
            </p>

            {/* Proof Type Selector */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSelectedProofType('PRODUCT_CONDITION')}
                className={`p-3 rounded-2xl border font-bold text-center transition-colors ${
                  selectedProofType === 'PRODUCT_CONDITION'
                    ? 'border-orange bg-orange/10 text-navy font-black'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                1. Product Condition Proof
                <span className="block text-[10px] font-normal text-slate-500 mt-0.5">
                  Item state before packaging
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedProofType('PACKED_PARCEL')}
                className={`p-3 rounded-2xl border font-bold text-center transition-colors ${
                  selectedProofType === 'PACKED_PARCEL'
                    ? 'border-orange bg-orange/10 text-navy font-black'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                2. Packed Parcel Proof
                <span className="block text-[10px] font-normal text-slate-500 mt-0.5">
                  Sealed box/bag with shipping label
                </span>
              </button>
            </div>

            {/* Upload Area */}
            <div className="rounded-2xl border border-dashed border-orange/30 bg-orange/5 p-4 text-center space-y-2">
              <div className="mx-auto w-10 h-10 rounded-full bg-orange/10 flex items-center justify-center text-orange">
                <UploadCloud className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-navy">Upload Photo or Video (Up to 50MB)</p>
              <p className="text-[10px] text-slate-500">
                Supports JPG, PNG, WEBP, MP4, MOV, WEBM stored securely via Cloudinary
              </p>

              <div className="pt-2">
                <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-orange hover:bg-orange/90 text-white font-bold px-4 py-2 text-xs shadow-xs transition-colors">
                  {isUploadingProof ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Uploading & Storing...
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4" />
                      Select Photo / Video File
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/quicktime,video/webm,image/*,video/*"
                    disabled={isUploadingProof}
                    onChange={handleUploadProofFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {proofUploadError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{proofUploadError}</span>
              </div>
            )}

            {proofUploadSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{proofUploadSuccess}</span>
              </div>
            )}

            {/* List of Existing Uploaded Proofs */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-navy flex items-center justify-between">
                <span>Recorded Evidence ({proofsList.length})</span>
                {isLoadingProofs && <RefreshCw className="w-3.5 h-3.5 animate-spin text-orange" />}
              </h4>

              {proofsList.length === 0 ? (
                <div className="text-center py-6 border rounded-2xl bg-slate-50 text-xs text-slate-400">
                  No proofs recorded yet for this order.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                  {proofsList.map((proof) => (
                    <div
                      key={proof.id}
                      className="relative group aspect-square rounded-xl overflow-hidden border border-slate-200 bg-black/5"
                    >
                      {proof.mediaType === 'VIDEO' ? (
                        <video
                          src={proof.mediaUrl}
                          className="w-full h-full object-cover"
                          controls
                        />
                      ) : (
                        <a href={proof.mediaUrl} target="_blank" rel="noopener noreferrer">
                          <Image
                            src={proof.mediaUrl}
                            alt={proof.proofType}
                            fill
                            sizes="(max-width: 768px) 33vw, 20vw"
                            className="object-cover group-hover:scale-105 transition-transform"
                          />
                        </a>
                      )}
                      <div className="absolute bottom-0 left-0 right-0 bg-black/75 px-1 py-0.5 text-[8px] text-white truncate">
                        {proof.proofType === 'PRODUCT_CONDITION' ? 'Condition' : 'Packed Parcel'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t">
              <Button
                variant="outline"
                onClick={() => setProofOrder(null)}
                className="rounded-xl text-xs font-bold"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* LIVE BHARATSHIP TRACKING TIMELINE MODAL */}
      {trackingOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            setTrackingOrder(null);
            setLiveTrackData(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full max-h-[85vh] overflow-y-auto space-y-5 shadow-2xl relative"
          >
            <button
              onClick={() => {
                setTrackingOrder(null);
                setLiveTrackData(null);
              }}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-full bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4 pr-8">
              <div className="flex items-center gap-3">
                <Truck className="w-6 h-6 text-orange shrink-0" />
                <div>
                  <h3 className="font-extrabold text-white text-base">Live BharatShip Tracking</h3>
                  <p className="text-xs text-slate-400 font-mono">
                    AWB:{' '}
                    {(liveTrackData?.awbCode && liveTrackData.awbCode !== 'N/A'
                      ? liveTrackData.awbCode
                      : trackingOrder.awbCode || trackingOrder.shipments?.[0]?.awbCode) ||
                      'Pending AWB Assignment'}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Courier:{' '}
                    <span className="text-white font-semibold">
                      {liveTrackData?.courierName ||
                        trackingOrder.courierName ||
                        trackingOrder.shipments?.[0]?.courierName ||
                        'Assigning Courier'}
                    </span>
                    {liveTrackData?.etd ? ` • ETA: ${liveTrackData.etd}` : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isLoadingLiveTrack}
                onClick={() => openLiveTrackingModal(trackingOrder, true)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-orange border border-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLiveTrack ? 'animate-spin' : ''}`} />
                Sync
              </button>
            </div>

            {isLoadingLiveTrack && !liveTrackData ? (
              <div className="py-10 text-center text-xs text-slate-400">
                <RefreshCw className="w-5 h-5 animate-spin text-orange mx-auto mb-2" />
                Fetching live BharatShip tracking updates...
              </div>
            ) : (
              <>
                <div className="space-y-3 text-xs">
                  {(
                    liveTrackData?.timeline || [
                      {
                        label: 'Order Placed',
                        description: 'Customer placed order',
                        isCompleted: true,
                        isCurrent: trackingOrder.status === 'PENDING',
                      },
                      {
                        label: 'Packed & Manifested',
                        description: 'Prepared at boutique warehouse',
                        isCompleted: trackingOrder.status !== 'PENDING',
                        isCurrent:
                          trackingOrder.status === 'CONFIRMED' ||
                          trackingOrder.status === 'PROCESSING',
                      },
                      {
                        label: 'In Transit',
                        description: 'Handed over to courier',
                        isCompleted:
                          trackingOrder.status === 'SHIPPED' ||
                          trackingOrder.status === 'DELIVERED',
                        isCurrent: trackingOrder.status === 'SHIPPED',
                      },
                      {
                        label: 'Delivered',
                        description: 'Delivered to customer',
                        isCompleted: trackingOrder.status === 'DELIVERED',
                        isCurrent: trackingOrder.status === 'DELIVERED',
                      },
                    ]
                  ).map((step: any, idx: number) => (
                    <div key={idx} className="flex items-start gap-3">
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${
                          step.isCompleted
                            ? 'bg-emerald-500 text-white shadow-xs shadow-emerald-500/50'
                            : step.isCurrent
                              ? 'bg-orange text-white'
                              : 'bg-slate-800 text-slate-500 border border-slate-700'
                        }`}
                      >
                        {step.isCompleted ? '✓' : idx + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`font-bold ${step.isCompleted || step.isCurrent ? 'text-white' : 'text-slate-400'}`}
                        >
                          {step.label}
                        </p>
                        <p className="text-slate-400 text-[11px]">
                          {step.activity || step.description}
                          {step.location ? ` • ${step.location}` : ''}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {Array.isArray(liveTrackData?.checkpoints) &&
                  liveTrackData.checkpoints.length > 0 && (
                    <div className="border-t border-slate-800 pt-4 space-y-2">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                        Courier Scan History ({liveTrackData.checkpoints.length})
                      </p>
                      <div className="space-y-2 max-h-44 overflow-y-auto pr-1 text-[11px]">
                        {liveTrackData.checkpoints.map((cp: any, i: number) => (
                          <div
                            key={i}
                            className="rounded-xl bg-slate-800/70 border border-slate-800 p-2.5"
                          >
                            <div className="flex justify-between gap-2 text-white font-semibold">
                              <span>{cp.activity || cp.sr_status_label || cp.status}</span>
                              <span className="text-slate-400 font-mono text-[10px] shrink-0">
                                {cp.date ? new Date(cp.date).toLocaleString('en-IN') : ''}
                              </span>
                            </div>
                            {cp.location && (
                              <p className="text-slate-400 text-[10px] mt-0.5">{cp.location}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <Button
                variant="outline"
                onClick={() => {
                  setTrackingOrder(null);
                  setLiveTrackData(null);
                }}
                className="bg-slate-800 hover:bg-slate-700 text-white border-slate-700 text-xs rounded-xl cursor-pointer"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
