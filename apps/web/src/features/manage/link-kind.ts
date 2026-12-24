// Every link of an email that carries a token leads to the same address. What it
// is for is said by the start of the token; a sign-in link starts with its id.
export const LINK_PREFIXES = {
  sighting: 's.',
  contact: 'c.',
  report: 'r.',
  adoption: 'a.',
} as const;

export type LinkKind = keyof typeof LINK_PREFIXES | 'signIn';

export function linkKindOf(token: string): LinkKind {
  const found = Object.entries(LINK_PREFIXES).find(([, prefix]) => token.startsWith(prefix));
  return found ? (found[0] as LinkKind) : 'signIn';
}
