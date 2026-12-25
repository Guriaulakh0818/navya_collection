'use client';

import {
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { resolveShopTaxSummary } from '@/shared/utils/gst-eligibility';
import { useAdminAuthStore } from '@/stores';

import { SellerDetailModal } from './SellerDetailModal';

export function SellerApprovalTable() {
  const user = useAdminAuthStore((s) => s.user);
  const isSupervisor = String(user?.role || '').toUpperCase() === 'SUPERVISOR';
  const [shops, setShops] = useState<any[]>([]);
  const [counts, setCounts] = useState<any>({
    ALL: 0,
    PENDING_VERIFICATION: 0,
    APPROVED: 0,
    REJECTED: 0,
    SUSPENDED: 0,
  });
  const [activeTab, setActiveTab] = useState<string>('ALL');
  const [taxFilter, setTaxFilter] = useState<string>('ALL');
  const [taxCounts, setTaxCounts] = useState<{
    ALL: number;
    GST: number;
    ENROLMENT: number;
    MISSING: number;
    RECENTLY_UPDATED: number;
  }>({
    ALL: 0,
    GST: 0,
    ENROLMENT: 0,
    MISSING: 0,
    RECENTLY_UPDATED: 0,
  });
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSendingAlerts, setIsSendingAlerts] = useState<boolean>(false);
  const [selectedShop, setSelectedShop] = useState<any | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const fetchSellers = useCallback(async () => {
    setIsLoading(true);
    try {
      const url = new URL('/api/v1/admin/sellers', window.location.origin);
      url.searchParams.set('_t', String(Date.now()));
      url.searchParams.set('status', activeTab);
      if (taxFilter !== 'ALL') url.searchParams.set('taxStatus', taxFilter);
      if (searchQuery) url.searchParams.set('q', searchQuery);

      const res = await fetch(url.toString(), { cache: 'no-store' });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        setShops(data.data || []);
        if (data.taxCounts) {
          setTaxCounts(data.taxCounts);
        }
        if (data.counts) {
          setCounts(data.counts);
          // If pending has 0 items but approved or all has items, gracefully view active merchants
          if (
            activeTab === 'PENDING_VERIFICATION' &&
            data.counts.PENDING_VERIFICATION === 0 &&
            (data.counts.APPROVED > 0 || data.counts.ALL > 0)
          ) {
            setActiveTab(data.counts.APPROVED > 0 ? 'APPROVED' : 'ALL');
          }
        }
      } else {
        setToastMessage({
          type: 'error',
          text: data?.message || 'Failed to fetch sellers list.',
        });
      }
    } catch (err: any) {
      console.error('Failed to fetch sellers:', err);
      setToastMessage({
        type: 'error',
        text: 'Network connection error while fetching sellers.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, taxFilter, searchQuery]);

  useEffect(() => {
    fetchSellers();
  }, [fetchSellers]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchSellers();
  };

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  const handleApprove = async (
    shopId: string,
    commissionRate: number,
    verificationBadge: string,
  ) => {
    try {
      const res = await fetch('/api/v1/admin/sellers/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId, commissionRate, verificationBadge }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Seller approved successfully!', 'success');
        fetchSellers();
      } else {
        showToast(data.message || 'Failed to approve seller.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'An error occurred.', 'error');
    }
  };

  const handleReject = async (shopId: string, rejectionReason: string) => {
    try {
      const res = await fetch('/api/v1/admin/sellers/reject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId, rejectionReason }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Seller application rejected.', 'success');
        fetchSellers();
      } else {
        showToast(data.message || 'Failed to reject seller application.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'An error occurred.', 'error');
    }
  };

  const handleSuspend = async (shopId: string, suspensionReason: string) => {
    try {
      const res = await fetch('/api/v1/admin/sellers/suspend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId, suspensionReason }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Seller shop suspended.', 'success');
        fetchSellers();
      } else {
        showToast(data.message || 'Failed to suspend seller.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'An error occurred.', 'error');
    }
  };

  const handleSendComplianceAlerts = async () => {
    setIsSendingAlerts(true);
    try {
      const res = await fetch('/api/v1/admin/sellers/compliance-reminder', {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Compliance reminders dispatched.', 'success');
      } else {
        showToast(data.message || 'Failed to send compliance alerts.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to send compliance alerts.', 'error');
    } finally {
      setIsSendingAlerts(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div
          className={`p-4 rounded-xl text-sm font-medium border flex items-center justify-between transition-all ${
            toastMessage.type === 'error'
              ? 'bg-rose-950/80 border-rose-500/30 text-rose-200'
              : 'bg-emerald-950/80 border-emerald-500/30 text-emerald-200'
          }`}
        >
          <span>{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Filter Tabs & Search Header */}
      <div className="bg-white border border-slate-200 rounded-3xl p-4 md:p-6 shadow-sm space-y-4">
        {/* Status Pills Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
          {[
            {
              id: 'PENDING_VERIFICATION',
              label: 'Pending Approval',
              count: counts.PENDING_VERIFICATION,
              color: 'text-orange border-orange/30 bg-orange/10',
            },
            {
              id: 'APPROVED',
              label: 'Approved Sellers',
              count: counts.APPROVED,
              color: 'text-emerald-900 border-emerald-300 bg-emerald-50',
            },
            {
              id: 'REJECTED',
              label: 'Rejected Applications',
              count: counts.REJECTED,
              color: 'text-rose-900 border-rose-300 bg-rose-50',
            },
            {
              id: 'SUSPENDED',
              label: 'Suspended Shops',
              count: counts.SUSPENDED,
              color: 'text-slate-800 border-slate-300 bg-slate-100',
            },
            {
              id: 'ALL',
              label: 'All Merchants',
              count: counts.ALL,
              color: 'text-navy border-slate-300 bg-slate-100',
            },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 border cursor-pointer ${
                  isActive
                    ? `${tab.color} shadow-xs`
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-white border border-slate-200 text-navy font-mono font-bold">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Tax Compliance Quick Filter Strip */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3">
          <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mr-1">
            Tax Filter:
          </span>
          {[
            { id: 'ALL', label: 'All Tax Modes', count: taxCounts.ALL },
            { id: 'GST', label: 'GST Verified', count: taxCounts.GST },
            { id: 'ENROLMENT', label: 'Enrolment ID Only', count: taxCounts.ENROLMENT },
            { id: 'MISSING', label: 'Missing Tax ID', count: taxCounts.MISSING },
            {
              id: 'RECENTLY_UPDATED',
              label: 'Recently Updated (7d)',
              count: taxCounts.RECENTLY_UPDATED,
            },
          ].map((tf) => {
            const active = taxFilter === tf.id;
            return (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTaxFilter(tf.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-navy text-white border-navy shadow-2xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-navy'
                }`}
              >
                <span>{tf.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-slate-700 border border-slate-200'
                  }`}
                >
                  {tf.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Live Search Form & Compliance Reminder Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <form onSubmit={handleSearchSubmit} className="flex gap-2 flex-1 max-w-lg">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                placeholder="Search shop name, email, GSTIN, Enrolment ID, PAN..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-orange focus:outline-none font-semibold"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-navy hover:bg-navy-hover text-white font-extrabold text-xs rounded-xl transition-all shadow-xs cursor-pointer"
            >
              Search
            </button>
          </form>

          {!isSupervisor && (
            <button
              type="button"
              onClick={handleSendComplianceAlerts}
              disabled={isSendingAlerts}
              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs rounded-xl transition-all shadow-xs cursor-pointer disabled:opacity-50 inline-flex items-center gap-2 shrink-0"
            >
              <ShieldAlert className="w-4 h-4" />
              {isSendingAlerts ? 'Sending Alerts...' : 'Email Non-GST Enrolment Alerts'}
            </button>
          )}
        </div>
      </div>

      {/* Main Responsive Data Table with Row/Column Borders */}
      <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-slate-600 flex items-center justify-center gap-2 font-semibold text-xs">
            <div className="w-5 h-5 border-2 border-orange border-t-transparent rounded-full animate-spin" />
            Loading seller records...
          </div>
        ) : shops.length === 0 ? (
          <div className="p-12 text-center text-slate-500 space-y-2">
            <Store className="w-10 h-10 text-slate-400 mx-auto" />
            <p className="font-semibold text-sm">No seller records match the selected filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl">
            <table className="w-full text-left text-xs text-slate-800 border-collapse">
              <thead className="bg-slate-100/90 text-navy uppercase font-extrabold tracking-wider border-b-2 border-slate-200">
                <tr>
                  <th className="py-3.5 px-4 border-r border-slate-200 whitespace-nowrap">
                    Boutique / Shop
                  </th>
                  <th className="py-3.5 px-4 border-r border-slate-200 whitespace-nowrap">
                    Owner & Legal Name
                  </th>
                  <th className="py-3.5 px-4 border-r border-slate-200 whitespace-nowrap">
                    Tax / Enrolment / PAN
                  </th>
                  <th className="py-3.5 px-4 border-r border-slate-200 whitespace-nowrap">
                    Location
                  </th>
                  <th className="py-3.5 px-4 border-r border-slate-200 whitespace-nowrap text-center">
                    Status
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap text-right">Governance Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {shops.map((shop) => {
                  const owner = shop.owner || {};
                  const profile = shop.sellerProfile || {};
                  const tax = shop.taxSummary || resolveShopTaxSummary(shop);
                  const recentUpdateDate = shop.lastTaxUpdate?.updatedAt
                    ? new Date(shop.lastTaxUpdate.updatedAt)
                    : null;
                  const proofUrl =
                    tax.taxStatus === 'GST' ? tax.gstDocumentUrl : tax.enrollmentCertificateUrl;

                  return (
                    <tr key={shop.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Shop Info */}
                      <td className="py-3.5 px-4 border-r border-slate-200 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-navy/5 border border-navy/20 flex items-center justify-center text-navy font-bold shrink-0">
                            <Building2 className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="font-extrabold text-navy block text-sm">
                              {shop.name}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono font-medium">
                              slug: {shop.slug}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Owner & Legal Name */}
                      <td className="py-3.5 px-4 border-r border-slate-200 whitespace-nowrap">
                        <span className="font-bold text-slate-900 block">
                          {owner.name || 'N/A'}
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">
                          {owner.email}
                        </span>
                        {profile.legalName && (
                          <span className="text-[10px] text-slate-500 block font-medium">
                            Legal: {profile.legalName}
                          </span>
                        )}
                      </td>

                      {/* Tax / Enrolment / PAN */}
                      <td className="py-3.5 px-4 border-r border-slate-200 whitespace-nowrap font-mono text-[11px] space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap font-sans">
                          {tax.taxStatus === 'GST' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-300">
                              <ShieldCheck className="w-3 h-3 text-emerald-600" />
                              GST Verified
                            </span>
                          ) : tax.taxStatus === 'ENROLMENT' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-800 border border-indigo-300">
                              Enrolment ID
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-800 border border-rose-300">
                              Missing Tax ID
                            </span>
                          )}

                          {recentUpdateDate && (
                            <span
                              title={`Tax details updated on ${recentUpdateDate.toLocaleDateString('en-IN')}`}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300"
                            >
                              <Sparkles className="w-2.5 h-2.5 text-amber-700" />
                              Updated
                            </span>
                          )}
                        </div>

                        {tax.gstin ? (
                          <div>
                            GSTIN: <span className="text-navy font-extrabold">{tax.gstin}</span>
                          </div>
                        ) : tax.enrollmentId ? (
                          <div>
                            Enrol:{' '}
                            <span className="text-indigo-800 font-extrabold">
                              {tax.enrollmentId}
                            </span>
                          </div>
                        ) : null}

                        <div className="flex items-center gap-2 text-slate-600">
                          <span>
                            PAN: <strong className="text-navy">{tax.panNumber || 'N/A'}</strong>
                          </span>
                          {proofUrl && (
                            <a
                              href={proofUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="font-sans text-[10px] font-extrabold text-orange hover:underline inline-flex items-center gap-0.5"
                            >
                              Proof <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      </td>

                      {/* City & State */}
                      <td className="py-3.5 px-4 border-r border-slate-200 whitespace-nowrap">
                        <span className="font-bold text-slate-900 block">
                          {shop.city || profile.city || 'Chandigarh'}
                        </span>
                        <span className="text-slate-500 text-[11px] font-medium">
                          {shop.state || profile.state || 'Punjab'}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 border-r border-slate-200 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold border ${
                            shop.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : shop.status === 'PENDING_VERIFICATION'
                                ? 'bg-orange/10 text-orange border-orange/30 animate-pulse'
                                : shop.status === 'REJECTED'
                                  ? 'bg-rose-50 text-rose-800 border-rose-300'
                                  : 'bg-slate-100 text-slate-800 border-slate-300'
                          }`}
                        >
                          {shop.status === 'APPROVED' && <CheckCircle2 className="w-3 h-3" />}
                          {shop.status === 'PENDING_VERIFICATION' && <Clock className="w-3 h-3" />}
                          {shop.status === 'REJECTED' && <ShieldAlert className="w-3 h-3" />}
                          {shop.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => {
                            setSelectedShop(shop);
                            setIsModalOpen(true);
                          }}
                          className="px-3 py-1.5 bg-orange hover:bg-orange-600 text-white font-extrabold rounded-xl text-xs inline-flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Inspect & Action
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Seller Detail Modal */}
      <SellerDetailModal
        shop={selectedShop}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onApprove={handleApprove}
        onReject={handleReject}
        onSuspend={handleSuspend}
      />
    </div>
  );
}
