// The only two messages the administrator gets about the queue. They carry figures,
// never anything about a person.
export const ADMIN_MAIL_TEXTS = {
  digest: {
    subject: 'El resumen de hoy de {brand}',
    preview: 'Lo que espera en la cola, el correo y el disco.',
    heading: 'El resumen de hoy',
    paragraphs: ['Esto es lo que espera en la cola.'],
    facts: {
      queue: 'En la cola',
      phones: 'Anuncios con muchas peticiones de teléfono',
      mail: 'Correo del día',
      disk: 'Disco de fotos',
    },
  },
  urgent: {
    subject: 'Algo grave espera en {brand}',
    preview: 'Asuntos nuevos que no deberían esperar al resumen.',
    tag: { tone: 'urgent', label: 'Urgente' },
    heading: 'Hay algo que no puede esperar',
    paragraphs: ['Puede haber contactos de personas en juego, o el disco a punto de llenarse.'],
    fact: 'Asuntos nuevos',
  },
  button: 'Abrir la administración',
  none: 'nada',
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
