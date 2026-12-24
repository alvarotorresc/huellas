// Where each build finds the API and where the web lives. Both are fixed when the
// build is made: `API_URL` and `WEB_URL`, or the production domain of the product.
import { appConfig } from '@huellas/shared';

const production = process.env.NODE_ENV === 'production';

/** The configured address of the API, or the one each kind of build takes for granted. */
export const apiUrlOf = (configured: string | undefined, built: boolean): string =>
  configured || (built ? `https://api.${appConfig.domain}` : 'http://localhost:3101');

export const API_URL = apiUrlOf(process.env.API_URL, production);

/** Origin of the public pages: what a link, a QR code and a preview point to. */
export const WEB_URL =
  process.env.WEB_URL || (production ? `https://${appConfig.domain}` : 'http://localhost:3100');

/** Photos come with a path of the API, which each build has to complete. */
export const mediaUrl = (path: string): string => new URL(path, API_URL).href;
