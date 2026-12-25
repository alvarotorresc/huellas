// The work that runs outside a request. The first three carry nothing: they wake the
// API, which looks at what is due. The database writes them next to what they are for.
import { defineJob } from 'recado';

/** Messages of the outbox. */
export const sendMessages = defineJob('messages.send');

/** Something was published near somebody, or what was held back for them is due. */
export const alertZones = defineJob('zones.alert');

/** What happens because time passes. A round over many rows can take long. */
export const runClocks = defineJob('clocks.run', { timeoutSeconds: 60 * 60 });

// Between this application and the notification service, when there is one. They only
// name what they are about.

/** Whether the service could deliver an urgent push, under the name it has there. */
export const checkPush = defineJob<{ notificationId: string; serviceId: string }>('push.check', {
  maxAttempts: 3,
});

/**
 * A session of this person started or stopped receiving pushes. Soon after the service
 * is back, before it goes through what it had waiting. For about a day; the database
 * writes this one, with the same number of attempts.
 */
export const syncDevices = defineJob<{ userId: string }>('devices.sync', {
  maxAttempts: 3000,
  retryCapSeconds: 30,
});

/** The account is gone. Tried every hour for more than a month. */
export const forgetPerson = defineJob<{ userId: string }>('person.forget', { maxAttempts: 1000 });
