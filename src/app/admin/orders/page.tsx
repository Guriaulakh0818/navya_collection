'use client';

import {
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Tag,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/providers';
import { useAdminAuthStore } from '@/stores';
import { formatPrice } from '@/utils/format-price';

interface RealOrderData {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  itemCount: number;
  shopNames: string[];
  totalAmount: number;
  discountAmount: number;
  shippingAmount: number;
  finalAmount: number;
  orderStatus: string;
  paymentStatus: string;
  paymentMethod: string;
  createdAt: string;
  address?: {
    fullName: string;
    mobile: string;
    fullAddress: string;
    city: string;
    state: string;
    pincode: string;
  } | null;
  items: {
    id: string;
    productId?: string;
    name: string;
    sku?: string;
    size?: string;
    color?: string;
    price: number;
    quantity: number;
    total?: number;
    shopName: string;
    imageUrl?: string;
  }[];
  vendorOrders?: {
    id: string;
    vendorOrderNumber: string;
    shopId: string;
    shopName: string;
    status: string;
    shippingStatus: string;
    sellerShippingDate: string | null;
    sellerPickupSlot: string | null;
    shippingDateSetAt: string | null;
    lastSellerReminderAt: string | null;
    pickupCity: string;
    pickupState: string;
    pickupPincode: string;
    pickupAddress: string;
    hasWarehouse: boolean;
    shipment: {
      id: string;
      shipmentNumber: string;
      status: string;
      logisticsProvider: string;
      bharatshipOrderId: string | null;
      shiprocketOrderId: string | null;
      awbCode: string | null;
      courierName: string | null;
      pickupScheduledDate: string | null;
      rebookAttempt?: number;
      rebookClientOrderId?: string | null;
      rebookHistory?: {
        attempt: number;
        clientOrderId: string;
        bharatshipOrderId: string | null;
        awbCode: string | null;
        courierName: string | null;
        previousStatus: string;
        replacedAt: string;
        reason?: string | null;
      }[];
    } | null;
  }[];
}

const STATUS_STYLE: Record<string, string> = {
  PENDING:
    'rounded-full bg-orange/10 text-orange border border-orange/30 px-3 py-1 text-[11px] font-extrabold whitespace-nowrap',
  CONFIRMED:
    'rounded-full bg-blue-50 text-blue-800 border border-blue-300 px-3 py-1 text-[11px] font-extrabold whitespace-nowrap',
  PROCESSING:
    'rounded-full bg-navy/10 text-navy border border-navy/30 px-3 py-1 text-[11px] font-extrabold whitespace-nowrap',
  SHIPPED:
    'rounded-full bg-sky-50 text-sky-800 border border-sky-300 px-3 py-1 text-[11px] font-extrabold whitespace-nowrap',
  OUT_FOR_DELIVERY:
    'rounded-full bg-navy/5 text-navy border border-navy/20 px-3 py-1 text-[11px] font-extrabold whitespace-nowrap',
  DELIVERED:
    'rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300 px-3 py-1 text-[11px] font-extrabold whitespace-nowrap',
  CANCELLED:
    'rounded-full bg-rose-50 text-rose-800 border border-rose-300 px-3 py-1 text-[11px] font-extrabold whitespace-nowrap',
};

const NEXT_STATUS: Record<string, string | null> = {
  PENDING: 'CONFIRMED',
  CONFIRMED: 'SHIPPED',
  PROCESSING: 'SHIPPED',
  SHIPPED: 'DELIVERED',
  OUT_FOR_DELIVERY: 'DELIVERED',
  DELIVERED: null,
  CANCELLED: null,
};

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<RealOrderData[]>([]);
  const [stats, setStats] = useState({ totalOrders: 0, totalRevenue: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [pickupFilter, setPickupFilter] = useState('ALL');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [isReconciling, setIsReconciling] = useState(false);
  const [isSyncingTracking, setIsSyncingTracking] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<RealOrderData | null>(null);
  const [remindingVoId, setRemindingVoId] = useState<string | null>(null);
  const [dispatchingVoId, setDispatchingVoId] = useState<string | null>(null);
  const [rebookingVoId, setRebookingVoId] = useState<string | null>(null);
  const [rebookModal, setRebookModal] = useState<{
    orderId: string;
    orderNumber: string;
    vendorOrderId: string;
    shopName: string;
    shipmentId?: string;
    shipmentNumber?: string;
    oldAwbCode?: string | null;
    shipmentStatus?: string;
  } | null>(null);
  const [rebookExpress, setRebookExpress] = useState<'surface' | 'air'>('surface');
  const [rebookCourierCode, setRebookCourierCode] = useState('');
  const [rebookReason, setRebookReason] = useState('');
  const { toast } = useToast();
  const router = useRouter();

  const fetchRealOrders = useCallback(async () => {
    setIsLoading(true);
    try {
      const url = new URL('/api/v1/admin/orders', window.location.origin);
      url.searchParams.set('_t', String(Date.now()));
      if (search) url.searchParams.set('search', search);
      if (statusFilter !== 'ALL') url.searchParams.set('status', statusFilter);
      if (pickupFilter !== 'ALL') url.searchParams.set('pickupFilter', pickupFilter);

      const token = useAdminAuthStore.getState().token;
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(url.toString(), {
        headers,
        cache: 'no-store',
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json?.data) {
        const fetchedOrders: RealOrderData[] = json.data.orders || [];
        setOrders(fetchedOrders);
        setSelectedOrder((prev) =>
          prev ? fetchedOrders.find((o) => o.id === prev.id) || prev : null,
        );
        setStats(json.data.stats || { totalOrders: 0, totalRevenue: 0 });
      } else if (res.status === 401 || res.status === 403) {
        toast(
          json?.message || 'Admin session expired or access unauthorized. Please re-login.',
          'error',
        );
        const currentPath = window.location.pathname + window.location.search;
        router.push(`/admin/login?redirectUrl=${encodeURIComponent(currentPath)}&expired=true`);
      } else {
        toast(json?.message || 'Failed to load orders', 'error');
      }
    } catch (err: any) {
      console.error('Failed to load real admin orders:', err);
      toast('Network connection error while fetching orders.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [search, statusFilter, pickupFilter, toast, router]);

  useEffect(() => {
    fetchRealOrders();
  }, [fetchRealOrders]);

  const handleRemindSeller = async (vendorOrderId: string, orderId?: string) => {
    setRemindingVoId(vendorOrderId);
    try {
      const token = useAdminAuthStore.getState().token;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/v1/admin/orders', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          action: 'REMIND_SELLER_SHIPPING_DATE',
          vendorOrderId,
          orderId,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        toast(json.message || 'Reminder sent via Email & SMS!', 'success');
        fetchRealOrders();
      } else {
        toast(json?.message || 'Failed to send seller reminder.', 'error');
      }
    } catch {
      toast('Network error sending seller reminder.', 'error');
    } finally {
      setRemindingVoId(null);
    }
  };

  const handleDispatchPickup = async (
    vendorOrderId: string,
    orderId: string,
    shipmentId?: string,
  ) => {
    setDispatchingVoId(vendorOrderId);
    try {
      const token = useAdminAuthStore.getState().token;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/v1/admin/orders', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          action: 'DISPATCH_PICKUP',
          vendorOrderId,
          orderId,
          shipmentId,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        toast(json.message || 'Pickup dispatched to courier!', 'success');
        fetchRealOrders();
      } else {
        toast(json?.message || 'Failed to dispatch pickup.', 'error');
      }
    } catch {
      toast('Network error dispatching pickup.', 'error');
    } finally {
      setDispatchingVoId(null);
    }
  };

  const openRebookModal = (
    order: RealOrderData,
    vo: NonNullable<RealOrderData['vendorOrders']>[number],
  ) => {
    setRebookExpress('surface');
    setRebookCourierCode('');
    setRebookReason(
      vo.shipment?.status === 'CANCELLED' || order.orderStatus === 'CANCELLED'
        ? 'BharatShip order cancelled — rebooking from Admin with new AWB'
        : 'Rebooking on BharatShip with fresh AWB from Admin',
    );
    setRebookModal({
      orderId: order.id,
      orderNumber: order.orderNumber,
      vendorOrderId: vo.id,
      shopName: vo.shopName,
      shipmentId: vo.shipment?.id,
      shipmentNumber: vo.shipment?.shipmentNumber,
      oldAwbCode: vo.shipment?.awbCode,
      shipmentStatus: vo.shipment?.status || order.orderStatus,
    });
  };

  const handleConfirmRebook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rebookModal) return;

    setRebookingVoId(rebookModal.vendorOrderId);
    try {
      const token = useAdminAuthStore.getState().token;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/v1/admin/orders', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          action: 'REBOOK_BHARATSHIP',
          orderId: rebookModal.orderId,
          vendorOrderId: rebookModal.vendorOrderId,
          shipmentId: rebookModal.shipmentId,
          express: rebookExpress,
          ...(rebookCourierCode.trim() ? { courierCode: rebookCourierCode.trim() } : {}),
          ...(rebookReason.trim() ? { reason: rebookReason.trim() } : {}),
          cancelOldAwbFirst: true,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        toast(json.message || 'New BharatShip order & AWB created!', 'success');
        setRebookModal(null);
        await fetchRealOrders();
      } else {
        toast(json?.message || 'Failed to rebook on BharatShip.', 'error');
      }
    } catch {
      toast('Network error while rebooking on BharatShip.', 'error');
    } finally {
      setRebookingVoId(null);
    }
  };

  const handleReconcileRazorpay = async () => {
    setIsReconciling(true);
    try {
      const token = useAdminAuthStore.getState().token;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/v1/payments/reconcile', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({}),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        const recoveredCount = json.data?.recoveredCount || 0;
        const checkedCount = json.data?.checkedCount || 0;
        if (recoveredCount > 0) {
          toast(`✓ Recovered ${recoveredCount} captured Razorpay order(s)!`, 'success');
          fetchRealOrders();
        } else {
          toast(`Checked ${checkedCount} pending payment(s) — all synced.`, 'info');
        }
      } else {
        toast(json?.message || 'Failed to sync Razorpay payments.', 'error');
      }
    } catch {
      toast('Network error syncing Razorpay payments.', 'error');
    } finally {
      setIsReconciling(false);
    }
  };

  const handleSyncBharatShipTracking = async (orderId?: string, shipmentId?: string) => {
    setIsSyncingTracking(true);
    try {
      const token = useAdminAuthStore.getState().token;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/v1/admin/orders', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          action: 'SYNC_BHARATSHIP_TRACKING',
          ...(orderId ? { orderId } : {}),
          ...(shipmentId ? { shipmentId } : {}),
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        toast(json.message || 'BharatShip tracking synced!', 'success');
        fetchRealOrders();
      } else {
        toast(json?.message || 'Could not sync BharatShip tracking.', 'info');
      }
    } catch {
      toast('Network error syncing BharatShip tracking.', 'error');
    } finally {
      setIsSyncingTracking(false);
    }
  };

  const handleUpdateStatus = async (orderId: string, nextStatus: string) => {
    setUpdatingId(orderId);
    try {
      const token = useAdminAuthStore.getState().token;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch('/api/v1/admin/orders', {
        method: 'PATCH',
        headers,
        credentials: 'include',
        body: JSON.stringify({ orderId, orderStatus: nextStatus }),
      });
      const json = await res.json();
      if (json.success) {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, orderStatus: nextStatus } : o)),
        );
      } else {
        toast(json?.message || 'Failed to update order status', 'error');
      }
    } catch (err) {
      console.error('Failed to update order status:', err);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header Banner - Navy & Orange Theme */}
      <div className="bg-navy text-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-extrabold text-orange uppercase tracking-widest block mb-1">
            Customer Fulfillment Desk
          </span>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <Package className="w-7 h-7 text-orange" /> Marketplace Orders Ledger
          </h1>
          <p className="text-xs text-slate-300 font-medium mt-1">
            Real-time ledger fetching ALL customer orders placed across all boutique stores from
            database.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/20 shrink-0 text-right">
            <span className="text-[10px] uppercase font-bold text-orange block">
              Total Revenue Collected
            </span>
            <span className="text-xl font-extrabold text-white font-mono">
              {formatPrice(stats.totalRevenue)}
            </span>
          </div>

          <button
            onClick={handleReconcileRazorpay}
            disabled={isReconciling}
            className="px-3.5 py-2.5 bg-orange hover:bg-orange/90 text-white rounded-xl transition-colors cursor-pointer text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60"
            title="Check & recover any captured Razorpay payments"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isReconciling ? 'animate-spin' : ''}`} />
            {isReconciling ? 'Syncing...' : 'Sync Razorpay'}
          </button>

          <button
            onClick={() => handleSyncBharatShipTracking()}
            disabled={isSyncingTracking}
            className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors cursor-pointer text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60"
            title="Fetch live courier statuses from BharatShip for all active shipments"
          >
            <Truck className={`w-3.5 h-3.5 ${isSyncingTracking ? 'animate-pulse' : ''}`} />
            {isSyncingTracking ? 'Syncing...' : 'Sync BharatShip'}
          </button>

          <button
            onClick={fetchRealOrders}
            className="p-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl transition-colors cursor-pointer"
            title="Refresh Orders"
          >
            <RefreshCw className={`w-5 h-5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Table Card */}
      <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search by order #, product, customer or mobile..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 rounded-xl text-xs bg-slate-50 border-slate-200 focus:bg-white focus:border-orange font-semibold"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600">Pickup:</span>
              <select
                value={pickupFilter}
                onChange={(e) => setPickupFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-navy focus:outline-none"
              >
                <option value="ALL">All Pickups</option>
                <option value="TODAY">Today&apos;s Pickups</option>
                <option value="DATE_SET">Seller Date Set</option>
                <option value="AWAITING_DATE">Awaiting Seller Date</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600">Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-navy focus:outline-none"
              >
                <option value="ALL">All Statuses ({stats.totalOrders || orders.length})</option>
                <option value="PENDING">Pending</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="PROCESSING">Processing</option>
                <option value="SHIPPED">Shipped</option>
                <option value="DELIVERED">Delivered</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
          </div>
        </div>

        {/* Formatted Table with Clear Row/Column Borders */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-2xs">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100/90 text-navy font-extrabold uppercase border-b-2 border-slate-200 tracking-wider">
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Order Number
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Products
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Customer Info
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Store &amp; Pickup Date
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Order Date
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">Amount</th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap text-center">
                  Status
                </th>
                <th className="px-4 py-3.5 whitespace-nowrap text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 font-medium">
                    Loading live orders ledger from database...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 font-medium">
                    No marketplace orders found matching your search.
                  </td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap font-mono font-bold text-navy">
                      {order.orderNumber}
                      <span className="block text-[10px] text-slate-500 font-sans font-medium">
                        {order.itemCount} item(s) • {order.paymentMethod}
                      </span>
                    </td>

                    <td
                      className="px-4 py-3 border-r border-slate-200 min-w-[230px] max-w-[300px] cursor-pointer group"
                      onClick={() => setSelectedOrder(order)}
                      title="Click to inspect all ordered products & delivery details"
                    >
                      {order.items && order.items.length > 0 ? (
                        <div className="space-y-1.5">
                          {order.items.slice(0, 2).map((item) => (
                            <div key={item.id} className="flex items-center gap-2.5">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-50"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0 text-slate-400">
                                  <Package className="w-3.5 h-3.5" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-bold text-navy truncate group-hover:text-orange transition-colors">
                                  {item.name}
                                </p>
                                <p className="text-[10px] text-slate-500 font-medium truncate">
                                  Qty: {item.quantity}
                                  {item.size ? ` • Size: ${item.size}` : ''}
                                  {item.color ? ` • ${item.color}` : ''}
                                </p>
                              </div>
                            </div>
                          ))}
                          {order.items.length > 2 && (
                            <span className="inline-block text-[10px] font-extrabold text-orange bg-orange/10 px-2 py-0.5 rounded-full">
                              +{order.items.length - 2} more product(s)
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">
                          No product details
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap font-bold text-navy">
                      {order.customerName}
                      <span className="block text-[10px] text-slate-500 font-mono font-normal">
                        {order.customerPhone}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                      <div className="font-bold text-slate-800">
                        {order.shopNames.join(', ') || 'Jiivaa Boutique'}
                      </div>
                      {(order.vendorOrders || []).length > 0 && (
                        <div className="mt-1 space-y-1">
                          {(order.vendorOrders || []).map((vo) => {
                            const isActiveOrder = ['PENDING', 'CONFIRMED', 'PROCESSING'].includes(
                              order.orderStatus,
                            );
                            const pickupDateStr = vo.sellerShippingDate
                              ? new Date(vo.sellerShippingDate).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })
                              : null;

                            return (
                              <div key={vo.id} className="text-[10px] space-y-0.5">
                                {pickupDateStr ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-extrabold">
                                    <Calendar className="w-3 h-3" />
                                    Pickup: {pickupDateStr}
                                  </span>
                                ) : isActiveOrder ? (
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                                      <Clock className="w-3 h-3" />
                                      Awaiting Seller Date
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleRemindSeller(vo.id, order.id)}
                                      disabled={remindingVoId === vo.id}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-orange/10 hover:bg-orange text-orange hover:text-white font-bold transition-colors cursor-pointer disabled:opacity-50"
                                      title="Send Email + SMS reminder to seller for shipping date"
                                    >
                                      <BellRing className="w-2.5 h-2.5" />
                                      {remindingVoId === vo.id ? 'Sending...' : 'Remind'}
                                    </button>
                                  </div>
                                ) : null}
                                {vo.sellerPickupSlot && pickupDateStr && (
                                  <span className="block text-slate-500 font-medium">
                                    {vo.sellerPickupSlot}
                                    {vo.pickupCity ? ` • ${vo.pickupCity}` : ''}
                                  </span>
                                )}
                                {vo.shipment?.awbCode && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 font-bold">
                                    <Truck className="w-3 h-3" />
                                    AWB: {vo.shipment.awbCode}
                                  </span>
                                )}
                                {Number(vo.shipment?.rebookAttempt || 0) > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200 font-extrabold">
                                    <RotateCcw className="w-2.5 h-2.5" />
                                    Rebooked #R{vo.shipment?.rebookAttempt}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap text-slate-600 font-medium">
                      {new Date(order.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap font-extrabold text-slate-900 font-mono text-sm">
                      {formatPrice(order.finalAmount || order.totalAmount)}
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap text-center">
                      <span className={STATUS_STYLE[order.orderStatus] || STATUS_STYLE.PENDING}>
                        {order.orderStatus}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-2">
                        {order.vendorOrders && order.vendorOrders.length === 1 && (
                          <a
                            href={`/admin/orders/${order.vendorOrders[0].id}/invoice`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-200 bg-slate-50 hover:bg-navy hover:text-white text-navy transition-colors"
                            title="Open Printable GST Tax Invoice"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Invoice
                          </a>
                        )}
                        {order.vendorOrders && order.vendorOrders.length > 1 && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl text-xs font-bold border-slate-200 text-navy bg-slate-50 hover:bg-navy hover:text-white cursor-pointer"
                            onClick={() => setSelectedOrder(order)}
                            title="View Seller Tax Invoices"
                          >
                            <FileText className="w-3.5 h-3.5 mr-1" />
                            Invoices ({order.vendorOrders.length})
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="rounded-xl text-xs font-bold text-slate-700 hover:text-navy hover:bg-slate-100 cursor-pointer"
                          onClick={() => setSelectedOrder(order)}
                          title="View Ordered Products, Invoice & Pickup Details"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          View
                        </Button>
                        {order.vendorOrders?.some(
                          (vo) =>
                            !['DELIVERED', 'RTO_DELIVERED'].includes(
                              String(vo.shipment?.status || ''),
                            ) &&
                            (vo.shipment?.status === 'CANCELLED' ||
                              vo.shipment?.status === 'FAILED' ||
                              order.orderStatus === 'CANCELLED'),
                        ) && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl text-xs font-extrabold border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-600 hover:text-white cursor-pointer"
                            onClick={() => {
                              const targetVo =
                                order.vendorOrders?.find(
                                  (v) =>
                                    v.shipment?.status === 'CANCELLED' ||
                                    v.shipment?.status === 'FAILED',
                                ) || order.vendorOrders?.[0];
                              if (targetVo) {
                                openRebookModal(order, targetVo);
                              }
                            }}
                            title="Reorder on BharatShip with a New AWB without asking Seller"
                          >
                            <RotateCcw className="w-3.5 h-3.5 mr-1" />
                            Rebook AWB
                          </Button>
                        )}
                        {NEXT_STATUS[order.orderStatus] && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={updatingId === order.id}
                            className="rounded-xl text-xs font-bold border-navy/20 text-navy bg-navy/5 hover:bg-navy/10 shadow-2xs cursor-pointer"
                            onClick={() =>
                              handleUpdateStatus(order.id, NEXT_STATUS[order.orderStatus]!)
                            }
                          >
                            Mark {NEXT_STATUS[order.orderStatus]}
                          </Button>
                        )}
                        {order.orderStatus !== 'CANCELLED' && order.orderStatus !== 'DELIVERED' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={updatingId === order.id}
                            className="rounded-xl text-xs font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            onClick={() => handleUpdateStatus(order.id, 'CANCELLED')}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Order Product & Address Details Modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-orange block">
                  Order Inspection
                </span>
                <h2 className="text-lg font-extrabold text-navy font-mono mt-0.5">
                  {selectedOrder.orderNumber}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {new Date(selectedOrder.createdAt).toLocaleString('en-IN')} •{' '}
                  <span className="font-bold text-navy">{selectedOrder.paymentMethod}</span> (
                  {selectedOrder.paymentStatus})
                </p>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-navy hover:bg-slate-100 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ordered Products List */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-navy">
                Ordered Products ({selectedOrder.items?.length || 0})
              </h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                {(selectedOrder.items || []).map((item) => (
                  <div key={item.id} className="p-3.5 flex items-center gap-3.5 bg-white">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-50"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0 text-slate-400">
                        <Package className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-navy">{item.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Store: <span className="font-semibold text-slate-700">{item.shopName}</span>
                        {item.sku ? ` • SKU: ${item.sku}` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] font-bold">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-navy">
                          Qty: {item.quantity}
                        </span>
                        {item.size && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800">
                            Size: {item.size}
                          </span>
                        )}
                        {item.color && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800">
                            Color: {item.color}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-extrabold font-mono text-navy">
                        {formatPrice(item.total ?? item.price * item.quantity)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {formatPrice(item.price)} each
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Customer & Payment Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-slate-200 p-4 bg-slate-50/70 space-y-1.5">
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-orange" /> Customer & Delivery
                </h4>
                <p className="text-xs font-bold text-navy">{selectedOrder.customerName}</p>
                <p className="text-xs text-slate-600 font-mono">{selectedOrder.customerPhone}</p>
                <p className="text-xs text-slate-500">{selectedOrder.customerEmail}</p>
                {selectedOrder.address && (
                  <p className="text-xs text-slate-600 pt-1">
                    {selectedOrder.address.fullAddress}, {selectedOrder.address.city},{' '}
                    {selectedOrder.address.state} - {selectedOrder.address.pincode}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 p-4 bg-slate-50/70 space-y-1.5 text-xs">
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-navy">
                  Amount Summary
                </h4>
                <div className="flex justify-between text-slate-600">
                  <span>Items Subtotal</span>
                  <span className="font-mono font-semibold">
                    {formatPrice(selectedOrder.totalAmount)}
                  </span>
                </div>
                {selectedOrder.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono font-semibold">
                      -{formatPrice(selectedOrder.discountAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>Shipping</span>
                  <span className="font-mono font-semibold">
                    {selectedOrder.shippingAmount > 0
                      ? formatPrice(selectedOrder.shippingAmount)
                      : 'FREE'}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-extrabold text-navy">
                  <span>Grand Total</span>
                  <span className="font-mono">
                    {formatPrice(selectedOrder.finalAmount || selectedOrder.totalAmount)}
                  </span>
                </div>
              </div>
            </div>

            {/* Invoices, Seller Pickup Schedule & Logistics Dispatch */}
            {(selectedOrder.vendorOrders || []).length > 0 && (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-orange" /> Tax Invoices &amp; Seller Pickup
                  Logistics
                </h3>
                <div className="space-y-2.5">
                  {(selectedOrder.vendorOrders || []).map((vo) => {
                    const pickupDateStr = vo.sellerShippingDate
                      ? new Date(vo.sellerShippingDate).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })
                      : null;
                    const canDispatch =
                      !['CANCELLED', 'DELIVERED', 'SHIPPED'].includes(selectedOrder.orderStatus) &&
                      !(vo.shipment?.bharatshipOrderId || vo.shipment?.shiprocketOrderId);
                    const canRebook =
                      !['DELIVERED', 'RTO_DELIVERED'].includes(String(vo.shipment?.status || '')) &&
                      Boolean(
                        vo.shipment?.bharatshipOrderId ||
                        vo.shipment?.awbCode ||
                        vo.shipment?.status === 'CANCELLED' ||
                        vo.shipment?.status === 'FAILED' ||
                        selectedOrder.orderStatus === 'CANCELLED',
                      );

                    return (
                      <div
                        key={vo.id}
                        className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-extrabold text-navy">{vo.shopName}</span>
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                              {vo.vendorOrderNumber}
                            </span>
                          </div>
                          <p className="text-slate-600">
                            <strong>Pickup Place:</strong>{' '}
                            {[vo.pickupAddress, vo.pickupCity, vo.pickupState, vo.pickupPincode]
                              .filter(Boolean)
                              .join(', ') || 'Store address on file'}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {pickupDateStr ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-extrabold">
                                <Calendar className="w-3 h-3" />
                                Seller Shipping Date: {pickupDateStr}
                                {vo.sellerPickupSlot ? ` (${vo.sellerPickupSlot})` : ''}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                                <Clock className="w-3 h-3" />
                                Seller has not set shipping date yet
                              </span>
                            )}
                            {vo.shipment?.bharatshipOrderId && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-[11px] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                BharatShip (#{vo.shipment.bharatshipOrderId})
                                {vo.shipment.awbCode ? ` • AWB: ${vo.shipment.awbCode}` : ''}
                              </span>
                            )}
                            {Number(vo.shipment?.rebookAttempt || 0) > 0 && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200 text-[11px] font-extrabold">
                                <RotateCcw className="w-3 h-3" />
                                Rebooked (#R{vo.shipment?.rebookAttempt}
                                {vo.shipment?.rebookClientOrderId
                                  ? ` • ${vo.shipment.rebookClientOrderId}`
                                  : ''}
                                )
                              </span>
                            )}
                          </div>
                          {Array.isArray(vo.shipment?.rebookHistory) &&
                            vo.shipment.rebookHistory.length > 0 && (
                              <p className="text-[10px] text-slate-500 font-mono">
                                Old Cancelled AWB(s):{' '}
                                {vo.shipment.rebookHistory
                                  .map((h) => h.awbCode || h.clientOrderId)
                                  .filter(Boolean)
                                  .join(', ')}
                              </p>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <a
                            href={`/admin/orders/${vo.id}/invoice`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-navy hover:bg-navy/90 text-white text-xs font-bold transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Print Tax Invoice
                          </a>

                          {!pickupDateStr &&
                            ['PENDING', 'CONFIRMED', 'PROCESSING'].includes(
                              selectedOrder.orderStatus,
                            ) && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={remindingVoId === vo.id}
                                onClick={() => handleRemindSeller(vo.id, selectedOrder.id)}
                                className="rounded-xl text-xs font-bold border-orange/40 text-orange bg-orange/5 hover:bg-orange hover:text-white cursor-pointer"
                              >
                                <BellRing className="w-3.5 h-3.5 mr-1" />
                                {remindingVoId === vo.id ? 'Sending...' : 'Remind (SMS + Email)'}
                              </Button>
                            )}

                          {canDispatch && (
                            <Button
                              size="sm"
                              disabled={dispatchingVoId === vo.id}
                              onClick={() =>
                                handleDispatchPickup(vo.id, selectedOrder.id, vo.shipment?.id)
                              }
                              className="rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                            >
                              <Truck className="w-3.5 h-3.5 mr-1" />
                              {dispatchingVoId === vo.id ? 'Booking...' : 'Book Pickup'}
                            </Button>
                          )}

                          {vo.shipment?.awbCode && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isSyncingTracking}
                              onClick={() =>
                                handleSyncBharatShipTracking(selectedOrder.id, vo.shipment?.id)
                              }
                              className="rounded-xl text-xs font-bold border-sky-300 text-sky-800 bg-sky-50 hover:bg-sky-100 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 mr-1 ${isSyncingTracking ? 'animate-spin' : ''}`}
                              />
                              Sync Tracking
                            </Button>
                          )}

                          {vo.shipment?.awbCode && (
                            <a
                              href={`/api/v1/shipping/label/${vo.id}?download=true`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-orange hover:text-white border border-slate-200 text-navy text-xs font-bold transition-colors"
                            >
                              <Tag className="w-3.5 h-3.5" />
                              Shipping Label
                            </a>
                          )}

                          {canRebook && (
                            <Button
                              size="sm"
                              disabled={rebookingVoId === vo.id}
                              onClick={() => openRebookModal(selectedOrder, vo)}
                              className="rounded-xl text-xs font-extrabold bg-amber-500 hover:bg-amber-600 text-white cursor-pointer"
                              title="Create fresh BharatShip order with new AWB without asking Seller"
                            >
                              <RotateCcw className="w-3.5 h-3.5 mr-1" />
                              {rebookingVoId === vo.id
                                ? 'Rebooking...'
                                : 'Rebook on BharatShip (New AWB)'}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Rebook on BharatShip Modal */}
      {rebookModal && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !rebookingVoId && setRebookModal(null)}
        >
          <form
            onSubmit={handleConfirmRebook}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-amber-600 block">
                  Admin Courier Re-Order
                </span>
                <h3 className="text-base font-extrabold text-navy mt-0.5 flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-amber-600" />
                  Rebook on BharatShip (New AWB)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Order #{rebookModal.orderNumber} • {rebookModal.shopName}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(rebookingVoId)}
                onClick={() => setRebookModal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-navy hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 space-y-1">
              <p className="font-bold">Seller se dubara confirm karne ki zarurat nahi hogi:</p>
              <p className="text-[11px] leading-relaxed">
                System BharatShip par ek naya unique reference (
                <span className="font-mono font-bold">
                  {rebookModal.shipmentNumber || 'NAV-SHP'}-R...
                </span>
                ) ke saath fresh order lagayega, naya AWB generate karega, aur purana cancelled AWB
                {rebookModal.oldAwbCode ? ` (${rebookModal.oldAwbCode})` : ''} archive kar dega.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-navy mb-1">Shipping Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRebookExpress('surface')}
                    className={`py-2 px-3 rounded-xl border font-bold cursor-pointer transition-colors ${
                      rebookExpress === 'surface'
                        ? 'bg-navy text-white border-navy'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Surface (Standard)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRebookExpress('air')}
                    className={`py-2 px-3 rounded-xl border font-bold cursor-pointer transition-colors ${
                      rebookExpress === 'air'
                        ? 'bg-navy text-white border-navy'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Air (Express)
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-navy mb-1">
                  Preferred Courier Code{' '}
                  <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <Input
                  value={rebookCourierCode}
                  onChange={(e) => setRebookCourierCode(e.target.value)}
                  placeholder="Leave blank for BharatShip auto-best courier"
                  className="rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-navy mb-1">Reason / Audit Note</label>
                <Input
                  value={rebookReason}
                  onChange={(e) => setRebookReason(e.target.value)}
                  placeholder="e.g. Cancelled on BharatShip — rebooking new AWB"
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(rebookingVoId)}
                onClick={() => setRebookModal(null)}
                className="flex-1 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={Boolean(rebookingVoId)}
                className="flex-1 rounded-xl text-xs font-extrabold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
              >
                {rebookingVoId ? 'Booking New AWB...' : 'Confirm & Book New AWB'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
