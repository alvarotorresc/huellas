// What each email of the outbox says, in Spanish. A push about the same thing has
// its own, shorter words, in the shared texts.
import type { NotificationKey } from '../generated/prisma/client.js';
import { REASONS } from '../mail/texts.es.js';
import type { Banner, Role, Tone } from '../mail/template.js';

export interface EmailText {
  subject: string;
  preview: string;
  heading: string;
  paragraphs: string[];
  tag?: { tone: Tone; label: string };
  banner?: Banner;
  facts?: [label: string, value: string][];
  /** Says the sentence about money, where two strangers are about to talk. */
  warns?: boolean;
  /** The label of the button that opens the link of the message. */
  button?: string;
  /** For a button that is the way out, not the thing to do. */
  secondary?: boolean;
  /** `{link}` alone shows the address. */
  notes?: string[];
  /** A plain link to the same place, for when nothing has to be done. */
  link?: string;
  reason: string;
  role?: Role;
  /** Added only when answers reach a mailbox somebody reads. */
  answered?: { preview?: string; paragraphs?: string[]; notes?: string[] };
}

type Wordings = EmailText | Record<string, EmailText>;

export const isOneText = (wordings: Wordings): wordings is EmailText => 'subject' in wordings;

const SIGN_IN =
  'Si te pide entrar, escribe este mismo correo y te mandamos un código. No hay contraseña.';
const appeal = {
  notes: ['Si crees que es un error, responde a este mensaje y lo revisamos otra vez.'],
};

const owner = { reason: REASONS.owner };
const sighter = { reason: REASONS.sighter };
const signIn = { reason: REASONS.signIn };
const shelter = { reason: REASONS.shelter, role: 'shelters' } as const;
const admin = { reason: REASONS.admin, role: 'admin' } as const;

export const EMAIL_TEXTS_BY_KEY = {
  SIGHTING_LINKED: {
    subject: 'Alguien ha visto a {name}',
    preview: 'Una persona ha dejado un aviso y cree que es {name}. Mira la foto y dinos si lo es.',
    heading: 'Alguien ha visto a {name}',
    paragraphs: ['Una persona cree que es {name}. Mira la foto y dinos si lo es.'],
    button: 'Ver si es {name}',
    notes: ['Si es {name} y esa persona dejó su contacto, podrás hablar con ella.', SIGN_IN],
    ...owner,
  },
  STRONG_MATCH: {
    subject: 'Un aviso se parece mucho a {name}',
    preview: 'Coincide en un {score} %. Mira la foto y dinos si es {name}.',
    heading: 'Un aviso se parece mucho a {name}',
    paragraphs: [
      'Coincide en un {score} % con tu anuncio. Puede que sea {name} y puede que no: mira la foto.',
    ],
    button: 'Ver si es {name}',
    notes: ['Si es {name} y esa persona dejó su contacto, podrás hablar con ella.', SIGN_IN],
    ...owner,
  },
  CONTACT_PERMISSION_GRANTED: {
    subject: 'Ya puedes hablar con quien vio a {name}',
    preview: 'Ha dicho que sí. Su contacto está en el aviso.',
    heading: 'Ya puedes hablar con quien vio a {name}',
    paragraphs: [
      'Ha dicho que sí. Su teléfono o su correo están en el aviso. Aquí no los ponemos, para que solo los veas tú.',
    ],
    warns: true,
    button: 'Ver su contacto',
    notes: [SIGN_IN],
    ...owner,
  },
  ANIMAL_NOW_AT_SHELTER: {
    subject: '{name} está ahora en {shelter}',
    preview: 'Habla con la protectora para la entrega. El contacto de antes ya no vale.',
    tag: { tone: 'found', label: 'En una protectora' },
    heading: '{name} está ahora en {shelter}',
    paragraphs: [
      'Quien tenía al animal lo ha llevado a esta protectora.',
      'El contacto que te dimos antes ya no vale. Habla con la protectora para acordar la entrega.',
    ],
    button: 'Hablar con la protectora',
    notes: [SIGN_IN],
    ...owner,
  },
  SHELTER_CLAIM_ANSWERED: {
    accepted: {
      subject: '{shelter} confirma que es {name}',
      preview: 'Habla con la protectora para acordar la entrega.',
      tag: { tone: 'found', label: 'Encontrado' },
      heading: 'Es {name}: la protectora lo confirma',
      paragraphs: [
        'El animal que tienen en {shelter} es {name}. Habla con la protectora para acordar la entrega.',
      ],
      button: 'Hablar con la protectora',
      notes: [SIGN_IN],
      ...owner,
    },
    rejected: {
      subject: '{shelter} cree que no es {name}',
      preview: 'Han mirado tu solicitud. Si no lo ves claro, puedes hablar con la protectora.',
      heading: 'La protectora cree que no es {name}',
      paragraphs: [
        'En {shelter} han mirado tu solicitud y creen que el animal que tienen no es {name}.',
        'Si no lo ves claro, habla con la protectora. Su contacto está en el aviso.',
      ],
      button: 'Ver el aviso',
      notes: [SIGN_IN],
      ...owner,
    },
    withdrawn: {
      subject: '{shelter} ya no dice que sea {name}',
      preview: 'Han retirado su confirmación. Habla con la protectora si no lo esperabas.',
      heading: 'La protectora ha retirado su confirmación',
      paragraphs: [
        'En {shelter} habían dicho que el animal que tienen es {name}. Ya no lo dicen.',
        'Si no lo esperabas, habla con la protectora. Su contacto está en el aviso.',
      ],
      button: 'Ver el aviso',
      notes: [SIGN_IN],
      ...owner,
    },
  },
  REPORT_REMINDER: {
    first: {
      subject: 'El anuncio de {name} sigue abierto',
      preview: 'Si sigues buscando, confírmalo con un toque.',
      heading: '¿Sigues buscando a {name}?',
      paragraphs: [
        'Tu anuncio lleva 30 días publicado y la gente de la zona lo sigue viendo. Si quieres que siga así, confírmalo.',
      ],
      button: 'Sí, sigo buscando',
      notes: ['Si ya no hace falta, puedes cerrarlo ahí mismo. No tienes que dar explicaciones.'],
      ...owner,
    },
    second: {
      subject: 'El anuncio de {name} sigue aquí',
      preview: 'Un toque y sigue publicado. A los 90 días sale del mapa.',
      heading: 'El anuncio de {name} sigue aquí',
      paragraphs: [
        'Han pasado 60 días. Un toque y sigue publicado, sin explicar nada.',
        'Si no nos dices nada, a los 90 días lo quitaremos del mapa. Durante un año podrás recuperarlo.',
      ],
      button: 'Sí, sigo buscando',
      ...owner,
    },
  },
  REPORT_ARCHIVED: {
    subject: 'Hemos archivado el anuncio de {name}',
    preview: 'No se ha perdido nada. Durante un año puedes volver a publicarlo.',
    heading: 'Hemos archivado el anuncio de {name}',
    paragraphs: [
      'Llevaba 90 días sin novedades y ha salido del mapa.',
      'No se ha perdido nada. Durante un año puedes volver a publicarlo, con sus avisos.',
    ],
    button: 'Volver a publicarlo',
    ...owner,
  },
  CONTENT_REMOVED: {
    report: {
      subject: 'Hemos retirado tu anuncio',
      preview: 'Lo hemos revisado después de una denuncia. Aquí tienes el motivo.',
      heading: 'Hemos retirado tu anuncio',
      paragraphs: ['Alguien lo denunció y lo hemos revisado. Ya no se ve en la web.'],
      facts: [['Motivo', '{reason}']],
      link: 'Ver qué ha pasado',
      answered: appeal,
      ...owner,
      // Nothing about what was taken down is looked up again, its name included.
      reason: 'Te llega porque publicaste ese anuncio.',
    },
    sighting: {
      subject: 'Hemos retirado tu aviso',
      preview: 'Lo hemos revisado después de una denuncia. Aquí tienes el motivo.',
      heading: 'Hemos retirado tu aviso',
      paragraphs: ['Alguien lo denunció y lo hemos revisado. Ya no se ve en la web.'],
      facts: [['Motivo', '{reason}']],
      link: 'Ver qué ha pasado',
      answered: appeal,
      ...sighter,
    },
    listing: {
      subject: 'Hemos retirado una ficha de adopción',
      preview: 'El animal sigue en vuestro panel, sin publicar.',
      heading: 'Hemos retirado una ficha de adopción',
      paragraphs: [
        'Alguien la denunció y la hemos revisado. El animal sigue en vuestro panel, sin publicar.',
      ],
      facts: [['Motivo', '{reason}']],
      link: 'Ver qué ha pasado',
      answered: {
        notes: ['Si creéis que es un error, responded a este mensaje y lo revisamos otra vez.'],
      },
      role: 'shelters',
      reason: 'Os llega porque esa ficha es de vuestra protectora.',
    },
  },
  SIGHTING_MAGIC_LINK: {
    subject: 'Tu aviso está publicado',
    preview: 'Guarda este correo: con él puedes corregir el aviso o cerrarlo.',
    banner: 'thanks',
    heading: 'Tu aviso está publicado. Gracias',
    paragraphs: [
      'Quien esté buscando a ese animal ya puede verlo.',
      'Guarda este correo. Con él puedes corregir el aviso, o cerrarlo cuando el animal ya no esté ahí. No necesitas cuenta.',
    ],
    button: 'Abrir mi aviso',
    notes: ['No se lo reenvíes a nadie: quien tenga este enlace puede cambiar tu aviso.'],
    ...sighter,
  },
  CONTACT_PERMISSION_REQUESTED: {
    subject: '¿Es este el animal que viste?',
    preview: 'Quien busca a {name} quiere hablar contigo. Tú decides si le damos tu contacto.',
    heading: '¿Es este el animal que viste?',
    paragraphs: ['Quien busca a {name} cree que sí y quiere hablar contigo. Mira sus fotos.'],
    button: 'Contestar',
    notes: [
      'Di que sí solo si es el animal que viste. Si no contestas, no le damos nada.',
      'Es el anuncio {code}.',
    ],
    ...sighter,
  },
  SIGHTING_CONFIRMED: {
    subject: 'Quien busca a {name} dice que es el animal que viste',
    preview: 'Si dejaste un teléfono o un correo, te contactará. No tienes que hacer nada.',
    heading: 'Dicen que el animal que viste es {name}',
    paragraphs: [
      'Lo dice quien puso el anuncio {code}. Si dejaste un teléfono o un correo, ya puede verlo y hablará contigo.',
      'Si es su animal, no tienes que hacer nada más. Gracias por avisar.',
    ],
    warns: true,
    button: 'No es su animal',
    secondary: true,
    notes: ['Tócalo también si no te fías. Ahí puedes deshacerlo y denunciarlo.'],
    ...sighter,
  },
  SIGHTING_CONFIRMATION_REVERTED: {
    subject: 'Tu aviso ya no está confirmado',
    preview: 'Si aun así te contactan, no entregues al animal.',
    heading: 'Tu aviso ya no está confirmado',
    paragraphs: [
      'No era su animal, o su anuncio se ha retirado. Tu aviso vuelve a verse, para que lo encuentre su familia.',
      '**Si aun así te contactan, no entregues al animal.**',
    ],
    warns: true,
    button: 'Ver mi aviso',
    ...sighter,
  },
  REPORT_CLOSED_THANKS: {
    found: {
      subject: '{name} ya está en casa',
      preview: 'Gracias por pararte y avisar.',
      banner: 'home',
      tag: { tone: 'home', label: 'En casa' },
      heading: '{name} ya está en casa',
      paragraphs: ['Avisaste cuando lo viste, y {name} ya está con los suyos. Gracias.'],
      link: 'Ver su anuncio, ya cerrado',
      ...sighter,
    },
    other: {
      subject: 'El anuncio se ha cerrado',
      preview: 'El anuncio del animal del que avisaste ya no está activo.',
      heading: 'El anuncio se ha cerrado',
      paragraphs: [
        'El anuncio del animal del que avisaste ya no está activo. No tienes que hacer nada.',
        'Gracias por avisar.',
      ],
      link: 'Ver el anuncio',
      ...sighter,
    },
  },
  CUSTODY_CHECK: {
    subject: '¿Sigue contigo el animal que encontraste?',
    preview: 'Contesta en 7 días para que no salga del mapa.',
    heading: '¿Sigue contigo?',
    paragraphs: [
      'Hace 60 días avisaste de un animal que tenías contigo. Gracias por cuidarlo.',
      'Dinos si sigue contigo o si lo has llevado a una protectora.',
    ],
    button: 'Contestar',
    notes: ['Tienes 7 días. Si no contestas, el aviso saldrá del mapa.'],
    ...sighter,
  },
  TRANSFER_RESOLVED: {
    accepted: {
      subject: '{shelter} se hace cargo del animal',
      preview: 'El aviso ya es suyo. No tienes que hacer nada más.',
      heading: 'La protectora se hace cargo',
      paragraphs: [
        'El aviso pasa a ser de {shelter}. Ya no tienes que responder por él. Gracias por llevarlo.',
      ],
      link: 'Ver el aviso',
      ...sighter,
    },
    rejected: {
      subject: '{shelter} no puede hacerse cargo',
      preview: 'El aviso sigue siendo tuyo. Puedes probar con otra protectora.',
      heading: 'La protectora no puede hacerse cargo',
      paragraphs: [
        '{shelter} no ha aceptado el animal. El aviso sigue siendo tuyo, con tu contacto.',
      ],
      button: 'Elegir otra protectora',
      ...sighter,
    },
    expired: {
      subject: '{shelter} no ha contestado',
      preview: 'Han pasado 7 días. Puedes probar con otra protectora.',
      heading: 'La protectora no ha contestado',
      paragraphs: [
        'Hace 7 días que se lo preguntamos a {shelter}. El aviso sigue siendo tuyo, con tu contacto.',
      ],
      button: 'Elegir otra protectora',
      ...sighter,
    },
    returned: {
      subject: 'El aviso vuelve a estar a tu nombre',
      preview: '{shelter} ya no puede encargarse del animal que les llevaste.',
      heading: 'El aviso vuelve a estar a tu nombre',
      paragraphs: [
        '{shelter} ya no puede encargarse del animal que les llevaste. Habla con la protectora para saber dónde está ahora.',
      ],
      button: 'Abrir mi aviso',
      notes: ['Si no puedes hacerte cargo, ahí puedes cerrarlo o elegir otra protectora.'],
      ...sighter,
    },
  },
  LOGIN_CODE: {
    subject: 'Tu código para entrar en {brand}',
    preview: 'Dura unos minutos y solo vale una vez.',
    heading: 'Tu código para entrar',
    paragraphs: ['Escríbelo en la pantalla donde te lo pedimos.'],
    notes: [
      'Dura unos minutos y solo vale una vez.',
      'Si no lo has pedido tú, no hagas nada y no se lo des a nadie.',
    ],
    link: 'O toca aquí y entras sin escribirlo',
    ...signIn,
  },
  LOGIN_LINK: {
    subject: 'Entra en {brand}',
    preview: 'Un toque y estás dentro. El enlace vale una vez.',
    heading: 'Entra en {brand}',
    paragraphs: ['Un toque y estás dentro. Sin contraseña.'],
    button: 'Entrar',
    notes: ['El enlace vale una vez y caduca pronto.', 'Si no lo has pedido tú, no lo toques.'],
    ...signIn,
  },
  ACCOUNT_DELETED_SUMMARY: {
    subject: 'Tu cuenta de {brand} se ha borrado',
    preview: 'Esto es lo que hemos borrado y lo que se queda.',
    heading: 'Tu cuenta se ha borrado',
    paragraphs: ['No tienes que hacer nada más. Esto es lo que ha pasado con lo tuyo:'],
    facts: [
      ['Tu contacto y tus zonas', 'Borrados'],
      ['Tus anuncios abiertos', 'Cerrados y retirados'],
      ['Las fichas de tus animales', 'Se quedan sin datos personales'],
      ['Los avisos que publicaste', 'Se quedan, anónimos y sin contacto'],
    ],
    reason: 'Es el último correo sobre esa cuenta.',
  },
  SHELTER_MEMBER_INVITE: {
    subject: 'Te han invitado a {shelter}',
    preview: 'Entra con este correo y podrás llevar su página.',
    heading: 'Te han invitado a {shelter}',
    paragraphs: ['Desde su panel podrás llevar sus animales, sus avisos y su página.'],
    button: 'Entrar en el panel',
    notes: ['Entra con este mismo correo. Si no conoces a esta protectora, no hagas nada.'],
    role: 'shelters',
    reason: 'Te llega porque {shelter} ha escrito tu correo.',
  },
  TRANSFER_REQUESTED: {
    subject: 'Alguien os ha llevado un animal',
    preview: 'Mirad la solicitud y decid si os hacéis cargo. Caduca en 7 días.',
    heading: 'Alguien os ha llevado un animal',
    paragraphs: ['Mirad la solicitud y decid si os hacéis cargo.'],
    button: 'Ver la solicitud',
    notes: ['Si no contestáis, caduca en 7 días.'],
    ...shelter,
  },
  SHELTER_CLAIM_REQUESTED: {
    plain: {
      subject: 'Alguien dice que un animal vuestro es suyo',
      preview: 'Busca a {name}. Revisad la solicitud y contestad.',
      heading: 'Alguien dice que un animal vuestro es suyo',
      paragraphs: [
        'Quien busca a {name} cree que es el animal que tenéis. Compararlo con su anuncio os ayudará a decidir.',
      ],
      facts: [
        ['Busca a', '{name}'],
        ['Su anuncio', '{code}'],
      ],
      button: 'Revisar la solicitud',
      notes: ['Hasta que contestéis, nada cambia.'],
      ...shelter,
    },
    chip: {
      subject: 'Urgente: el chip coincide con un animal vuestro',
      preview: 'Quien busca a {name} ha dado el número entero.',
      tag: { tone: 'urgent', label: 'Urgente' },
      heading: 'El chip coincide con un animal vuestro',
      paragraphs: [
        'Quien busca a {name} ha dado el número de chip entero de un animal que tenéis. Contestad cuanto antes.',
      ],
      facts: [
        ['Busca a', '{name}'],
        ['Su anuncio', '{code}'],
      ],
      button: 'Revisar la solicitud',
      ...shelter,
    },
    withdrawn: {
      subject: 'Una confirmación ha quedado sin efecto',
      preview: 'Un animal vuestro ya no figura como {name}.',
      heading: 'Una confirmación ha quedado sin efecto',
      paragraphs: ['Un animal vuestro figuraba como {name}, del anuncio {code}. Ya no es así.'],
      button: 'Revisar su ficha',
      ...shelter,
    },
  },
  SHELTER_REPORT_MATCH: {
    subject: 'Hay anuncios que se parecen a animales vuestros',
    preview: 'Quizá alguien esté buscando a uno de ellos.',
    heading: 'Quizá alguien busca a un animal vuestro',
    paragraphs: ['Hay anuncios de animales perdidos que se parecen a los que habéis encontrado.'],
    facts: [['Anuncios parecidos', '{count}']],
    button: 'Compararlos',
    notes: ['Podéis apagar este correo en los datos de la protectora, dentro del panel.'],
    ...shelter,
  },
  SHELTER_ANIMAL_RECLAIMED: {
    subject: 'Ha aparecido la familia de un animal vuestro',
    preview: 'Se pondrá en contacto con vosotros para la entrega.',
    heading: 'Ha aparecido la familia de un animal vuestro',
    paragraphs: [
      'Se pondrá en contacto con vosotros para la entrega.',
      'La ficha que hicisteis queda cerrada: ahora vale la que tenía su familia.',
    ],
    button: 'Ver la ficha',
    ...shelter,
  },
  SHELTER_ADOPTION_INTEREST: {
    available: {
      subject: 'Alguien quiere adoptar a {name}',
      preview: 'Podéis contestarle desde este mismo correo.',
      heading: 'Alguien quiere adoptar a {name}',
      paragraphs: ['Contestad a este correo y le llegará directamente.'],
      button: 'Responder a esta persona',
      link: 'Ver la ficha de {name}',
      ...shelter,
    },
    reserved: {
      subject: 'Alguien más quiere adoptar a {name}',
      preview: 'Ya tiene una reserva. Se apunta por si se cae.',
      heading: 'Alguien más quiere adoptar a {name}',
      paragraphs: [
        '{name} ya tiene una reserva. Esta persona se apunta por si no sale adelante. Contestad a este correo y le llegará directamente.',
      ],
      button: 'Responder a esta persona',
      link: 'Ver la ficha de {name}',
      ...shelter,
    },
  },
  ADOPTION_TRANSFER_CODE: {
    shelter: {
      subject: 'La ficha de {name}, para quien la adopta',
      preview: 'Dadle este código o este enlace. Solo vale una vez.',
      heading: 'La ficha de {name}, para su familia',
      paragraphs: [
        'Dad este código a quien adopta a {name}. Con él recibe su ficha completa y su historial.',
      ],
      notes: [
        'Si lo prefiere, puede abrir este enlace:',
        '{link}',
        'No lo abráis vosotros: solo vale una vez. Quien adopta necesita una cuenta, que es gratis.',
      ],
      // It goes to whichever member asked for it.
      role: 'shelters',
      reason: 'Te llega porque has marcado a {name} como adoptado.',
    },
    adopter: {
      subject: '{name} ya está contigo',
      preview: 'Guarda su ficha. Si un día se pierde, el anuncio sale de ella.',
      banner: 'adopted',
      heading: '{name} ya está contigo',
      paragraphs: [
        'La protectora te pasa su ficha completa, con su historial. Si un día se pierde, el anuncio sale de ella.',
      ],
      button: 'Guardar la ficha de {name}',
      notes: ['Necesitas una cuenta. Se hace con tu correo, sin contraseña, y es gratis.'],
      reason: 'Te llega porque la protectora ha escrito tu correo.',
    },
  },
  VERIFICATION_RESOLVED: {
    approved: {
      subject: '{shelter} ya está verificada',
      preview: 'Ya podéis publicar vuestros animales.',
      tag: { tone: 'found', label: 'Verificada' },
      heading: '{shelter} ya está verificada',
      paragraphs: [
        'Ya tenéis página pública, y podéis publicar los animales que encontráis y los que dais en adopción.',
      ],
      button: 'Abrir vuestra protectora',
      ...shelter,
    },
    rejected: {
      subject: 'No hemos podido verificar {shelter}',
      preview: 'Podéis corregir la solicitud y volver a enviarla.',
      heading: 'No hemos podido verificar la protectora',
      paragraphs: ['Podéis corregir la solicitud y volver a enviarla, sin crear otra cuenta.'],
      facts: [['Motivo', '{reason}']],
      button: 'Corregir la solicitud',
      ...shelter,
    },
    revoked: {
      subject: 'Hemos retirado la verificación de {shelter}',
      preview: 'Vuestra página y vuestros animales ya no son públicos.',
      heading: 'Hemos retirado vuestra verificación',
      paragraphs: [
        'Vuestra página, los animales en adopción y los encontrados ya no son públicos.',
        'Os escribiremos a vuestro correo público para ver los encontrados uno a uno.',
      ],
      facts: [['Motivo', '{reason}']],
      link: 'Ver la solicitud',
      ...shelter,
    },
    changeApproved: {
      subject: 'Cambio aprobado en {shelter}',
      preview: 'Ya se publica así.',
      heading: 'Vuestro cambio está aprobado',
      paragraphs: [
        'Hemos revisado el cambio de nombre, de tipo o de contacto público. Ya se publica así.',
      ],
      link: 'Ver cómo queda',
      ...shelter,
    },
    changeRejected: {
      subject: 'No hemos aprobado el cambio de {shelter}',
      preview: 'Todo sigue publicado como antes.',
      heading: 'No hemos aprobado vuestro cambio',
      paragraphs: ['Todo sigue publicado como antes.'],
      facts: [['Motivo', '{reason}']],
      link: 'Ver la solicitud',
      ...shelter,
    },
  },
  SHELTER_FROZEN: {
    // Nobody is left to open a screen of the shelter: no link.
    shelter: {
      subject: '{shelter} ha dejado de verse en {brand}',
      preview: 'Ya no queda ninguna cuenta que la lleve.',
      heading: 'Vuestra protectora ha dejado de verse',
      paragraphs: [
        'Ya no queda ninguna cuenta que la lleve, así que su página y sus animales no son públicos.',
      ],
      answered: {
        preview: 'Ya no queda ninguna cuenta que la lleve. Se puede reactivar.',
        paragraphs: ['**Responded a este correo y la reactivamos con una cuenta nueva.**'],
      },
      ...shelter,
    },
    admin: {
      subject: '{shelter} se ha quedado sin miembros',
      preview: 'Está en la cola para contactarla.',
      heading: '{shelter} se ha quedado sin miembros',
      paragraphs: [
        'Queda congelada: su página y sus animales ya no son públicos. Está en la cola para contactarla.',
      ],
      button: 'Ver la protectora',
      ...admin,
    },
  },
  ADMIN_ACCOUNT_FLAGGED: {
    subject: 'Hay cuentas que han llegado a su límite',
    preview: 'Están en la cola, las primeras.',
    heading: 'Hay cuentas que han llegado a su límite',
    paragraphs: [
      'Alguna ha querido marcar como suyos más avisos, o ver más contactos, de los que se puede en un día. No le hemos dejado. Están las primeras en la cola, con el registro de quién vio cada contacto.',
    ],
    button: 'Ver la cola',
    notes: ['Por hoy no se envían más correos por esto.'],
    ...admin,
  },
} satisfies Partial<Record<NotificationKey, Wordings>>;

/** The same key proves who somebody signed in is, or a new address. */
export const CONFIRM_CODE_TEXT: EmailText = {
  subject: 'Tu código para confirmar que eres tú',
  preview: 'Dura unos minutos y solo vale una vez.',
  heading: 'Confirma que eres tú',
  paragraphs: ['Escribe este código en la pantalla donde te lo pedimos.'],
  notes: [
    'Dura unos minutos y solo vale una vez.',
    'Si no lo has pedido tú, no se lo des a nadie.',
  ],
  reason: REASONS.confirm,
};

/** The keys that only go by push have no email. */
export const EMAIL_TEXTS: Partial<Record<NotificationKey, Wordings>> = EMAIL_TEXTS_BY_KEY;

/** What replaces the words about a photo when the email carries none. */
export const WITHOUT_PHOTO = {
  SIGHTING_LINKED: {
    preview: 'Una persona ha dejado un aviso y cree que es {name}. Míralo y dinos si lo es.',
    paragraphs: ['Una persona cree que es {name}. Mira el aviso y dinos si lo es.'],
  },
  STRONG_MATCH: {
    preview: 'Coincide en un {score} %. Míralo y dinos si es {name}.',
    paragraphs: [
      'Coincide en un {score} % con tu anuncio. Puede que sea {name} y puede que no: mira el aviso.',
    ],
  },
};

/** What is added to the news of a sighting when it is public. */
export const SIGHTING_TEXTS = {
  seen: { tone: 'seen', label: 'Visto' },
  found: { tone: 'found', label: 'Encontrado' },
  where: 'Dónde',
  when: 'Cuándo',
  now: 'Ahora',
  heldByReporter: 'Lo tiene la persona que avisó',
  heldByShelter: 'Lo tiene {shelter}',
  seenPhoto: 'Foto del {species} que han visto. Si no la ves, toca el botón',
  foundPhoto: 'Foto del {species} que han encontrado. Si no la ves, toca el botón',
} as const;

export const REPORT_PHOTO_ALT = 'Foto {n} de {name}';

export const INTEREST_FACTS: [label: string, field: 'person' | 'email' | 'phone' | 'message'][] = [
  ['Nombre', 'person'],
  ['Correo', 'email'],
  ['Teléfono', 'phone'],
  ['Mensaje', 'message'],
];
export const INTEREST_SUBJECT = 'Sobre la adopción de {name}';
