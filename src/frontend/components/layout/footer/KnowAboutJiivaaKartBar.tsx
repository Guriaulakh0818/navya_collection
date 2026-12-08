'use client';

import { useState } from 'react';

import {
  AI_KNOW_JIIVAAKART_LINKS,
  JIIVAAKART_AI_PROMPT,
  type AiPlatformLinkItem,
} from '@/shared/config/site-links';

function AiBrandIcon({ id }: { id: AiPlatformLinkItem['id'] }) {
  switch (id) {
    case 'chatgpt':
      return (
        <span className="h-9 w-9 rounded-xl bg-[#10A37F]/15 border border-[#10A37F]/40 flex items-center justify-center transition-transform group-hover:scale-105 group-hover:bg-[#10A37F]/25">
          <svg className="w-[18px] h-[18px] fill-[#10A37F]" viewBox="0 0 24 24">
            <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z" />
          </svg>
        </span>
      );
    case 'antigravity':
      return (
        <span className="h-9 w-9 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center transition-transform group-hover:scale-105 group-hover:bg-sky-500/25">
          <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none">
            <defs>
              <linearGradient
                id="agGrad"
                x1="2"
                y1="22"
                x2="22"
                y2="2"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="55%" stopColor="#6366F1" />
                <stop offset="100%" stopColor="#C084FC" />
              </linearGradient>
            </defs>
            <path
              d="M12 2.5L4.5 20.5l4.2-2.2L12 10.2l3.3 8.1 4.2 2.2L12 2.5z"
              fill="url(#agGrad)"
            />
            <ellipse
              cx="12"
              cy="14.5"
              rx="8.5"
              ry="2.6"
              stroke="#38BDF8"
              strokeWidth="1.4"
              transform="rotate(-14 12 14.5)"
            />
          </svg>
        </span>
      );
    case 'claude':
      return (
        <span className="h-9 w-9 rounded-xl bg-[#D97757]/15 border border-[#D97757]/40 flex items-center justify-center transition-transform group-hover:scale-105 group-hover:bg-[#D97757]/25">
          <svg className="w-[18px] h-[18px] fill-[#E58462]" viewBox="0 0 24 24">
            <path d="M12 1.5l1.65 6.85L20 4.5l-4.35 5.45L22.5 12l-6.85 2.05L20 19.5l-6.35-3.85L12 22.5l-1.65-6.85L4 19.5l4.35-5.45L1.5 12l6.85-2.05L4 4.5l6.35 3.85L12 1.5z" />
          </svg>
        </span>
      );
    case 'grok':
      return (
        <span className="h-9 w-9 rounded-xl bg-black border border-white/25 flex items-center justify-center transition-transform group-hover:scale-105 group-hover:border-white/50">
          <svg className="w-[18px] h-[18px] fill-white" viewBox="0 0 24 24">
            <path d="M19.8 3.2L14.4 11l5.6 9.8h-3.1l-4-7.1-4.9 7.1H4.8l5.8-8.3L5.4 3.2h3.1l3.7 6.5 4.5-6.5h3.1z" />
          </svg>
        </span>
      );
    case 'gemini':
      return (
        <span className="h-9 w-9 rounded-xl bg-indigo-500/15 border border-indigo-400/40 flex items-center justify-center transition-transform group-hover:scale-105 group-hover:bg-indigo-500/25">
          <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24">
            <defs>
              <linearGradient
                id="gemGrad"
                x1="0"
                y1="0"
                x2="24"
                y2="24"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#4E86F6" />
                <stop offset="50%" stopColor="#9B72CB" />
                <stop offset="100%" stopColor="#D96570" />
              </linearGradient>
            </defs>
            <path
              fill="url(#gemGrad)"
              d="M12 1.5c.6 5.4 5.1 9.9 10.5 10.5-5.4.6-9.9 5.1-10.5 10.5C11.4 17.1 6.9 12.6 1.5 12 6.9 11.4 11.4 6.9 12 1.5z"
            />
          </svg>
        </span>
      );
    case 'google-ai':
      return (
        <span className="h-9 w-9 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center transition-transform group-hover:scale-105 group-hover:bg-white/20">
          <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
            />
          </svg>
        </span>
      );
    case 'deepseek':
      return (
        <span className="h-9 w-9 rounded-xl bg-[#4D6BFE]/15 border border-[#4D6BFE]/45 flex items-center justify-center transition-transform group-hover:scale-105 group-hover:bg-[#4D6BFE]/25">
          <svg className="w-[18px] h-[18px] fill-[#6B86FF]" viewBox="0 0 24 24">
            <path d="M21.2 8.4c-.5 2.4-2.1 4.9-4.7 6.3-1.6.9-3.4 1.3-5.1 1.2-2.7-.2-5-1.5-6.6-3.6-.8-1-1.3-2.2-1.5-3.4-.3-1.8.2-3.6 1.4-4.8.6-.6 1.5-.8 2.2-.4.5.3.8.9.7 1.5-.1.7-.6 1.3-1.2 1.6-.4.2-.6.7-.5 1.2.3 1.4 1.3 2.7 2.8 3.3 1.9.8 4.4.4 6.1-.8 1.4-1 2.2-2.5 2.3-4.1.1-.8.9-1.4 1.7-1.2.9.2 1.6 1.1 2.4 3.2zM5.6 16.2c2.1 1.7 5 2.4 7.7 1.9 2-.4 3.9-1.4 5.3-2.9.4-.4 1-.3 1.2.2.3.7.1 1.5-.5 2.1-1.8 1.8-4.4 2.9-7.1 3-3.1.1-6.1-1-8.1-3.1-.5-.5-.4-1.3.2-1.6.4-.2.9-.1 1.3.4z" />
          </svg>
        </span>
      );
  }
}

export function KnowAboutJiivaaKartBar() {
  const [copiedPlatform, setCopiedPlatform] = useState<string | null>(null);

  const handleAiClick = (item: AiPlatformLinkItem) => {
    if (!item.supportsQueryPrefill && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(JIIVAAKART_AI_PROMPT).catch(() => {});
      setCopiedPlatform(item.name);
      setTimeout(() => setCopiedPlatform(null), 2400);
    }
  };

  return (
    <div className="pt-3 border-t border-white/10">
      <div className="flex flex-col gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange">
          Know About JiivaaKart
        </span>

        <div className="flex flex-wrap items-center gap-2">
          {AI_KNOW_JIIVAAKART_LINKS.map((ai) => (
            <a
              key={ai.id}
              href={ai.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleAiClick(ai)}
              title={`${ai.name} — ${ai.tagline} about JiivaaKart`}
              aria-label={`Know about JiivaaKart on ${ai.name}`}
              className="group inline-flex rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange"
            >
              <AiBrandIcon id={ai.id} />
            </a>
          ))}
        </div>

        {copiedPlatform && (
          <p className="text-[10px] text-emerald-300 font-medium">
            JiivaaKart prompt copied for {copiedPlatform} — paste in chat.
          </p>
        )}
      </div>
    </div>
  );
}
