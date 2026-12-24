import createNextIntlPlugin from 'next-intl/plugin';
import { nextConfig } from './src/config/next-config';

// `next dev` shows the sample page; a build only when asked with SHOWCASE=1.
const showcase = process.env.NODE_ENV === 'development' || process.env.SHOWCASE === '1';

export default createNextIntlPlugin('./src/i18n/request.ts')(
  nextConfig(process.env.BUILD_TARGET, showcase, {
    API_URL: process.env.API_URL,
    WEB_URL: process.env.WEB_URL,
    GOOGLE_SIGN_IN: process.env.GOOGLE_SIGN_IN,
    GOOGLE_SERVER_CLIENT_ID: process.env.GOOGLE_SERVER_CLIENT_ID,
  }),
);
