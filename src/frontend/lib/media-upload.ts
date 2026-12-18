export interface UploadedMediaAsset {
  url: string;
  publicId?: string;
  mediaType: 'IMAGE' | 'VIDEO';
}

const SERVERLESS_SAFE_LIMIT_BYTES = 3.5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_DOC_DIRECT_BYTES = 4 * 1024 * 1024;

export async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {
      success: false,
      message:
        res.status === 413 ? 'File is too large for direct server upload.' : text.slice(0, 180),
    };
  }
}

/**
 * Compresses & downscales large mobile camera photos client-side using HTML5 Canvas
 * so 5MB-20MB phone photos fit reliably under Vercel's 4MB upload ceiling while preserving
 * crisp KYC document text readability.
 */
export async function compressImageForUpload(
  file: File,
  options: { maxDimension?: number; targetBytes?: number } = {},
): Promise<File> {
  const maxDimension = options.maxDimension ?? 1800;
  const targetBytes = options.targetBytes ?? 2.2 * 1024 * 1024;

  const isPdf = file.type === 'application/pdf' || (file.name || '').toLowerCase().endsWith('.pdf');
  if (isPdf) return file;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }

  const rawType = (file.type || '').toLowerCase();
  const isStandardWebImage = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(
    rawType,
  );

  // Fast-path: already small standard image (< 1.5MB) — keep exact original bytes
  if (isStandardWebImage && file.size <= 1.5 * 1024 * 1024) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const imageEl = new window.Image();
      imageEl.onload = () => resolve(imageEl);
      imageEl.onerror = () => reject(new Error('UNDECODABLE_IMAGE'));
      imageEl.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return file;

    const qualitySteps = [0.86, 0.74, 0.62];
    const scaleCap = Math.min(1, maxDimension / Math.max(srcW, srcH));

    for (let attempt = 0; attempt < qualitySteps.length; attempt++) {
      const scale = attempt === 0 ? scaleCap : scaleCap * Math.pow(0.8, attempt);
      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;

      // White background ensures transparent PNGs / signatures don't turn black in JPEG
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', qualitySteps[attempt]),
      );

      if (blob && (blob.size <= targetBytes || attempt === qualitySteps.length - 1)) {
        const baseName = (file.name || 'document').replace(/\.[^.]+$/, '');
        return new File([blob], `${baseName}.jpg`, {
          type: 'image/jpeg',
          lastModified: Date.now(),
        });
      }
    }

    return file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Safely uploads seller onboarding logos & KYC document photos with:
 * - Automatic client-side image compression for oversized mobile camera photos
 * - 35s request timeout so spinners never stay stuck indefinitely
 * - Safe JSON / HTML (413) error parsing
 */
export async function uploadSellerRegistrationAsset(
  rawFile: File,
  docType: string,
  timeoutMs = 35000,
): Promise<{ url: string; publicId?: string }> {
  const nameLower = (rawFile.name || '').toLowerCase();
  const isPdf = rawFile.type === 'application/pdf' || nameLower.endsWith('.pdf');
  const isHeic =
    rawFile.type === 'image/heic' ||
    rawFile.type === 'image/heif' ||
    /\.(heic|heif)$/i.test(nameLower);

  if (isPdf && rawFile.size > MAX_DOC_DIRECT_BYTES) {
    throw new Error(
      `PDF file is ${(rawFile.size / (1024 * 1024)).toFixed(1)}MB (Max 4MB). Please compress the PDF or upload a clear photo/screenshot.`,
    );
  }

  let preparedFile = rawFile;
  if (!isPdf) {
    preparedFile = await compressImageForUpload(rawFile);
  }

  if (preparedFile.size > MAX_DOC_DIRECT_BYTES) {
    if (isHeic) {
      throw new Error(
        'HEIC photo exceeds 4MB and could not be compressed in browser. Please switch camera format to JPG/PNG or upload a screenshot.',
      );
    }
    throw new Error(
      `File size is ${(preparedFile.size / (1024 * 1024)).toFixed(1)}MB after compression (Max 4MB). Please crop or choose a clearer smaller photo.`,
    );
  }

  const formData = new FormData();
  formData.append('file', preparedFile);
  formData.append('docType', docType);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch('/api/v1/seller/register/upload', {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });
    const json = await parseJsonSafe(res);
    const uploadedItem = Array.isArray(json.data) ? json.data[0] : json.data;
    const url = uploadedItem?.secureUrl || uploadedItem?.url || json.secureUrl || json.url;

    if (!res.ok || !json.success || !url) {
      throw new Error(
        json.message ||
          (res.status === 413
            ? 'Photo is too large (>4MB). Please upload a smaller photo.'
            : 'Failed to upload document photo.'),
      );
    }

    return {
      url,
      publicId: uploadedItem?.publicId,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error(
        'Upload timed out due to slow connection. Please try again with a stable network.',
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

function resolveMediaKind(file: File): { isVideo: boolean; isImage: boolean; mimeType: string } {
  const rawType = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (rawType.startsWith('video/')) return { isVideo: true, isImage: false, mimeType: rawType };
  if (rawType.startsWith('image/')) return { isVideo: false, isImage: true, mimeType: rawType };

  if (/\.(mp4|mov|webm|mkv|avi|m4v)$/.test(name)) {
    const inferred = name.endsWith('.mov')
      ? 'video/quicktime'
      : name.endsWith('.webm')
        ? 'video/webm'
        : 'video/mp4';
    return { isVideo: true, isImage: false, mimeType: inferred };
  }
  if (/\.(jpg|jpeg|png|webp|avif|gif)$/.test(name)) {
    const inferred = name.endsWith('.png')
      ? 'image/png'
      : name.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    return { isVideo: false, isImage: true, mimeType: inferred };
  }
  return { isVideo: false, isImage: false, mimeType: rawType };
}

async function uploadDirectToCloudinary(
  file: File,
  folder: string,
  kind: { isVideo: boolean; mimeType: string },
): Promise<UploadedMediaAsset> {
  const sigRes = await fetch('/api/v1/upload/signature', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      folder,
      mimeType: kind.mimeType,
      fileSize: file.size,
      resourceType: kind.isVideo ? 'video' : 'image',
    }),
  });

  const sigJson = await parseJsonSafe(sigRes);
  if (!sigRes.ok || !sigJson.success || !sigJson.data?.uploadUrl) {
    throw new Error(sigJson.message || 'Could not initialize direct media upload.');
  }

  const { apiKey, timestamp, signature, folder: cloudFolder, publicId, uploadUrl } = sigJson.data;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('signature', signature);
  formData.append('folder', cloudFolder);
  if (publicId) {
    formData.append('public_id', publicId);
  }

  const cloudRes = await fetch(uploadUrl, {
    method: 'POST',
    body: formData,
  });
  const cloudJson = await parseJsonSafe(cloudRes);
  if (!cloudRes.ok || !cloudJson.secure_url) {
    throw new Error(cloudJson?.error?.message || cloudJson?.message || 'Cloudinary upload failed.');
  }

  return {
    url: cloudJson.secure_url,
    publicId: cloudJson.public_id,
    mediaType: kind.isVideo ? 'VIDEO' : 'IMAGE',
  };
}

/**
 * Uploads an image or video (up to 50MB) cleanly:
 * - Files > 3.5MB or videos upload directly to Cloudinary using a signed request
 *   so large packing videos never hit Vercel's 4.5MB serverless body limit.
 * - Smaller files upload through `/api/v1/upload?folder=...` and unwrap `data[0]`.
 */
export async function uploadProofMediaFile(
  file: File,
  folder: 'packing_proofs' | 'return_evidence' = 'packing_proofs',
): Promise<UploadedMediaAsset> {
  const kind = resolveMediaKind(file);

  if (!kind.isVideo && !kind.isImage) {
    throw new Error(
      'Unsupported file format. Please select an image (JPG, PNG, WEBP) or video (MP4, MOV, WEBM).',
    );
  }

  if (kind.isVideo && file.size > MAX_VIDEO_BYTES) {
    throw new Error('Video file exceeds 50MB limit. Please upload a smaller video.');
  }

  if (kind.isImage && file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image file exceeds 10MB limit.');
  }

  // Prefer direct signed upload for videos or files > 3.5MB to bypass serverless payload limits
  if (kind.isVideo || file.size > SERVERLESS_SAFE_LIMIT_BYTES) {
    try {
      return await uploadDirectToCloudinary(file, folder, kind);
    } catch (directErr) {
      if (file.size > SERVERLESS_SAFE_LIMIT_BYTES) {
        throw directErr;
      }
      // Small file fallback via server route if direct signature fails
    }
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('folder', folder);

  const uploadRes = await fetch(`/api/v1/upload?folder=${encodeURIComponent(folder)}`, {
    method: 'POST',
    body: formData,
  });
  const uploadJson = await parseJsonSafe(uploadRes);

  if (!uploadRes.ok || !uploadJson.success) {
    throw new Error(uploadJson.message || 'Upload to storage failed.');
  }

  const firstItem = Array.isArray(uploadJson.data) ? uploadJson.data[0] : uploadJson.data;
  const mediaUrl = firstItem?.secureUrl || firstItem?.url || firstItem?.optimizedUrl;
  if (!mediaUrl) {
    throw new Error('Upload succeeded but media URL was missing.');
  }

  return {
    url: mediaUrl,
    publicId: firstItem?.publicId,
    mediaType: kind.isVideo ? 'VIDEO' : 'IMAGE',
  };
}
