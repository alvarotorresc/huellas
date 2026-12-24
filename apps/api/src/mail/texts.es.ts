/** Spanish words that every email has around its own. */
export const FRAME_TEXTS = {
  tagline: '{brand} ayuda a que los perros y gatos perdidos vuelvan a casa. Es gratis.',
  help: 'Ayuda',
  privacy: 'Privacidad',
  copy: 'Si el botón no funciona, copia esta dirección en el navegador:',
  roles: { shelters: 'Protectoras', admin: 'Administración' },
} as const;

/** Why somebody gets an email, said at its foot. */
export const REASONS = {
  owner: 'Te llega porque publicaste el anuncio de {name}.',
  sighter: 'Te llega porque avisaste de un animal.',
  signIn: 'Te llega porque alguien ha escrito este correo para entrar.',
  confirm: 'Te llega porque alguien ha pedido confirmar algo en una cuenta con este correo.',
  shelter: 'Os llega porque este es el correo de {shelter}.',
  member: 'Te llega porque llevas {shelter} o pediste verificarla.',
  admin: 'Te llega porque administras la web.',
} as const;
