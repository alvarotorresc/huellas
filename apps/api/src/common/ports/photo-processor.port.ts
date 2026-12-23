import type { PhotoVariant } from './photo-storage.port.js';

/** Implemented by the photos module, which has to export it globally. */
export const PHOTO_PROCESSOR = Symbol('PhotoProcessor');

export interface ProcessedPhoto {
  variants: Record<PhotoVariant, Buffer>;
  /** Size of the `original` variant, in pixels. */
  width: number;
  height: number;
}

export interface PhotoProcessor {
  /**
   * Checks an uploaded file by its content and re-encodes it without metadata.
   * Whatever cannot be read safely is refused with `UNSUPPORTED_MEDIA`.
   */
  process(upload: Buffer): Promise<ProcessedPhoto>;
}
