// Animals a shelter offers for adoption, who asks about them and how the profile
// reaches the adopter. Nothing is ever sold or charged, so no field holds a price.
import { z } from 'zod';
import { ANIMAL_STATUSES, SPECIES } from '../domain/enums.js';
import { animalShape, chipNumber } from './animals.js';
import { instant, optionalText, phoneNumber } from './fields.js';
import { photoSchema } from './photos.js';
import { publicShelterAnimalSchema, publicTraits } from './public.js';

/** What only an animal offered for adoption says about itself. */
const adoptionShape = {
  approxAgeMonths: z.number().int().min(0).max(480).nullable(),
  neutered: z.boolean().nullable(),
  temperament: optionalText(500),
  adoptionRequirements: optionalText(500),
};

/** Either an animal the shelter took in, or one it already had. */
export const createShelterAnimalSchema = z.union([
  z.strictObject({ sightingId: z.uuid() }),
  z.strictObject({
    animal: z
      .strictObject({ ...animalShape, chipNumber: chipNumber.nullable(), ...adoptionShape })
      .partial()
      .required({ species: true }),
  }),
]);
export type CreateShelterAnimal = z.infer<typeof createShelterAnimalSchema>;

export const ADOPTION_STEPS = ['ADOPTION_AVAILABLE', 'ADOPTION_RESERVED', 'ADOPTED'] as const;

export const updateShelterAnimalSchema = z
  .strictObject({ ...animalShape, ...adoptionShape, status: z.enum(ADOPTION_STEPS) })
  .partial();
export type UpdateShelterAnimal = z.infer<typeof updateShelterAnimalSchema>;

/** An animal as the members of its shelter see it, whole chip number included. */
export const shelterAnimalSchema = z.strictObject({
  id: z.uuid(),
  code: z.string(),
  status: z.enum(ANIMAL_STATUSES),
  name: z.string().nullable(),
  ...publicTraits,
  chipNumber: z.string().nullable(),
  approxAgeMonths: z.number().int().nullable(),
  neutered: z.boolean().nullable(),
  temperament: z.string().nullable(),
  adoptionRequirements: z.string().nullable(),
  photos: z.array(photoSchema),
});
export type ShelterAnimal = z.infer<typeof shelterAnimalSchema>;

/** As the public page of its shelter lists it, one already adopted included. */
export const listedShelterAnimalSchema = publicShelterAnimalSchema.extend({
  status: z.enum(ADOPTION_STEPS),
});
export type ListedShelterAnimal = z.infer<typeof listedShelterAnimalSchema>;

export const adoptionListQuerySchema = z.strictObject({
  species: z.enum(SPECIES).optional(),
  cursor: z.string().max(200).optional(),
});
export type AdoptionListQuery = z.output<typeof adoptionListQuerySchema>;

/** An animal in the list of those waiting for a home anywhere, and who offers it. */
export const adoptionCardSchema = publicShelterAnimalSchema
  .pick({
    code: true,
    status: true,
    name: true,
    species: true,
    colors: true,
    breedKey: true,
    size: true,
    sex: true,
    approxAgeMonths: true,
  })
  .extend({
    photo: photoSchema.nullable(),
    shelter: z.strictObject({ id: z.uuid(), name: z.string() }),
  });
export type AdoptionCard = z.infer<typeof adoptionCardSchema>;

/** "I am interested", sent to the shelter by email. There is no chat. */
export const adoptionInterestSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email: z
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  phone: phoneNumber.optional(),
  message: z.string().trim().max(1000).optional(),
  captcha: z.string().max(4096).optional(),
});
export type AdoptionInterestInput = z.infer<typeof adoptionInterestSchema>;

export const interestSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  message: z.string().nullable(),
  createdAt: instant,
});
export type Interest = z.infer<typeof interestSchema>;

/** An address of the adopter gets a copy of the link, and is not kept. */
export const transferCodeRequestSchema = z
  .strictObject({
    adopterEmail: z
      .email()
      .max(254)
      .transform((email) => email.toLowerCase())
      .optional(),
  })
  .default({});
export type TransferCodeRequest = z.infer<typeof transferCodeRequestSchema>;

/** Shown once. Asking again replaces it. */
export const transferCodeSchema = z.strictObject({ code: z.string(), link: z.string() });
export type TransferCode = z.infer<typeof transferCodeSchema>;

/** The code as typed, or the token of the link. */
export const acceptAnimalTransferSchema = z.union([
  z.strictObject({ code: z.string().max(40) }),
  z.strictObject({ token: z.string().max(60) }),
]);
export type AcceptAnimalTransfer = z.infer<typeof acceptAnimalTransferSchema>;
