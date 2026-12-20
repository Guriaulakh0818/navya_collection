import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { DM_Sans } from 'next/font/google';
import Script from 'next/script';

import './globals.css';

import SiteLayout from '@/components/layout';
import { NavigationProgressBar } from '@/components/ui/NavigationProgressBar';
import {
  generateOrganizationSchema,
  generateWebSiteSchema,
  GoogleAnalytics,
  JsonLd,
  MetaPixel,
  SEO_CONSTANTS,
} from '@/features/seo';
import { AppProvider } from '@/providers';
import { AuthProvider } from '@/providers/auth-provider';
import { CartSyncProvider } from '@/providers/cart-sync-provider';
import { QueryProvider } from '@/providers/query-provider';
import { ThemeProvider } from '@/providers/theme-provider';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
  adjustFontFallback: false,
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FFFFFF' },
    { media: '(prefers-color-scheme: dark)', color: '#183A73' },
  ],
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL(SEO_CONSTANTS.SITE_URL),
  title: {
    default: SEO_CONSTANTS.DEFAULT_TITLE,
    template: SEO_CONSTANTS.TITLE_TEMPLATE,
  },
  description: SEO_CONSTANTS.DEFAULT_DESCRIPTION,
  keywords: SEO_CONSTANTS.DEFAULT_KEYWORDS,
  authors: [{ name: 'JiivaaKart', url: SEO_CONSTANTS.SITE_URL }],
  creator: 'JiivaaKart',
  publisher: 'JiivaaKart',
  applicationName: 'JiivaaKart',
  alternates: {
    canonical: '/',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-48x48.png', sizes: '48x48', type: 'image/png' },
      { url: '/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
      { url: '/favicon-144x144.png', sizes: '144x144', type: 'image/png' },
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/manifest.webmanifest',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: SEO_CONSTANTS.SITE_URL,
    siteName: SEO_CONSTANTS.SITE_NAME,
    title: SEO_CONSTANTS.DEFAULT_TITLE,
    description: SEO_CONSTANTS.DEFAULT_DESCRIPTION,
    images: [
      {
        url: SEO_CONSTANTS.DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: SEO_CONSTANTS.SITE_NAME,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SEO_CONSTANTS.DEFAULT_TITLE,
    description: SEO_CONSTANTS.DEFAULT_DESCRIPTION,
    images: [SEO_CONSTANTS.DEFAULT_OG_IMAGE],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const orgSchema = generateOrganizationSchema();
  const siteSchema = generateWebSiteSchema();
  const metaPixelId = /^\d{8,20}$/.test(String(process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim())
    ? String(process.env.NEXT_PUBLIC_META_PIXEL_ID).trim()
    : '1162893789777583';

  return (
    <html
      lang="en"
      className={`${dmSans.variable} font-sans overflow-x-hidden max-w-full`}
      suppressHydrationWarning
    >
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png" />
        <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png" />
        <link rel="icon" type="image/png" sizes="144x144" href="/favicon-144x144.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192x192.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://res.cloudinary.com" />
        <link rel="dns-prefetch" href="https://www.googletagmanager.com" />
        <link rel="dns-prefetch" href="https://cdn-in.pagesense.io" />
        <link rel="dns-prefetch" href="https://connect.facebook.net" />
        <JsonLd data={[orgSchema, siteSchema]} />
        {/* Meta Pixel Code */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function(w,d,pid){
                var host=(w.location&&w.location.hostname||'').toLowerCase();
                var path=(w.location&&w.location.pathname||'').toLowerCase();
                if(host.indexOf('admin.')===0||host.indexOf('seller.')===0||path==='/admin'||path.indexOf('/admin/')===0||path==='/seller'||path.indexOf('/seller/')===0){return;}
                !function(f,b,e,v,n,t,s)
                {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
                n.callMethod.apply(n,arguments):n.queue.push(arguments)};
                if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
                n.queue=[];t=b.createElement(e);t.async=!0;
                t.src=v;s=b.getElementsByTagName(e)[0];
                s.parentNode.insertBefore(t,s)}(w,d,'script',
                'https://connect.facebook.net/en_US/fbevents.js');
                fbq('init', pid);
                fbq('track', 'PageView');
              })(window,document,'${metaPixelId}');
            `,
          }}
        />
      </head>
      <body
        className="min-h-screen bg-background font-sans text-foreground antialiased overflow-x-hidden max-w-full"
        suppressHydrationWarning
      >
        {/* Google Tag Manager & Meta Pixel (noscript) */}
        <noscript>
          <iframe
            src={`https://www.googletagmanager.com/ns.html?id=${process.env.NEXT_PUBLIC_GTM_ID || 'GTM-TWJMWV4R'}`}
            height="0"
            width="0"
            style={{ display: 'none', visibility: 'hidden' }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            height="1"
            width="1"
            style={{ display: 'none' }}
            src={`https://www.facebook.com/tr?id=${metaPixelId}&ev=PageView&noscript=1`}
            alt=""
          />
        </noscript>
        <Suspense fallback={null}>
          <NavigationProgressBar />
        </Suspense>
        <GoogleAnalytics
          gaMeasurementId={process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || 'G-Z60T8WT006'}
        />
        <Suspense fallback={null}>
          <MetaPixel />
        </Suspense>
        {/* Defer non-critical third-party analytics until browser is idle */}
        <Script
          id="pagesenseCode"
          strategy="lazyOnload"
          src="https://cdn-in.pagesense.io/js/navyacollectionstore/4c4aaf7cc3364a39b33e4745265e2356.js"
        />
        <Script
          id="gtm-datalayer-init"
          strategy="lazyOnload"
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
            `,
          }}
        />
        <Script
          id="gtm-loader"
          strategy="lazyOnload"
          src={`https://www.googletagmanager.com/gtm.js?id=${process.env.NEXT_PUBLIC_GTM_ID || 'GTM-TWJMWV4R'}`}
        />
        <AuthProvider>
          <QueryProvider>
            <ThemeProvider>
              <CartSyncProvider>
                <AppProvider>
                  <SiteLayout>{children}</SiteLayout>
                </AppProvider>
              </CartSyncProvider>
            </ThemeProvider>
          </QueryProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
