// Spanish words that the emails add around the shared notification texts.
export const EMAIL_TEXTS = {
  openLink: 'Ábrelo aquí',
  photo: 'Foto',
  footer: 'Este correo te lo envía {brand}.',
  /** Stands for the name of an animal that has none, when writing to its owner. */
  yourAnimal: { DOG: 'tu perro', CAT: 'tu gato' },
  animal: 'el animal',
} as const;

/** For the address an account no longer uses. It does not say the new one. */
export const EMAIL_CHANGED_TEXTS = {
  title: 'El correo de tu cuenta de {brand} ha cambiado',
  body: 'La cuenta que entraba con esta dirección usa ahora otro correo. Si no has sido tú, responde a este mensaje.',
} as const;
