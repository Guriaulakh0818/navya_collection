import { Client } from '@gradio/client';
import { NextRequest, NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/session';
import {
  buildPhotoshootPrompt,
  isSafeRemoteImageUrl,
  StudioEngineMode,
} from '@/shared/config/ai-studio-presets';

export const maxDuration = 60;

/**
 * Extracts a downloadable image URL from varied Gradio FileData / tuple responses.
 */
function extractGradioImageUrl(data: unknown): string | null {
  if (!Array.isArray(data)) return null;
  for (const candidate of [data[1], data[0]]) {
    if (!candidate) continue;
    if (typeof candidate === 'string' && candidate.startsWith('http')) return candidate;
    if (Array.isArray(candidate) && candidate[0]?.url) return candidate[0].url;
    if (typeof candidate === 'object') {
      const obj = candidate as Record<string, unknown>;
      if (typeof obj.url === 'string' && obj.url) return obj.url;
      if (typeof obj.path === 'string' && obj.path.startsWith('http')) return obj.path;
    }
  }
  return null;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms),
    ),
  ]);
}

async function runBriaCutout(
  imageBlob: Blob,
  clientOptions: { token: string } | undefined,
): Promise<{ remoteUrl: string; engineUsed: string }> {
  // Attempt 1: Bria AI RMBG-2.0 (sharper edge matting for garments, embroidery, and footwear)
  try {
    const app20 = await withTimeout(
      Client.connect('briaai/BRIA-RMBG-2.0', clientOptions as any),
      15000,
      'BRIA-RMBG-2.0 connect',
    );
    const res20 = await withTimeout(app20.predict('/image', [imageBlob]), 30000, 'BRIA-RMBG-2.0');
    const url20 = extractGradioImageUrl(res20?.data);
    if (url20) {
      return { remoteUrl: url20, engineUsed: 'BRIA-RMBG-2.0' };
    }
  } catch (err20: any) {
    console.warn('[AI_STUDIO] RMBG-2.0 attempt failed, falling back to RMBG-1.4:', err20?.message);
  }

  // Attempt 2: Bria AI RMBG-1.4 fallback (no ZeroGPU quota restriction)
  const app14 = await withTimeout(
    Client.connect('briaai/BRIA-RMBG-1.4', clientOptions as any),
    15000,
    'BRIA-RMBG-1.4 connect',
  );
  const res14 = await withTimeout(app14.predict('/run', [imageBlob]), 35000, 'BRIA-RMBG-1.4');
  const url14 = extractGradioImageUrl(res14?.data);
  if (!url14) {
    throw new Error('Cutout engine did not return an image. Please try a clearer product photo.');
  }
  return { remoteUrl: url14, engineUsed: 'BRIA-RMBG-1.4' };
}

async function runBriaProductShot(
  imageBlob: Blob,
  prompt: string,
  clientOptions: { token: string } | undefined,
): Promise<{ remoteUrl: string; engineUsed: string }> {
  const app = await withTimeout(
    Client.connect('briaai/Product-Shot-Generation', clientOptions as any),
    15000,
    'BRIA Product Shot connect',
  );
  const res = await withTimeout(
    app.predict('/run', [imageBlob, prompt]),
    42000,
    'BRIA Product Shot render',
  );
  const url = extractGradioImageUrl(res?.data);
  if (!url) {
    throw new Error('Product Shot generator did not return a rendered studio scene.');
  }
  return { remoteUrl: url, engineUsed: 'BRIA-Product-Shot' };
}

/**
 * POST /api/v1/seller/ai/studio-enhance
 *
 * Generates either:
 * 1) `mode: 'photoshoot'` -> Full AI scene photoshoot with realistic studio/lifestyle lighting via Bria Product Shot
 *    (with automatic precision Studio Cutout fallback if generative GPU queue is saturated).
 * 2) `mode: 'cutout'` -> High-precision transparent cutout via BRIA-RMBG-2.0 -> BRIA-RMBG-1.4 fallback.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Authentication required. Please log in.' },
        { status: 401 },
      );
    }

    const clientToken = request.headers.get('x-hf-token')?.trim();
    const token =
      clientToken ||
      process.env.HUGGINGFACE_API_TOKEN?.trim() ||
      process.env.HF_TOKEN?.trim() ||
      process.env.HUGGING_FACE_TOKEN?.trim();
    const clientOptions = token ? { token } : undefined;

    const contentType = request.headers.get('content-type') || '';
    let imageBlob: Blob | null = null;
    let mode: StudioEngineMode = 'photoshoot';
    let scenePresetId = 'luxury_catalog';
    let customPrompt = '';
    let productName = '';
    let productCategory = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json(
          { success: false, message: 'No image file provided in payload.' },
          { status: 400 },
        );
      }
      imageBlob = file;
      const rawMode = String(formData.get('mode') || '').trim();
      if (rawMode === 'cutout' || rawMode === 'photoshoot') mode = rawMode;
      scenePresetId = String(formData.get('scenePresetId') || scenePresetId);
      customPrompt = String(formData.get('customPrompt') || '');
      productName = String(formData.get('productName') || '');
      productCategory = String(formData.get('productCategory') || '');
    } else {
      const body = await request.json().catch(() => ({}));
      const raw = body.image || body.imageUrl || body.imageBase64;
      if (!raw || typeof raw !== 'string') {
        return NextResponse.json(
          { success: false, message: 'No image data provided.' },
          { status: 400 },
        );
      }

      if (body.mode === 'cutout' || body.mode === 'photoshoot') mode = body.mode;
      if (typeof body.scenePresetId === 'string') scenePresetId = body.scenePresetId;
      if (typeof body.customPrompt === 'string') customPrompt = body.customPrompt;
      if (typeof body.productName === 'string') productName = body.productName;
      if (typeof body.productCategory === 'string') productCategory = body.productCategory;

      if (raw.startsWith('http://') || raw.startsWith('https://')) {
        if (!isSafeRemoteImageUrl(raw)) {
          return NextResponse.json(
            { success: false, message: 'Invalid or restricted remote image URL.' },
            { status: 400 },
          );
        }
        const remoteRes = await fetch(raw);
        if (!remoteRes.ok) {
          return NextResponse.json(
            { success: false, message: 'Failed to download original image for AI processing.' },
            { status: 400 },
          );
        }
        imageBlob = await remoteRes.blob();
      } else {
        const cleaned = raw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        const buf = Buffer.from(cleaned, 'base64');
        imageBlob = new Blob([buf], { type: 'image/png' });
      }
    }

    if (!imageBlob || imageBlob.size === 0) {
      return NextResponse.json(
        { success: false, message: 'Empty image buffer received.' },
        { status: 400 },
      );
    }

    let remoteUrl: string | null = null;
    let engineUsed = '';
    let resultType: StudioEngineMode = mode;
    let fallbackNotice: string | undefined;

    if (mode === 'photoshoot') {
      const prompt = buildPhotoshootPrompt({
        scenePresetId,
        customPrompt,
        productName,
        productCategory,
      });

      try {
        const shot = await runBriaProductShot(imageBlob, prompt, clientOptions);
        remoteUrl = shot.remoteUrl;
        engineUsed = shot.engineUsed;
        resultType = 'photoshoot';
      } catch (shotErr: any) {
        console.warn(
          '[AI_STUDIO] Product-Shot-Generation busy/failed, falling back to precision studio cutout:',
          shotErr?.message,
        );
        const cutout = await runBriaCutout(imageBlob, clientOptions);
        remoteUrl = cutout.remoteUrl;
        engineUsed = cutout.engineUsed;
        resultType = 'cutout';
        fallbackNotice =
          'AI Scene server is currently busy; precision Studio Cutout + Cyclorama Backdrop has been applied automatically.';
      }
    } else {
      const cutout = await runBriaCutout(imageBlob, clientOptions);
      remoteUrl = cutout.remoteUrl;
      engineUsed = cutout.engineUsed;
      resultType = 'cutout';
    }

    const imgRes = await fetch(remoteUrl);
    if (!imgRes.ok) {
      throw new Error(`Failed to retrieve AI studio output: ${imgRes.statusText}`);
    }

    const arrayBuffer = await imgRes.arrayBuffer();
    const mimeType = imgRes.headers.get('content-type')?.split(';')[0] || 'image/png';
    const base64Image = `data:${mimeType};base64,${Buffer.from(arrayBuffer).toString('base64')}`;

    return NextResponse.json({
      success: true,
      message: `Studio photo generated successfully using ${engineUsed}.`,
      data: {
        resultType,
        engineUsed,
        image: base64Image,
        cutout: base64Image, // preserve backwards-compatible key
        ...(fallbackNotice ? { fallbackNotice } : {}),
      },
    });
  } catch (error: any) {
    console.error('[BRIA_AI_STUDIO_ERROR]', error);
    const msg = String(error?.message || '');
    const friendlyMessage =
      msg.includes('ZeroGPU') || msg.includes('quota') || msg.includes('runs limit')
        ? 'AI Studio is experiencing peak GPU load right now. Please wait 30 seconds and try again.'
        : msg || 'Internal server error while processing image in AI Studio.';
    return NextResponse.json(
      {
        success: false,
        message: friendlyMessage,
      },
      { status: 500 },
    );
  }
}
