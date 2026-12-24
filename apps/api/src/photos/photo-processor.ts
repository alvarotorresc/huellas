import { fork } from 'node:child_process';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from '../common/app-error.js';
import type { PhotoProcessor, ProcessedPhoto } from '../common/ports/photo-processor.port.js';
import type { DecodeJob, DecodeResult } from './decode-worker.js';
import { sniffImageType } from './image-type.js';
import type { ImageType } from './image-type.js';

export interface PhotoLimits {
  maxBytes: number;
  maxPixels: number;
  timeoutMs: number;
  maxMemoryBytes: number;
  /** Images decoded at the same time; the rest wait. */
  concurrency: number;
  /** Uploads held in memory until their turn; one more is refused. */
  maxWaiting: number;
}

export const PHOTO_LIMITS: PhotoLimits = {
  maxBytes: 8 * 1024 * 1024,
  maxPixels: 40_000_000,
  timeoutMs: 10_000,
  maxMemoryBytes: 512 * 1024 * 1024,
  concurrency: 2,
  maxWaiting: 16,
};

// The same extension as this file: `.js` once built, `.ts` when Node runs the
// sources, which strips the types itself.
const WORKER = fileURLToPath(
  new URL(`./decode-worker${extname(import.meta.url)}`, import.meta.url),
);

// One answer for everything that cannot be read safely: it does not say which
// limit a hostile file hit.
const unsupported = () => new AppError('UNSUPPORTED_MEDIA', 415);

/**
 * Checks an upload by its content and re-encodes it in a separate process with a
 * time and a memory limit. Nothing of the received file is kept.
 */
export class SandboxedPhotoProcessor implements PhotoProcessor {
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly limits: PhotoLimits = PHOTO_LIMITS,
    /** Whether to save room, asked for each upload. */
    private readonly compact: () => Promise<boolean> = () => Promise.resolve(false),
  ) {}

  async process(upload: Buffer): Promise<ProcessedPhoto> {
    if (upload.length > this.limits.maxBytes) throw new AppError('PAYLOAD_TOO_LARGE', 413);
    const type = sniffImageType(upload);
    if (!type) throw unsupported();

    await this.acquire();
    try {
      return await this.decode(upload, type, await this.compact());
    } finally {
      this.release();
    }
  }

  private async acquire(): Promise<void> {
    if (this.running < this.limits.concurrency) {
      this.running += 1;
      return;
    }
    if (this.waiting.length >= this.limits.maxWaiting) {
      throw new AppError('SERVICE_UNAVAILABLE', 503);
    }
    // The one that finishes hands its place over.
    await new Promise<void>((resolve) => this.waiting.push(resolve));
  }

  private release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.running -= 1;
  }

  private decode(image: Buffer, type: ImageType, compact: boolean): Promise<ProcessedPhoto> {
    return new Promise((resolve, reject) => {
      // The decoder gets no environment: it has no use for the application secrets.
      const worker = fork(WORKER, [], {
        env: {},
        execArgv: ['--max-old-space-size=128'],
        serialization: 'advanced',
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
      const timer = setTimeout(() => worker.kill('SIGKILL'), this.limits.timeoutMs);
      let result: DecodeResult | undefined;

      worker.on('message', (message: DecodeResult) => (result = message));
      worker.on('error', (error) => {
        clearTimeout(timer);
        worker.kill('SIGKILL');
        reject(error);
      });
      worker.on('exit', () => {
        clearTimeout(timer);
        if (!result?.ok) {
          reject(unsupported());
          return;
        }
        const { original, medium, thumb, width, height } = result;
        resolve({
          variants: {
            original: Buffer.from(original),
            medium: Buffer.from(medium),
            thumb: Buffer.from(thumb),
          },
          width,
          height,
        });
      });

      const job: DecodeJob = {
        image,
        type,
        maxPixels: this.limits.maxPixels,
        maxMemoryBytes: this.limits.maxMemoryBytes,
        compact,
      };
      // A worker that died while starting is reported by `exit`.
      worker.send(job, () => {});
    });
  }
}
