import { FileText, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { Metadata } from 'next';
import Link from 'next/link';

import { Breadcrumb } from '@/components/ui/breadcrumb';
import { DeleteAccountClient } from '@/frontend/features/account/components/DeleteAccountClient';
import { generateBreadcrumbSchema, JsonLd, SEO_CONSTANTS } from '@/frontend/features/seo';

export const revalidate = 86400;

export const metadata: Metadata = {
  title: 'Account & Data Deletion',
  description:
    'Request permanent deletion and anonymization of your JiivaaKart account and personal data in compliance with Google Play Data Safety and India DPDP Act 2023.',
  alternates: {
    canonical: `${SEO_CONSTANTS.SITE_URL}/delete-account`,
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: `Account & Data Deletion | ${SEO_CONSTANTS.SITE_NAME}`,
    description:
      'Step-by-step instructions and self-service portal to delete your JiivaaKart account and personal data while retaining statutory GST invoices safely.',
    url: `${SEO_CONSTANTS.SITE_URL}/delete-account`,
    siteName: SEO_CONSTANTS.SITE_NAME,
    locale: SEO_CONSTANTS.DEFAULT_LOCALE,
    type: 'website',
  },
};

export default function DeleteAccountPage() {
  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: SEO_CONSTANTS.SITE_URL },
    { name: 'Privacy Policy', url: `${SEO_CONSTANTS.SITE_URL}/privacy-policy` },
    { name: 'Delete Account', url: `${SEO_CONSTANTS.SITE_URL}/delete-account` },
  ]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20">
      <JsonLd data={breadcrumbSchema} />
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'Privacy Policy', href: '/privacy-policy' },
          { label: 'Delete Account' },
        ]}
        className="mx-auto max-w-5xl px-4 md:px-6 py-4"
      />

      <div className="mx-auto max-w-5xl px-4 md:px-6 py-6 sm:py-8">
        <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-10 shadow-xs space-y-8">
          {/* Header */}
          <div className="border-b border-slate-200 pb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold mb-3">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Google Play Data Safety &amp; DPDP Act 2023 Compliant
            </div>
            <h1 className="font-heading text-3xl sm:text-4xl font-extrabold text-navy">
              JiivaaKart Account &amp; Data Deletion
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-slate-500 font-medium">
              Developer: JiivaaKart Private Limited &bull; Platform: JiivaaKart Web &amp; Mobile App
            </p>
          </div>

          {/* Interactive Self-Service Deletion Tool */}
          <DeleteAccountClient />

          {/* In-App & Web Instructions */}
          <div className="space-y-6 text-sm text-slate-700 leading-relaxed font-sans">
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-navy flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-orange" />
                1. How to Delete Your Account from the JiivaaKart App or Web
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-navy">
                    Inside JiivaaKart Mobile App
                  </h3>
                  <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-700">
                    <li>
                      Open the <strong className="text-navy">JiivaaKart</strong> app and sign in to
                      your account.
                    </li>
                    <li>
                      Go to <strong className="text-navy">Account &rarr; Settings</strong>.
                    </li>
                    <li>
                      Tap <strong className="text-navy">Delete Account</strong> and confirm your
                      request.
                    </li>
                  </ol>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-navy">
                    Via Public Web Portal (No App Required)
                  </h3>
                  <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-700">
                    <li>
                      Verify your registered email using the OTP form above on{' '}
                      <span className="font-mono text-navy">jiivaakart.com/delete-account</span>.
                    </li>
                    <li>
                      Type <span className="font-mono font-bold text-red-600">DELETE</span> and
                      submit.
                    </li>
                    <li>
                      Your active sessions are revoked and personal data is erased immediately.
                    </li>
                  </ol>
                </div>
              </div>
            </section>

            {/* Deleted vs Retained Data Disclosure */}
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-navy flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-orange" />
                2. Data Deleted vs. Data Retained for Statutory Tax Compliance
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-red-100 bg-red-50/40 p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-red-800">
                    Deleted / Anonymized Immediately
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                    <li>Full name, email address, mobile number, and profile avatar</li>
                    <li>
                      Saved delivery addresses not tied to historical orders (unused addresses)
                    </li>
                    <li>
                      Street address, recipient name &amp; contact number on past order records
                    </li>
                    <li>Active web/app login sessions, OAuth links, and OTP verification tokens</li>
                    <li>
                      Shopping cart, wishlist, product/shop reviews, push notification tokens &amp;
                      browsing interests
                    </li>
                    <li>VIP loyalty tier state &amp; referral invite code mapping</li>
                  </ul>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-navy flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-navy" />
                    Safely Retained (Anonymized Tax Records)
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                    <li>
                      <strong className="text-navy">GST Tax Invoices &amp; Bills of Supply:</strong>{' '}
                      Order numbers, HSN codes, taxable values, CGST/SGST/IGST breakup, and state
                      place-of-supply retained anonymously under the CGST Act, 2017 (Section 36) and
                      Income Tax Act, 1961 (up to 8 years).
                    </li>
                    <li>
                      <strong className="text-navy">
                        Payment &amp; Seller Settlement Ledgers:
                      </strong>{' '}
                      Transaction IDs, TDS/TCS statutory records, and refund audit references are
                      preserved without personally identifiable user info.
                    </li>
                  </ul>
                </div>
              </div>
            </section>

            {/* Grievance Officer */}
            <section className="space-y-2 p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs">
              <h2 className="text-sm font-bold text-navy">
                3. Need Assistance? Grievance &amp; Support Desk
              </h2>
              <p className="text-slate-600">
                Seller boutique accounts with active payouts or storefront listings must settle open
                balances before closure. Reach our Grievance Officer anytime:
              </p>
              <p className="text-slate-800">
                <strong className="text-navy">Email:</strong>{' '}
                <a href="mailto:helpdesk@jiivaakart.com" className="underline hover:text-orange">
                  helpdesk@jiivaakart.com
                </a>{' '}
                &bull; <strong className="text-navy">Phone:</strong> +91 9053883125 &bull;{' '}
                <Link href="/privacy-policy" className="underline text-navy hover:text-orange">
                  Read Full Privacy Policy
                </Link>
              </p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
