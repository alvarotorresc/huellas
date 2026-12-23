import createNextIntlPlugin from 'next-intl/plugin';
import { nextConfig } from './src/config/next-config';

export default createNextIntlPlugin('./src/i18n/request.ts')(nextConfig(process.env.BUILD_TARGET));
