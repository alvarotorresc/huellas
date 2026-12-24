// Checks what each build produced: the language of the document, the front door,
// that each target carries only the report pages that it can serve, and that the
// map screen has not put on weight.
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const FRONT_DOOR = '¿Has perdido o encontrado un perro o un gato?';
const NOT_FOUND = 'Esta página no está';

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
  'dist-server/server/app/[locale]/explore/[sighting]/image/route.js',
  'dist-server/server/app/[locale]/shelters/[id]/image/route.js',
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

// What a phone downloads before the map screen can list anything: the scripts and
// styles its page names, compressed. The map library is far heavier than the rest
// and starts after the list, so it must not be among them. Raise the ceiling only
// knowingly: on a slow connection every 20 kB is a tenth of a second.
const MAP_SCREEN_KB = 330;
const mapScreens = [
  ['dist-server/server/app/es/explore.html', 'dist-server'],
  ['dist-static/es/explore.html', 'dist-static/_next'],
];

for (const [page, root] of mapScreens) {
  const html = readFileSync(file(page), 'utf8');
  const assets = new Set();
  // Old browsers alone run the scripts marked `noModule`.
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/g)) {
    const path = /(?:src|href)="\/_next\/(static\/[^"?]+\.(?:js|css))/.exec(tag)?.[1];
    if (path && !/\bnomodule\b/i.test(tag)) assets.add(path);
  }
  if (assets.size === 0) throw new Error(`${page} names no script`);

  let bytes = 0;
  for (const path of assets) {
    const content = readFileSync(file(`${root}/${path}`));
    if (path.endsWith('.js') && content.includes('maplibregl-marker')) {
      throw new Error(`${page} loads the map library before the list: ${path}`);
    }
    bytes += gzipSync(content).length;
  }
  const kb = Math.round(bytes / 1000);
  if (kb > MAP_SCREEN_KB) {
    throw new Error(`${page} loads ${kb} kB, over its ceiling of ${MAP_SCREEN_KB} kB`);
  }
  process.stdout.write(`${page}: ${kb} of ${MAP_SCREEN_KB} kB\n`);
}
