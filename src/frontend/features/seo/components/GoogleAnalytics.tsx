'use client';

import Script from 'next/script';

import type { AnalyticsProps } from '../types/seo.types';

export function GoogleAnalytics({ gaMeasurementId, gtmId, clarityId }: AnalyticsProps) {
  const gaId = gaMeasurementId || process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  // Note: GTM is natively embedded in <head> inside RootLayout for 100% Google Tag Manager compliance.
  // gtmId prop is kept here for targeted custom overrides only.
  const gtm = gtmId;
  const clarity = clarityId || process.env.NEXT_PUBLIC_CLARITY_ID;

  return (
    <>
      {/* Google Tag Manager */}
      {gtm && (
        <Script
          id="gtm-script"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
            new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
            j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
            'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
            })(window,document,'script','dataLayer','${gtm}');`,
          }}
        />
      )}

      {/* Google Analytics 4 (GA4) */}
      {gaId && (
        <>
          <Script
            strategy="afterInteractive"
            src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
          />
          <Script
            id="ga4-script"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', '${gaId}', {
                  page_path: window.location.pathname,
                });
              `,
            }}
          />
        </>
      )}

      {/* Microsoft Clarity */}
      {clarity && (
        <Script
          id="clarity-script"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              (function(c,l,a,r,i,t,y){
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
              })(window, document, "clarity", "script", "${clarity}");
            `,
          }}
        />
      )}
    </>
  );
}
