import { NextRequest, NextResponse } from 'next/server';

import {
  normalizeUploadMimeType,
  uploadMediaToCloudinary,
  validateDocumentFile,
  validateImageFile,
} from '@/backend/lib/cloudinary';
import { checkRateLimit, getClientIp } from '@/backend/lib/rate-limit';

export const maxDuration = 60;

/**
 * POST /api/v1/seller/register/upload
 *
 * Public rate-limited image upload endpoint dedicated to Seller Onboarding Step 3 (shop logo)
 * and Step 7 (KYB verification documents: PAN card, Shop photo, GST certificate, Udyam certificate).
 * Only permits strict image formats (JPG, PNG, WEBP, AVIF) up to 4MB into Cloudinary `seller_shops`.
 */
export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rate = checkRateLimit(`seller-reg-upload:${clientIp}`, {
      limit: 25,
      windowMs: 15 * 60 * 1000,
    });

    if (!rate.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Too many document uploads from this network. Please wait a few minutes.',
        },
        { status: 429 },
      );
    }

    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { success: false, message: 'Multipart form-data with image file is required.' },
        { status: 400 },
      );
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const docType = String(formData.get('docType') || 'document').toLowerCase();

    if (!file) {
      return NextResponse.json(
        { success: false, message: 'No image file provided.' },
        { status: 400 },
      );
    }

    const isBrandingAsset = docType.startsWith('shop-logo') || docType.startsWith('shop-banner');
    const resolvedMime = normalizeUploadMimeType(file.type, file.name);
    const validation = isBrandingAsset
      ? validateImageFile(resolvedMime, file.size, 'seller_shops')
      : validateDocumentFile(resolvedMime, file.size, 'seller_shops');
    if (!validation.valid) {
      return NextResponse.json({ success: false, message: validation.error }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const base64Data = `data:${resolvedMime};base64,${buffer.toString('base64')}`;

    const uploaded = await uploadMediaToCloudinary(base64Data, {
      folder: 'seller_shops',
      customSlug: `onboarding-${docType}`,
      imageNumber: 1,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Document photo uploaded successfully.',
        data: [uploaded],
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error('❌ Seller Registration Upload Error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to upload image.' },
      { status: 500 },
    );
  }
}
