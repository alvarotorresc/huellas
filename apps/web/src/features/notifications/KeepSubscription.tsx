'use client';

// A device that already gets notifications hands its subscription to whoever is
// signed in now: after signing in again the API would otherwise have none.
import { useEffect } from 'react';
import { savePushSubscription } from '../../api/push';
import { useDeviceNotifications } from '../../platform/NotificationsContext';
import { useSession } from '../account/useSession';

let kept: string | null = null;

export function KeepSubscription() {
  const device = useDeviceNotifications();
  const session = useSession();
  const email = session?.email;

  useEffect(() => {
    // Once per visit and person.
    if (!email || kept === email) return;
    kept = email;
    void device
      .current()
      .then((subscription) => subscription && savePushSubscription(subscription))
      .catch(() => {
        kept = null;
      });
  }, [device, email]);

  return null;
}
