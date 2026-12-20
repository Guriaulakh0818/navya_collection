export type StudioEngineMode = 'photoshoot' | 'cutout';

export type StudioAspectRatio = '3:4' | '1:1' | 'original';

export type StudioBackgroundStyle = 'white' | 'grey' | 'warm' | 'sand' | 'dark' | 'transparent';

export interface PhotoshootScenePreset {
  id: string;
  label: string;
  shortDesc: string;
  swatchClass: string;
  prompt: string;
}

export const PHOTOSHOOT_SCENE_PRESETS: PhotoshootScenePreset[] = [
  {
    id: 'luxury_catalog',
    label: 'Catalog Studio Sweep',
    shortDesc: 'Crisp seamless studio, Myntra / Ajio shoot',
    swatchClass: 'bg-gradient-to-b from-white to-slate-100 border-slate-300',
    prompt:
      'Placed in a bright high-end minimalist seamless white cyclorama photography studio, diffused dual softbox key light, crisp natural floor contact shadow, subtle three-dimensional depth, commercial e-commerce lookbook shoot, ultra sharp focus, photorealistic 8k DSLR photography',
  },
  {
    id: 'boutique_pedestal',
    label: 'Warm Marble & Sunlight',
    shortDesc: 'Limestone podium with soft morning sun',
    swatchClass: 'bg-gradient-to-br from-amber-50 to-stone-200 border-amber-200',
    prompt:
      'Resting on a warm natural travertine limestone pedestal in a luxury Indian boutique studio, soft morning golden sunlight filtering through sheer curtains casting gentle organic shadows, clean cream plaster backdrop, editorial product campaign photography, shallow depth of field, photorealistic',
  },
  {
    id: 'editorial_minimal',
    label: 'Soft Grey Editorial',
    shortDesc: 'Designer studio cove with rim lighting',
    swatchClass: 'bg-gradient-to-b from-slate-100 to-slate-300 border-slate-300',
    prompt:
      'Posed in an architectural neutral cool-grey cyclorama fashion studio, soft overhead octagon beauty-dish lighting, gentle directional rim light highlighting texture and stitching, realistic grounded cast shadow on matte studio floor, luxury brand catalog photo',
  },
  {
    id: 'dark_luxury',
    label: 'Dark Luxury Spotlight',
    shortDesc: 'Moody slate podium with studio rim glow',
    swatchClass: 'bg-gradient-to-br from-zinc-800 to-zinc-950 border-zinc-700',
    prompt:
      'Positioned on a matte dark charcoal slate surface in a luxury boutique studio, dramatic warm golden rim light and soft frontal fill light revealing fabric and craftsmanship details, subtle studio floor reflection, moody high-fashion lookbook photography',
  },
  {
    id: 'sunlit_terrace',
    label: 'Sunlit Sandstone Outdoor',
    shortDesc: 'Natural daylight courtyard & soft bokeh',
    swatchClass: 'bg-gradient-to-br from-orange-50 to-emerald-50 border-orange-200',
    prompt:
      'Set outdoors on a clean upscale sandstone boutique courtyard table under soft natural golden-hour daylight, gentle dappled leaf shadow and creamy blurred architectural background, authentic lifestyle fashion photography, crisp natural colors',
  },
];

export const STUDIO_BACKGROUND_PRESETS: {
  id: StudioBackgroundStyle;
  label: string;
  swatchClass: string;
}[] = [
  {
    id: 'white',
    label: 'Catalog White',
    swatchClass: 'bg-white border-slate-300',
  },
  {
    id: 'grey',
    label: 'Studio Grey',
    swatchClass: 'bg-gradient-to-b from-slate-100 to-slate-200 border-slate-300',
  },
  {
    id: 'warm',
    label: 'Warm Ivory',
    swatchClass: 'bg-gradient-to-b from-[#FFFDF9] to-[#F2EAE0] border-amber-200',
  },
  {
    id: 'sand',
    label: 'Editorial Sand',
    swatchClass: 'bg-gradient-to-b from-[#F7F1E8] to-[#E5D9C8] border-stone-300',
  },
  {
    id: 'dark',
    label: 'Dark Couture',
    swatchClass: 'bg-gradient-to-b from-zinc-800 to-zinc-950 border-zinc-700',
  },
  {
    id: 'transparent',
    label: 'Cutout (PNG)',
    swatchClass: 'bg-transparent border-dashed border-slate-400',
  },
];

/**
 * Builds an e-commerce photography scene prompt combining preset/custom scene text with product context.
 */
export function buildPhotoshootPrompt(params: {
  scenePresetId?: string;
  customPrompt?: string;
  productName?: string;
  productCategory?: string;
}): string {
  const custom = (params.customPrompt || '').trim();
  const preset =
    PHOTOSHOOT_SCENE_PRESETS.find((p) => p.id === params.scenePresetId) ||
    PHOTOSHOOT_SCENE_PRESETS[0];

  const baseScene = custom.length >= 4 ? custom : preset.prompt;
  const itemHints = [params.productCategory, params.productName]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' - ');

  const qualitySuffix =
    'true to original product colors, patterns and textures, crisp natural studio lighting, grounded contact shadow, no text or watermarks';

  if (itemHints) {
    return `${baseScene}, showcasing ${itemHints}, ${qualitySuffix}`;
  }
  return `${baseScene}, ${qualitySuffix}`;
}

/**
 * Validates that a remote image URL uses HTTP(S) and does not target private/loopback networks.
 */
export function isSafeRemoteImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
