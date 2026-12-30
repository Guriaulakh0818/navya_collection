import type { Metadata } from 'next';

import { LoginPageClient } from '@/frontend/features/auth/components/LoginPageClient';

export const metadata: Metadata = {
  title: 'Login | JiivaaKart',
  description: 'Login to your JiivaaKart customer or seller account.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function LoginPage() {
  return <LoginPageClient />;
}
