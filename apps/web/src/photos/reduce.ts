// A photo leaves the phone small and clean: redrawn upright, no larger than it is
// shown, and without any of what the camera wrote inside, place included.
export const MAX_SIDE = 1600;
export const TARGET_BYTES = 300 * 1024;
const QUALITIES = [0.8, 0.65, 0.5];

export class UnreadablePhoto extends Error {
  constructor() {
    super('The photo cannot be read');
    this.name = 'UnreadablePhoto';
  }
}

export function fitSize(width: number, height: number, side = MAX_SIDE) {
  const scale = Math.min(1, side / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new UnreadablePhoto())), type, quality),
  );

export async function reducePhoto(file: Blob): Promise<Blob> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new UnreadablePhoto();
  }

  const canvas = document.createElement('canvas');
  Object.assign(canvas, fitSize(picture.width, picture.height));
  const context = canvas.getContext('2d');
  if (!context) throw new UnreadablePhoto();
  // A transparent picture would come out black where JPEG is the only choice.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();

  let type = 'image/webp';
  let smallest: Blob | undefined;
  for (const quality of QUALITIES) {
    let blob = await encode(canvas, type, quality);
    // A browser that cannot write WebP answers with a PNG instead.
    if (blob.type !== type) {
      type = 'image/jpeg';
      blob = await encode(canvas, type, quality);
    }
    smallest = blob;
    if (blob.size <= TARGET_BYTES) break;
  }
  return smallest!;
}

export function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new UnreadablePhoto());
    reader.readAsDataURL(blob);
  });
}

export function fromDataUrl(dataUrl: string): Blob {
  const [head = '', base64 = ''] = dataUrl.split(',');
  const type = /^data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new Blob([bytes], { type });
}
