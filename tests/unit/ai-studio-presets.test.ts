import { describe, expect, it } from 'vitest';

import {
  buildPhotoshootPrompt,
  isSafeRemoteImageUrl,
  PHOTOSHOOT_SCENE_PRESETS,
  STUDIO_BACKGROUND_PRESETS,
} from '../../src/shared/config/ai-studio-presets';

describe('AI Studio Photoshoot Presets & Safety Guards', () => {
  it('provides commercial photography scene presets and cyclorama studio backdrops', () => {
    expect(PHOTOSHOOT_SCENE_PRESETS.length).toBeGreaterThanOrEqual(5);
    expect(STUDIO_BACKGROUND_PRESETS.map((b) => b.id)).toEqual([
      'white',
      'grey',
      'warm',
      'sand',
      'dark',
      'transparent',
    ]);
  });

  it('builds contextual photoshoot prompts for presets and custom scene overrides', () => {
    const presetPrompt = buildPhotoshootPrompt({
      scenePresetId: 'boutique_pedestal',
      productName: 'Banarasi Silk Saree',
      productCategory: 'Sarees',
    });
    expect(presetPrompt).toContain('limestone pedestal');
    expect(presetPrompt).toContain('Sarees - Banarasi Silk Saree');
    expect(presetPrompt).toContain('true to original product colors');

    const customPrompt = buildPhotoshootPrompt({
      scenePresetId: 'luxury_catalog',
      customPrompt: 'On a sunlit sandstone boutique shelf',
      productName: 'Running Sneakers',
    });
    expect(customPrompt).toContain('On a sunlit sandstone boutique shelf');
    expect(customPrompt).toContain('Running Sneakers');
    expect(customPrompt).not.toContain('cyclorama');
  });

  it('allows public HTTPS product URLs and blocks private/loopback SSRF URLs', () => {
    expect(
      isSafeRemoteImageUrl(
        'https://res.cloudinary.com/bpsggcre/image/upload/v1/navya-collection/item.jpg',
      ),
    ).toBe(true);
    expect(isSafeRemoteImageUrl('http://localhost:3000/img.png')).toBe(false);
    expect(isSafeRemoteImageUrl('http://127.0.0.1/secret.png')).toBe(false);
    expect(isSafeRemoteImageUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafeRemoteImageUrl('http://192.168.1.10/img.png')).toBe(false);
    expect(isSafeRemoteImageUrl('file:///etc/passwd')).toBe(false);
  });
});
