export interface UploadedMediaAsset {
  url: string;
  publicId?: string;
  mediaType: 'IMAGE' | 'VIDEO';
}

const SERVERLESS_SAFE_LIMIT_BYTES = 3.5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

async function parseJsonSafe(res: Response): Promise<any> {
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
