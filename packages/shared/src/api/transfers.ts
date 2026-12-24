// Handing an animal somebody found to a shelter. The shelter gets the sighting,
// never the contact of whoever brought it.
import { z } from 'zod';
import { TRANSFER_STATUSES } from '../domain/enums.js';
import { instant } from './fields.js';
import { publicSightingSchema } from './public.js';

export const requestTransferSchema = z.strictObject({ shelterId: z.uuid() });
export type RequestTransfer = z.infer<typeof requestTransferSchema>;

/** A shelter records an animal left by somebody who cannot ask for it. */
export const handoverSchema = z.strictObject({
  sightingId: z.uuid(),
  /** Who brought it, for the shelter and the administration alone. */
  handedOverByNote: z.string().trim().min(1).max(300),
});
export type Handover = z.infer<typeof handoverSchema>;

/** A transfer as whoever asked for it reads it. */
export const transferSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(TRANSFER_STATUSES),
  shelter: z.strictObject({ id: z.uuid(), name: z.string() }),
  createdAt: instant,
  resolvedAt: instant.nullable(),
});
export type Transfer = z.infer<typeof transferSchema>;

/** A yes says which sighting it is a yes to: the one the shelter was shown. */
export const acceptTransferSchema = z.strictObject({ version: z.string().max(100) });
export type AcceptTransfer = z.infer<typeof acceptTransferSchema>;

/** A transfer as the receiving shelter reads it. */
export const shelterTransferSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(TRANSFER_STATUSES),
  createdAt: instant,
  resolvedAt: instant.nullable(),
  handedOverByNote: z.string().nullable(),
  sighting: publicSightingSchema,
  /** Names what was read about the sighting: accepting it sends it back. */
  version: z.string(),
  /** The reports whose owner said the animal is theirs. */
  confirmedBy: z.array(
    z.strictObject({ reportCode: z.string(), reportName: z.string().nullable() }),
  ),
});
export type ShelterTransfer = z.infer<typeof shelterTransferSchema>;
