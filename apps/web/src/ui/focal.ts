// The point of a photo that must stay in sight: the face of the animal. Stored as
// fractions of the picture, so that it holds for any crop.

export interface Focal {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/**
 * Where the circle starts before anybody points: a little above the middle, which
 * is where a face usually is.
 */
export const FACE_GUESS: Focal = { x: 0.5, y: 0.4 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** `object-position` for a cropped thumbnail. */
export function focalPosition({ x, y }: Focal): string {
  const percent = (value: number) => `${Math.round(clamp(value, 0, 1) * 100)}%`;
  return `${percent(x)} ${percent(y)}`;
}

/** Size of the picture once it covers the box, as `object-fit: cover` does. */
export function coverSize(box: Size, picture: Size): Size {
  const scale = Math.max(box.width / picture.width, box.height / picture.height);
  return { width: picture.width * scale, height: picture.height * scale };
}

/**
 * The fraction of the picture under a point of a box that shows it centred and
 * cropped.
 */
export function pointInPicture(point: Focal, box: Size, picture: Size): Focal {
  const covered = coverSize(box, picture);
  return {
    x: clamp((point.x + (covered.width - box.width) / 2) / covered.width, 0, 1),
    y: clamp((point.y + (covered.height - box.height) / 2) / covered.height, 0, 1),
  };
}

/** The reverse of `pointInPicture`: where a fraction of the picture is drawn. */
export function pointInBox(focal: Focal, box: Size, picture: Size): Focal {
  const covered = coverSize(box, picture);
  return {
    x: focal.x * covered.width - (covered.width - box.width) / 2,
    y: focal.y * covered.height - (covered.height - box.height) / 2,
  };
}

/**
 * How to draw a picture `zoom` times bigger than a box needs, with the face as
 * close to the middle as the edges of the picture allow.
 */
export function centredCrop(focal: Focal, box: Size, picture: Size, zoom = 1) {
  const covered = coverSize(box, picture);
  const width = covered.width * zoom;
  const height = covered.height * zoom;
  return {
    width,
    height,
    left: clamp(box.width / 2 - focal.x * width, box.width - width, 0),
    top: clamp(box.height / 2 - focal.y * height, box.height - height, 0),
  };
}
