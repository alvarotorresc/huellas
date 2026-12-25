// The work that runs outside a request. A job carries nothing: it wakes the API, which
// looks at what is due. The database writes the first two next to what they are for.
import { defineJob } from 'recado';

/** Messages of the outbox. */
export const sendMessages = defineJob('messages.send');

/** Something was published near somebody, or what was held back for them is due. */
export const alertZones = defineJob('zones.alert');

/** What happens because time passes. A round over many rows can take long. */
export const runClocks = defineJob('clocks.run', { timeoutSeconds: 60 * 60 });
