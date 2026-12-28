/**
 * Lightweight, dependency-free ISO/IEC 15417 Code 128 Set B barcode encoder.
 * Produces real scannable SVG bars for AWB numbers and Sub-Order IDs on thermal labels.
 */

const CODE128_PATTERNS: readonly string[] = [
  '212222',
  '222122',
  '222221',
  '121223',
  '121322',
  '131222',
  '122213',
  '122312',
  '132212',
  '221213',
  '221312',
  '231212',
  '112232',
  '122132',
  '122231',
  '113222',
  '123122',
  '123221',
  '223211',
  '221132',
  '221231',
  '213212',
  '223112',
  '312131',
  '311222',
  '321122',
  '321221',
  '312212',
  '322112',
  '322211',
  '212123',
  '212321',
  '232121',
  '111323',
  '131123',
  '131321',
  '112313',
  '132113',
  '132311',
  '211313',
  '231113',
  '231311',
  '112133',
  '112331',
  '132131',
  '113123',
  '113321',
  '133121',
  '313121',
  '211331',
  '231131',
  '213113',
  '213311',
  '213131',
  '311123',
  '311321',
  '331121',
  '312113',
  '312311',
  '332111',
  '314111',
  '221411',
  '431111',
  '111224',
  '111422',
  '121124',
  '121421',
  '141122',
  '141221',
  '112214',
  '112412',
  '122114',
  '122411',
  '142112',
  '142211',
  '241211',
  '221114',
  '413111',
  '241112',
  '134111',
  '111242',
  '121142',
  '121241',
  '114212',
  '124112',
  '124211',
  '411212',
  '421112',
  '421211',
  '212141',
  '214121',
  '412121',
  '111143',
  '111341',
  '131141',
  '114113',
  '114311',
  '411113',
  '411311',
  '113141',
  '114131',
  '311141',
  '411131',
  '211412',
  '211214',
  '211232',
  '2331112',
];

const START_CODE_B = 104;
const STOP_CODE = 106;

export interface Code128EncodedResult {
  bars: Array<{ x: number; width: number }>;
  totalWidth: number;
  sanitizedValue: string;
}

/**
 * Encodes an ASCII string into Code 128 Set B bar positions (1 unit = module width).
 */
export function encodeCode128Bars(rawValue: string, quietZoneModules = 8): Code128EncodedResult {
  const sanitized = String(rawValue || '')
    .trim()
    .replace(/[^\x20-\x7E]/g, '');
  const payload = sanitized || 'JVK-ORDER';

  const codes: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < payload.length; i++) {
    const val = payload.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const bars: Array<{ x: number; width: number }> = [];
  let cursor = quietZoneModules;

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] || CODE128_PATTERNS[0];
    for (let j = 0; j < pattern.length; j++) {
      const moduleWidth = Number(pattern[j]);
      if (j % 2 === 0) {
        bars.push({ x: cursor, width: moduleWidth });
      }
      cursor += moduleWidth;
    }
  }

  return {
    bars,
    totalWidth: cursor + quietZoneModules,
    sanitizedValue: payload,
  };
}

/**
 * Generates an inline SVG string representing a scannable Code 128B barcode.
 */
export function generateCode128Svg(
  rawValue: string,
  options?: { height?: number; className?: string; ariaLabel?: string },
): string {
  const height = options?.height ?? 44;
  const encoded = encodeCode128Bars(rawValue);
  const safeLabel = (options?.ariaLabel || encoded.sanitizedValue).replace(/"/g, '&quot;');
  const classAttr = options?.className ? ` class="${options.className}"` : '';

  const rects = encoded.bars
    .map((b) => `<rect x="${b.x}" y="0" width="${b.width}" height="${height}" />`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${encoded.totalWidth} ${height}" preserveAspectRatio="none" role="img" aria-label="Barcode ${safeLabel}"${classAttr} style="display:block;width:100%;height:${height}px;shape-rendering:crispEdges;"><rect x="0" y="0" width="${encoded.totalWidth}" height="${height}" fill="#ffffff"/><g fill="#000000">${rects}</g></svg>`;
}
