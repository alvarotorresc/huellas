// Builds the static export of the web and copies it into the Android project,
// with what the project reads from the shared configuration of the product.
//
//   node scripts/sync.ts debug|release
import { appConfig } from '@huellas/shared';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addressesFor, properties, versionCodeOf } from './build-settings.ts';
import { allowOnlyItsScripts } from './csp.ts';
import { outdatedPage } from './outdated-page.ts';

const variant = process.argv[2];
if (variant !== 'debug' && variant !== 'release') {
  throw new Error('Usage: node scripts/sync.ts debug|release');
}

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const exported = here('../../web/dist-static');

const { apiUrl, webUrl } = addressesFor(variant, process.env, appConfig.domain);
const run = (args: string[], env: Record<string, string> = {}) =>
  execFileSync('pnpm', args, {
    cwd: here('..'),
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });

run(['--filter', '@huellas/web', 'build:static'], { API_URL: apiUrl, WEB_URL: webUrl });

for (const file of readdirSync(exported, { recursive: true, encoding: 'utf8' })) {
  if (!file.endsWith('.html')) continue;
  const path = join(exported, file);
  writeFileSync(path, allowOnlyItsScripts(readFileSync(path, 'utf8')));
}

const texts = JSON.parse(readFileSync(here('../../web/src/native/messages.es.json'), 'utf8')) as {
  outdated: { title: string; body: string };
};
writeFileSync(
  join(exported, 'unsupported.html'),
  outdatedPage(texts.outdated.title, texts.outdated.body.replace('{brand}', appConfig.displayName)),
);

run(['exec', 'cap', 'sync', 'android']);

const { version } = JSON.parse(readFileSync(here('../package.json'), 'utf8')) as {
  version: string;
};
writeFileSync(
  here('../android/native.properties'),
  properties({
    variant,
    appName: appConfig.displayName,
    applicationId: appConfig.applicationId,
    codePrefix: appConfig.codePrefix,
    domain: appConfig.domain,
    apiUrl,
    webUrl,
    versionName: version,
    versionCode: versionCodeOf(version, process.env.ANDROID_VERSION_CODE),
  }),
);
