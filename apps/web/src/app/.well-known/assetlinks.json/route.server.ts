import { assetLinks } from '../../../native/assetlinks';

// The certificates are read when asked, so that they can change without a build.
export const dynamic = 'force-dynamic';

export function GET(): Response {
  const statements = assetLinks(process.env.ANDROID_CERT_SHA256);
  return statements ? Response.json(statements) : new Response(null, { status: 404 });
}
