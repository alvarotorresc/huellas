import { describe, expect, it, vi } from 'vitest';
import { withPictures } from '../testing/browser';
import { fitSize, fromDataUrl, reducePhoto, toDataUrl, UnreadablePhoto } from './reduce';

const jpeg = new Blob(['x'], { type: 'image/jpeg' });

describe('fitSize', () => {
  it('should shrink the longest side and never enlarge', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe('reducePhoto', () => {
  it('should redraw the picture upright as WebP', async () => {
    const encoded = withPictures();

    await expect(reducePhoto(jpeg)).resolves.toMatchObject({ type: 'image/webp', size: 1000 });
    expect(createImageBitmap).toHaveBeenCalledWith(jpeg, { imageOrientation: 'from-image' });
    expect(encoded).toHaveLength(1);
  });

  it('should lower the quality until the photo is small enough', async () => {
    const encoded = withPictures({ sizes: [500_000, 400_000, 200_000] });

    await expect(reducePhoto(jpeg)).resolves.toMatchObject({ size: 200_000 });
    expect(encoded.map((e) => e.quality)).toEqual([0.8, 0.65, 0.5]);
  });

  it('should write JPEG where WebP cannot be written', async () => {
    withPictures({ webp: false });

    await expect(reducePhoto(jpeg)).resolves.toMatchObject({ type: 'image/jpeg' });
  });

  it('should refuse what is not a picture', async () => {
    withPictures();

    await expect(reducePhoto(new Blob(['x'], { type: 'text/plain' }))).rejects.toBeInstanceOf(
      UnreadablePhoto,
    );
  });

  it('should refuse when there is nowhere to draw', async () => {
    withPictures();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    await expect(reducePhoto(jpeg)).rejects.toBeInstanceOf(UnreadablePhoto);
  });
});

describe('data addresses', () => {
  it('should carry a photo to text and back', async () => {
    const text = await toDataUrl(new Blob(['abc'], { type: 'image/webp' }));

    expect(text).toMatch(/^data:image\/webp;base64,/);
    const blob = fromDataUrl(text);
    expect(blob.type).toBe('image/webp');
    expect(blob.size).toBe(3);
    expect(fromDataUrl('nonsense').type).toBe('application/octet-stream');
  });
});
