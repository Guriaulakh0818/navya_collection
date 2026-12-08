'use client';

import Link from 'next/link';

import { SOCIAL_LINKS, type SocialLinkItem } from '@/shared/config/site-links';

function SocialIcon({ id, className }: { id: SocialLinkItem['id']; className?: string }) {
  const cls = className || 'w-4 h-4';
  switch (id) {
    case 'instagram':
      return (
        <svg
          className={cls}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg
          className={cls}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
          <rect width="4" height="12" x="2" y="9" />
          <circle cx="4" cy="4" r="2" />
        </svg>
      );
    case 'youtube':
      return (
        <svg
          className={cls}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
          <path d="m10 15 5-3-5-3v6Z" />
        </svg>
      );
    case 'threads':
      return (
        <svg
          className={cls}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M19 12a7 7 0 1 0-3.2 5.9" />
          <path d="M12 8.5c2.2 0 3.5 1.2 3.5 3.3 0 2.5-1.3 4.2-3.5 4.2-1.7 0-2.8-1-2.8-2.4 0-1.4 1.1-2.3 2.8-2.3 1.4 0 2.4.5 3.3 1.4" />
        </svg>
      );
    case 'x':
      return (
        <svg
          className={cls}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 4l11.7 16H20L8.3 4H4z" />
          <path d="M20 4l-6.6 7.4M10.6 14.6L4 20" />
        </svg>
      );
    case 'facebook':
      return (
        <svg
          className={cls}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
        </svg>
      );
  }
}

type FooterSocialProps = {
  className?: string;
};

export function FooterSocial({ className }: FooterSocialProps) {
  return (
    <div className={className || 'flex flex-wrap items-center gap-2.5'}>
      {SOCIAL_LINKS.map((s) => (
        <Link
          key={s.id}
          href={s.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`JiivaaKart on ${s.label}`}
          title={`${s.label} (${s.handle})`}
          className="h-9 w-9 rounded-xl bg-white/8 border border-white/15 flex items-center justify-center text-white/80 hover:text-white hover:bg-orange hover:border-orange transition-all"
        >
          <SocialIcon id={s.id} className="w-4 h-4" />
        </Link>
      ))}
    </div>
  );
}
