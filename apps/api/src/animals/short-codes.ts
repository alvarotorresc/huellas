import { generateCode, SHORT_CODE_LENGTHS } from '@huellas/shared';
import type { ShortCodePort } from '../common/ports/short-code.port.js';
import type { Tx } from '../common/ports/tx.js';

const ATTEMPTS_PER_LENGTH = 5;

export class ShortCodes implements ShortCodePort {
  constructor(private readonly random: (size: number) => Uint8Array) {}

  /** A new code, one character longer when the short ones keep colliding. */
  async assign(tx: Tx, target: { animalId: string } | { lostReportId: string }): Promise<string> {
    for (const length of SHORT_CODE_LENGTHS) {
      for (let attempt = 0; attempt < ATTEMPTS_PER_LENGTH; attempt += 1) {
        const code = generateCode(this.random, length);
        // A collision is skipped rather than raised, which would abort the transaction.
        const { count } = await tx.shortCode.createMany({
          data: [{ code, ...target }],
          skipDuplicates: true,
        });
        if (count === 1) return code;
      }
    }
    // Also reached if the target already has a code, which is a defect of the caller.
    throw new Error('Could not assign a short code');
  }
}
