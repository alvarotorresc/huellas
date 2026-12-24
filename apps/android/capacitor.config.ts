import type { CapacitorConfig } from '@capacitor/cli';
import { appConfig } from '@huellas/shared';

const config: CapacitorConfig = {
  appId: appConfig.applicationId,
  appName: appConfig.displayName,
  // The static export of the web application.
  webDir: '../web/dist-static',
  // What plugins receive includes the session token: nothing of it is logged.
  loggingBehavior: 'none',
  server: {
    errorPath: 'unsupported.html',
  },
  android: {
    // The oldest WebView that draws the colours of the web, `light-dark()`.
    minWebViewVersion: 123,
  },
  plugins: {
    // The app keeps the page clear of the system bars and paints them itself.
    SystemBars: { disabled: true },
  },
};

export default config;
