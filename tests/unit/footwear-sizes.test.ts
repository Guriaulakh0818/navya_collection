import { describe, expect, it } from 'vitest';

import {
  FOOTWEAR_SIZE_MATRIX,
  getAllFootwearPresetSizes,
  getFootwearSizes,
  inferFootwearAudience,
  inferFootwearStandardFromSizes,
  isFootwearSizeSystem,
} from '@/shared/config/footwear-sizes';
import { SIZE_SYSTEMS } from '@/shared/config/product-attribute-engine';

describe('Footwear international size systems', () => {
  it('supports UK, US, Euro (EU), CM/JP, IND, and UK/EU Combo across Men, Women, Unisex, and Kids', () => {
    expect(getFootwearSizes('MEN', 'UK')).toContain('UK 8');
    expect(getFootwearSizes('MEN', 'US')).toContain('US 9');
    expect(getFootwearSizes('MEN', 'EU')).toContain('EU 42');
    expect(getFootwearSizes('MEN', 'CM')).toContain('27 CM');
    expect(getFootwearSizes('MEN', 'IND')).toContain('IND 8');
    expect(getFootwearSizes('MEN', 'UK_EU')).toContain('UK 8 / EU 42');

    expect(getFootwearSizes('WOMEN', 'EU')).toContain('EU 38');
    expect(getFootwearSizes('KIDS', 'US')).toContain('US 10C');
    expect(getFootwearSizes('KIDS', 'EU')).toContain('EU 28');
    expect(getFootwearSizes('UNISEX', 'EU')).toContain('EU 40');
  });

  it('registers US, EU, CM, and Kids footwear presets in SIZE_SYSTEMS', () => {
    expect(SIZE_SYSTEMS.FOOTWEAR_MEN_US?.sizes).toEqual(FOOTWEAR_SIZE_MATRIX.MEN.US);
    expect(SIZE_SYSTEMS.FOOTWEAR_MEN_EU?.sizes).toEqual(FOOTWEAR_SIZE_MATRIX.MEN.EU);
    expect(SIZE_SYSTEMS.FOOTWEAR_WOMEN_EU?.sizes).toEqual(FOOTWEAR_SIZE_MATRIX.WOMEN.EU);
    expect(SIZE_SYSTEMS.FOOTWEAR_KIDS_UK?.sizes).toEqual(FOOTWEAR_SIZE_MATRIX.KIDS.UK);
    expect(SIZE_SYSTEMS.FOOTWEAR_KIDS_EU?.sizes).toEqual(FOOTWEAR_SIZE_MATRIX.KIDS.EU);
  });

  it('infers audience and standard accurately from template IDs and existing sizes', () => {
    expect(isFootwearSizeSystem('FOOTWEAR_MEN_UK')).toBe(true);
    expect(isFootwearSizeSystem('MEN_CLOTHING')).toBe(false);

    expect(inferFootwearAudience('FOOTWEAR_WOMEN_UK')).toBe('WOMEN');
    expect(inferFootwearAudience('FOOTWEAR_KIDS_UK')).toBe('KIDS');
    expect(inferFootwearAudience('FOOTWEAR_UNISEX_UK')).toBe('UNISEX');
    expect(inferFootwearAudience('FOOTWEAR_MEN_UK')).toBe('MEN');

    expect(inferFootwearStandardFromSizes(['EU 40', 'EU 41'])).toBe('EU');
    expect(inferFootwearStandardFromSizes(['US 8', 'US 9'])).toBe('US');
    expect(inferFootwearStandardFromSizes(['25 CM', '26 CM'])).toBe('CM');
    expect(inferFootwearStandardFromSizes(['UK 7 / EU 41'])).toBe('UK_EU');
    expect(inferFootwearStandardFromSizes(['IND 8'])).toBe('IND');
    expect(inferFootwearStandardFromSizes(['UK 7'])).toBe('UK');
  });

  it('includes all international footwear sizes in preset preservation set', () => {
    const all = getAllFootwearPresetSizes();
    expect(all.has('UK 8')).toBe(true);
    expect(all.has('US 9')).toBe(true);
    expect(all.has('EU 42')).toBe(true);
    expect(all.has('26 CM')).toBe(true);
    expect(all.has('IND 7')).toBe(true);
    expect(all.has('UK 7 / EU 41')).toBe(true);
  });
});
