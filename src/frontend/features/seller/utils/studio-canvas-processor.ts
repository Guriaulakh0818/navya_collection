import type { StudioAspectRatio, StudioBackgroundStyle } from '@/shared/config/ai-studio-presets';

export interface StudioCompositeOptions {
  bgStyle: StudioBackgroundStyle;
  aspectRatio: StudioAspectRatio;
  enableShadow: boolean;
  enableLightingBoost: boolean;
  enableEdgeCleanup: boolean;
  paddingPercent: number;
}

interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes the tight bounding box of visible foreground pixels (alpha > threshold).
 */
function findForegroundBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 14,
): BoundingBox {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const alpha = data[rowOffset + x * 4 + 3];
      if (alpha > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, width, height };
  }

  const margin = 2;
  const x = Math.max(0, minX - margin);
  const y = Math.max(0, minY - margin);
  const right = Math.min(width - 1, maxX + margin);
  const bottom = Math.min(height - 1, maxY + margin);

  return {
    x,
    y,
    width: right - x + 1,
    height: bottom - y + 1,
  };
}

/**
 * Suppresses faint alpha noise and pulls semi-transparent edge fringe pixels toward nearby solid interior colors.
 */
function defringeCutoutImageData(imgData: ImageData): ImageData {
  const { data, width, height } = imgData;
  const copy = new Uint8ClampedArray(data);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      const alpha = copy[idx + 3];

      if (alpha < 18) {
        data[idx + 3] = 0;
        continue;
      }

      if (alpha < 225) {
        // Average RGB from neighboring opaque pixels to replace room/background edge bleed
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;

        for (let dy = -2; dy <= 2; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const nIdx = (ny * width + nx) * 4;
            if (copy[nIdx + 3] >= 225) {
              sumR += copy[nIdx];
              sumG += copy[nIdx + 1];
              sumB += copy[nIdx + 2];
              count++;
            }
          }
        }

        if (count > 0) {
          const blend = 1 - alpha / 255;
          data[idx] = Math.round(copy[idx] * (1 - blend) + (sumR / count) * blend);
          data[idx + 1] = Math.round(copy[idx + 1] * (1 - blend) + (sumG / count) * blend);
          data[idx + 2] = Math.round(copy[idx + 2] * (1 - blend) + (sumB / count) * blend);
        }
      }
    }
  }

  return imgData;
}

/**
 * Applies gentle DSLR studio auto white-balance neutral shift and contrast/clarity curve.
 */
function applyStudioColorPolish(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  alphaAware: boolean,
) {
  const imgData = ctx.getImageData(0, 0, width, height);
  const { data } = imgData;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let brightCount = 0;

  // Estimate bright highlight tint for gentle white-balance neutralization
  for (let i = 0; i < data.length; i += 16) {
    const a = data[i + 3];
    if (alphaAware && a < 200) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum > 145 && lum < 248) {
      sumR += r;
      sumG += g;
      sumB += b;
      brightCount++;
    }
  }

  let gainR = 1;
  let gainG = 1;
  let gainB = 1;
  if (brightCount > 40) {
    const avgR = sumR / brightCount;
    const avgG = sumG / brightCount;
    const avgB = sumB / brightCount;
    const target = (avgR + avgG + avgB) / 3;
    // Clamp subtle 35% strength so deliberate warm gold/cream tones aren't washed out
    gainR = 1 + (Math.min(1.1, Math.max(0.9, target / Math.max(1, avgR))) - 1) * 0.35;
    gainG = 1 + (Math.min(1.1, Math.max(0.9, target / Math.max(1, avgG))) - 1) * 0.35;
    gainB = 1 + (Math.min(1.12, Math.max(0.9, target / Math.max(1, avgB))) - 1) * 0.4;
  }

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (alphaAware && a === 0) continue;

    let r = data[i] * gainR;
    let g = data[i + 1] * gainG;
    let b = data[i + 2] * gainB;

    // Subtle lift on dim midtones + gentle S-curve studio contrast
    r = ((r / 255 - 0.5) * 1.07 + 0.515) * 255;
    g = ((g / 255 - 0.5) * 1.07 + 0.515) * 255;
    b = ((b / 255 - 0.5) * 1.07 + 0.515) * 255;

    // Subtle micro-vibrance boost (preserves skin & neutral whites)
    const maxCh = Math.max(r, g, b);
    const minCh = Math.min(r, g, b);
    const sat = maxCh > 0 ? (maxCh - minCh) / maxCh : 0;
    const boost = 1 + (1 - sat) * 0.08;
    const mean = (r + g + b) / 3;
    r = mean + (r - mean) * boost;
    g = mean + (g - mean) * boost;
    b = mean + (b - mean) * boost;

    data[i] = Math.max(0, Math.min(255, Math.round(r)));
    data[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
    data[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Resolves standard target canvas pixel dimensions given subject ratio and catalog frame choice.
 */
function resolveTargetCanvasDimensions(
  naturalW: number,
  naturalH: number,
  aspectRatio: StudioAspectRatio,
): { width: number; height: number } {
  if (aspectRatio === '3:4') {
    return { width: 1200, height: 1600 };
  }
  if (aspectRatio === '1:1') {
    return { width: 1400, height: 1400 };
  }
  const safeW = Math.max(900, Math.min(naturalW || 1200, 1800));
  const scale = safeW / Math.max(1, naturalW || 1200);
  const safeH = Math.max(900, Math.min(Math.round((naturalH || 1600) * scale), 2200));
  return { width: safeW, height: safeH };
}

/**
 * Draws a soft infinity cyclorama photography studio backdrop instead of a flat color rectangle.
 */
function drawCycloramaStudioBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bgStyle: StudioBackgroundStyle,
  horizonY: number,
) {
  if (bgStyle === 'transparent') {
    ctx.clearRect(0, 0, width, height);
    return;
  }

  const palettes: Record<
    Exclude<StudioBackgroundStyle, 'transparent'>,
    { top: string; mid: string; floorTop: string; floorBot: string; glow: string }
  > = {
    white: {
      top: '#FAFAFB',
      mid: '#FFFFFF',
      floorTop: '#F4F5F7',
      floorBot: '#FFFFFF',
      glow: 'rgba(255, 255, 255, 0.9)',
    },
    grey: {
      top: '#E5E7EB',
      mid: '#F3F4F6',
      floorTop: '#E2E6EC',
      floorBot: '#F5F6F8',
      glow: 'rgba(255, 255, 255, 0.75)',
    },
    warm: {
      top: '#F7EFE4',
      mid: '#FFFDF9',
      floorTop: '#EFE4D6',
      floorBot: '#FAF6F0',
      glow: 'rgba(255, 252, 245, 0.85)',
    },
    sand: {
      top: '#EAE0D2',
      mid: '#F6EFE6',
      floorTop: '#DFD2C0',
      floorBot: '#F3ECE2',
      glow: 'rgba(255, 249, 240, 0.75)',
    },
    dark: {
      top: '#18181B',
      mid: '#27272A',
      floorTop: '#111114',
      floorBot: '#1F1F23',
      glow: 'rgba(255, 244, 224, 0.14)',
    },
  };

  const p = palettes[bgStyle];

  // Backdrop sweep gradient
  const wallGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  wallGrad.addColorStop(0, p.top);
  wallGrad.addColorStop(1, p.mid);
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, width, horizonY + 2);

  // Soft overhead beauty-dish key light bloom
  const keyLight = ctx.createRadialGradient(
    width * 0.45,
    height * 0.28,
    width * 0.05,
    width * 0.5,
    height * 0.42,
    Math.max(width, height) * 0.65,
  );
  keyLight.addColorStop(0, p.glow);
  keyLight.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = keyLight;
  ctx.fillRect(0, 0, width, height);

  // Floor cyclorama plane
  const floorGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  floorGrad.addColorStop(0, p.floorTop);
  floorGrad.addColorStop(0.28, p.mid);
  floorGrad.addColorStop(1, p.floorBot);
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // Soft cyclorama curve transition shadow
  const seamHeight = Math.max(24, height * 0.06);
  const seamGrad = ctx.createLinearGradient(
    0,
    horizonY - seamHeight * 0.5,
    0,
    horizonY + seamHeight,
  );
  seamGrad.addColorStop(0, 'rgba(0,0,0,0)');
  seamGrad.addColorStop(0.5, bgStyle === 'dark' ? 'rgba(0,0,0,0.35)' : 'rgba(15, 23, 42, 0.045)');
  seamGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = seamGrad;
  ctx.fillRect(0, horizonY - seamHeight * 0.5, width, seamHeight * 1.5);
}

/**
 * Renders a realistic grounded shadow derived from the product's actual alpha silhouette
 * instead of a generic flat ellipse.
 */
function drawSilhouetteFloorShadow(
  targetCtx: CanvasRenderingContext2D,
  subjectCanvas: HTMLCanvasElement,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  isDarkBg: boolean,
) {
  // Build black silhouette canvas from subject alpha channel
  const silCanvas = document.createElement('canvas');
  silCanvas.width = subjectCanvas.width;
  silCanvas.height = subjectCanvas.height;
  const silCtx = silCanvas.getContext('2d');
  if (!silCtx) return;

  silCtx.drawImage(subjectCanvas, 0, 0);
  silCtx.globalCompositeOperation = 'source-in';
  silCtx.fillStyle = '#090D16';
  silCtx.fillRect(0, 0, silCanvas.width, silCanvas.height);

  const floorBaseY = drawY + drawH;

  // 1. Wide, soft directional studio floor shadow (45-degree overhead-left key light)
  targetCtx.save();
  targetCtx.globalAlpha = isDarkBg ? 0.55 : 0.16;
  targetCtx.filter = `blur(${Math.max(12, Math.round(drawW * 0.03))}px)`;
  targetCtx.translate(drawX + drawW * 0.06, floorBaseY);
  targetCtx.transform(1, 0, 0.35, -0.22, 0, 0);
  targetCtx.drawImage(silCanvas, 0, -drawH, drawW, drawH);
  targetCtx.restore();

  // 2. Tight dark contact occlusion shadow right where item touches studio floor
  targetCtx.save();
  targetCtx.globalAlpha = isDarkBg ? 0.72 : 0.32;
  targetCtx.filter = `blur(${Math.max(4, Math.round(drawW * 0.01))}px)`;
  const contactW = drawW * 0.86;
  const contactX = drawX + (drawW - contactW) / 2;
  const contactH = Math.max(8, drawH * 0.028);
  targetCtx.beginPath();
  targetCtx.ellipse(
    contactX + contactW / 2,
    floorBaseY - contactH * 0.25,
    contactW * 0.44,
    contactH,
    0,
    0,
    Math.PI * 2,
  );
  const contactGrad = targetCtx.createRadialGradient(
    contactX + contactW / 2,
    floorBaseY - contactH * 0.25,
    contactW * 0.05,
    contactX + contactW / 2,
    floorBaseY - contactH * 0.25,
    contactW * 0.46,
  );
  contactGrad.addColorStop(0, 'rgba(9, 13, 22, 0.92)');
  contactGrad.addColorStop(0.55, 'rgba(9, 13, 22, 0.42)');
  contactGrad.addColorStop(1, 'rgba(9, 13, 22, 0)');
  targetCtx.fillStyle = contactGrad;
  targetCtx.fill();
  targetCtx.restore();
}

/**
 * Renders Cutout Mode into an authentic studio photograph on the target canvas.
 */
export function renderCutoutStudioOnCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  options: StudioCompositeOptions,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = img.naturalWidth || 1200;
  srcCanvas.height = img.naturalHeight || 1600;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return;

  srcCtx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);

  // 1. Clean fringe pixels and find tight bounding box around actual subject
  let rawData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
  if (options.enableEdgeCleanup) {
    rawData = defringeCutoutImageData(rawData);
    srcCtx.putImageData(rawData, 0, 0);
  }
  const bounds = findForegroundBounds(rawData.data, srcCanvas.width, srcCanvas.height);

  const croppedCanvas = document.createElement('canvas');
  croppedCanvas.width = bounds.width;
  croppedCanvas.height = bounds.height;
  const croppedCtx = croppedCanvas.getContext('2d');
  if (!croppedCtx) return;

  croppedCtx.drawImage(
    srcCanvas,
    bounds.x,
    bounds.y,
    bounds.width,
    bounds.height,
    0,
    0,
    bounds.width,
    bounds.height,
  );

  // 2. Apply DSLR studio white-balance & lighting polish to foreground subject only
  if (options.enableLightingBoost) {
    applyStudioColorPolish(croppedCtx, croppedCanvas.width, croppedCanvas.height, true);
  }

  // 3. Configure output frame dimensions (3:4 catalog, 1:1 square, or original)
  const { width, height } = resolveTargetCanvasDimensions(
    bounds.width,
    bounds.height,
    options.aspectRatio,
  );
  canvas.width = width;
  canvas.height = height;

  const pad = (options.paddingPercent / 100) * Math.min(width, height);
  const availW = width - pad * 2;
  const availH = height - pad * 2;

  const subjectAspect = bounds.width / Math.max(1, bounds.height);
  let drawW = availW;
  let drawH = drawW / subjectAspect;
  if (drawH > availH) {
    drawH = availH;
    drawW = drawH * subjectAspect;
  }

  const drawX = (width - drawW) / 2;
  const drawY = height - pad - drawH * 0.98 - (availH - drawH) * 0.25;
  const horizonY = Math.min(height * 0.85, Math.max(height * 0.58, drawY + drawH * 0.78));

  // 4. Draw infinity cyclorama studio backdrop
  drawCycloramaStudioBackground(ctx, width, height, options.bgStyle, horizonY);

  // 5. Draw silhouette + contact shadows onto studio floor
  if (options.enableShadow && options.bgStyle !== 'transparent') {
    drawSilhouetteFloorShadow(
      ctx,
      croppedCanvas,
      drawX,
      drawY,
      drawW,
      drawH,
      options.bgStyle === 'dark',
    );
  }

  // 6. Composite high-res subject cleanly
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(croppedCanvas, drawX, drawY, drawW, drawH);
  ctx.restore();
}

/**
 * Frames and polishes an AI-generated full photoshoot image into clean catalog aspect ratio.
 */
export function renderPhotoshootResultOnCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  aspectRatio: StudioAspectRatio,
  enablePolish: boolean,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const natW = img.naturalWidth || 1024;
  const natH = img.naturalHeight || 1024;

  const target =
    aspectRatio === 'original'
      ? { width: natW, height: natH }
      : resolveTargetCanvasDimensions(natW, natH, aspectRatio);

  canvas.width = target.width;
  canvas.height = target.height;

  // Cover-crop cleanly to preserve full scene without white bars
  const srcAspect = natW / Math.max(1, natH);
  const dstAspect = target.width / Math.max(1, target.height);

  let sx = 0;
  let sy = 0;
  let sw = natW;
  let sh = natH;

  if (srcAspect > dstAspect) {
    sw = Math.round(natH * dstAspect);
    sx = Math.round((natW - sw) / 2);
  } else if (srcAspect < dstAspect) {
    sh = Math.round(natW / dstAspect);
    sy = Math.round((natH - sh) / 2);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, target.width, target.height);

  if (enablePolish) {
    applyStudioColorPolish(ctx, target.width, target.height, false);
  }
}
