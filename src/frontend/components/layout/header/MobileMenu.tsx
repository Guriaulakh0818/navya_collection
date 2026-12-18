'use client';

import {
  Baby,
  ChevronRight,
  Coins,
  Gift,
  Grid,
  Home,
  PhoneCall,
  Shirt,
  ShoppingBag,
  Sparkles,
  Store,
  User,
  X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import Link from 'next/link';

import { useRewardsSettings } from '@/frontend/features/rewards/hooks/useRewardsSettings';
import { useCurrentHostname } from '@/frontend/hooks/use-storefront-url';
import { REWARDS_CONFIG } from '@/shared/config/rewards.config';
import { resolveStorefrontHref } from '@/shared/utils/domain-urls';
import { useAuthStore } from '@/stores';

import { HeaderLogo } from './HeaderLogo';

type MobileMenuProps = {
  open: boolean;
  onClose: () => void;
};

export function MobileMenu({ open, onClose }: MobileMenuProps) {
  const { settings } = useRewardsSettings();
  const user = useAuthStore((s) => s.user);
  const hostname = useCurrentHostname();
  const storefrontHref = (path: string) => resolveStorefrontHref(path, hostname);
  const [selectedItem, setSelectedItem] = useState<string>('Home');
  const [mounted, setMounted] = useState(() => typeof window !== 'undefined');

  useEffect(() => {
    setMounted(true);
  }, []);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    };
  }, [open]);

  if (!open || !mounted) return null;

  const userRole = String(user?.role || '').toUpperCase();
  const isVerifiedSeller = Boolean(
    mounted &&
    user &&
    (['SELLER', 'OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(userRole) ||
      Boolean((user as any)?.shopName || (user as any)?.shop)),
  );

  const shopName =
    (user as any)?.shopName ||
    (user as any)?.shop?.name ||
    (userRole === 'OWNER' || userRole === 'ADMIN' ? 'JiivaaKart Boutique' : 'My Boutique');

  const menuItems = [
    { label: 'Home', href: storefrontHref('/'), icon: Home },
    { label: 'Shop', href: storefrontHref('/shop'), icon: ShoppingBag },
    {
      label: `Refer & Earn (₹${settings.referralRefereeDiscountInr})`,
      href: storefrontHref('/referral'),
      icon: Gift,
      badge: `Flat ₹${settings.referralRefereeDiscountInr} OFF`,
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300 font-black',
      highlight: true,
    },
    {
      label: 'Jiivaa VIP Rewards',
      href: storefrontHref('/account/rewards'),
      icon: Coins,
      badge: 'Coins & VIP',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300 font-black',
      highlight: true,
    },
    { label: 'Categories', href: storefrontHref('/category'), icon: Grid },
    { label: '  • Spotlight', href: storefrontHref('/category/spotlight'), icon: Sparkles },
    { label: '  • Men Wear', href: storefrontHref('/category/men'), icon: Shirt },
    { label: '  • Women Wear', href: storefrontHref('/category/women'), icon: Shirt },
    { label: '  • Kids Wear', href: storefrontHref('/category/kids'), icon: Baby },
    { label: '  • Shops & Boutiques', href: storefrontHref('/shop'), icon: Store },
    isVerifiedSeller
      ? { label: 'Seller Dashboard', href: '/seller/dashboard', icon: Store }
      : { label: 'Become a Seller', href: '/become-seller', icon: Store },
    { label: 'My Account', href: storefrontHref(user ? '/account' : '/login'), icon: User },
    { label: 'Contact Us', href: storefrontHref('/contact'), icon: PhoneCall },
  ];

  return createPortal(
    <div className="fixed inset-0 z-[999999] lg:hidden flex justify-end animate-in fade-in duration-200">
      {/* Dark Overlay Background - Clicking outside closes menu */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity cursor-pointer"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-In Menu Drawer from Right */}
      <div className="relative w-[85%] max-w-[360px] bg-white h-[100dvh] max-h-[100dvh] flex flex-col justify-between p-4 sm:p-5 overflow-hidden select-none shadow-2xl z-10 animate-in slide-in-from-right duration-300">
        {/* 1. TOP HEADER ROW */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
          <HeaderLogo />

          <button
            onClick={onClose}
            className="p-1.5 text-slate-600 hover:text-navy transition-colors cursor-pointer rounded-full hover:bg-slate-100 active:scale-95"
            aria-label="Close menu"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* 2. NAVIGATION OPTIONS */}
        <div className="flex-1 py-3 space-y-1.5 overflow-y-auto min-h-0 scrollbar-thin">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isSelected = selectedItem === item.label;

            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => {
                  setSelectedItem(item.label);
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-navy/10 text-navy font-extrabold shadow-xs'
                    : item.highlight
                      ? 'bg-gradient-to-r from-orange/10 via-amber-500/10 to-transparent text-navy hover:bg-orange/15 border border-orange/20 shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-navy'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 ${
                      isSelected
                        ? 'text-navy'
                        : item.highlight
                          ? 'text-orange animate-pulse'
                          : 'text-slate-400'
                    }`}
                  />
                  <span className={item.highlight ? 'font-extrabold text-navy' : ''}>
                    {item.label}
                  </span>
                </div>
                {item.badge ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border shrink-0 ${item.badgeClass}`}
                  >
                    {item.badge}
                  </span>
                ) : (
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                )}
              </Link>
            );
          })}
        </div>

        {/* 3. BOTTOM CTA BUTTONS */}
        <div className="space-y-2 shrink-0 pt-3 border-t border-slate-100">
          {isVerifiedSeller && (
            <Link
              href="/seller/dashboard"
              onClick={onClose}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-orange hover:bg-orange-600 text-white shadow-md transition-all active:scale-[0.98]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4 text-white" />
                </div>
                <div className="text-left min-w-0">
                  <div className="text-[11px] font-black uppercase tracking-wider leading-tight">
                    Seller Dashboard
                  </div>
                  <div className="text-xs font-semibold text-white/95 truncate leading-tight mt-0.5">
                    {shopName}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-white/70 shrink-0 ml-1.5" />
            </Link>
          )}

          <Link
            href={storefrontHref(user ? '/account' : '/login')}
            onClick={onClose}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-navy hover:bg-navy-800 text-white shadow-md transition-all active:scale-[0.98]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <User className="w-4 h-4 text-white" />
              </div>
              <div className="text-left min-w-0">
                <div className="text-[11px] font-black uppercase tracking-wider leading-tight">
                  {user ? 'My Account' : 'Sign In'}
                </div>
                <div className="text-xs font-semibold text-white/95 truncate leading-tight mt-0.5">
                  {user
                    ? user.name || user.mobile || user.email || 'Customer Profile'
                    : 'Login / Register with OTP'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/70 shrink-0 ml-1.5" />
          </Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}
