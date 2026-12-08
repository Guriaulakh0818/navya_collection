'use client';

import { Mail, MapPin, Phone, RefreshCw, ShieldCheck, Truck } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

import { BRAND_ASSETS } from '@/shared/config/brand-assets';

import { FooterNewsletter } from './FooterNewsletter';
import { FooterSocial } from './FooterSocial';
import { KnowAboutJiivaaKartBar } from './KnowAboutJiivaaKartBar';

export function Footer() {
  return (
    <footer className="bg-navy-900 text-white pt-12 sm:pt-16 pb-8 border-t border-navy-800 overflow-hidden">
      <div className="mx-auto max-w-[1440px] px-4 md:px-6">
        {/* Brand Value Props Banner (Desktop: 3 Columns Row, Mobile: Horizontal Swipe Slider with Arrows) */}
        <div className="relative pb-8 mb-8 border-b border-white/10">
          <div className="hidden md:grid md:grid-cols-3 gap-6">
            <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-white/5 border border-white/10">
              <div className="h-11 w-11 rounded-xl bg-orange/20 flex items-center justify-center text-orange shrink-0">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm">Pan-India Express Shipping</h4>
                <p className="text-xs text-white/70">Free shipping on orders above ₹999</p>
              </div>
            </div>

            <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-white/5 border border-white/10">
              <div className="h-11 w-11 rounded-xl bg-orange/20 flex items-center justify-center text-orange shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm">100% Guaranteed Quality</h4>
                <p className="text-xs text-white/70">Directly sourced & verified</p>
              </div>
            </div>

            <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-white/5 border border-white/10">
              <div className="h-11 w-11 rounded-xl bg-orange/20 flex items-center justify-center text-orange shrink-0">
                <RefreshCw className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm">Easy Returns & Replacements</h4>
                <p className="text-xs text-white/70">3-day return & 7-day exchange</p>
              </div>
            </div>
          </div>

          {/* Mobile Horizontal Swipe Slider with Left/Right Arrows */}
          <div className="block md:hidden">
            <div
              className="flex items-center justify-between gap-3 overflow-x-auto scrollbar-none snap-x snap-mandatory py-1 scroll-smooth"
              style={{ scrollbarWidth: 'none' }}
            >
              <div className="w-full shrink-0 snap-center flex items-center gap-3.5 p-4 rounded-2xl bg-white/5 border border-white/10">
                <div className="h-11 w-11 rounded-xl bg-orange/20 flex items-center justify-center text-orange shrink-0">
                  <Truck className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-xs sm:text-sm">Pan-India Express Shipping</h4>
                  <p className="text-[11px] sm:text-xs text-white/70">
                    Free shipping on orders above ₹999
                  </p>
                </div>
              </div>

              <div className="w-full shrink-0 snap-center flex items-center gap-3.5 p-4 rounded-2xl bg-white/5 border border-white/10">
                <div className="h-11 w-11 rounded-xl bg-orange/20 flex items-center justify-center text-orange shrink-0">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-xs sm:text-sm">100% Guaranteed Quality</h4>
                  <p className="text-[11px] sm:text-xs text-white/70">
                    Directly sourced & verified
                  </p>
                </div>
              </div>

              <div className="w-full shrink-0 snap-center flex items-center gap-3.5 p-4 rounded-2xl bg-white/5 border border-white/10">
                <div className="h-11 w-11 rounded-xl bg-orange/20 flex items-center justify-center text-orange shrink-0">
                  <RefreshCw className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-xs sm:text-sm">Easy Returns & Replacements</h4>
                  <p className="text-[11px] sm:text-xs text-white/70">
                    3-day return & 7-day exchange
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Main Footer Content */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 pb-8 sm:pb-12">
          {/* Brand Info - Hidden on mobile, visible on sm+ */}
          <div className="hidden sm:block sm:col-span-2 lg:col-span-4 space-y-4">
            <Link href="/" className="inline-flex items-center gap-3 group mb-2">
              <div className="relative w-10 h-10 rounded-full overflow-hidden border border-white/20 shadow-xs shrink-0 bg-white">
                <Image
                  src={BRAND_ASSETS.monogram}
                  alt="JiivaaKart"
                  fill
                  className="object-contain p-1"
                />
              </div>

              <div className="flex flex-col leading-none">
                <span className="font-heading text-xl font-bold tracking-wider text-white uppercase">
                  JIIVAAKART
                </span>
                <span className="font-heading text-[10px] font-extrabold tracking-[0.2em] text-orange uppercase mt-0.5">
                  STYLE THAT SPEAKS
                </span>
              </div>
            </Link>
            <p className="text-xs text-white/70 leading-relaxed max-w-sm">
              JiivaaKart is a fashion marketplace connecting customers across India with verified
              local clothing stores, designer boutiques, and regional apparel creators.
            </p>
            <div className="pt-2 space-y-2 text-xs text-white/80">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-orange shrink-0" />
                <span>India | jiivaakart.com</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-orange shrink-0" />
                <a
                  href="tel:+919053883125"
                  className="hover:text-orange transition-colors hover:underline"
                >
                  Customer Care: +91 9053883125
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-orange shrink-0" />
                <a
                  href="mailto:helpdesk@jiivaakart.com"
                  className="truncate hover:text-orange transition-colors hover:underline"
                >
                  helpdesk@jiivaakart.com
                </a>
              </div>
            </div>

            <div className="pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/50 mb-2.5">
                Follow Us
              </p>
              <FooterSocial />
            </div>
          </div>

          {/* Categories & Policies - 1 line (2 columns side-by-side) on mobile */}
          <div className="col-span-1 sm:col-span-2 lg:col-span-4 grid grid-cols-2 gap-4 sm:gap-6 lg:gap-8">
            {/* Categories */}
            <div>
              <h4 className="font-heading text-sm font-bold text-white tracking-normal mb-3 sm:mb-4">
                Categories
              </h4>
              <ul className="space-y-2 sm:space-y-2.5 text-xs text-white/80">
                <li>
                  <Link href="/category/women" className="hover:text-orange transition-colors">
                    Women&apos;s Collection
                  </Link>
                </li>
                <li>
                  <Link href="/category/men" className="hover:text-orange transition-colors">
                    Men&apos;s Collection
                  </Link>
                </li>
                <li>
                  <Link href="/category/kids" className="hover:text-orange transition-colors">
                    Kids&apos; Fashion &amp; Baby
                  </Link>
                </li>
                <li>
                  <Link href="/category" className="hover:text-orange transition-colors">
                    All Categories
                  </Link>
                </li>
                <li>
                  <Link href="/shop" className="hover:text-orange transition-colors">
                    Boutique Stores &amp; Artisans
                  </Link>
                </li>
              </ul>
            </div>

            {/* Company & Policies */}
            <div>
              <h4 className="font-heading text-sm font-bold text-white tracking-normal mb-3 sm:mb-4">
                Company &amp; Policies
              </h4>
              <ul className="space-y-2 sm:space-y-2.5 text-xs text-white/80">
                <li>
                  <Link href="/about" className="hover:text-orange transition-colors">
                    About Us
                  </Link>
                </li>
                <li>
                  <Link href="/blog" className="hover:text-orange transition-colors">
                    Blog &amp; Style Journal
                  </Link>
                </li>
                <li>
                  <Link href="/contact" className="hover:text-orange transition-colors">
                    Contact Us
                  </Link>
                </li>
                <li>
                  <Link href="/become-seller" className="hover:text-orange transition-colors">
                    Sell on JiivaaKart
                  </Link>
                </li>
                <li>
                  <Link href="/faq" className="hover:text-orange transition-colors">
                    FAQ &amp; Help Center
                  </Link>
                </li>
                <li>
                  <Link href="/shipping-policy" className="hover:text-orange transition-colors">
                    Shipping &amp; Delivery
                  </Link>
                </li>
                <li>
                  <Link href="/return-policy" className="hover:text-orange transition-colors">
                    Return &amp; Refund Policy
                  </Link>
                </li>
                <li>
                  <Link href="/privacy-policy" className="hover:text-orange transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/seller-agreement" className="hover:text-orange transition-colors">
                    Seller Agreement
                  </Link>
                </li>
                <li>
                  <Link href="/cancellation-policy" className="hover:text-orange transition-colors">
                    Cancellation Policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/terms-and-conditions"
                    className="hover:text-orange transition-colors"
                  >
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Newsletter */}
          <div className="col-span-1 sm:col-span-2 lg:col-span-4 space-y-5">
            <div>
              <h4 className="font-heading text-sm font-bold text-white tracking-normal mb-3 sm:mb-4">
                Join Our VIP Club
              </h4>
              <p className="text-xs text-white/80 mb-3 leading-relaxed">
                Subscribe for exclusive discount codes, early access to new launches & insider
                sales.
              </p>
              <FooterNewsletter />
            </div>

            {/* Mobile-only Social Links */}
            <div className="sm:hidden pt-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/50 mb-2">
                Follow JiivaaKart
              </p>
              <FooterSocial />
            </div>
          </div>
        </div>

        {/* Know About JiivaaKart (Ask AI Platforms) */}
        <KnowAboutJiivaaKartBar />

        {/* Footer Bottom */}
        <div className="pt-6 sm:pt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/70">
          <p className="text-center sm:text-left text-xs">
            © {new Date().getFullYear()} JiivaaKart Private Limited. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 sm:gap-3">
            <span className="bg-white/10 px-2.5 py-1 rounded text-xs font-medium text-white whitespace-nowrap">
              Razorpay Secured
            </span>
            <span className="bg-white/10 px-2.5 py-1 rounded text-xs font-medium text-white whitespace-nowrap">
              UPI / GPay / PhonePe
            </span>
            <span className="bg-white/10 px-2.5 py-1 rounded text-xs font-medium text-white whitespace-nowrap">
              COD Available
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
