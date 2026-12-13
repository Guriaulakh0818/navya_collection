import { afterEach, describe, expect, it, vi } from 'vitest';

import { uploadProofMediaFile } from '../../src/frontend/lib/media-upload';

describe('uploadProofMediaFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uploads small images to /api/v1/upload?folder=packing_proofs and unwraps array response', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: async () =>
        JSON.stringify({
          success: true,
          data: [
            {
              publicId: 'navya-collection/packing_proofs/asset-123',
              url: 'http://res.cloudinary.com/demo/image/upload/v1/asset-123.jpg',
              secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/asset-123.jpg',
            },
          ],
        }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const smallPhoto = new File([new Uint8Array(1024)], 'condition.jpg', { type: 'image/jpeg' });
    const res = await uploadProofMediaFile(smallPhoto, 'packing_proofs');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/upload?folder=packing_proofs');
    expect(res).toEqual({
      url: 'https://res.cloudinary.com/demo/image/upload/v1/asset-123.jpg',
      publicId: 'navya-collection/packing_proofs/asset-123',
      mediaType: 'IMAGE',
    });
  });

  it('uses signed direct Cloudinary upload for packing videos (up to 50MB)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            success: true,
            data: {
              cloudName: 'demo',
              apiKey: 'key123',
              timestamp: 1700000000,
              signature: 'sig_abc',
              folder: 'navya-collection/packing_proofs',
              publicId: 'packing_proofs-01-xyz',
              resourceType: 'video',
              uploadUrl: 'https://api.cloudinary.com/v1_1/demo/video/upload',
            },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            secure_url: 'https://res.cloudinary.com/demo/video/upload/v1/packing_proofs-01-xyz.mp4',
            public_id: 'navya-collection/packing_proofs/packing_proofs-01-xyz',
          }),
      });
    vi.stubGlobal('fetch', fetchMock);

    // Simulate 12MB MP4 video even when browser leaves file.type empty
    const bigVideo = new File([new Uint8Array(100)], 'packed-parcel.mp4', { type: '' });
    Object.defineProperty(bigVideo, 'size', { value: 12 * 1024 * 1024 });

    const res = await uploadProofMediaFile(bigVideo, 'packing_proofs');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/upload/signature');
    expect(fetchMock.mock.calls[1][0]).toBe('https://api.cloudinary.com/v1_1/demo/video/upload');
    expect(res).toEqual({
      url: 'https://res.cloudinary.com/demo/video/upload/v1/packing_proofs-01-xyz.mp4',
      publicId: 'navya-collection/packing_proofs/packing_proofs-01-xyz',
      mediaType: 'VIDEO',
    });
  });

  it('rejects oversized videos above 50MB cleanly before network upload', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const hugeVideo = new File([new Uint8Array(10)], 'too-big.mp4', { type: 'video/mp4' });
    Object.defineProperty(hugeVideo, 'size', { value: 55 * 1024 * 1024 });

    await expect(uploadProofMediaFile(hugeVideo, 'packing_proofs')).rejects.toThrow('50MB');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
