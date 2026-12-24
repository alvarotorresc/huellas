// The people the journeys need more than once: an administrator with its second
// factor, and a neighbour without an account who saw a dog.
import { createHmac } from 'node:crypto';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { sql } from './database';
import { TRIANA } from './environment';
import {
  bigPhoto,
  codeSentTo,
  expect,
  isolate,
  placeAndTime,
  sawADog,
  signInByCode,
} from './fixtures';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** The code an authenticator would show for a secret, as of now. */
export function totp(secret: string): string {
  const bits = [...secret.replace(/\s/g, '')]
    .map((letter) => BASE32.indexOf(letter).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  const at = mac.at(-1)! & 0xf;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** A word no other run used, without digits: a long number reads as a phone. */
export const uniqueWord = (): string =>
  [...String(Date.now())].map((digit) => 'abcdefghij'[Number(digit)]).join('');

export async function phone(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext({
    geolocation: TRIANA,
    permissions: ['geolocation'],
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  });
  await isolate(context);
  return context;
}

/** Signs a new account in and turns it into an administrator with a second factor. */
export async function becomeAdmin(page: Page): Promise<void> {
  const email = `admin-${Date.now()}@example.test`;
  await page.goto('/es/account');
  const signInCode = await signInByCode(page, email);
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
  // There is one administrator: whoever an earlier journey made stops being it.
  sql(`UPDATE users SET is_admin = false WHERE is_admin AND email <> '${email}';`);
  sql(`UPDATE users SET is_admin = true WHERE email = '${email}';`);
  await page.goto('/es/admin');
  await page.getByRole('button', { name: 'Todavía no lo he configurado' }).click();
  // Setting it up asks for the email once more, also the first time.
  await page.getByRole('button', { name: 'Mandadme el código' }).click();
  await page.getByLabel('Código de 6 cifras').fill(await codeSentTo(email, signInCode));
  const secret = await page.getByText(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/).innerText();
  await page.getByLabel('Código de 6 cifras que sale en la aplicación').fill(totp(secret));
  await page.getByRole('button', { name: 'Activar' }).click();
  await expect(page.getByRole('heading', { name: 'Por decidir' })).toBeVisible();
}

/** A sighting published without an account, with a photo, and its identifier. */
export async function reportASighting(
  page: Page,
  { email, comment }: { email?: string; comment: string },
): Promise<string> {
  await page.goto('/es/sighting');
  await sawADog(page);
  await placeAndTime(page);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'dog.jpg',
      mimeType: 'image/jpeg',
      buffer: await bigPhoto(page, 800, 600),
    });
  await page.getByRole('textbox', { name: /Algo que ayude|Quieres contar/ }).fill(comment);
  await page.getByRole('button', { name: 'Seguir' }).click();
  if (email) await page.getByLabel('Correo (opcional)').fill(email);
  const published = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/sightings') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Enviar el aviso' }).click();
  const body = (await (await published).json()) as { data: { sighting: { id: string } } };
  return body.data.sighting.id;
}

/** Reports the sighting that is open on the map. */
export async function denounceSighting(page: Page, id: string, details: string): Promise<void> {
  await page.goto(`/es/explore?sighting=${id}`);
  await page.getByRole('button', { name: 'Denunciar este aviso' }).click();
  await page.getByText('Estafa', { exact: true }).click();
  await page.getByRole('textbox', { name: /Cuéntalo/ }).fill(details);
  await page.getByRole('button', { name: 'Enviar la denuncia' }).click();
  await expect(page.getByText('Recibido. Lo vamos a revisar.')).toBeVisible();
}
