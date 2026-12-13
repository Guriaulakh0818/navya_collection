import { NextRequest, NextResponse } from 'next/server';

import {
  ALLOWED_IMAGE_TYPES,
  ALLOWED_VIDEO_TYPES,
  createSignedCloudinaryUpload,
  MAX_FILE_SIZE_PRODUCT_BYTES,
  MAX_FILE_SIZE_VIDEO_BYTES,
} from '@/lib/cloudinary';
import { getCurrentUser } from '@/lib/session';

const ALLOWED_SIGNED_FOLDERS = [
  'packing_proofs',
  'return_evidence',
  'seller_products',
  'seller_shops',
];

/**
 * POST /api/v1/upload/signature
 *
 * Issues a short-lived Cloudinary signature so sellers & customers can upload
 * packing/return videos (up to 50MB) and images directly to Cloudinary without hitting
 * Vercel's 4.5MB serverless body limit.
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

    const body = await request.json().catch(() => ({}));
    const folder = String(body.folder || 'packing_proofs').trim();
    const mimeType = String(body.mimeType || '').toLowerCase();
    const fileSize = Number(body.fileSize || 0);

    if (!ALLOWED_SIGNED_FOLDERS.includes(folder)) {
      return NextResponse.json(
        { success: false, message: `Unsupported direct upload folder '${folder}'.` },
        { status: 400 },
      );
    }

    const isVideo =
      mimeType.startsWith('video/') ||
      ALLOWED_VIDEO_TYPES.includes(mimeType) ||
      body.resourceType === 'video';
    const isImage = mimeType.startsWith('image/') || ALLOWED_IMAGE_TYPES.includes(mimeType);

    if (mimeType && !isVideo && !isImage) {
      return NextResponse.json(
        {
          success: false,
          message: `Unsupported file type '${mimeType}'. Upload JPG, PNG, WEBP, MP4, MOV, or WEBM.`,
        },
        { status: 400 },
      );
    }

    if (isVideo && fileSize > MAX_FILE_SIZE_VIDEO_BYTES) {
      return NextResponse.json(
        { success: false, message: 'Video size exceeds maximum 50MB limit.' },
        { status: 400 },
      );
    }

    if (!isVideo && fileSize > 10 * 1024 * 1024 && folder === 'packing_proofs') {
      return NextResponse.json(
        { success: false, message: 'Image size exceeds maximum 10MB limit.' },
        { status: 400 },
      );
    }

    if (
      !isVideo &&
      folder !== 'packing_proofs' &&
      folder !== 'return_evidence' &&
      fileSize > MAX_FILE_SIZE_PRODUCT_BYTES
    ) {
      return NextResponse.json(
        { success: false, message: 'Image size exceeds maximum 4MB limit.' },
        { status: 400 },
      );
    }

    const signed = createSignedCloudinaryUpload({
      folder,
      resourceType: isVideo ? 'video' : 'image',
      customSlug: typeof body.prefix === 'string' ? body.prefix : folder,
    });

    return NextResponse.json({ success: true, data: signed }, { status: 200 });
  } catch (error: any) {
    console.error('[UPLOAD_SIGNATURE_ERROR]', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to prepare upload signature.' },
      { status: 500 },
    );
  }
}
