// The cursor of a list ordered by a moment and then by identifier, newest first.
import { AppError } from '../common/app-error.js';

export interface Position {
  at: Date;
  id: string;
}

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function encodeCursor({ at, id }: Position): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString('base64url');
}

export function decodeCursor(cursor: string): Position {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    value = null;
  }
  const [at, id] = Array.isArray(value) ? (value as unknown[]) : [];
  if (typeof at !== 'string' || Number.isNaN(Date.parse(at)) || !UUID.test(String(id))) {
    throw new AppError('VALIDATION_ERROR', 400, [{ field: 'cursor', code: 'invalid' }]);
  }
  return { at: new Date(at), id: id as string };
}
