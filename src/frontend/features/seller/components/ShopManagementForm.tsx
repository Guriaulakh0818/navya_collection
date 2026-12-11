'use client';

import {
  Building2,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Link as LinkIcon,
  MapPin,
  Palmtree,
  Phone,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Truck,
  Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';

import { DefaultProfileAvatarSilhouette } from '@/frontend/components/ui/default-profile-avatar';

export function ShopManagementForm() {
  const searchParams = useSearchParams();
  const tabParam = searchParams ? searchParams.get('tab') : null;

  const [activeTab, setActiveTab] = useState<
    'branding' | 'identity' | 'address' | 'kyc' | 'policies' | 'seo' | 'vacation'
  >('branding');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);
  const [uploadingComplianceField, setUploadingComplianceField] = useState<string | null>(null);
  const [turnoverReport, setTurnoverReport] = useState<{
    financialYearLabel: string;
    fySalesInr: number;
    warnThresholdInr: number;
    blockThresholdInr: number;
    percentOfCap: number;
    isSpecialState: boolean;
    status: 'OK' | 'WARNING' | 'LIMIT_REACHED';
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    shopId: '',
    name: '',
    ownerName: '',
    contactPerson: '',
    slug: '',
    logo: '',
    banner: '',
    description: '',
    phone: '',
    email: '',
    fullAddress: '',
    city: '',
    state: '',
    pincode: '',
    gstin: '',
    enrollmentId: '',
    panNumber: '',
    udyamNumber: '',
    enrollmentCertificateUrl: '',
    cancelledChequeUrl: '',
    digitalSignatureUrl: '',
    bankAccountHolder: '',
    bankAccountNumber: '',
    bankIfscCode: '',
    bankName: '',
    shippingPolicy: '',
    returnPolicy: '',
    metaTitle: '',
    metaDescription: '',
    isClosed: false,
    closedReason: 'Vacation',
    closedUntil: '',
    vacationMessage: '',
  });

  const fetchShopData = async () => {
    setIsLoading(true);
    try {
      let res = await fetch('/api/v1/seller/shop');
      let data = await res.json();
      if (!data.success || !data.data?.shop) {
        res = await fetch('/api/v1/seller/dashboard?fresh=true');
        data = await res.json();
      }
      if (data.success && data.data?.shop) {
        const s = data.data.shop;
        const p = data.data.sellerProfile || s.sellerProfile || {};
        const owner = data.data.owner || s.owner || {};
        const primaryPickup =
          s.pickupLocations?.find((pk: any) => pk.isPrimary) || s.pickupLocations?.[0];

        const initialContactName =
          primaryPickup?.contactName || owner.name || p.legalName || s.bankAccountHolder || '';

        setTurnoverReport(data.data.turnoverReport || null);

        setFormData({
          shopId: s.id || '',
          name: s.name || '',
          ownerName: owner.name || initialContactName,
          contactPerson: initialContactName,
          slug: s.slug || '',
          logo: s.logo || '',
          banner: s.banner || '',
          description: s.description || '',
          phone: s.phone || owner.mobile || '',
          email: s.email || owner.email || '',
          fullAddress: s.fullAddress || p.businessAddress || '',
          city: s.city || p.city || 'Hisar',
          state: s.state || p.state || 'Haryana',
          pincode: s.pincode || p.pincode || '125001',
          gstin: s.gstin || p.gstin || '',
          enrollmentId: s.enrollmentId || p.enrollmentId || '',
          panNumber: s.panNumber || p.panNumber || '',
          udyamNumber: s.udyamNumber || p.udyamNumber || '',
          enrollmentCertificateUrl: s.enrollmentCertificateUrl || p.enrollmentCertificateUrl || '',
          cancelledChequeUrl: s.cancelledChequeUrl || p.cancelledChequeUrl || '',
          digitalSignatureUrl: s.digitalSignatureUrl || p.digitalSignatureUrl || '',
          bankAccountHolder: s.bankAccountHolder || p.bankAccountHolder || '',
          bankAccountNumber: s.bankAccountNumber || p.bankAccountNumber || '',
          bankIfscCode: s.bankIfscCode || p.bankIfscCode || '',
          bankName: s.bankName || p.bankName || '',
          shippingPolicy:
            s.shippingPolicy ||
            'Standard Pan-India delivery within 3-5 business days via Shiprocket Express.',
          returnPolicy:
            s.returnPolicy ||
            '3-day returns and 7-day size replacements for unworn items with original tags intact.',
          metaTitle: s.metaTitle || `${s.name} | Luxury Ethnic Couture on JiivaaKart`,
          metaDescription: s.metaDescription || s.description || '',
          isClosed: s.isClosed || false,
          closedReason: s.closedReason || 'Vacation',
          closedUntil: s.closedUntil ? new Date(s.closedUntil).toISOString().split('T')[0] : '',
          vacationMessage:
            s.vacationMessage ||
            'Our boutique is temporarily closed for vacation. Orders will resume shortly!',
        });
      }
    } catch (err: any) {
      console.error('Failed to fetch shop details:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchShopData();
  }, []);

  useEffect(() => {
    if (tabParam) {
      const validTabs = ['branding', 'identity', 'address', 'kyc', 'policies', 'seo', 'vacation'];
      if (validTabs.includes(tabParam)) {
        setActiveTab(tabParam as any);
      }
    }
  }, [tabParam]);

  const showToast = (text: string, type: 'success' | 'error') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Image Upload Handler
  const handleImageUpload = async (file: File, type: 'logo' | 'banner') => {
    if (!file) return;

    if (type === 'logo') setIsUploadingLogo(true);
    else setIsUploadingBanner(true);

    try {
      const uploadFormData = new FormData();
      uploadFormData.append('file', file);
      uploadFormData.append('folder', 'seller_shops');

      const res = await fetch('/api/v1/upload', {
        method: 'POST',
        body: uploadFormData,
      });

      const data = await res.json();
      const uploadedItem = Array.isArray(data.data) ? data.data[0] : data.data;
      const imageUrl = uploadedItem?.secureUrl || uploadedItem?.url || data.secureUrl || data.url;

      if (data.success && imageUrl) {
        setFormData((prev) => ({
          ...prev,
          [type]: imageUrl,
        }));
        showToast(
          `${type === 'logo' ? 'Shop Logo' : 'Shop Banner'} uploaded to Cloudinary!`,
          'success',
        );
      } else {
        showToast(data.message || 'Failed to upload image.', 'error');
      }
    } catch (err: any) {
      showToast('Image upload failed. Please try again.', 'error');
    } finally {
      if (type === 'logo') setIsUploadingLogo(false);
      else setIsUploadingBanner(false);
    }
  };

  const handleComplianceDocUpload = async (
    file: File,
    field: 'digitalSignatureUrl' | 'enrollmentCertificateUrl' | 'cancelledChequeUrl',
    label: string,
  ) => {
    if (!file) return;
    setUploadingComplianceField(field);
    try {
      const uploadFormData = new FormData();
      uploadFormData.append('file', file);

      const res = await fetch('/api/v1/upload?folder=seller_shops', {
        method: 'POST',
        body: uploadFormData,
      });
      const data = await res.json();
      const uploadedItem = Array.isArray(data.data) ? data.data[0] : data.data;
      const fileUrl = uploadedItem?.secureUrl || uploadedItem?.url || data.secureUrl || data.url;

      if (data.success && fileUrl) {
        setFormData((prev) => ({ ...prev, [field]: fileUrl }));
        showToast(`${label} uploaded! Click Save Changes to persist.`, 'success');
      } else {
        showToast(data.message || `Failed to upload ${label}.`, 'error');
      }
    } catch {
      showToast(`Upload failed for ${label}. Please try again.`, 'error');
    } finally {
      setUploadingComplianceField(null);
    }
  };

  // Instant Vacation Mode Switcher
  const handleToggleVacationMode = async (newIsClosed: boolean) => {
    const updatedPayload = { ...formData, isClosed: newIsClosed };
    setFormData(updatedPayload);
    setIsSaving(true);
    try {
      const res = await fetch('/api/v1/seller/shop', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedPayload),
      });

      const data = await res.json();
      if (data.success) {
        showToast(
          newIsClosed
            ? 'Vacation Mode Activated! Public customer orders are now paused.'
            : 'Store Re-opened! Your shop is live and accepting customer orders.',
          'success',
        );
      } else {
        showToast(data.message || 'Failed to update store status.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'An error occurred while saving status.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Form Submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await fetch('/api/v1/seller/shop', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await res.json();
      if (data.success) {
        showToast('Shop branding, policies & SEO updated successfully!', 'success');
      } else {
        const firstFieldErr =
          data.errors && typeof data.errors === 'object'
            ? Object.values(data.errors).flat().find(Boolean)
            : null;
        showToast(
          (firstFieldErr as string) || data.message || 'Failed to update shop customization.',
          'error',
        );
      }
    } catch (err: any) {
      showToast(err.message || 'An error occurred while saving.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-12 text-center text-slate-400 flex items-center justify-center gap-2">
        <div className="w-5 h-5 border-2 border-navy border-t-transparent rounded-full animate-spin" />
        <span className="text-sm font-semibold">Loading Boutique Settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`p-4 rounded-xl text-xs font-bold flex items-center gap-2.5 shadow-md animate-in fade-in slide-in-from-top-2 ${
            toastMessage.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5 sm:gap-3">
            <Store className="w-5 h-5 sm:w-6 sm:h-6 text-navy shrink-0" />
            <span>Shop Customization & Settings</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1 leading-relaxed">
            Manage your boutique profile, shop URL, policies, KYC, and SEO settings.
          </p>
        </div>

        <a
          href={`/shop/${formData.slug}`}
          target="_blank"
          rel="noreferrer"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-navy font-extrabold border border-slate-200 rounded-xl text-xs whitespace-nowrap shrink-0 transition-all active:scale-95 shadow-xs"
        >
          <span>Preview Storefront</span>
          <ExternalLink className="w-3.5 h-3.5 text-navy shrink-0" />
        </a>
      </div>

      {/* Tab Navigation */}
      <div className="flex border-b border-slate-200 bg-slate-100/80 rounded-xl p-1 gap-1 max-w-full overflow-x-auto scrollbar-none">
        {[
          {
            id: 'branding',
            shortLabel: 'Branding',
            fullLabel: 'Branding & Images',
            icon: ImageIcon,
          },
          {
            id: 'identity',
            shortLabel: 'Shop URL',
            fullLabel: 'Identity & Unique URL',
            icon: LinkIcon,
          },
          { id: 'address', shortLabel: 'Address', fullLabel: 'Address & Contact', icon: MapPin },
          {
            id: 'kyc',
            shortLabel: 'KYC & Bank',
            fullLabel: 'KYC & Bank Payouts',
            icon: ShieldCheck,
          },
          { id: 'policies', shortLabel: 'Policies', fullLabel: 'Shop Policies', icon: Truck },
          { id: 'seo', shortLabel: 'SEO', fullLabel: 'SEO Metadata', icon: Globe },
          { id: 'vacation', shortLabel: 'Vacation', fullLabel: 'Vacation Mode', icon: Palmtree },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex-1 py-2.5 sm:py-3 px-2 sm:px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap ${
                isActive
                  ? 'bg-navy text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="hidden sm:inline">{tab.fullLabel}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Form Container */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-6 md:p-8 shadow-sm space-y-6"
      >
        {/* TAB 1: BRANDING & IMAGES */}
        {activeTab === 'branding' && (
          <div className="space-y-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-navy flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-orange" /> Shop Logo Avatar
            </h2>

            {/* Permanent Banner Display Badge */}
            <div className="p-4 rounded-2xl bg-orange/5 border border-orange/20 space-y-3">
              <div>
                <p className="text-xs font-extrabold text-navy">
                  Permanent Luxury Storefront Banner
                </p>
                <p className="text-[11px] text-slate-600 font-medium">
                  Every shop automatically displays the official luxury &quot;STYLE THAT
                  SPEAKS.&quot; brand background banner.
                </p>
              </div>
              <div className="relative w-full h-28 rounded-xl overflow-hidden border border-orange/20 shadow-xs">
                <Image
                  src="/images/default-shop-banner.png"
                  alt="Official Banner"
                  fill
                  sizes="(max-width: 768px) 100vw, 800px"
                  className="object-cover"
                />
              </div>
            </div>

            {/* Logo Upload & Tagline */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                  Boutique Logo Badge
                </label>
                <div className="relative w-28 h-28 bg-slate-100 border-2 border-slate-200 rounded-2xl overflow-hidden group flex items-center justify-center shadow-xs">
                  {formData.logo ? (
                    <Image
                      src={formData.logo}
                      alt="Logo"
                      width={112}
                      height={112}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <DefaultProfileAvatarSilhouette className="w-full h-full" />
                  )}
                  <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center cursor-pointer transition-all text-white">
                    <Upload className="w-5 h-5 text-white" />
                    <span className="text-[10px] font-bold mt-1 text-white">Upload Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.[0]) handleImageUpload(e.target.files[0], 'logo');
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="md:col-span-2 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                    Boutique Description & Story *
                  </label>
                  <textarea
                    rows={4}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Describe your heritage, bridal lehengas, silk sarees, and handcrafted collection."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-900 focus:border-navy focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: IDENTITY & UNIQUE URL */}
        {activeTab === 'identity' && (
          <div className="space-y-6">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
              <LinkIcon className="w-4 h-4 text-orange" /> Boutique Name & Unique Storefront URL
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Boutique Display Name *
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    const autoSlug = val
                      .toLowerCase()
                      .trim()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-+|-+$/g, '');
                    setFormData({ ...formData, name: val, slug: autoSlug });
                  }}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-orange focus:ring-2 focus:ring-orange/20 focus:outline-none font-bold shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Unique Shop URL Slug *
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center">
                  <span className="bg-slate-100 border border-b-0 sm:border-b sm:border-r-0 border-slate-200 px-3 py-2.5 sm:py-3 text-slate-500 font-mono text-[10px] sm:text-[11px] rounded-t-xl sm:rounded-t-none sm:rounded-l-xl truncate">
                    jiivaakart.com/shop/
                  </span>
                  <input
                    type="text"
                    value={formData.slug}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                      })
                    }
                    className="w-full bg-white border border-slate-200 rounded-b-xl sm:rounded-b-none sm:rounded-r-xl px-3 py-2.5 sm:py-3 text-orange font-mono font-extrabold focus:border-orange focus:ring-2 focus:ring-orange/20 focus:outline-none shadow-xs text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ADDRESS & CONTACT */}
        {activeTab === 'address' && (
          <div className="space-y-6">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
              <MapPin className="w-4 h-4 text-orange" /> Contact Information & Warehouse Address
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Shop Owner / Authorized Contact Person Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ramniwas Sharma"
                  value={formData.contactPerson}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      contactPerson: e.target.value,
                      ownerName: e.target.value,
                    })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-orange focus:outline-none font-bold shadow-xs"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  This owner name is synced with BharatShip / logistics pickup hubs, official
                  invoices, and vendor registry.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Support Email *
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-orange focus:outline-none font-semibold shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Contact Phone *
                </label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-orange focus:outline-none font-semibold shadow-xs"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Full Physical Warehouse Address *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Shop No. 1, Main Market Road, Mandi Adampur"
                  value={formData.fullAddress}
                  onChange={(e) => setFormData({ ...formData, fullAddress: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-orange focus:outline-none font-semibold shadow-xs"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Please include Shop/Plot/House number or Road name for automated BharatShip /
                  courier pickup dispatch approval.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  City *
                </label>
                <input
                  type="text"
                  value={formData.city}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-orange focus:outline-none font-semibold shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  State & Pincode *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={formData.state}
                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                    className="flex-1 bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-orange focus:outline-none font-semibold shadow-xs"
                  />
                  <input
                    type="text"
                    maxLength={6}
                    value={formData.pincode}
                    onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                    className="w-28 bg-white border border-slate-200 rounded-xl px-3 py-3 text-orange font-mono text-center font-bold shadow-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: KYC & BANK PAYOUTS */}
        {activeTab === 'kyc' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-orange" /> Seller Tax & Bank Payout Details
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Required for statutory compliance, GST/TCS documentation, and direct bank settlement
                payouts.
              </p>
            </div>

            <div
              className={`rounded-2xl border p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
                  (formData.gstin || '').trim().toUpperCase(),
                )
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}
            >
              <div>
                <p className="font-extrabold uppercase tracking-wider text-[11px]">
                  {/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
                    (formData.gstin || '').trim().toUpperCase(),
                  )
                    ? '✓ Pan-India Selling Enabled (GSTIN Active)'
                    : `⚠ Same-State Selling Only (${formData.state || 'Registered State'})`}
                </p>
                <p className="mt-1 font-medium opacity-90">
                  {/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
                    (formData.gstin || '').trim().toUpperCase(),
                  )
                    ? 'Customers across all Indian states can discover and order your products.'
                    : `Without a valid GSTIN, your products and orders are restricted strictly to customers inside ${formData.state || 'your registered state'}. Add your GSTIN below and save to unlock Pan-India selling.`}
                </p>
              </div>
            </div>

            {/* Non-GST Enrolment ID Missing Warning */}
            {!formData.gstin.trim() && !(formData.enrollmentId || '').trim() && (
              <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-950 space-y-1.5">
                <p className="font-black uppercase tracking-wider text-rose-900">
                  Action Required: Add Your 15-Digit GST Enrolment ID
                </p>
                <p className="text-[11px] leading-relaxed text-rose-900/90">
                  Under CBIC e-commerce rules for non-GST sellers, an Enrolment ID from the GST
                  Portal is required for intra-state selling and Bill of Supply invoicing. Generate
                  it free in 5 minutes at{' '}
                  <a
                    href="https://reg.gst.gov.in/registration/generateuid"
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold underline"
                  >
                    reg.gst.gov.in/registration/generateuid
                  </a>{' '}
                  and paste it below.
                </p>
              </div>
            )}

            {/* Annual FY Turnover Alert Bar */}
            {turnoverReport && !formData.gstin.trim() && (
              <div
                className={`rounded-2xl border p-4 text-xs space-y-2 ${
                  turnoverReport.status === 'LIMIT_REACHED'
                    ? 'bg-rose-50 border-rose-300 text-rose-950'
                    : turnoverReport.status === 'WARNING'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold uppercase tracking-wider">
                    {turnoverReport.financialYearLabel} Non-GST Turnover Tracker
                  </span>
                  <span className="font-mono font-bold">
                    ₹{Math.round(turnoverReport.fySalesInr).toLocaleString('en-IN')} / ₹
                    {Math.round(turnoverReport.blockThresholdInr).toLocaleString('en-IN')} (
                    {turnoverReport.percentOfCap}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/80 overflow-hidden border border-slate-200">
                  <div
                    className={`h-full transition-all ${
                      turnoverReport.status === 'LIMIT_REACHED'
                        ? 'bg-rose-600'
                        : turnoverReport.status === 'WARNING'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, turnoverReport.percentOfCap)}%` }}
                  />
                </div>
                <p className="text-[11px]">
                  {turnoverReport.status === 'LIMIT_REACHED'
                    ? `Annual threshold of ₹${(turnoverReport.blockThresholdInr / 100000).toFixed(0)} Lakh reached${turnoverReport.isSpecialState ? ' (Special Category State)' : ''}. New checkout orders are paused until you upload an active GSTIN above.`
                    : turnoverReport.status === 'WARNING'
                      ? `Approaching mandatory GST registration threshold (Warning at ₹${(turnoverReport.warnThresholdInr / 100000).toFixed(0)}L / Cap ₹${(turnoverReport.blockThresholdInr / 100000).toFixed(0)}L). Please apply for GSTIN soon.`
                      : `Your intra-state non-GST cap is ₹${(turnoverReport.blockThresholdInr / 100000).toFixed(0)} Lakh/FY${turnoverReport.isSpecialState ? ' (Special Category State)' : ''}.`}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
              {/* GSTIN */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  GSTIN Number (Required for Pan-India Selling)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 06AAAAA0000A1Z5"
                  maxLength={15}
                  value={formData.gstin}
                  onChange={(e) =>
                    setFormData({ ...formData, gstin: e.target.value.toUpperCase() })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-mono focus:border-orange focus:outline-none uppercase shadow-xs"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Leave empty only if selling within {formData.state || 'your state'} (Intra-State
                  only). Add GSTIN anytime to sell across India.
                </span>
              </div>

              {/* GST Portal Enrolment ID */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                    GST Enrolment ID {!formData.gstin.trim() ? '*' : '(Non-GST Only)'}
                  </label>
                  <a
                    href="https://reg.gst.gov.in/registration/generateuid"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[10px] font-bold text-orange hover:underline inline-flex items-center gap-1"
                  >
                    Generate on GST Portal <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <input
                  type="text"
                  placeholder="15-character Enrolment ID"
                  maxLength={15}
                  value={formData.enrollmentId}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      enrollmentId: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                    })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-mono focus:border-orange focus:outline-none uppercase shadow-xs"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Mandatory for Intra-State sellers without GSTIN: first 2 digits = State Code,
                  characters 3–12 = exact PAN match (1 Enrolment ID per PAN). Need help? Generate in
                  2 mins via PAN + OTP on{' '}
                  <a
                    href="https://reg.gst.gov.in/registration/generateuid"
                    target="_blank"
                    rel="noreferrer"
                    className="text-orange font-bold underline"
                  >
                    reg.gst.gov.in/registration/generateuid
                  </a>
                  .
                </span>
              </div>

              {/* Udyam Registration Number */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Udyam Registration Number (Optional MSME)
                </label>
                <input
                  type="text"
                  placeholder="e.g. UDYAM-HR-05-0012345"
                  maxLength={22}
                  value={formData.udyamNumber}
                  onChange={(e) =>
                    setFormData({ ...formData, udyamNumber: e.target.value.toUpperCase() })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-mono focus:border-orange focus:outline-none uppercase shadow-xs"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Optional MSME Udyam registration certificate number for non-GST / artisan sellers.
                </span>
              </div>

              {/* PAN Number */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Business / Proprietor PAN *
                </label>
                <input
                  type="text"
                  placeholder="e.g. ABCDE1234F"
                  maxLength={10}
                  value={formData.panNumber}
                  onChange={(e) =>
                    setFormData({ ...formData, panNumber: e.target.value.toUpperCase() })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-mono focus:border-orange focus:outline-none uppercase shadow-xs"
                />
              </div>

              {/* Beneficiary Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Bank Account Beneficiary Name *
                </label>
                <input
                  type="text"
                  placeholder="Name as registered with Bank"
                  value={formData.bankAccountHolder}
                  onChange={(e) => setFormData({ ...formData, bankAccountHolder: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-semibold focus:border-orange focus:outline-none shadow-xs"
                />
              </div>

              {/* Bank Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Bank Name &amp; Branch *
                </label>
                <input
                  type="text"
                  placeholder="e.g. HDFC Bank / SBI"
                  value={formData.bankName}
                  onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-semibold focus:border-orange focus:outline-none shadow-xs"
                />
              </div>

              {/* Bank Account Number */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Account Number *
                </label>
                <input
                  type="text"
                  placeholder="Bank Account Number"
                  value={formData.bankAccountNumber}
                  onChange={(e) => setFormData({ ...formData, bankAccountNumber: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-mono font-semibold focus:border-orange focus:outline-none shadow-xs"
                />
              </div>

              {/* IFSC Code */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Bank IFSC Code *
                </label>
                <input
                  type="text"
                  placeholder="e.g. HDFC0001234"
                  maxLength={11}
                  value={formData.bankIfscCode}
                  onChange={(e) =>
                    setFormData({ ...formData, bankIfscCode: e.target.value.toUpperCase() })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-mono focus:border-orange focus:outline-none uppercase shadow-xs"
                />
              </div>
            </div>

            {/* Compliance Documents & Digital Signature */}
            <div className="pt-2 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
                <FileText className="w-4 h-4 text-orange" />
                Invoice Signature &amp; Tax Proofs
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                {[
                  {
                    field: 'digitalSignatureUrl' as const,
                    label: 'Digital Signature (White BG)',
                    hint: 'Printed on customer Tax Invoices & Bills of Supply',
                  },
                  {
                    field: 'enrollmentCertificateUrl' as const,
                    label: 'Enrolment / GST Certificate',
                    hint: 'GST Portal Enrolment confirmation or GST certificate',
                  },
                  {
                    field: 'cancelledChequeUrl' as const,
                    label: 'Cancelled Cheque (Optional)',
                    hint: 'Helps fast-track bank verification & payouts',
                  },
                ].map((doc) => {
                  const currentUrl = formData[doc.field];
                  const isBusy = uploadingComplianceField === doc.field;
                  return (
                    <div
                      key={doc.field}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                    >
                      <div>
                        <p className="font-bold text-slate-900">{doc.label}</p>
                        <p className="text-[10px] text-slate-500 mt-0.5">{doc.hint}</p>
                      </div>
                      {currentUrl ? (
                        <div className="flex items-center justify-between gap-2 bg-white border border-emerald-200 rounded-xl px-3 py-2">
                          <a
                            href={currentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] font-bold text-emerald-700 hover:underline truncate inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            View Uploaded
                          </a>
                          <label className="text-[10px] font-bold text-orange cursor-pointer hover:underline">
                            {isBusy ? 'Uploading...' : 'Replace'}
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              className="hidden"
                              disabled={isBusy}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleComplianceDocUpload(file, doc.field, doc.label);
                              }}
                            />
                          </label>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2.5 text-[11px] font-bold text-slate-700 cursor-pointer hover:border-orange hover:text-orange transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          {isBusy ? 'Uploading...' : 'Upload Document'}
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            className="hidden"
                            disabled={isBusy}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleComplianceDocUpload(file, doc.field, doc.label);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Payout Information Note */}
            <div className="p-4 rounded-2xl bg-orange/5 border border-orange/20 text-xs text-slate-800 space-y-1">
              <div className="flex items-center gap-2 font-bold text-navy">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Automated Settlement Schedule: Weekly (T+7 Days)
              </div>
              <p className="text-[11px] text-slate-600">
                Net proceeds from completed and delivered orders (deducting the standard marketplace
                commission &amp; statutory 1% TCS) are credited directly to this bank account every
                week.
              </p>
            </div>
          </div>
        )}

        {/* TAB 5: BOUTIQUE POLICIES */}
        {activeTab === 'policies' && (
          <div className="space-y-6">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
              <Truck className="w-4 h-4 text-orange" /> Shipping & Return Policies
            </h2>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Shipping & Delivery Policy
                </label>
                <textarea
                  rows={3}
                  value={formData.shippingPolicy}
                  onChange={(e) => setFormData({ ...formData, shippingPolicy: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl p-3 text-slate-900 focus:border-orange focus:outline-none font-medium shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Return & Exchange Policy
                </label>
                <textarea
                  rows={3}
                  value={formData.returnPolicy}
                  onChange={(e) => setFormData({ ...formData, returnPolicy: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl p-3 text-slate-900 focus:border-orange focus:outline-none font-medium shadow-xs"
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: SEO METADATA */}
        {activeTab === 'seo' && (
          <div className="space-y-6">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
              <Globe className="w-4 h-4 text-orange" /> SEO Search Engine Optimization
            </h2>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  SEO Meta Title
                </label>
                <input
                  type="text"
                  value={formData.metaTitle}
                  onChange={(e) => setFormData({ ...formData, metaTitle: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-orange focus:outline-none font-semibold shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  SEO Meta Description
                </label>
                <textarea
                  rows={3}
                  value={formData.metaDescription}
                  onChange={(e) => setFormData({ ...formData, metaDescription: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl p-3 text-slate-900 focus:border-orange focus:outline-none font-medium shadow-xs"
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: VACATION & TEMPORARY CLOSURE MODE */}
        {activeTab === 'vacation' && (
          <div className="space-y-6">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
              <Palmtree className="w-5 h-5 text-orange" /> Temporary Store Closure & Vacation Mode
              Settings
            </h2>

            {/* Status Switcher Card */}
            <div
              className={`p-6 rounded-2xl border transition-all ${
                formData.isClosed
                  ? 'bg-orange/5 border-orange/20'
                  : 'bg-emerald-50/60 border-emerald-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-3 h-3 rounded-full ${formData.isClosed ? 'bg-orange animate-ping' : 'bg-emerald-500'}`}
                    />
                    <h3 className="font-black text-navy text-base">
                      {formData.isClosed
                        ? 'STORE IS TEMPORARILY CLOSED (VACATION MODE ACTIVE)'
                        : 'STORE IS ONLINE & ACCEPTING ORDERS'}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 font-medium mt-1">
                    {formData.isClosed
                      ? 'Public customer checkout is currently paused for your boutique items. Products will display a temporary closure notice until reopening.'
                      : 'Your products are live on the marketplace and customers can place orders.'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleToggleVacationMode(!formData.isClosed)}
                  className={`px-5 py-2.5 rounded-xl font-extrabold text-xs transition-all shadow-xs cursor-pointer disabled:opacity-50 ${
                    formData.isClosed
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-orange hover:bg-orange/90 text-white'
                  }`}
                >
                  {isSaving
                    ? 'Updating Status...'
                    : formData.isClosed
                      ? 'Re-open Store Now'
                      : 'Turn ON Vacation Mode'}
                </button>
              </div>
            </div>

            {/* Vacation Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs pt-2">
              <div>
                <label className="flex text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-orange" /> Reopening Date (Optional)
                </label>
                <input
                  type="date"
                  value={formData.closedUntil}
                  onChange={(e) => setFormData({ ...formData, closedUntil: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-semibold focus:border-orange focus:outline-none shadow-xs"
                />

                {/* Date Quick Presets */}
                <div className="flex items-center gap-2 mt-3">
                  <span className="text-[10px] text-slate-500 font-bold uppercase">Quick Set:</span>
                  {[3, 7, 14, 30].map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => {
                        const date = new Date();
                        date.setDate(date.getDate() + days);
                        setFormData({
                          ...formData,
                          isClosed: true,
                          closedUntil: date.toISOString().split('T')[0],
                        });
                      }}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-navy font-bold text-[10px] rounded-lg border border-slate-200 transition-all cursor-pointer"
                    >
                      +{days} Days
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Closure Reason
                </label>
                <select
                  value={formData.closedReason}
                  onChange={(e) => setFormData({ ...formData, closedReason: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-semibold focus:border-orange focus:outline-none shadow-xs cursor-pointer"
                >
                  <option value="Festival Vacation">Festival Vacation / Holidays</option>
                  <option value="Personal Leave">Personal Leave / Out of Station</option>
                  <option value="Store Renovation">Boutique Renovation & Stock Audit</option>
                  <option value="Inventory Restock">Inventory Restocking</option>
                  <option value="Emergency">Emergency / Illness</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Public Customer Announcement Notice *
                </label>
                <textarea
                  rows={3}
                  placeholder="e.g. Our boutique is closed for festive holidays until 15th Oct. Orders placed will be dispatched immediately upon reopening."
                  value={formData.vacationMessage}
                  onChange={(e) => setFormData({ ...formData, vacationMessage: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl p-3.5 text-slate-900 font-medium focus:border-orange focus:outline-none shadow-xs"
                />
              </div>
            </div>
          </div>
        )}

        {/* Submit Footer */}
        <div className="pt-6 border-t border-slate-200 flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto px-8 py-3.5 bg-orange hover:bg-orange/90 text-white font-extrabold text-xs rounded-xl shadow-md shadow-orange/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>{isSaving ? 'Saving Customizations...' : 'Save Boutique Customization'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
