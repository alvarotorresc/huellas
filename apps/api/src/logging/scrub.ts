const PATTERNS: [RegExp, string][] = [
  // Credentials inside a URL, such as a database connection string.
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1[credentials]@'],
  [/[^\s@"'()<>[\]/:=]+@[^\s@"'()<>[\]/]+\.[a-z]{2,}/gi, '[email]'],
  // Decimal degrees precise enough to point at a building.
  [/-?\b\d{1,3}\.\d{4,}\b/g, '[coordinate]'],
  // Nine to fifteen digits, optionally grouped.
  [/(?<![\w.-])\+?\d(?:[ .-]?\d){8,14}(?![\w-])/g, '[phone]'],
];

/** Removes personal data from free text before it reaches the logs. */
export function scrub(text: string): string {
  return PATTERNS.reduce((result, [pattern, mask]) => result.replace(pattern, mask), text);
}
