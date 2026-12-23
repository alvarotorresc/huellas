// Checks what each build produced: the language of the document and the texts
// that only that build should render.
import { existsSync, readFileSync } from 'node:fs';

const SERVED = 'Versión servida en la web.';
const PACKAGED = 'Versión empaquetada para la app.';

const NOT_FOUND = 'No hemos encontrado esta página.';

const expected = [
  ['dist-server/server/app/es.html', SERVED],
  ['dist-static/index.html', PACKAGED],
  ['dist-static/es.html', PACKAGED],
  ['dist-static/404.html', NOT_FOUND],
];

for (const [file, text] of expected) {
  const html = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  for (const fragment of ['<html lang="es"', text]) {
    if (!html.includes(fragment)) {
      throw new Error(`${file} does not contain ${fragment}`);
    }
  }
  process.stdout.write(`${file}: ok\n`);
}

// The sample page of the design system never ships.
for (const file of ['dist-server/server/app/es/showcase.html', 'dist-static/es/showcase.html']) {
  if (existsSync(new URL(`../${file}`, import.meta.url))) {
    throw new Error(`${file} must not be in a production build`);
  }
  process.stdout.write(`${file}: absent\n`);
}
