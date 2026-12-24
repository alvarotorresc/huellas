'use client';

import { createContext, use } from 'react';
import { webNotifications } from './notifications';
import type { DeviceNotifications } from './notifications';

const NotificationsContext = createContext<DeviceNotifications>(webNotifications());

/** Wrap the application in it to replace the browser's notifications. */
export const NotificationsProvider = NotificationsContext.Provider;

export const useDeviceNotifications = () => use(NotificationsContext);
