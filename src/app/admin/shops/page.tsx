'use client';

import {
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import Link from 'next/link';

import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useCurrentHostname } from '@/frontend/hooks/use-storefront-url';
import { useToast } from '@/providers';
import { resolveStorefrontHref } from '@/shared/utils/domain-urls';

interface ShopData {
  id: string;
  name: string;
  slug: string;
  city?: string;
  state?: string;
  hasGst?: boolean;
  hasEnrollmentId?: boolean;
  taxStatus?: 'GST' | 'ENROLMENT' | 'MISSING';
  gstin?: string | null;
  enrollmentId?: string | null;
  panNumber?: string | null;
  gstDocumentUrl?: string | null;
  enrollmentCertificateUrl?: string | null;
  lastTaxUpdate?: {
    updatedAt?: string | null;
    newGstin?: string | null;
    newEnrollmentId?: string | null;
  } | null;
  status: string;
  commissionRate: number;
  verificationBadge?: string;
  productCount: number;
  ordersCount: number;
  ownerName: string;
  ownerEmail: string;
  ownerMobile: string;
  createdAt: string;
}

export default function AdminShopsPage() {
  const [shops, setShops] = useState<ShopData[]>([]);
  const [stats, setStats] = useState({
    totalShops: 0,
    approvedShops: 0,
    pendingShops: 0,
    suspendedShops: 0,
  });
  const [taxCounts, setTaxCounts] = useState({
    ALL: 0,
    GST: 0,
    ENROLMENT: 0,
    MISSING: 0,
    RECENTLY_UPDATED: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [taxFilter, setTaxFilter] = useState('ALL');
  const { toast } = useToast();
  const currentHostname = useCurrentHostname();

  const getStorefrontUrl = (slug?: string, id?: string) =>
    resolveStorefrontHref(`/shop/${slug || id || ''}`, currentHostname);

  useEffect(() => {
    async function loadShops() {
      setIsLoading(true);
      try {
        const url = new URL('/api/v1/admin/shops', window.location.origin);
        url.searchParams.set('_t', String(Date.now()));
        if (search) url.searchParams.set('search', search);
        if (statusFilter !== 'ALL') url.searchParams.set('status', statusFilter);
        if (taxFilter !== 'ALL') url.searchParams.set('taxStatus', taxFilter);

        const res = await fetch(url.toString(), { cache: 'no-store' });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.success && json?.data) {
          setShops(json.data.shops || []);
          if (json.data.taxCounts) {
            setTaxCounts(json.data.taxCounts);
          }
          setStats(
            json.data.stats || {
              totalShops: 0,
              approvedShops: 0,
              pendingShops: 0,
              suspendedShops: 0,
            },
          );
        } else {
          toast(json?.message || 'Failed to load shops', 'error');
        }
      } catch (err: any) {
        console.error('Failed to load admin shops:', err);
        toast('Network connection error while fetching shops.', 'error');
      } finally {
        setIsLoading(false);
      }
    }
    loadShops();
  }, [search, statusFilter, taxFilter, toast]);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="bg-navy text-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-extrabold text-orange uppercase tracking-widest block mb-1">
            Boutique Marketplace Management
          </span>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <Building2 className="w-7 h-7 text-orange" /> Registered Shops Directory
          </h1>
          <p className="text-xs text-slate-300 font-medium mt-1">
            Manage all verified boutique stores, review seller statuses, inventory counts, and
            commission payouts.
          </p>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border border-slate-200 rounded-3xl shadow-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
              Total Registered Shops
            </span>
            <div className="p-2 rounded-xl bg-orange/10 text-orange border border-orange/20">
              <Building2 className="w-5 h-5" />
            </div>
          </div>
          <p className="text-2xl font-black text-navy font-mono">{stats.totalShops}</p>
          <span className="text-[11px] text-slate-500 font-medium">All onboarded stores</span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200 rounded-3xl shadow-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
              Approved &amp; Active
            </span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <p className="text-2xl font-black text-navy font-mono">{stats.approvedShops}</p>
          <span className="text-[11px] text-slate-500 font-medium">Live selling storefronts</span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200 rounded-3xl shadow-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
              Pending Verification
            </span>
            <div className="p-2 rounded-xl bg-navy/5 text-navy border border-navy/20">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <p className="text-2xl font-black text-navy font-mono">{stats.pendingShops}</p>
          <span className="text-[11px] text-slate-500 font-medium">Applications under review</span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200 rounded-3xl shadow-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
              Suspended Stores
            </span>
            <div className="p-2 rounded-xl bg-rose-50 text-rose-600 border border-rose-200">
              <XCircle className="w-5 h-5" />
            </div>
          </div>
          <p className="text-2xl font-black text-navy font-mono">{stats.suspendedShops}</p>
          <span className="text-[11px] text-slate-500 font-medium">Paused or compliance hold</span>
        </Card>
      </div>

      {/* Main Table Card */}
      <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search shop name, slug, GSTIN, Enrolment ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 rounded-xl text-xs bg-slate-50 border-slate-200 focus:bg-white focus:border-orange font-semibold"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <span className="text-xs font-bold text-slate-600">Tax Mode:</span>
            <select
              value={taxFilter}
              onChange={(e) => setTaxFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-navy focus:outline-none"
            >
              <option value="ALL">All Tax ({taxCounts.ALL})</option>
              <option value="GST">GST Verified ({taxCounts.GST})</option>
              <option value="ENROLMENT">Enrolment ID ({taxCounts.ENROLMENT})</option>
              <option value="MISSING">Missing Tax ID ({taxCounts.MISSING})</option>
              <option value="RECENTLY_UPDATED">
                Recently Updated ({taxCounts.RECENTLY_UPDATED})
              </option>
            </select>

            <span className="text-xs font-bold text-slate-600 ml-1">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-navy focus:outline-none"
            >
              <option value="ALL">All Statuses ({stats.totalShops})</option>
              <option value="APPROVED">Approved ({stats.approvedShops})</option>
              <option value="PENDING_VERIFICATION">Pending ({stats.pendingShops})</option>
              <option value="SUSPENDED">Suspended ({stats.suspendedShops})</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-2xs">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100/90 text-navy font-extrabold uppercase border-b-2 border-slate-200 tracking-wider">
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Shop / Dukan
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Owner Identity
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Tax / Enrolment ID
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Catalog Products
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                  Commission
                </th>
                <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">Status</th>
                <th className="px-4 py-3.5 whitespace-nowrap text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 font-medium">
                    Loading registered shops...
                  </td>
                </tr>
              ) : shops.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 font-medium">
                    No registered shops match your search filters.
                  </td>
                </tr>
              ) : (
                shops.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap font-bold text-navy">
                      {s.status === 'APPROVED' ? (
                        <a
                          href={getStorefrontUrl(s.slug, s.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-orange transition-colors flex items-center gap-1"
                        >
                          {s.name} <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 inline" />
                        </a>
                      ) : (
                        <span className="flex items-center gap-1 text-slate-600">{s.name}</span>
                      )}
                      <span className="block text-[11px] text-slate-500 font-mono font-normal">
                        /shop/{s.slug || s.id}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap font-bold text-slate-900">
                      {s.ownerName}
                      <span className="block text-[11px] text-slate-500 font-mono font-normal">
                        {s.ownerEmail} | {s.ownerMobile}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap text-xs">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {s.taxStatus === 'GST' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-300">
                            GST Verified
                          </span>
                        ) : s.taxStatus === 'ENROLMENT' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-800 border border-indigo-300">
                            Enrolment ID
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-800 border border-rose-300">
                            Missing Tax ID
                          </span>
                        )}
                        {s.lastTaxUpdate?.updatedAt && (
                          <span
                            title={`Updated on ${new Date(s.lastTaxUpdate.updatedAt).toLocaleString('en-IN')}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300"
                          >
                            <Sparkles className="w-2.5 h-2.5 text-amber-700" />
                            Updated
                          </span>
                        )}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-700 font-bold flex items-center gap-2">
                        <span>{s.gstin || s.enrollmentId || 'Not submitted'}</span>
                        {(s.gstDocumentUrl || s.enrollmentCertificateUrl) && (
                          <a
                            href={(s.gstDocumentUrl || s.enrollmentCertificateUrl) as string}
                            target="_blank"
                            rel="noreferrer"
                            className="font-sans text-[10px] font-extrabold text-orange hover:underline inline-flex items-center gap-0.5"
                          >
                            Proof <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap font-bold text-slate-700">
                      <span className="bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 font-mono text-navy">
                        {s.productCount} Products
                      </span>
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap font-mono font-extrabold text-navy">
                      {s.commissionRate}% Commission
                    </td>

                    <td className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                          s.status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : s.status === 'SUSPENDED'
                              ? 'bg-rose-50 text-rose-800 border-rose-300'
                              : 'bg-orange/10 text-orange border-orange/30'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        {s.status === 'APPROVED' && (
                          <Link
                            href={`/admin/products/new?shopId=${s.id}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-orange text-white hover:bg-orange/90 transition-colors shadow-2xs"
                          >
                            <Plus className="w-3.5 h-3.5" /> List Product
                          </Link>
                        )}
                        {s.status === 'APPROVED' ? (
                          <a
                            href={getStorefrontUrl(s.slug, s.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-navy/5 text-navy border border-navy/20 hover:bg-navy/10 hover:text-navy transition-colors shadow-2xs"
                          >
                            Visit Storefront ↗
                          </a>
                        ) : (
                          <span
                            title="Public storefront becomes live once shop status is APPROVED"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed"
                          >
                            Not Live Yet
                          </span>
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
    </div>
  );
}
