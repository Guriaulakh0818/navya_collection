'use client';

import { Suspense, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

import { Footer } from '@/components/layout/footer/Footer';
import { Header } from '@/components/layout/header/Header';
import { RefereePromoRibbon } from '@/features/referral/components/RefereePromoRibbon';
import { RefereeWelcomeModal } from '@/features/referral/components/RefereeWelcomeModal';
import { ReferralWelcomeModal } from '@/features/referral/components/ReferralWelcomeModal';
import { FloatingSocialProofToast } from '@/frontend/components/notifications/FloatingSocialProofToast';
import { OnScreenNotificationBanner } from '@/frontend/components/notifications/OnScreenNotificationBanner';
import { WebPushSubscriber } from '@/frontend/components/notifications/WebPushSubscriber';
import { useCurrentHostname } from '@/frontend/hooks/use-storefront-url';
import { isAdminHostname, isSellerHostname } from '@/shared/utils/domain-urls';

const SELLER_DASHBOARD_SUBDOMAIN_PREFIXES = [
  '/dashboard',
  '/analytics',
  '/finance',
  '/inventory',
  '/settings',
];

export default function SiteLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '';
  const hostname = useCurrentHostname();
  const isAdminRoute =
    pathname === '/admin' || pathname.startsWith('/admin/') || isAdminHostname(hostname);
  const isSellerPublicLanding =
    pathname === '/' ||
    pathname === '/register' ||
    pathname.startsWith('/become-seller') ||
    pathname.startsWith('/seller-agreement') ||
    pathname.startsWith('/login');
  const isSellerRoute =
    pathname === '/seller' ||
    pathname.startsWith('/seller/') ||
    SELLER_DASHBOARD_SUBDOMAIN_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    ) ||
    (isSellerHostname(hostname) && !isSellerPublicLanding);

  if (isAdminRoute || isSellerRoute) {
    return <main className="w-full max-w-full min-h-screen overflow-x-hidden">{children}</main>;
  }

  return (
    <>
      <OnScreenNotificationBanner />
      <Suspense fallback={null}>
        <RefereePromoRibbon />
      </Suspense>
      <Header />
      <main className="w-full max-w-full overflow-x-hidden">{children}</main>
      <Footer />
      <Suspense fallback={null}>
        <ReferralWelcomeModal />
        <RefereeWelcomeModal />
      </Suspense>
      <FloatingSocialProofToast />
      <WebPushSubscriber />
    </>
  );
}
