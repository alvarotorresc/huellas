// The only two messages the administrator gets about the queue. They carry figures,
// never anything about a person.
export const ADMIN_MAIL_TEXTS = {
  digest: {
    title: 'El resumen de hoy de {brand}',
    body: 'Esperando en la cola: {cases}. Anuncios con muchas peticiones de teléfono: {phones}. Correo del día: {mail} %. Disco de fotos: {disk} %.',
  },
  urgent: {
    title: 'Algo grave espera en {brand}',
    body: 'Hay {count} asuntos nuevos que no deberían esperar al resumen: contactos de personas en juego o el disco a punto de llenarse. Entra en la administración.',
  },
  none: 'nada',
  footer: 'Este correo te lo envía {brand}.',
  kinds: {
    REPORT: 'anuncios denunciados',
    SIGHTING: 'avisos denunciados',
    SHELTER: 'protectoras denunciadas',
    LISTING: 'fichas de adopción denunciadas',
    ACCOUNT: 'cuentas al límite',
    CONTACT_REQUEST: 'contactos a la espera',
    HELD_SIGHTING: 'animales de protectoras revocadas',
    HANDOVER: 'animales encontrados sin poder avisar a nadie',
    FROZEN_SHELTER: 'protectoras congeladas',
    VERIFICATION: 'verificaciones pendientes',
  },
} as const;
