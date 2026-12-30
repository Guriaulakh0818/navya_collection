'use client';

import { Suspense } from 'react';

import AdminLoginPage from '@/app/admin/login/page';
import { Loader } from '@/components/ui/loader';
import { LoginForm } from '@/features/auth/components/login-form';
import { useCurrentHostname } from '@/frontend/hooks/use-storefront-url';
import { isAdminHostname } from '@/shared/utils/domain-urls';

export function LoginPageClient() {
  const hostname = useCurrentHostname();
  const isAdminSubdomain = hostname ? isAdminHostname(hostname) : false;

  if (isAdminSubdomain) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-slate-50/80">
            <Loader text="Loading Admin Governance Console..." />
          </div>
        }
      >
        <AdminLoginPage />
      </Suspense>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:py-20 select-none">
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-xl">
        <Suspense
          fallback={
            <div className="py-10 text-center">
              <Loader text="Loading..." />
            </div>
          }
        >
          <LoginForm initialUser={null} />
        </Suspense>
      </div>
    </div>
  );
}
