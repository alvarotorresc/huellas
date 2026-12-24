// Each module refuses what it is missing. This refuses what is there but would be
// no protection: a value copied from an example, a guessable one or one used twice.

/** Words that only a value nobody filled in carries. */
const PLACEHOLDER =
  /change.?me|placeholder|replace.?(me|this)|your.?(secret|key)|example|xxxx|<.*>/i;
/** Fewer different characters than any random value of the length asked has. */
const MIN_DISTINCT = 10;
const MIN_PASSWORD = 16;
/** Domains reserved for documentation, which the product ships with until it has its own. */
const EXAMPLE_HOST = /(^|[.@])example\.(com|net|org)$/i;

/** Signing keys, which must be random and each its own. */
const SIGNING_KEYS = ['APP_SECRET', 'MEDIA_URL_SECRET', 'WEB_SERVER_KEY'] as const;

type Source = Record<string, string | undefined>;

function passwordOf(source: Source): string {
  const url = URL.parse(source.DATABASE_URL ?? '');
  return url?.password || source.PGPASSWORD || '';
}

function problemsOf(source: Source): string[] {
  const problems: string[] = [];
  const keys = SIGNING_KEYS.filter((name) => source[name]);

  for (const name of keys) {
    const value = source[name]!;
    if (PLACEHOLDER.test(value) || new Set(value).size < MIN_DISTINCT) {
      problems.push(`${name} is not a random value`);
    }
  }
  if (new Set(keys.map((name) => source[name])).size < keys.length) {
    problems.push(`${keys.join(', ')} must be different from each other`);
  }

  const password = passwordOf(source);
  if (password.length < MIN_PASSWORD || PLACEHOLDER.test(password)) {
    problems.push(`The database needs a password of at least ${MIN_PASSWORD} characters`);
  }

  for (const name of ['WEB_URL', 'API_URL'] as const) {
    const url = URL.parse(source[name] ?? '');
    if (url?.protocol !== 'https:' || EXAMPLE_HOST.test(url.hostname)) {
      problems.push(`${name} must be the https address of this installation`);
    }
  }
  for (const name of ['MAIL_FROM', 'MAIL_REPLY_TO'] as const) {
    if (EXAMPLE_HOST.test(source[name] ?? '')) problems.push(`${name} is an example address`);
  }
  if (PLACEHOLDER.test(source.BREVO_API_KEY ?? '')) {
    problems.push('BREVO_API_KEY is an example value');
  }
  return problems;
}

/** Stops a production start. The message names variables, never their values. */
export function assertProductionValues(source: Source): void {
  if (source.NODE_ENV !== 'production') return;
  const problems = problemsOf(source);
  if (problems.length > 0) {
    throw new Error(`Unsafe production configuration:\n- ${problems.join('\n- ')}`);
  }
}
