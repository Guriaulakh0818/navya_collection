import { describe, expect, it } from 'vitest';

import { generateProductJsonLdSchemas } from '../../src/frontend/features/seo/utils/product-seo-engine';
import { resolveAndEnrichProductDetails } from '../../src/shared/utils/product-metadata-enrichment';

describe('Product Metadata Enrichment & GMC Schema Compliance', () => {
  it('replaces Classic Tone, Premium Quality Blend, and Solid Clean Finish placeholders with real attributes', () => {
    const res = resolveAndEnrichProductDetails({
      title: "Men's Off-White Corduroy Full Sleeve Casual Shirt",
      shopName: 'A1_outlet_jmd_',
      description:
        "Elevate your wardrobe with this Men's Off-White Corduroy Full Sleeve Casual Shirt from A1_outlet_jmd_. Garment Specifications: • Garment: Premium Designer Outfit • Fabric: Premium Quality Blend • Pattern / Work: Solid Clean Finish • Color: Classic Tone • Occasion: Casual & Festive Celebrations",
    });

    expect(res.color).toBe('Off-White');
    expect(res.material).toBe('Corduroy');
    expect(res.pattern).toBe('Textured');
    expect(res.description).not.toMatch(/Classic Tone/i);
    expect(res.description).not.toMatch(/Premium Quality Blend/i);
    expect(res.description).not.toMatch(/Solid Clean Finish/i);
    expect(res.description).toContain('Off-White');
    expect(res.description).toContain('Corduroy');
  });

  it('extracts multi-color and pattern details cleanly for Gingham / Plaid / Zigzag / Sweater titles', () => {
    const gingham = resolveAndEnrichProductDetails({
      title: "Men's Charcoal & White Gingham Checked Button-Down Full Sleeve Casual Shirt",
      description:
        '• Fabric: 100% Pure Cotton • Pattern / Work: Checked / Plaid • Color: Classic Tone',
    });
    expect(gingham.color).toBe('Charcoal & White');
    expect(gingham.material).toBe('100% Pure Cotton');
    expect(gingham.pattern).toBe('Gingham Checked');
    expect(gingham.description).not.toMatch(/Classic Tone/i);

    const sweater = resolveAndEnrichProductDetails({
      title: "Men's Maroon Green & Black Striped Half Zip Knitted Sweater",
      description:
        '• Fabric: Premium Quality Blend • Pattern / Work: Solid Clean Finish • Color: Classic Tone',
    });
    expect(sweater.color).toBe('Maroon Green & Black');
    expect(sweater.material).toBe('Knitted Cotton');
    expect(sweater.pattern).toBe('Striped');
  });

  it('regenerates corrupted Saree boilerplate on Girls Pink Printed Kurti and strips Navya Collection', () => {
    const kurti = resolveAndEnrichProductDetails({
      title: 'Girls Pink Printed Kurti',
      shopName: 'Boutique Wear',
      description:
        'Embrace timeless grace and regal heritage with this exquisite Girls Pink Printed Kurti from Navya Collection. Meticulously handcrafted for the modern connoisseur of Indian ethnic luxury, this saree brings a touch of royal splendor to every celebratory step. Garment Specifications: • Garment: Traditional Indian Saree • Fabric: Pure Silk Blend • Weave / Pattern: Intricate Zari Weave • Color: Regal Hue • Saree Length: 5.5 Metres',
    });

    expect(kurti.color).toBe('Pink');
    expect(kurti.pattern).toBe('Printed');
    expect(kurti.material).toBe('Cotton Blend');
    expect(kurti.description).not.toMatch(/Traditional Indian Saree/i);
    expect(kurti.description).not.toMatch(/5\.5 Metres/i);
    expect(kurti.description).not.toMatch(/Regal Hue/i);
    expect(kurti.description).not.toMatch(/Navya Collection/i);
    expect(kurti.description).toContain('Color: Pink');
    expect(kurti.description).toContain('Pattern: Printed');
  });

  it('appends missing Material/Color/Pattern highlights to short custom descriptions and populates Product JSON-LD', () => {
    const schemas = generateProductJsonLdSchemas({
      id: 'prod_000076',
      name: 'Boys Black Geometric Printed Shirt',
      slug: 'boys-black-geometric-printed-shirt',
      sku: '000076',
      description:
        'Stylish black full-sleeve shirt for boys with a grey geometric print and decorative patches. Perfect for casual wear, outings and parties.',
      price: 599,
      category: { id: 'cat_boys_shirts', name: "Boys' Shirts", slug: 'boys-shirts' },
      variants: [
        {
          id: 'v1',
          name: 'Black M',
          sku: '000076-BLK-M',
          price: 599,
          size: '7-8 Years',
          color: 'Black',
        },
      ],
    });

    const productSchema = schemas.find((s) => s['@type'] === 'Product') as any;
    expect(productSchema).toBeDefined();
    expect(productSchema.color).toBe('Black');
    expect(productSchema.pattern).toBe('Geometric Printed');
    expect(productSchema.material).toBe('Cotton Blend');
    expect(productSchema.size).toBe('7-8 Years');
    expect(productSchema.description).toContain('Material:');
  });

  it('uses variant colors fallback when title has no explicit color (e.g. Shirt Boxy feet)', () => {
    const res = resolveAndEnrichProductDetails({
      title: 'Shirt Boxy feet',
      variantColors: ['Olive Green'],
      description:
        '• Fabric: Premium Quality Blend • Pattern / Work: Solid Clean Finish • Color: Classic Tone',
    });

    expect(res.color).toBe('Olive Green');
    expect(res.material).toBe('Cotton Blend');
    expect(res.pattern).toBe('Solid');
    expect(res.description).toContain('Olive Green');
  });
});
