// Spanish words that stand for what a message has no data for.
export const PLACEHOLDER_TEXTS = {
  /** Stands for the name of an animal that has none, when writing to its owner. */
  yourAnimal: { DOG: 'tu perro', CAT: 'tu gato' },
  animal: 'el animal',
} as const;

/**
 * For the address an account no longer uses. It does not say the new one. It asks
 * for an answer only when answers reach a mailbox somebody reads.
 */
export const EMAIL_CHANGED_TEXTS = {
  subject: 'El correo de tu cuenta ha cambiado',
  preview: 'La cuenta que entraba con esta dirección usa ahora otro correo.',
  heading: 'El correo de tu cuenta ha cambiado',
  paragraphs: ['La cuenta que entraba con esta dirección usa ahora otro correo.'],
  reason: 'Te llega porque tu cuenta usaba este correo.',
  answered: {
    preview: 'Si no has sido tú, responde a este mensaje.',
    paragraph: '**Si no has sido tú, responde a este mensaje.**',
  },
};
