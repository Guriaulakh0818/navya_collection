import { describe, expect, it } from 'vitest';

import {
  CATEGORY_TAXONOMY,
  getFlattenedCategoryOptions,
} from '../../src/shared/config/categories.config';
import {
  CATEGORY_ENGINE_TAXONOMY,
  resolveAttributeTemplate,
  resolveSizeSystem,
} from '../../src/shared/config/product-attribute-engine';
import { autoCategorizeProduct } from '../../src/shared/utils/auto-categorizer';

describe('Women Collection — Complete Category & Attribute Taxonomy', () => {
  it('includes all missing Women garment types under Women Collection', () => {
    const womenDept = CATEGORY_ENGINE_TAXONOMY.find((d) => d.id === 'dept_women');
    expect(womenDept).toBeDefined();

    const subIds = womenDept!.subCategories.map((s) => s.id);
    expect(subIds).toEqual(
      expect.arrayContaining([
        'women_clothing',
        'women_bottomwear',
        'women_winterwear',
        'women_activewear',
        'women_sleepwear',
        'women_maternity',
        'women_accessories',
        'women_essentials',
      ]),
    );

    const allWomenPtIds = womenDept!.subCategories.flatMap((s) =>
      s.productTypes.map((pt) => pt.id),
    );
    expect(allWomenPtIds).toEqual(
      expect.arrayContaining([
        'women_kurtas',
        'women_kurta_sets',
        'women_sarees',
        'women_lehengas',
        'women_gowns',
        'women_blouses',
        'women_dupattas',
        'women_tops_tees',
        'women_shirts',
        'women_dresses',
        'women_one_piece',
        'women_jumpsuits',
        'women_skirts',
        'women_coords',
        'women_jeans',
        'women_trousers',
        'women_pants',
        'women_palazzos',
        'women_leggings',
        'women_track_pants',
        'women_shorts',
        'women_jackets',
        'women_sweatshirts',
        'women_hoodies',
        'women_sweaters',
        'women_blazers_coats',
        'women_shrugs',
        'women_shawls',
        'women_activewear',
        'women_sports_bras',
        'women_gym_leggings',
        'women_active_tops',
        'women_tracksuits',
        'women_sleepwear',
        'women_night_dresses',
        'women_pyjama_sets',
        'women_robes',
        'women_maternity',
        'women_feeding_kurtas',
        'women_maternity_dresses',
        'women_maternity_bottoms',
        'women_handbags',
        'women_sling_bags',
        'women_clutches_potlis',
        'women_watches',
        'women_jewellery',
        'women_scarves_stoles',
        'women_hair_accessories',
        'women_sunglasses',
        'women_bras',
        'women_panties',
        'women_camisoles',
        'women_shapewear',
        'women_lingerie',
        'women_thermals',
        'women_socks_stockings',
      ]),
    );
  });

  it('resolves Women categories to Women templates instead of falling back to Men', () => {
    expect(resolveAttributeTemplate('cat_women_jackets').id).toBe('women_jackets');
    expect(resolveAttributeTemplate('cat_women_sweatshirts').id).toBe('women_sweatshirts');
    expect(resolveAttributeTemplate('cat_women_hoodies').id).toBe('women_hoodies');
    expect(resolveAttributeTemplate('cat_women_jeans').id).toBe('women_jeans');
    expect(resolveAttributeTemplate('cat_women_shirts').id).toBe('women_shirts');
    expect(resolveAttributeTemplate('cat_women_trousers').id).toBe('women_trousers');
    expect(resolveAttributeTemplate('cat_women_pants').id).toBe('women_pants');
    expect(resolveAttributeTemplate('cat_women_one_piece').id).toBe('women_one_piece');

    const jeansSizes = resolveSizeSystem('cat_women_jeans');
    expect(jeansSizes).toContain('28');
    expect(jeansSizes).toContain('32');
    expect(jeansSizes).toContain('M');
  });

  it('auto-categorizes Women products across new garment types accurately', () => {
    expect(
      autoCategorizeProduct({ name: 'Women Black Quilted Puffer Jacket' }).suggestedProductType,
    ).toBe('women_jackets');
    expect(
      autoCategorizeProduct({ name: 'Women Oversized Fleece Hoodie' }).suggestedProductType,
    ).toBe('women_hoodies');
    expect(
      autoCategorizeProduct({ name: 'Women Crewneck Graphic Sweatshirt' }).suggestedProductType,
    ).toBe('women_sweatshirts');
    expect(
      autoCategorizeProduct({ name: 'Women High Waist Wide Leg Jeans' }).suggestedProductType,
    ).toBe('women_jeans');
    expect(
      autoCategorizeProduct({ name: 'Women Satin Button-Down Office Shirt' }).suggestedProductType,
    ).toBe('women_shirts');
    expect(
      autoCategorizeProduct({ name: 'Women Formal Pleated High Rise Trousers' })
        .suggestedProductType,
    ).toBe('women_trousers');
    expect(
      autoCategorizeProduct({ name: 'Women Cotton Straight Formal Pants' }).suggestedProductType,
    ).toBe('women_pants');
    expect(autoCategorizeProduct({ name: 'Floral Party One Piece' }).suggestedProductType).toBe(
      'women_one_piece',
    );
  });

  it('contains matching canonical category slugs in CATEGORY_TAXONOMY', () => {
    const flatIds = new Set(getFlattenedCategoryOptions().map((c) => c.id));
    expect(CATEGORY_TAXONOMY.some((g) => g.id === 'group_women')).toBe(true);
    for (const expectedId of [
      'cat_women_jackets',
      'cat_women_sweatshirts',
      'cat_women_hoodies',
      'cat_women_jeans',
      'cat_women_shirts',
      'cat_women_trousers',
      'cat_women_pants',
      'cat_women_one_piece',
      'cat_women_gowns',
      'cat_women_blouses',
      'cat_women_dupattas',
      'cat_women_palazzos',
      'cat_women_leggings',
      'cat_women_sports_bras',
      'cat_women_feeding_kurtas',
    ]) {
      expect(flatIds.has(expectedId)).toBe(true);
    }
  });

  it('provides rich fabric options across all Women and Girls garment templates', () => {
    const templateIdsToCheck = [
      'women_kurtas',
      'women_kurta_sets',
      'women_sarees',
      'women_lehengas',
      'women_gowns',
      'women_blouses',
      'women_dupattas',
      'women_tops_tees',
      'women_shirts',
      'women_dresses',
      'women_one_piece',
      'women_jumpsuits',
      'women_skirts',
      'women_coords',
      'women_jeans',
      'women_trousers',
      'women_pants',
      'women_palazzos',
      'women_leggings',
      'women_track_pants',
      'women_shorts',
      'women_jackets',
      'women_sweatshirts',
      'women_hoodies',
      'women_sweaters',
      'women_blazers_coats',
      'women_shrugs',
      'women_shawls',
      'women_activewear',
      'women_sports_bras',
      'women_gym_leggings',
      'women_active_tops',
      'women_tracksuits',
      'women_sleepwear',
      'women_night_dresses',
      'women_pyjama_sets',
      'women_robes',
      'women_maternity',
      'women_feeding_kurtas',
      'women_maternity_dresses',
      'women_maternity_bottoms',
      'women_scarves_stoles',
      'women_bras',
      'women_panties',
      'women_camisoles',
      'women_shapewear',
      'women_lingerie',
      'women_thermals',
      'women_socks_stockings',
      'kids_baby_clothing',
      'kids_girls_clothing',
      'kids_teens',
      'kids_innerwear',
      'kids_ethnic_wear',
    ];

    for (const ptId of templateIdsToCheck) {
      const tpl = resolveAttributeTemplate(undefined, ptId);
      const fabricAttr = tpl.attributes.find((a) => a.id === 'fabric');
      expect(fabricAttr, `Missing fabric field on ${ptId}`).toBeDefined();
      expect(
        fabricAttr!.options?.length || 0,
        `Too few fabric options on ${ptId}`,
      ).toBeGreaterThanOrEqual(5);
    }
  });
});
