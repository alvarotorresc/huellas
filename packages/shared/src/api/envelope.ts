import type { ErrorCode } from './errors.js';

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

/** One rejected value of a `VALIDATION_ERROR`, or of a more precise code. */
export interface FieldError {
  /** Path of the value, such as `location.lat`. Empty when the whole input is wrong. */
  field: string;
  code: string;
}

export interface HealthStatus {
  status: 'ok';
  database: 'up';
}
