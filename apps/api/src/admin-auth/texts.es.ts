/** For the administrator, when somebody keeps failing their second factor. */
export const SECOND_FACTOR_LOCKED_TEXTS = {
  title: 'Alguien está probando códigos en la administración de {brand}',
  body: 'Se han fallado demasiados códigos de la aplicación de verificación, así que queda limitada durante un tiempo. Los códigos de recuperación siguen valiendo. Si no has sido tú, alguien entra en tu correo: protégelo cuanto antes.',
  footer: 'Este correo te lo envía {brand}.',
} as const;
