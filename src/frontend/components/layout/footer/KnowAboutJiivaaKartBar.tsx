'use client';

import { Check, Copy, ExternalLink, Sparkles } from 'lucide-react';
import { useState } from 'react';

import {
  AI_KNOW_JIIVAAKART_LINKS,
  JIIVAAKART_AI_PROMPT,
  type AiPlatformLinkItem,
} from '@/shared/config/site-links';

export function KnowAboutJiivaaKartBar() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleAiClick = (item: AiPlatformLinkItem) => {
    if (!item.supportsQueryPrefill && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(JIIVAAKART_AI_PROMPT).catch(() => {});
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2600);
    }
  };

  const handleCopyPrompt = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(JIIVAAKART_AI_PROMPT).catch(() => {});
      setCopiedId('prompt');
      setTimeout(() => setCopiedId(null), 2600);
    }
  };

  return (
    <div className="mb-8 rounded-2xl bg-white/5 border border-white/10 p-4 sm:p-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-orange">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Know About JiivaaKart</span>
          </div>
          <p className="text-xs text-white/75 leading-relaxed max-w-xl">
            Ask your favorite AI assistant about JiivaaKart&apos;s verified boutiques, ethnic wear,
            shipping, and seller marketplace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {AI_KNOW_JIIVAAKART_LINKS.map((ai) => (
            <a
              key={ai.id}
              href={ai.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleAiClick(ai)}
              title={
                ai.supportsQueryPrefill
                  ? `${ai.tagline} about JiivaaKart`
                  : `${ai.tagline} (auto-copies JiivaaKart prompt)`
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/8 border border-white/15 text-xs font-bold text-white/90 transition-all ${ai.accentClass}`}
            >
              <span>{ai.name}</span>
              <ExternalLink className="w-3 h-3 opacity-65" />
            </a>
          ))}

          <button
            type="button"
            onClick={handleCopyPrompt}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange/15 border border-orange/30 text-xs font-bold text-orange hover:bg-orange hover:text-white transition-all cursor-pointer"
            title="Copy JiivaaKart AI prompt"
          >
            {copiedId === 'prompt' ? (
              <>
                <Check className="w-3 h-3" />
                <span>Prompt Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy Prompt</span>
              </>
            )}
          </button>
        </div>
      </div>

      {copiedId && copiedId !== 'prompt' && (
        <p className="mt-2.5 text-[11px] text-emerald-300 font-medium">
          JiivaaKart prompt copied to clipboard — paste it directly in the opened AI chat.
        </p>
      )}
    </div>
  );
}
