export interface SocialLinkItem {
  id: 'instagram' | 'linkedin' | 'youtube' | 'threads' | 'x' | 'facebook';
  label: string;
  handle: string;
  href: string;
}

export interface AiPlatformLinkItem {
  id: 'chatgpt' | 'antigravity' | 'claude' | 'grok' | 'gemini' | 'google-ai' | 'deepseek';
  name: string;
  tagline: string;
  /** Direct shared chat URL or pre-filled prompt URL */
  href: string;
  /** Whether the URL natively pre-fills the prompt via query string */
  supportsQueryPrefill: boolean;
  accentClass: string;
}

export const JIIVAAKART_AI_PROMPT =
  'Tell me about JiivaaKart (https://jiivaakart.com) — an Indian multi-vendor boutique fashion marketplace connecting shoppers with verified local boutiques, ethnic couture, menswear, kids fashion, COD orders, and Pan-India shipping.';

const encodedPrompt = encodeURIComponent(JIIVAAKART_AI_PROMPT);

/**
 * Official JiivaaKart social profiles.
 * Replace default handles or set NEXT_PUBLIC_SOCIAL_* env vars to point to your exact URLs.
 */
export const SOCIAL_LINKS: SocialLinkItem[] = [
  {
    id: 'instagram',
    label: 'Instagram',
    handle: '@jiivaakart',
    href: process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM || 'https://www.instagram.com/jiivaakart/',
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    handle: 'JiivaaKart',
    href: process.env.NEXT_PUBLIC_SOCIAL_LINKEDIN || 'https://www.linkedin.com/company/jiivaakart/',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    handle: '@jiivaakart',
    href: process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE || 'https://www.youtube.com/@jiivaakart',
  },
  {
    id: 'threads',
    label: 'Threads',
    handle: '@jiivaakart',
    href: process.env.NEXT_PUBLIC_SOCIAL_THREADS || 'https://www.threads.net/@jiivaakart',
  },
  {
    id: 'x',
    label: 'X',
    handle: '@jiivaakart',
    href: process.env.NEXT_PUBLIC_SOCIAL_X || 'https://x.com/jiivaakart',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    handle: 'JiivaaKart',
    href: process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK || 'https://www.facebook.com/jiivaakart',
  },
];

/**
 * "Know About JiivaaKart" AI discovery links.
 * Replace any href with your public shared chat link (or set NEXT_PUBLIC_AI_LINK_* env vars)
 * to open your exact curated conversation about JiivaaKart.
 */
export const AI_KNOW_JIIVAAKART_LINKS: AiPlatformLinkItem[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    tagline: 'Ask ChatGPT',
    href: process.env.NEXT_PUBLIC_AI_LINK_CHATGPT || `https://chatgpt.com/?q=${encodedPrompt}`,
    supportsQueryPrefill: true,
    accentClass: 'hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-emerald-200',
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    tagline: 'Google Antigravity',
    href: process.env.NEXT_PUBLIC_AI_LINK_ANTIGRAVITY || 'https://antigravity.google/',
    supportsQueryPrefill: false,
    accentClass: 'hover:border-sky-400/60 hover:bg-sky-500/15 hover:text-sky-200',
  },
  {
    id: 'claude',
    name: 'Claude',
    tagline: 'Ask Claude',
    href: process.env.NEXT_PUBLIC_AI_LINK_CLAUDE || `https://claude.ai/new?q=${encodedPrompt}`,
    supportsQueryPrefill: true,
    accentClass: 'hover:border-amber-400/60 hover:bg-amber-500/15 hover:text-amber-200',
  },
  {
    id: 'grok',
    name: 'Grok',
    tagline: 'Ask Grok',
    href: process.env.NEXT_PUBLIC_AI_LINK_GROK || `https://grok.com/?q=${encodedPrompt}`,
    supportsQueryPrefill: true,
    accentClass: 'hover:border-slate-300/60 hover:bg-white/15 hover:text-white',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    tagline: 'Ask Gemini',
    href: process.env.NEXT_PUBLIC_AI_LINK_GEMINI || 'https://gemini.google.com/app',
    supportsQueryPrefill: false,
    accentClass: 'hover:border-indigo-400/60 hover:bg-indigo-500/15 hover:text-indigo-200',
  },
  {
    id: 'google-ai',
    name: 'Google AI',
    tagline: 'Google AI Mode',
    href:
      process.env.NEXT_PUBLIC_AI_LINK_GOOGLE_AI ||
      `https://www.google.com/search?udm=50&q=${encodedPrompt}`,
    supportsQueryPrefill: true,
    accentClass: 'hover:border-blue-400/60 hover:bg-blue-500/15 hover:text-blue-200',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    tagline: 'Ask DeepSeek',
    href: process.env.NEXT_PUBLIC_AI_LINK_DEEPSEEK || 'https://chat.deepseek.com/',
    supportsQueryPrefill: false,
    accentClass: 'hover:border-cyan-400/60 hover:bg-cyan-500/15 hover:text-cyan-200',
  },
];
