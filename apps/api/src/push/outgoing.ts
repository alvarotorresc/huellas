/** A message as both push services take it. */
export interface Outgoing {
  /** Strings only, which is all that a data message of Firebase carries. */
  payload: Record<string, string>;
  /** How long the service keeps it for a device that is off. */
  ttlSeconds: number;
  urgent: boolean;
  /** A later message with the same key replaces one still waiting. */
  collapseKey?: string;
}

/** `gone`: the service says this device will never receive again. */
export type Delivery = 'accepted' | 'gone';
