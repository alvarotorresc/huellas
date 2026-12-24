// What every journey needs: its own address, no dependency on outside services,
// and a failure for any error that the page throws.
import { randomInt } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test as base } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { API_URL, MAIL_DIR } from './environment';

export { expect };

const TILES = 'https://tiles.openfreemap.org';

/** Serves an empty map and one known street, so that nothing depends on the network. */
export async function isolate(context: BrowserContext): Promise<void> {
  const address = `203.0.${randomInt(1, 250)}.${randomInt(1, 250)}`;
  await context.route(`${API_URL}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': address } }),
  );
  await context.route(`${API_URL}/api/v1/geocoding/**`, (route) =>
    route.fulfill({
      headers: {
        'access-control-allow-origin': route.request().headers().origin ?? '*',
        'access-control-allow-credentials': 'true',
      },
      json: {
        data: [{ label: 'CALLE BETIS, Sevilla', areaLabel: 'Sevilla', lat: 37.3831, lng: -5.9998 }],
      },
    }),
  );
  await context.route(`${TILES}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const headers = { 'access-control-allow-origin': '*' };
    return pathname === '/planet'
      ? route.fulfill({
          headers,
          json: { tilejson: '3.0.0', tiles: [`${TILES}/empty/{z}/{x}/{y}.pbf`], maxzoom: 14 },
        })
      : route.fulfill({ headers, status: 200, body: '' });
  });
}

export const test = base.extend({
  context: async ({ context }, provide) => {
    await isolate(context);
    await provide(context);
  },
  page: async ({ page }, provide) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await provide(page);
    expect(errors, 'errors thrown by the page').toEqual([]);
  },
});

/**
 * The link of the newest message sent to an address, by default the one with a token.
 * `containing` tells one message from an earlier one that carries the same link.
 */
export async function linkSentTo(
  email: string,
  pattern = /https?:\/\/\S+\/e#[\w.-]+/,
  containing = '',
): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const files = await readdir(MAIL_DIR).catch(() => []);
        for (const file of files.sort().reverse()) {
          const text = (await readFile(join(MAIL_DIR, file), 'utf8'))
            .replace(/=\r?\n/g, '')
            .replace(/=3D/g, '=');
          if (!text.includes(email) || !text.includes(containing)) continue;
          link = text.match(pattern)?.[0];
          if (link) return true;
        }
        return false;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  return link!;
}

/** A noisy JPEG of a given size, with a camera model written inside, as phones do. */
export async function bigPhoto(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ w, h }) => {
      const canvas = new OffscreenCanvas(w, h);
      const context = canvas.getContext('2d')!;
      const pixels = context.createImageData(w, h);
      for (let at = 0; at < pixels.data.length; at += 65_536) {
        crypto.getRandomValues(pixels.data.subarray(at, at + 65_536));
      }
      context.putImageData(pixels, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.97 });
      const reader = new FileReader();
      return new Promise<string>((resolve) => {
        reader.onload = () => resolve((reader.result as string).split(',')[1]!);
        reader.readAsDataURL(blob);
      });
    },
    { w: width, h: height },
  );
  const jpeg = Buffer.from(base64, 'base64');
  // An EXIF block right after the start of the picture.
  const text = Buffer.from('Exif\0\0SecretCamera', 'latin1');
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, 0, text.length + 2]), text]);
  return Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
}

/** The two first questions of somebody who saw a dog, up to where and when. */
export async function sawADog(page: Page): Promise<void> {
  await page.getByRole('button', { name: /No, he visto un animal suelto/ }).click();
  await choose(page, 'Perro');
}

/** The same of somebody who has the animal with them. */
export async function holds(page: Page, species: 'Perro' | 'Gato'): Promise<void> {
  await page.getByRole('button', { name: /Sí, he encontrado un animal/ }).click();
  await choose(page, species);
}

/** What animal it is, when the page already knows whether it is with them. */
export async function choose(page: Page, species: 'Perro' | 'Gato'): Promise<void> {
  await page.getByRole('radio', { name: species }).check({ force: true });
  await page.getByRole('button', { name: 'Seguir' }).click();
}

export async function placeAndTime(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Estoy aquí' }).click();
  await expect(page.getByText('Donde estás ahora')).toBeVisible();
  await page.getByRole('button', { name: 'Seguir' }).click();
}

export const thanked = (page: Page) =>
  page.getByRole('heading', { name: /¿Es alguno de estos\?|Gracias/ });

/** The six digits of the newest code sent to an address, other than one already used. */
export async function codeSentTo(email: string, used?: string): Promise<string> {
  let code: string | undefined;
  await expect
    .poll(
      async () => {
        const files = await readdir(MAIL_DIR).catch(() => []);
        for (const file of files.sort().reverse()) {
          const text = (await readFile(join(MAIL_DIR, file), 'utf8')).replace(/=\r?\n/g, '');
          if (!text.includes(email)) continue;
          code = text.match(/entrar: (\d{6})/)?.[1];
          if (code) return code !== used;
        }
        return false;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  return code!;
}

/** The newest code an address already has, left there by an earlier run. */
async function codeAlreadySentTo(email: string): Promise<string | undefined> {
  const files = await readdir(MAIL_DIR).catch(() => []);
  for (const file of files.sort().reverse()) {
    const text = (await readFile(join(MAIL_DIR, file), 'utf8')).replace(/=\r?\n/g, '');
    const code = text.includes(email) && text.match(/entrar: (\d{6})/)?.[1];
    if (code) return code;
  }
  return undefined;
}

/** Signs an address of the development data in, with the code sent now. Returns it. */
export async function signInByCode(page: Page, email: string): Promise<string> {
  const before = await codeAlreadySentTo(email);
  await page.getByLabel('Tu correo').fill(email);
  await page.getByRole('button', { name: 'Mandadme un código' }).click();
  const code = await codeSentTo(email, before);
  await page.getByLabel('Código de 6 cifras').fill(code);
  return code;
}
