/** For the administrator, when somebody keeps failing their second factor. */
export const SECOND_FACTOR_LOCKED_TEXTS = {
  subject: 'Alguien está probando códigos en la administración',
  preview: 'Si no has sido tú, alguien entra en tu correo.',
  tag: { tone: 'urgent' as const, label: 'Seguridad' },
  heading: 'Alguien está probando códigos',
  paragraphs: [
    'Se han fallado demasiados códigos de la aplicación de verificación. Queda limitada durante un tiempo.',
    '**Si no has sido tú, alguien entra en tu correo: protégelo cuanto antes.**',
    'Los códigos de recuperación siguen valiendo.',
  ],
};
