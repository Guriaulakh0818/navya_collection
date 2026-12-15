/**
 * International & Indian Footwear Size Systems + Conversion Matrix.
 * Single source of truth for Seller Variant Selection and Storefront Size Guides.
 */

export type FootwearStandard = 'UK' | 'US' | 'EU' | 'CM' | 'IND' | 'UK_EU';
export type FootwearAudience = 'MEN' | 'WOMEN' | 'UNISEX' | 'KIDS';

export interface FootwearStandardMeta {
  id: FootwearStandard;
  label: string;
  shortLabel: string;
  description: string;
}

export const FOOTWEAR_SIZE_STANDARDS: FootwearStandardMeta[] = [
  {
    id: 'UK',
    label: 'UK / IND',
    shortLabel: 'UK',
    description: 'Standard UK / India sizes (e.g. UK 7, UK 8)',
  },
  {
    id: 'US',
    label: 'US',
    shortLabel: 'US',
    description: 'United States footwear sizes (e.g. US 8, US 9)',
  },
  {
    id: 'EU',
    label: 'Euro (EU)',
    shortLabel: 'EU',
    description: 'European / Continental sizes (e.g. EU 41, EU 42)',
  },
  {
    id: 'CM',
    label: 'CM / JP',
    shortLabel: 'CM',
    description: 'Foot length in centimeters / Mondo / Japan (e.g. 26 CM)',
  },
  {
    id: 'IND',
    label: 'IND',
    shortLabel: 'IND',
    description: 'Indian numeric sizes (e.g. IND 7, IND 8)',
  },
  {
    id: 'UK_EU',
    label: 'UK / EU Combo',
    shortLabel: 'UK/EU',
    description: 'Dual UK + Euro labels (e.g. UK 7 / EU 41)',
  },
];

export const FOOTWEAR_AUDIENCES: { id: FootwearAudience; label: string }[] = [
  { id: 'MEN', label: 'Men' },
  { id: 'WOMEN', label: 'Women' },
  { id: 'UNISEX', label: 'Unisex' },
  { id: 'KIDS', label: 'Kids / Junior' },
];

export const FOOTWEAR_SIZE_MATRIX: Record<FootwearAudience, Record<FootwearStandard, string[]>> = {
  MEN: {
    UK: ['UK 5', 'UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11', 'UK 12', 'UK 13'],
    US: ['US 6', 'US 7', 'US 8', 'US 9', 'US 10', 'US 11', 'US 12', 'US 13', 'US 14'],
    EU: ['EU 39', 'EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44', 'EU 45', 'EU 46', 'EU 47'],
    CM: ['24 CM', '25 CM', '26 CM', '27 CM', '28 CM', '29 CM', '30 CM', '31 CM'],
    IND: ['IND 5', 'IND 6', 'IND 7', 'IND 8', 'IND 9', 'IND 10', 'IND 11', 'IND 12', 'IND 13'],
    UK_EU: [
      'UK 5 / EU 39',
      'UK 6 / EU 40',
      'UK 7 / EU 41',
      'UK 8 / EU 42',
      'UK 9 / EU 43',
      'UK 10 / EU 44',
      'UK 11 / EU 45',
      'UK 12 / EU 46',
    ],
  },
  WOMEN: {
    UK: ['UK 2', 'UK 3', 'UK 4', 'UK 5', 'UK 6', 'UK 7', 'UK 8', 'UK 9'],
    US: ['US 4', 'US 5', 'US 6', 'US 7', 'US 8', 'US 9', 'US 10', 'US 11'],
    EU: ['EU 35', 'EU 36', 'EU 37', 'EU 38', 'EU 39', 'EU 40', 'EU 41', 'EU 42'],
    CM: ['21.5 CM', '22 CM', '23 CM', '23.5 CM', '24.5 CM', '25.5 CM', '26 CM', '27 CM'],
    IND: ['IND 2', 'IND 3', 'IND 4', 'IND 5', 'IND 6', 'IND 7', 'IND 8', 'IND 9'],
    UK_EU: [
      'UK 3 / EU 36',
      'UK 4 / EU 37',
      'UK 5 / EU 38',
      'UK 6 / EU 39',
      'UK 7 / EU 40',
      'UK 8 / EU 41',
      'UK 9 / EU 42',
    ],
  },
  UNISEX: {
    UK: ['UK 3', 'UK 4', 'UK 5', 'UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11', 'UK 12'],
    US: ['US 4', 'US 5', 'US 6', 'US 7', 'US 8', 'US 9', 'US 10', 'US 11', 'US 12', 'US 13'],
    EU: [
      'EU 36',
      'EU 37',
      'EU 38',
      'EU 39',
      'EU 40',
      'EU 41',
      'EU 42',
      'EU 43',
      'EU 44',
      'EU 45',
      'EU 46',
    ],
    CM: ['22 CM', '23 CM', '24 CM', '25 CM', '26 CM', '27 CM', '28 CM', '29 CM', '30 CM'],
    IND: [
      'IND 3',
      'IND 4',
      'IND 5',
      'IND 6',
      'IND 7',
      'IND 8',
      'IND 9',
      'IND 10',
      'IND 11',
      'IND 12',
    ],
    UK_EU: [
      'UK 3 / EU 36',
      'UK 4 / EU 37',
      'UK 5 / EU 38',
      'UK 6 / EU 39',
      'UK 7 / EU 40',
      'UK 8 / EU 41',
      'UK 9 / EU 42',
      'UK 10 / EU 43',
      'UK 11 / EU 44',
      'UK 12 / EU 45',
    ],
  },
  KIDS: {
    UK: [
      'UK 4C',
      'UK 5C',
      'UK 6C',
      'UK 7C',
      'UK 8C',
      'UK 9C',
      'UK 10C',
      'UK 11C',
      'UK 12C',
      'UK 13C',
      'UK 1Y',
      'UK 2Y',
      'UK 3Y',
      'UK 4Y',
      'UK 5Y',
    ],
    US: [
      'US 5C',
      'US 6C',
      'US 7C',
      'US 8C',
      'US 9C',
      'US 10C',
      'US 11C',
      'US 12C',
      'US 13C',
      'US 1Y',
      'US 2Y',
      'US 3Y',
      'US 4Y',
      'US 5Y',
      'US 6Y',
    ],
    EU: [
      'EU 20',
      'EU 22',
      'EU 24',
      'EU 25',
      'EU 27',
      'EU 28',
      'EU 30',
      'EU 31',
      'EU 33',
      'EU 34',
      'EU 35',
      'EU 36',
      'EU 37',
      'EU 38',
    ],
    CM: [
      '12 CM',
      '13 CM',
      '14 CM',
      '15 CM',
      '16 CM',
      '17 CM',
      '18 CM',
      '19 CM',
      '20 CM',
      '21 CM',
      '22 CM',
      '23 CM',
      '24 CM',
    ],
    IND: [
      'IND 4C',
      'IND 5C',
      'IND 6C',
      'IND 7C',
      'IND 8C',
      'IND 9C',
      'IND 10C',
      'IND 11C',
      'IND 12C',
      'IND 13C',
      'IND 1',
      'IND 2',
      'IND 3',
      'IND 4',
      'IND 5',
    ],
    UK_EU: [
      'UK 5C / EU 22',
      'UK 7C / EU 24',
      'UK 9C / EU 27',
      'UK 11C / EU 30',
      'UK 13C / EU 32',
      'UK 1Y / EU 33',
      'UK 3Y / EU 35.5',
      'UK 5Y / EU 38',
    ],
  },
};

export interface FootwearConversionRow {
  uk: string;
  us: string;
  eu: string;
  cm: string;
}

export const FOOTWEAR_CONVERSION_CHART: Record<'MEN' | 'WOMEN' | 'KIDS', FootwearConversionRow[]> =
  {
    MEN: [
      { uk: 'UK 5', us: 'US 6', eu: 'EU 39', cm: '24.1 cm' },
      { uk: 'UK 6', us: 'US 7', eu: 'EU 40', cm: '25.0 cm' },
      { uk: 'UK 7', us: 'US 8', eu: 'EU 41', cm: '25.8 cm' },
      { uk: 'UK 8', us: 'US 9', eu: 'EU 42', cm: '26.7 cm' },
      { uk: 'UK 9', us: 'US 10', eu: 'EU 43', cm: '27.5 cm' },
      { uk: 'UK 10', us: 'US 11', eu: 'EU 44', cm: '28.3 cm' },
      { uk: 'UK 11', us: 'US 12', eu: 'EU 45', cm: '29.2 cm' },
      { uk: 'UK 12', us: 'US 13', eu: 'EU 46', cm: '30.0 cm' },
    ],
    WOMEN: [
      { uk: 'UK 2', us: 'US 4', eu: 'EU 35', cm: '21.6 cm' },
      { uk: 'UK 3', us: 'US 5', eu: 'EU 36', cm: '22.5 cm' },
      { uk: 'UK 4', us: 'US 6', eu: 'EU 37', cm: '23.3 cm' },
      { uk: 'UK 5', us: 'US 7', eu: 'EU 38', cm: '24.1 cm' },
      { uk: 'UK 6', us: 'US 8', eu: 'EU 39', cm: '25.0 cm' },
      { uk: 'UK 7', us: 'US 9', eu: 'EU 40', cm: '25.8 cm' },
      { uk: 'UK 8', us: 'US 10', eu: 'EU 41', cm: '26.7 cm' },
      { uk: 'UK 9', us: 'US 11', eu: 'EU 42', cm: '27.5 cm' },
    ],
    KIDS: [
      { uk: 'UK 5C', us: 'US 6C', eu: 'EU 22', cm: '13.0 cm' },
      { uk: 'UK 7C', us: 'US 8C', eu: 'EU 24', cm: '14.6 cm' },
      { uk: 'UK 9C', us: 'US 10C', eu: 'EU 27', cm: '16.2 cm' },
      { uk: 'UK 11C', us: 'US 12C', eu: 'EU 30', cm: '17.8 cm' },
      { uk: 'UK 13C', us: 'US 1Y', eu: 'EU 32', cm: '19.4 cm' },
      { uk: 'UK 1Y', us: 'US 2Y', eu: 'EU 33', cm: '20.3 cm' },
      { uk: 'UK 3Y', us: 'US 4Y', eu: 'EU 35.5', cm: '22.0 cm' },
      { uk: 'UK 5Y', us: 'US 6Y', eu: 'EU 38', cm: '23.7 cm' },
    ],
  };

export function isFootwearSizeSystem(sizeSystemId?: string): boolean {
  return Boolean(sizeSystemId && sizeSystemId.startsWith('FOOTWEAR_'));
}

export function inferFootwearAudience(
  sizeSystemId?: string,
  categoryId?: string,
  productTypeId?: string,
): FootwearAudience {
  const combined = `${sizeSystemId || ''} ${categoryId || ''} ${productTypeId || ''}`.toUpperCase();
  if (combined.includes('KIDS') || combined.includes('CHILD') || combined.includes('JUNIOR')) {
    return 'KIDS';
  }
  if (combined.includes('WOMEN') || combined.includes('HEEL') || combined.includes('JUTTI')) {
    return 'WOMEN';
  }
  if (combined.includes('UNISEX') || combined.includes('CLOG') || combined.includes('SLIDER')) {
    return 'UNISEX';
  }
  return 'MEN';
}

export function inferFootwearStandardFromSizes(sizes: string[]): FootwearStandard {
  for (const sz of sizes) {
    const upper = String(sz || '')
      .trim()
      .toUpperCase();
    if (!upper) continue;
    if (upper.includes('UK') && upper.includes('EU')) return 'UK_EU';
    if (upper.startsWith('EU ') || upper.startsWith('EURO ')) return 'EU';
    if (upper.startsWith('US ')) return 'US';
    if (upper.endsWith(' CM') || upper.endsWith('CM') || upper.startsWith('JP ')) return 'CM';
    if (upper.startsWith('IND ')) return 'IND';
    if (upper.startsWith('UK ')) return 'UK';
  }
  return 'UK';
}

export function getFootwearSizes(audience: FootwearAudience, standard: FootwearStandard): string[] {
  return FOOTWEAR_SIZE_MATRIX[audience]?.[standard] || FOOTWEAR_SIZE_MATRIX.MEN.UK;
}

export function getAllFootwearPresetSizes(): Set<string> {
  const all = new Set<string>();
  Object.values(FOOTWEAR_SIZE_MATRIX).forEach((byStandard) => {
    Object.values(byStandard).forEach((list) => {
      list.forEach((sz) => all.add(sz));
    });
  });
  return all;
}
