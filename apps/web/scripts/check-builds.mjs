// Checks what each build produced: the language of the document, the front door,
// and that each target carries only the report pages that it can serve.
import { existsSync, readFileSync } from 'node:fs';

const FRONT_DOOR = 'He visto o encontrado un animal';
const NOT_FOUND = 'No hemos encontrado esta página.';

const file = (path) => new URL(`../${path}`, import.meta.url);

const expected = [
  ['dist-server/server/app/es.html', FRONT_DOOR],
  ['dist-static/index.html', FRONT_DOOR],
  ['dist-static/es.html', FRONT_DOOR],
  ['dist-static/404.html', NOT_FOUND],
];

for (const [path, text] of expected) {
  const html = readFileSync(file(path), 'utf8');
  for (const fragment of ['<html lang="es"', text]) {
    if (!html.includes(fragment)) {
      throw new Error(`${path} does not contain ${fragment}`);
    }
  }
  process.stdout.write(`${path}: ok\n`);
}

// The served web renders a page per report; the packaged app reads the code from
// the query, because a static export cannot know the codes in advance.
const present = [
  'dist-server/server/app/[locale]/[code]/page.js',
  'dist-server/server/app/[locale]/[code]/image/route.js',
  'dist-static/es/report.html',
  'dist-static/es/report/poster.html',
  'dist-static/e.html',
  'dist-static/n.html',
  'dist-server/server/app/.well-known/assetlinks.json/route.js',
];
// The sample page of the design system never ships.
const absent = [
  'dist-server/server/app/es/report.html',
  'dist-server/server/app/es/showcase.html',
  'dist-static/es/showcase.html',
];

for (const [paths, wanted] of [
  [present, true],
  [absent, false],
]) {
  for (const path of paths) {
    if (existsSync(file(path)) !== wanted) {
      throw new Error(
        `${path} ${wanted ? 'is missing from' : 'must not be in'} a production build`,
      );
    }
    process.stdout.write(`${path}: ${wanted ? 'present' : 'absent'}\n`);
  }
}
