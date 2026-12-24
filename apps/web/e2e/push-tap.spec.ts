// Tapping a push lands on a screen where what its words promise can be done. The
// service worker of the application shows the message and opens its address, as it
// would for a real one; only the push service in between is missing.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { runClocks, sql } from './database';
import { API_URL, MAIL_DIR, TRIANA, WEB_URL } from './environment';
import { bigPhoto, codeSentTo, expect, placeAndTime, signInByCode, test } from './fixtures';
import { phone } from './roles';

test.use({ geolocation: TRIANA, permissions: ['geolocation', 'notifications'] });

const PET = 'Roco';

/** The identifier of the message sent to an address, which names its file. */
async function messageSentTo(email: string, containing: string): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        const files = await readdir(MAIL_DIR).catch(() => []);
        for (const file of files.sort().reverse()) {
          const text = (await readFile(join(MAIL_DIR, file), 'utf8')).replace(/=\r?\n/g, '');
          if (!text.includes(email) || !text.includes(containing)) continue;
          id = file.slice(file.indexOf('-') + 1, -'.eml'.length);
          return true;
        }
        return false;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  return id!;
}

/** A push about a message arrives at this browser, and it is tapped. */
async function tapPush(page: Page, id: string): Promise<void> {
  await page.goto('/es/about');
  await page.evaluate(async (api) => {
    await navigator.serviceWorker.register(`/sw.js?api=${encodeURIComponent(api)}`);
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((taken) =>
        navigator.serviceWorker.addEventListener('controllerchange', taken, { once: true }),
      );
    }
  }, API_URL);
  const worker =
    page.context().serviceWorkers()[0] ?? (await page.context().waitForEvent('serviceworker'));
  await worker.evaluate(async (url) => {
    const scope = globalThis as unknown as {
      registration: { getNotifications(): Promise<{ data: { url: string } }[]> };
      dispatchEvent(event: unknown): void;
      PushEvent: new (type: string, init: object) => unknown;
      NotificationEvent: new (type: string, init: object) => unknown;
    };
    const data = JSON.stringify({ title: 'Aviso', body: 'Aviso', url, tag: url });
    scope.dispatchEvent(new scope.PushEvent('push', { data }));
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const shown = await scope.registration.getNotifications();
      const notification = shown.find((each) => each.data.url === url);
      if (notification) {
        scope.dispatchEvent(new scope.NotificationEvent('notificationclick', { notification }));
        return;
      }
      await new Promise((later) => setTimeout(later, 100));
    }
    throw new Error('The push showed nothing');
  }, `${WEB_URL}/n/${id}`);
}

/** Somebody signed in who says, on their phone, that they have a dog at home. */
async function hasADog(page: Page, email: string): Promise<string> {
  await page.goto('/es/account');
  await signInByCode(page, email);
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
  await page.goto('/es/sighting');
  await page.getByRole('radio', { name: 'Perro' }).check({ force: true });
  await page.getByRole('button', { name: /Sí, está conmigo/ }).click();
  await placeAndTime(page);
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByText('En mi casa', { exact: true }).click();
  await page.getByRole('textbox', { name: /Correo/ }).fill(email);
  const published = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/sightings') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Enviar el aviso' }).click();
  return ((await (await published).json()) as { data: { sighting: { id: string } } }).data.sighting
    .id;
}

/** An owner publishes their loss and says that sighting is their dog. */
async function claims(page: Page, sighting: string): Promise<void> {
  const owner = `busca-${Date.now()}@example.test`;
  await page.goto('/es');
  await page.getByRole('link', { name: /He perdido a mi mascota/ }).click();
  await page.getByRole('button', { name: 'Un perro' }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'dog.jpg',
    mimeType: 'image/jpeg',
    buffer: await bigPhoto(page, 900, 700),
  });
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByRole('textbox', { name: 'Nombre' }).fill(PET);
  await page.getByRole('button', { name: 'Marrón' }).click();
  await page.getByText('Mediano', { exact: true }).click();
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByRole('button', { name: 'Aquí: usar mi ubicación' }).click();
  await expect(page.getByText('Donde estás ahora')).toBeVisible();
  await page.getByText('Hace una hora', { exact: true }).click();
  const publish = page.getByRole('button', { name: 'Publicar el anuncio' });
  await publish.click();
  await page.getByLabel('Tu correo').fill(owner);
  await page.getByRole('button', { name: 'Mandadme un código' }).click();
  await page.getByLabel('Código de 6 cifras').fill(await codeSentTo(owner));
  const done = page.getByRole('heading', { name: 'Publicado' });
  const review = page.getByRole('heading', { name: 'Antes de publicar, mira esto' });
  await expect(done.or(review)).toBeVisible();
  if (await review.isVisible()) await publish.click();
  await expect(done).toBeVisible();

  await page.goto(`/es/explore?sighting=${sighting}`);
  await page.getByRole('button', { name: `¿Es ${PET}? Añadirlo a su anuncio` }).click();
  await page.getByRole('button', { name: 'Aplica', exact: true }).click();
  // The same tap twice is not an answer.
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: `Sí, es ${PET}: ver su contacto` }).click();
  await expect(page.getByRole('heading', { name: 'Ya puedes contactar' })).toBeVisible();
}

test('whoever saw the animal does from a push what it asks and offers', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const email = `acoge-${Date.now()}@example.test`;
  const sighting = await hasADog(page, email);

  await test.step('«is it still with you?» is answered where it lands', async () => {
    sql(`UPDATE sightings SET published_at = now() - interval '62 days',
           occurred_at = now() - interval '62 days',
           expiry_anchor_at = now() - interval '61 days' WHERE id = '${sighting}';`);
    let message = '';
    await runClocks(async () => {
      message = await messageSentTo(email, 'Gracias por cuidar de este animal');
    });
    // Two months later, in a tab that remembers nothing about that sighting.
    await page.evaluate(() => sessionStorage.clear());
    await tapPush(page, message);
    await page.getByRole('button', { name: 'Sigue conmigo' }).click();
    await expect(page.getByText('Anotado. Sigue en el mapa.')).toBeVisible();
  });

  // The family loses the dog today: it was seen today.
  sql(`UPDATE sightings SET published_at = now(), occurred_at = now() WHERE id = '${sighting}';`);

  await test.step('a confirmation is taken back and reported, also after signing out', async () => {
    const owner = await (await phone(browser)).newPage();
    await claims(owner, sighting);
    const message = await messageSentTo(email, 'ha marcado tu aviso');

    await page.goto('/es/account');
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await tapPush(page, message);
    await signInByCode(page, email);

    await expect(page.getByRole('heading', { name: new RegExp(PET) })).toBeVisible();
    await page.getByRole('button', { name: 'No les conozco o no es su animal' }).click();
    await page.getByRole('button', { name: 'Deshacer y denunciar' }).click();
    await expect(page.getByRole('heading', { name: 'Deshecho' })).toBeVisible();
    await owner.reload();
    await expect(owner.getByRole('heading', { name: 'Ya puedes contactar' })).toHaveCount(0);
  });
});
