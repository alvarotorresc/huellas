import type { Locale } from './locales.js';

/** Envelope of every successful API response. */
export interface ApiSuccess<T> {
  data: T;
  meta?: CursorMeta;
}

/** Pagination information of list endpoints. */
export interface CursorMeta {
  nextCursor: string | null;
  hasMore: boolean;
}

/** Envelope of every failed API response. */
export interface ApiFailure {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export const ERROR_CODES = [
  'BAD_REQUEST',
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'TOO_MANY_REQUESTS',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Texts that people read for each error code. */
export const ERROR_MESSAGES: Record<Locale, Record<ErrorCode, string>> = {
  es: {
    BAD_REQUEST: 'La petición no es correcta.',
    VALIDATION_ERROR: 'Algunos datos no son válidos.',
    UNAUTHORIZED: 'Tienes que identificarte para continuar.',
    FORBIDDEN: 'No tienes permiso para hacer esto.',
    NOT_FOUND: 'No hemos encontrado lo que buscas.',
    CONFLICT: 'La operación choca con el estado actual.',
    PAYLOAD_TOO_LARGE: 'Lo que has enviado es demasiado grande.',
    TOO_MANY_REQUESTS: 'Demasiados intentos. Espera un momento.',
    SERVICE_UNAVAILABLE: 'El servicio no está disponible ahora mismo.',
    INTERNAL_ERROR: 'Algo ha fallado. Inténtalo de nuevo.',
  },
};

export interface HealthStatus {
  status: 'ok';
  database: 'up';
}
