import { describe, expect, it } from 'vitest';

import {
  normalizeUploadMimeType,
  validateDocumentFile,
  validateImageFile,
} from '../../src/backend/lib/cloudinary';
import { parseJsonSafe } from '../../src/frontend/lib/media-upload';

describe('Seller Document Upload Helpers', () => {
  it('infers missing or generic mobile MIME types from filename extension', () => {
    expect(normalizeUploadMimeType('', 'pan-card.jpg')).toBe('image/jpeg');
    expect(normalizeUploadMimeType('application/octet-stream', 'enrolment.pdf')).toBe(
      'application/pdf',
    );
    expect(normalizeUploadMimeType('binary/octet-stream', 'signature.png')).toBe('image/png');
    expect(normalizeUploadMimeType('', 'dukan-photo.HEIC')).toBe('image/heic');
    expect(normalizeUploadMimeType('image/webp', 'shop.webp')).toBe('image/webp');
  });

  it('rejects HEIC cleanly with helpful message and accepts valid docs under 4MB', () => {
    const heic = validateDocumentFile('image/heic', 1024 * 1024, 'seller_shops');
    expect(heic.valid).toBe(false);
    expect(heic.error).toContain('HEIC');

    const okPdf = validateDocumentFile('application/pdf', 2 * 1024 * 1024, 'seller_shops');
    expect(okPdf.valid).toBe(true);

    const bigPdf = validateDocumentFile('application/pdf', 4.5 * 1024 * 1024, 'seller_shops');
    expect(bigPdf.valid).toBe(false);

    const bigImg = validateImageFile('image/jpeg', 4.5 * 1024 * 1024, 'seller_shops');
    expect(bigImg.valid).toBe(false);
    expect(bigImg.error).toContain('4MB');
  });

  it('parses non-JSON 413 HTML payloads safely without throwing', async () => {
    const mockRes = new Response('Request Entity Too Large', { status: 413 });
    const parsed = await parseJsonSafe(mockRes);
    expect(parsed.success).toBe(false);
    expect(parsed.message).toContain('too large');
  });
});
