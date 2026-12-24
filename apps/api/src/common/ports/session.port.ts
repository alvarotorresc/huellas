import type { Request } from 'express';

/** Implemented by the authentication module, which has to export it globally. */
export const SESSION_PORT = Symbol('SessionPort');

export interface SessionUser {
  userId: string;
  sessionId: string;
  /** Last time the person proved who they are, for the sensitive actions. */
  reauthenticatedAt: Date | null;
}

export interface SessionPort {
  /**
   * The signed-in user behind a request, or `null`. Reads the cookie or the
   * bearer token and, for a write made with the cookie, checks the origin.
   */
  authenticate(request: Request): Promise<SessionUser | null>;
}
