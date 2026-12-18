'use client';

import {
  BarChart3,
  Boxes,
  Building2,
  CheckCircle2,
  Clock,
  Home,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Palmtree,
  Settings,
  ShoppingBag,
  Store,
  User,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

import { NotificationBell } from '@/components/notifications/NotificationBell';
import { SellerLanguageModal } from '@/frontend/features/seller/components/SellerLanguageModal';
import { SellerLanguagePill } from '@/frontend/features/seller/components/SellerLanguagePill';
import { SellerStatusView } from '@/frontend/features/seller/components/SellerStatusView';
import {
  SellerLanguageProvider,
  useSellerLanguage,
} from '@/frontend/features/seller/context/SellerLanguageContext';
import { useStorefrontHref } from '@/frontend/hooks/use-storefront-url';
import { useAuthStore, useCartStore, useWishlistStore } from '@/stores';

const SELLER_NAV = [
  { key: 'nav.dashboard', name: 'Dashboard', href: '/seller/dashboard', icon: LayoutDashboard },
  { key: 'nav.analytics', name: 'Sales Analytics', href: '/seller/analytics', icon: BarChart3 },
  {
    key: 'nav.payouts',
    name: 'Financial Payouts',
    href: '/seller/finance/payouts',
    icon: Landmark,
  },
  {
    key: 'nav.vacation',
    name: 'Apply Leave (Vacation)',
    href: '/seller/shop?tab=vacation',
    icon: Palmtree,
  },
  { key: 'nav.shop', name: 'Shop Customization', href: '/seller/shop', icon: Store },
  { key: 'nav.products', name: 'Products Catalog', href: '/seller/products', icon: ShoppingBag },
  { key: 'nav.inventory', name: 'Inventory & Stocks', href: '/seller/inventory', icon: Boxes },
  { key: 'nav.orders', name: 'Vendor Orders', href: '/seller/orders', icon: Package },
  { key: 'nav.profile', name: 'Merchant Profile', href: '/seller/profile', icon: User },
  { key: 'nav.settings', name: 'Settings & Bank', href: '/seller/settings', icon: Settings },
];

export default function SellerLayout({ children }: { children: React.ReactNode }) {
  return (
    <SellerLanguageProvider>
      <SellerLayoutInner>{children}</SellerLayoutInner>
    </SellerLanguageProvider>
  );
}

function SellerLayoutInner({ children }: { children: React.ReactNode }) {
  const { t } = useSellerLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sellerData, setSellerData] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const storeHomeHref = useStorefrontHref('/');
  const storefrontShopHref = useStorefrontHref(
    sellerData?.shop?.slug ? `/shop/${sellerData.shop.slug}` : '/shop',
  );

  const fetchSellerStatus = async () => {
    try {
      const res = await fetch('/api/v1/seller/status');
      const data = await res.json();
      if (data.success) {
        setSellerData(data.data);
      } else {
        setSellerData(null);
      }
    } catch {
      setSellerData(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setSidebarOpen(false);
    fetchSellerStatus();
  }, [pathname]);

  const handleLogout = async () => {
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    useAuthStore.getState().logout();
    try {
      useCartStore.getState().resetLocalCart();
    } catch {}
    try {
      useWishlistStore.getState().resetLocalWishlist();
    } catch {}
    window.location.href = '/login';
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-slate-700 gap-3">
        <div className="w-6 h-6 border-2 border-navy border-t-transparent rounded-full animate-spin" />
        <span className="text-sm font-semibold">Authenticating Merchant Portal...</span>
      </div>
    );
  }

  // If user has submitted a seller application but is pending approval
  if (sellerData && !sellerData.isApproved) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 p-4 sm:p-6 flex flex-col justify-center items-center">
        <div className="w-full max-w-4xl">
          <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-4">
            <h1 className="text-xl font-extrabold text-navy flex items-center gap-2">
              <Store className="w-6 h-6 text-orange" />
              JiivaaKart Merchant Portal
            </h1>
            <div className="flex items-center gap-3">
              <Link
                href={storeHomeHref}
                className="text-xs text-navy hover:text-orange flex items-center gap-1 font-bold"
              >
                <Home className="w-4 h-4" /> JiivaaKart Home
              </Link>
              <button
                onClick={handleLogout}
                className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1 font-bold cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-rose-600" /> Sign Out
              </button>
            </div>
          </div>

          <SellerStatusView
            statusData={sellerData}
            onRefresh={fetchSellerStatus}
            onStartNew={() => router.push('/become-seller')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-background text-brand-foreground">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden print:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col w-64 bg-white border-r border-slate-200 transition-transform duration-300 lg:translate-x-0 print:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between px-6 border-b border-slate-200 bg-slate-50/50">
          <Link
            href="/seller/dashboard"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-2"
          >
            <Building2 className="w-6 h-6 text-navy" />
            <span className="font-extrabold text-navy text-lg tracking-tight">Merchant Portal</span>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-500 hover:text-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Merchant Info Pill */}
        <div className="p-4 mx-4 my-4 shrink-0 rounded-xl bg-slate-100/80 border border-slate-200">
          <span className="text-xs font-bold text-slate-900 block truncate">
            {sellerData?.shop?.name || 'JiivaaKart Merchant Shop'}
          </span>
          <span className="text-[10px] text-emerald-600 font-mono mt-0.5 flex items-center gap-1 font-semibold">
            <CheckCircle2 className="w-3 h-3 text-emerald-500" />
            VERIFIED MERCHANT
          </span>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto space-y-1.5 px-4 pb-6">
          {SELLER_NAV.map((item) => {
            const Icon = item.icon;
            const shortHref = item.href.replace(/^\/seller/, '') || '/';
            const matchesBasePath = (target: string) =>
              pathname === target ||
              (target !== '/seller/dashboard' &&
                target !== '/dashboard' &&
                pathname.startsWith(target));

            let isActive = false;
            if (item.href === '/seller/shop?tab=vacation') {
              isActive =
                (pathname === '/seller/shop' || pathname === '/shop') &&
                typeof window !== 'undefined' &&
                window.location.search.includes('tab=vacation');
            } else if (item.href === '/seller/shop') {
              isActive =
                (pathname === '/seller/shop' || pathname === '/shop') &&
                (typeof window === 'undefined' || !window.location.search.includes('tab=vacation'));
            } else {
              isActive = matchesBasePath(item.href) || matchesBasePath(shortHref);
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition-all ${
                  isActive
                    ? 'bg-navy text-white shadow-md shadow-navy/20'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t(item.key, item.name)}</span>
              </Link>
            );
          })}
        </nav>

        <div className="shrink-0 p-4 border-t border-slate-200 bg-slate-50/70">
          <Link
            href={storeHomeHref}
            onClick={() => setSidebarOpen(false)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-navy border border-slate-200 text-xs font-extrabold transition-colors shadow-2xs"
          >
            <Home className="w-4 h-4 text-orange shrink-0" />
            <span>{t('nav.backToHome', 'JiivaaKart Home')}</span>
          </Link>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="lg:pl-64 flex flex-col min-h-screen print:pl-0">
        {/* First-time Language Selection Modal */}
        <SellerLanguageModal />

        {/* Top Header */}
        {/* Top Merchant Header Bar */}
        <header className="h-16 bg-white/95 border-b border-slate-200 sticky top-0 z-30 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between shadow-xs print:hidden">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-6 h-6" />
            </button>

            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs text-slate-600 font-medium">
                Store:{' '}
                <strong className="text-navy font-extrabold">
                  {sellerData?.shop?.name || 'My Boutique Shop'}
                </strong>
              </span>
              <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 ml-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />{' '}
                {t('nav.activeVendor', 'ACTIVE VENDOR')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Language Switcher Pill */}
            <SellerLanguagePill />

            <Link
              href="/seller/products/new"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-orange hover:bg-orange/90 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{t('nav.addProduct', '+ Add Product')}</span>
            </Link>

            <Link
              href={storeHomeHref}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-navy font-extrabold text-xs rounded-xl border border-slate-200 transition-colors"
              title="Back to JiivaaKart Store Home"
            >
              <Home className="w-3.5 h-3.5 text-orange shrink-0" />
              <span className="hidden md:inline">{t('nav.home', 'Home')}</span>
            </Link>

            <Link
              href={storefrontShopHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-navy hover:text-orange font-bold hidden sm:flex items-center gap-1 transition-colors bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200"
            >
              <span>{t('nav.viewStorefront', 'View Storefront')}</span> ↗
            </Link>

            <NotificationBell userId={sellerData?.userId} />

            <button
              onClick={handleLogout}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-600" />
              <span className="hidden sm:inline">{t('nav.signOut', 'Sign Out')}</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 print:p-0">{children}</main>
      </div>
    </div>
  );
}
