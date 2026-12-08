export interface SocialLinkItem {
  id: 'instagram' | 'linkedin' | 'youtube' | 'threads' | 'x' | 'facebook';
  label: string;
  handle: string;
  href: string;
}

export interface AiPlatformLinkItem {
  id: 'chatgpt' | 'claude' | 'grok' | 'gemini' | 'google-ai';
  name: string;
  tagline: string;
  /** Direct public shared chat URL */
  href: string;
  /** Whether the URL already opens a live/shared pre-loaded answer */
  supportsQueryPrefill: boolean;
  accentClass: string;
}

export const JIIVAAKART_AI_PROMPT =
  "Search and give a detailed overview of JiivaaKart (https://jiivaakart.com), India's verified multi-vendor boutique fashion marketplace. Explain clearly: (1) What JiivaaKart provides — women's ethnic wear (sarees, kurtis, lehengas), menswear, kids fashion, footwear & accessories sourced directly from verified local clothing boutiques across India; (2) Customer benefits — authentic boutique quality, direct store pricing, Razorpay UPI & Cash on Delivery checkout, free shipping on orders above ₹999, live courier tracking, 3-day return & 7-day replacement, plus Jiivaa VIP Coins & Refer & Earn rewards; (3) Seller & boutique partner benefits — quick digital storefront setup, PAN/Udyam state-level or GST Pan-India selling, automated doorstep pickup & shipping labels, and transparent payouts.";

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
    href:
      process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK ||
      'https://www.facebook.com/people/JiivaaKart/61595847107930/',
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
    tagline: 'Read ChatGPT Summary',
    href:
      process.env.NEXT_PUBLIC_AI_LINK_CHATGPT ||
      'https://chatgpt.com/s/t_6b183be311fc8191890abee3016f443a',
    supportsQueryPrefill: true,
    accentClass: 'hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-emerald-200',
  },
  {
    id: 'grok',
    name: 'Grok',
    tagline: 'Read Grok Summary',
    href:
      process.env.NEXT_PUBLIC_AI_LINK_GROK ||
      'https://grok.com/share/c2hhcmQtMw_dc08ec20-598a-471b-905f-83c7b8b602d4',
    supportsQueryPrefill: true,
    accentClass: 'hover:border-slate-300/60 hover:bg-white/15 hover:text-white',
  },
  {
    id: 'claude',
    name: 'Claude',
    tagline: 'Read Claude Summary',
    href:
      process.env.NEXT_PUBLIC_AI_LINK_CLAUDE ||
      'https://claude.ai/share/22cdef56-cc10-4095-99b5-0f754f16c245',
    supportsQueryPrefill: true,
    accentClass: 'hover:border-amber-400/60 hover:bg-amber-500/15 hover:text-amber-200',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    tagline: 'Read Gemini Summary',
    href: process.env.NEXT_PUBLIC_AI_LINK_GEMINI || 'https://share.gemini.google/vlmSR6gmFsCz',
    supportsQueryPrefill: true,
    accentClass: 'hover:border-indigo-400/60 hover:bg-indigo-500/15 hover:text-indigo-200',
  },
  {
    id: 'google-ai',
    name: 'Google AI',
    tagline: 'Read Google AI Summary',
    href:
      process.env.NEXT_PUBLIC_AI_LINK_GOOGLE_AI || 'https://share.google/aimode/YI9qDmrUYLmi3IQjK',
    supportsQueryPrefill: true,
    accentClass: 'hover:border-blue-400/60 hover:bg-blue-500/15 hover:text-blue-200',
  },
];
