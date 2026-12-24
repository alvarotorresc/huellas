// The credential in the emails about one report, with which its owner renews or
// brings it back without signing in. It does nothing else. Nothing is stored: it is
// signed with a server key, over the report and the address it was sent to, so it
// stops working when the account changes its email.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { appKey } from '../rate-limit/index.js';

/** Tells it apart from the other links that share the same address. */
const PREFIX = 'r';
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

const sign = (reportId: string, email: string) =>
  createHmac('sha256', appKey('report-link'))
    .update(`${reportId}.${email.toLowerCase()}`)
    .digest('base64url');

export const reportLinkToken = (reportId: string, email: string): string =>
  `${PREFIX}.${reportId}.${sign(reportId, email)}`;

/** The report a link names, and whether it was signed for the address of its owner. */
export function readReportLink(
  token: string,
): { reportId: string; signedFor(email: string): boolean } | null {
  const [prefix, reportId = '', mac = '', ...rest] = token.split('.');
  if (prefix !== PREFIX || rest.length > 0 || !UUID.test(reportId)) return null;
  return {
    reportId,
    signedFor(email) {
      const expected = Buffer.from(sign(reportId, email));
      const given = Buffer.from(mac);
      return given.length === expected.length && timingSafeEqual(given, expected);
    },
  };
}
