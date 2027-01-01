'use client';

import { Mail, MapPin, Phone } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

import { useCurrentHostname } from '@/frontend/hooks/use-storefront-url';
import { BRAND_ASSETS } from '@/shared/config/brand-assets';
import { resolveStorefrontHref } from '@/shared/utils/domain-urls';

import { FooterNewsletter } from './FooterNewsletter';
import { FooterSocial } from './FooterSocial';
import { KnowAboutJiivaaKartBar } from './KnowAboutJiivaaKartBar';

export function Footer() {
  const hostname = useCurrentHostname();
  const storefrontHref = (path: string) => resolveStorefrontHref(path, hostname);

  const policyLinks = [
    { href: storefrontHref('/privacy-policy'), label: 'Privacy Policy' },
    { href: storefrontHref('/terms-and-conditions'), label: 'Terms' },
    { href: storefrontHref('/shipping-policy'), label: 'Shipping' },
    { href: storefrontHref('/return-policy'), label: 'Returns' },
    { href: storefrontHref('/cancellation-policy'), label: 'Cancellation' },
    { href: '/seller-agreement', label: 'Seller Agreement' },
    { href: storefrontHref('/delete-account'), label: 'Delete Account' },
  ];

  return (
    <footer className="bg-navy-900 text-white pt-6 sm:pt-7 pb-4 border-t border-navy-800 overflow-hidden">
      <div className="mx-auto max-w-[1440px] px-4 md:px-6">
        {/* Compact Main Footer Grid (~55% reduced vertical footprint) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-5 sm:gap-6 pb-4 sm:pb-5">
          {/* Col 1: Brand + Inline Contact + Follow Us (Hidden on narrow mobile, compact strip below) */}
          <div className="hidden sm:flex sm:col-span-2 lg:col-span-4 flex-col justify-between space-y-2.5">
            <div className="space-y-2">
              <Link href={storefrontHref('/')} className="inline-flex items-center gap-2.5 group">
                <div className="relative w-8 h-8 rounded-full overflow-hidden border border-white/20 shadow-xs shrink-0 bg-white">
                  <Image
                    src={BRAND_ASSETS.monogram}
                    alt="JiivaaKart"
                    fill
                    className="object-contain p-0.5"
                  />
                </div>
                <div className="flex flex-col leading-none">
                  <span className="font-heading text-base font-bold tracking-wider text-white uppercase">
                    JIIVAAKART
                  </span>
                  <span className="font-heading text-[9px] font-extrabold tracking-[0.18em] text-orange uppercase mt-0.5">
                    STYLE THAT SPEAKS
                  </span>
                </div>
              </Link>

              <p className="text-[11px] text-white/70 leading-snug max-w-sm">
                Connecting shoppers across India with verified local boutiques &amp; designer
                stores.
              </p>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/80">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-orange shrink-0" />
                  <span>India</span>
                </span>
                <a
                  href="tel:+919053883125"
                  className="inline-flex items-center gap-1 hover:text-orange transition-colors"
                >
                  <Phone className="h-3.5 w-3.5 text-orange shrink-0" />
                  <span>+91 9053883125</span>
                </a>
                <a
                  href="mailto:helpdesk@jiivaakart.com"
                  className="inline-flex items-center gap-1 truncate hover:text-orange transition-colors"
                >
                  <Mail className="h-3.5 w-3.5 text-orange shrink-0" />
                  <span>helpdesk@jiivaakart.com</span>
                </a>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/50 shrink-0">
                Follow
              </span>
              <FooterSocial />
            </div>
          </div>

          {/* Col 2: Quick Categories & Company (Compact 2-column grid, 5 rows max) */}
          <div className="col-span-1 sm:col-span-1 lg:col-span-4 grid grid-cols-2 gap-4 sm:gap-5">
            <div>
              <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-white/90 mb-2">
                Shop
              </h4>
              <ul className="space-y-1 text-xs text-white/75">
                <li>
                  <Link
                    href={storefrontHref('/category/women')}
                    className="hover:text-orange transition-colors"
                  >
                    Women&apos;s Collection
                  </Link>
                </li>
                <li>
                  <Link
                    href={storefrontHref('/category/men')}
                    className="hover:text-orange transition-colors"
                  >
                    Men&apos;s Collection
                  </Link>
                </li>
                <li>
                  <Link
                    href={storefrontHref('/category/kids')}
                    className="hover:text-orange transition-colors"
                  >
                    Kids &amp; Baby
                  </Link>
                </li>
                <li>
                  <Link
                    href={storefrontHref('/category')}
                    className="hover:text-orange transition-colors"
                  >
                    All Categories
                  </Link>
                </li>
                <li>
                  <Link
                    href={storefrontHref('/shop?view=shops')}
                    className="hover:text-orange transition-colors"
                  >
                    Partner Boutiques
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-white/90 mb-2">
                Explore
              </h4>
              <ul className="space-y-1 text-xs text-white/75">
                <li>
                  <Link
                    href={storefrontHref('/about')}
                    className="hover:text-orange transition-colors"
                  >
                    About Us
                  </Link>
                </li>
                <li>
                  <Link
                    href={storefrontHref('/about#how-it-works')}
                    className="hover:text-orange transition-colors"
                  >
                    How JiivaaKart Works
                  </Link>
                </li>
                <li>
                  <Link
                    href={storefrontHref('/about#why-jiivaakart')}
                    className="hover:text-orange transition-colors"
                  >
                    Why Shop on JiivaaKart?
                  </Link>
                </li>
                <li>
                  <Link
                    href={storefrontHref('/blog')}
                    className="hover:text-orange transition-colors"
                  >
                    Style Journal &amp; Blog
                  </Link>
                </li>
                <li>
                  <Link href="/become-seller" className="hover:text-orange transition-colors">
                    Become a Seller
                  </Link>
                </li>
                <li>
                  <Link
                    href={storefrontHref('/faq')}
                    className="hover:text-orange transition-colors"
                  >
                    FAQ &amp; Help
                  </Link>
                </li>
                <li>
                  <Link
                    href={storefrontHref('/contact')}
                    className="hover:text-orange transition-colors"
                  >
                    Contact Us
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Col 3: Compact VIP Club + Inline AI Row + Mobile Social */}
          <div className="col-span-1 sm:col-span-1 lg:col-span-4 space-y-2.5">
            <div>
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-white/90">
                  Join Our VIP Club
                </h4>
                <span className="text-[10px] text-orange font-semibold hidden sm:inline">
                  Exclusive drops &amp; offers
                </span>
              </div>
              <FooterNewsletter />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <KnowAboutJiivaaKartBar />

              <div className="sm:hidden">
                <FooterSocial />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Legal Links, Copyright & Payment Strip */}
        <div className="pt-3 border-t border-white/10 space-y-2 text-[11px] text-white/65">
          <div className="flex flex-wrap items-center justify-center sm:justify-between gap-x-3 gap-y-1.5">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1">
              {policyLinks.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="hover:text-orange transition-colors whitespace-nowrap"
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <span className="bg-white/10 px-2 py-0.5 rounded text-[10px] font-medium text-white whitespace-nowrap">
                Razorpay Secured
              </span>
              <span className="bg-white/10 px-2 py-0.5 rounded text-[10px] font-medium text-white whitespace-nowrap">
                UPI / GPay / PhonePe
              </span>
              <span className="bg-white/10 px-2 py-0.5 rounded text-[10px] font-medium text-white whitespace-nowrap">
                COD Available
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-1 text-[11px] text-white/55">
            <p>© {new Date().getFullYear()} JiivaaKart Private Limited. All rights reserved.</p>
            <div className="flex sm:hidden items-center gap-3 text-[10px] text-white/70">
              <a href="tel:+919053883125" className="hover:text-orange">
                +91 9053883125
              </a>
              <span>•</span>
              <a href="mailto:helpdesk@jiivaakart.com" className="hover:text-orange">
                helpdesk@jiivaakart.com
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
