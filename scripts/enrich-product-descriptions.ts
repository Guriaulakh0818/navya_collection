import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

import { resolveAndEnrichProductDetails } from '../src/shared/utils/product-metadata-enrichment';

const useProdEnv = process.argv.includes('--env=production');
const envFiles = useProdEnv ? ['.env.production.local', '.env'] : ['.env.local', '.env'];

for (const envFile of envFiles) {
  const fullPath = path.resolve(process.cwd(), envFile);
  if (fs.existsSync(fullPath)) {
    for (const line of fs.readFileSync(fullPath, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
      }
    }
  }
}

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DIRECT_URL || process.env.DATABASE_URL,
    },
  },
});

async function main() {
  const apply = process.argv.includes('--apply');

  const products = await prisma.product.findMany({
    where: { deletedAt: null },
    include: {
      category: { select: { name: true } },
      shop: { select: { name: true } },
      variants: { select: { color: true, size: true, attributes: true } },
    },
    orderBy: { sku: 'asc' },
  });

  console.log(`Scanned ${products.length} products (mode=${apply ? 'APPLY' : 'DRY_RUN'})`);

  let updateCount = 0;

  for (const p of products) {
    const variantColors = p.variants.map(
      (v) => v.color || ((v.attributes as Record<string, unknown> | null)?.color as string) || null,
    );
    const variantSizes = p.variants.map((v) => v.size || null);
    const firstAttrs = p.variants.find((v) => v.attributes && typeof v.attributes === 'object')
      ?.attributes as Record<string, unknown> | undefined;

    const enriched = resolveAndEnrichProductDetails({
      title: p.name,
      description: p.description,
      category: p.category?.name,
      brand: p.brand,
      shopName: p.shop?.name,
      fabric: p.fabric,
      pattern: typeof firstAttrs?.pattern === 'string' ? firstAttrs.pattern : undefined,
      color: p.color,
      occasion: p.occasion,
      variantColors,
      variantSizes,
      attributes: firstAttrs || null,
    });

    const nextColor = enriched.color || p.color || null;
    const nextFabric = enriched.material || p.fabric || null;
    const nextMeta =
      !p.metaDescription ||
      /classic\s+tone|premium\s+quality\s+blend|solid\s+clean\s+finish|navya\s+collection|regal\s+hue/i.test(
        p.metaDescription,
      )
        ? enriched.metaDescription
        : p.metaDescription;

    const needsUpdate =
      enriched.description !== p.description ||
      nextColor !== p.color ||
      nextFabric !== p.fabric ||
      nextMeta !== p.metaDescription;

    if (needsUpdate) {
      updateCount++;
      console.log(
        `[${apply ? 'UPDATE' : 'WOULD_UPDATE'}] ${p.sku} | ${p.name} -> color="${nextColor || '-'}" fabric="${nextFabric || '-'}" pattern="${enriched.pattern || '-'}"`,
      );
      if (apply) {
        await prisma.product.update({
          where: { id: p.id },
          data: {
            description: enriched.description,
            color: nextColor,
            fabric: nextFabric,
            metaDescription: nextMeta,
          },
        });
      }
    }
  }

  console.log(
    `Summary: ${updateCount} of ${products.length} products ${apply ? 'updated' : 'need enrichment'}.`,
  );
}

main()
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
