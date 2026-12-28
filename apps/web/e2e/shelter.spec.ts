// A volunteer with a queue of animals and ten minutes, a neighbour who takes one
// more to the shelter, and somebody who wants to adopt.
import type { Browser } from '@playwright/test';
import { TRIANA } from './environment';
import { bigPhoto, expect, isolate, holds, placeAndTime, signInByCode, test } from './fixtures';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

/** The verified shelter of the development data and its member. */
const SHELTER = '5eed0000-0000-4000-8000-000000000071';
const VOLUNTEER = 'protectora@example.test';

/** A neighbour on their own phone, without an account. */
async function takeACatToTheShelter(browser: Browser) {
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
  const page = await context.newPage();
  await page.goto('/es/sighting');
  await holds(page, 'Gato');
  await placeAndTime(page);
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByText('En mi casa', { exact: true }).click();
  await page.getByRole('textbox', { name: /Correo/ }).fill(`vecina-${Date.now()}@example.test`);
  await page.getByRole('button', { name: 'Enviar el aviso' }).click();
  const none = page.getByRole('button', { name: 'Ninguno se parece' });
  const thanks = page.getByRole('heading', { name: 'Gracias' });
  await expect(none.or(thanks)).toBeVisible();
  if (await none.isVisible()) await none.click();

  await page.getByRole('link', { name: 'Si lo llevas a una protectora, dilo aquí' }).click();
  await page.getByRole('button', { name: 'Sí, elegir cuál' }).click();
  await page.getByRole('radio', { name: /Protectora de muestra/ }).check();
  await page.getByRole('button', { name: 'Avisar a Protectora de muestra' }).click();
  await expect(page.getByText(/Se lo hemos dicho a Protectora de muestra/)).toBeVisible();
  await context.close();
}

test.describe('with a desktop screen', () => {
  test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });

  test('the shelter publishes five, takes one in and hears of an adopter', async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    await page.goto('/es/panel');
    await signInByCode(page, VOLUNTEER);
    await expect(page.getByRole('heading', { name: 'Adopciones', level: 1 })).toBeVisible();
    await page.getByRole('link', { name: 'Encontrados' }).click();
    await expect(page.getByRole('heading', { name: 'Encontrados' })).toBeVisible();

    await test.step('five taken in: photos at once, dog or cat, publish', async () => {
      await page.getByRole('link', { name: 'Añadir encontrados' }).click();
      const photos = [];
      for (let at = 1; at <= 5; at += 1) {
        photos.push({
          name: `animal-${at}.jpg`,
          mimeType: 'image/jpeg',
          buffer: await bigPhoto(page, 900, 700),
        });
      }
      const started = Date.now();
      await page.locator('input[type=file]').setInputFiles(photos);
      const publish = page.getByRole('button', { name: 'Publicar 5 encontrados' });
      await expect(publish).toBeVisible();
      for (const number of [2, 4]) {
        await page
          .getByRole('group', { name: `Animal ${number}` })
          .getByText('Gato')
          .click();
      }
      await page.getByRole('button', { name: 'Perros' }).click();
      await publish.click();
      await expect(page.getByText('5 encontrados publicados.')).toBeVisible();
      test.info().annotations.push({
        type: 'publishing five',
        description: `${(Date.now() - started) / 1000} s`,
      });
      await page.getByRole('link', { name: 'Ver los encontrados' }).click();
      await expect(page.getByRole('button', { name: /Gato/ }).first()).toBeVisible();
    });

    await test.step('a neighbour takes a cat and the shelter accepts it', async () => {
      await takeACatToTheShelter(browser);
      await page.goto('/es/panel?tab=transfers');
      const accept = page.getByRole('button', { name: 'Aceptar' }).first();
      await accept.click();
      await expect(page.getByText(/^Aceptado/).first()).toBeVisible();
    });

    await test.step('somebody asks about the dog in adoption', async () => {
      const visitor = await browser.newContext({ locale: 'es-ES' });
      await isolate(visitor);
      const other = await visitor.newPage();
      await other.goto(`/es/shelters/${SHELTER}`);
      await expect(other.getByRole('heading', { name: 'Protectora de muestra' })).toBeVisible();
      const luna = other.getByRole('article', { name: 'Luna' });
      await luna.getByRole('button', { name: 'Me interesa' }).click();
      await luna.getByLabel('Tu nombre').fill('Carmen');
      await luna.getByLabel('Tu correo').fill(`carmen-${Date.now()}@example.test`);
      await luna.getByRole('button', { name: 'Enviar' }).click();
      await expect(luna.getByText(/La protectora te escribirá sobre Luna/)).toBeVisible();
      await visitor.close();

      await page.goto('/es/panel?tab=adoptions');
      await expect(page.getByRole('button', { name: /solicitud/ }).first()).toBeVisible();
    });

    await test.step('every part of the panel fits a phone in the yard', async () => {
      await page.setViewportSize({ width: 360, height: 780 });
      for (const tab of ['intakes', 'owners', 'adoptions', 'transfers', 'members', 'profile']) {
        await page.goto(`/es/panel?tab=${tab}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, tab).toBeLessThanOrEqual(0);
      }
    });
  });
});
