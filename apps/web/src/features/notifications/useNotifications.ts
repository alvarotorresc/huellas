// How notifications stand on this device, and turning them on and off.
import { useEffect, useState } from 'react';
import { removePushSubscription, savePushSubscription } from '../../api/push';
import { useDeviceNotifications } from '../../platform/NotificationsContext';
import type { NotificationState } from '../../platform/notifications';

export function useNotifications() {
  const device = useDeviceNotifications();
  const [state, setState] = useState<NotificationState>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    const read = () => void device.state().then((next) => current && setState(next));
    read();
    // Coming back from the settings, where the permission may have changed.
    document.addEventListener('visibilitychange', read);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', read);
    };
  }, [device]);

  const run = async (step: () => Promise<NotificationState>) => {
    setBusy(true);
    setFailed(false);
    try {
      setState(await step());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const enable = () =>
    run(async () => {
      const subscription = await device.subscribe();
      if (!subscription) return device.state();
      await savePushSubscription(subscription);
      return 'on';
    });

  const disable = () =>
    run(async () => {
      await removePushSubscription();
      await device.unsubscribe();
      return device.state();
    });

  return { state, busy, failed, enable, disable };
}
