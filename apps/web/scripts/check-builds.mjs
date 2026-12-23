// Checks what each build produced: the language of the document and the texts
// that only that build should render.
import { readFileSync } from 'node:fs';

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
