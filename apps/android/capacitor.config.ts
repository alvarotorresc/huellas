import type { CapacitorConfig } from '@capacitor/cli';
import { appConfig } from '@huellas/shared';

const config: CapacitorConfig = {
  appId: appConfig.applicationId,
  appName: appConfig.displayName,
  // The static export of the web application.
  webDir: '../web/dist-static',
};

export default config;
