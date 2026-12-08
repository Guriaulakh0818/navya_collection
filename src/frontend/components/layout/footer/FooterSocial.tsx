'use client';

import Link from 'next/link';

import { SOCIAL_LINKS, type SocialLinkItem } from '@/shared/config/site-links';

function SocialBrandIcon({ id }: { id: SocialLinkItem['id'] }) {
  switch (id) {
    case 'instagram':
      return (
        <span
          className="h-9 w-9 rounded-xl flex items-center justify-center shadow-sm transition-transform group-hover:scale-105"
          style={{
            background:
              'radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%)',
          }}
        >
          <svg
            className="w-[18px] h-[18px] text-white"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
            <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
            <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
          </svg>
        </span>
      );
    case 'linkedin':
      return (
        <span className="h-9 w-9 rounded-xl bg-[#0A66C2] flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
          <svg className="w-[18px] h-[18px] fill-white" viewBox="0 0 24 24">
            <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
          </svg>
        </span>
      );
    case 'youtube':
      return (
        <span className="h-9 w-9 rounded-xl bg-[#FF0000] flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
          <svg className="w-5 h-5 fill-white" viewBox="0 0 24 24">
            <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
          </svg>
        </span>
      );
    case 'threads':
      return (
        <span className="h-9 w-9 rounded-xl bg-black border border-white/25 flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
          <svg className="w-[18px] h-[18px] fill-white" viewBox="0 0 24 24">
            <path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.783 3.631 2.698 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32l-1.757-1.182c.98-1.454 2.513-2.259 4.448-2.259h.044c2.99.019 4.783 1.883 4.862 5.043.133.059.264.122.393.189 1.292.671 2.256 1.68 2.789 2.917.756 1.758.81 4.621-1.456 6.842-1.842 1.805-4.084 2.61-7.246 2.633zm.118-9.373c-.128 0-.257.004-.387.011-1.564.089-2.796.798-2.742 1.832.047.903.987 1.671 2.408 1.594 1.466-.079 2.64-.894 2.866-3.179a9.61 9.61 0 0 0-2.145-.258z" />
          </svg>
        </span>
      );
    case 'x':
      return (
        <span className="h-9 w-9 rounded-xl bg-black border border-white/25 flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
          <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        </span>
      );
    case 'facebook':
      return (
        <span className="h-9 w-9 rounded-xl bg-[#1877F2] flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
          <svg className="w-[18px] h-[18px] fill-white" viewBox="0 0 24 24">
            <path d="M22.675 0h-21.35C.597 0 0 .597 0 1.326v21.348C0 23.403.597 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.597 1.323-1.326V1.326C24 .597 23.405 0 22.675 0z" />
          </svg>
        </span>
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
          className="group inline-flex rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange"
        >
          <SocialBrandIcon id={s.id} />
        </Link>
      ))}
    </div>
  );
}
