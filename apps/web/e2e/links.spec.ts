// The links of the emails that ask for something: the reminder of a report, its
// archive and the profile of an adopted animal, each one as the API sends it.
import type { Browser } from '@playwright/test';
import { runClocks, sql } from './database';
import { SEEDED, TRIANA, WEB_URL } from './environment';
import { expect, isolate, linkSentTo, signInByCode, test } from './fixtures';

/** The report of the development data, last heard of so long ago. */
const age = (days: number) =>
  sql(`UPDATE lost_reports SET lost_at = now() - interval '${days + 2} days',
         published_at = now() - interval '${days + 1} days',
         renewed_at = now() - interval '${days} days', reminder_count = 0
       WHERE name = '${SEEDED.name}' AND status = 'OPEN';`);

const REPORT_LINK = /https?:\/\/\S+\/e#r\.[\w.-]+/;

/** Waits until the clocks have written to the owner, and returns the link. */
async function linkAfterTheClocks(email: string, subject: string): Promise<string> {
  let link = '';
  await runClocks(async () => {
    link = await linkSentTo(email, REPORT_LINK, subject);
  });
  return link;
}

test('the reminder and the archive of a report are answered in one tap', async ({ page }) => {
  test.setTimeout(150_000);
  const owner = 'marta@example.test';

  await test.step('thirty days on: still looking', async () => {
    age(31);
    const link = await linkAfterTheClocks(owner, `El anuncio de ${SEEDED.name} sigue`);
    expect(link.startsWith(`${WEB_URL}/e#r.`)).toBe(true);
    await page.goto(link);
    await expect(
      page.getByRole('heading', { name: `¿Sigues buscando a ${SEEDED.name}?` }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ya no: cerrar el anuncio' })).toBeVisible();
    await page.getByRole('button', { name: 'Sí, sigo buscando' }).click();
    await expect(page.getByRole('heading', { name: 'Sigue publicado' })).toBeVisible();
    expect(page.url()).toBe(`${WEB_URL}/e`);
  });

  await test.step('ninety days on: publish it again', async () => {
    age(91);
    sql(`UPDATE lost_reports SET reminder_count = 2 WHERE name = '${SEEDED.name}';`);
    const link = await linkAfterTheClocks(owner, 'Hemos archivado');
    await page.goto(link);
    await expect(
      page.getByRole('heading', { name: `Archivamos el anuncio de ${SEEDED.name}` }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Volver a publicarlo' }).click();
    await expect(page.getByRole('heading', { name: 'Vuelve a estar publicado' })).toBeVisible();
  });
});

test('a mistyped address says so, and only a code speaks of a report', async ({ page }) => {
  for (const [address, heading] of [
    ['/es/lo-que-sea', 'No hemos encontrado esta página.'],
    ['/es/lo-que-sea/poster', 'No hemos encontrado esta página.'],
    ['/es/H-22222', 'Este anuncio no está disponible'],
  ] as const) {
    const response = await page.goto(address);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  }
});

const VOLUNTEER = 'protectora@example.test';

/** A second browser: the shelter, on its own computer. */
async function handOverADog(browser: Browser, adopter: string): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  });
  await isolate(context);
  const page = await context.newPage();
  await page.goto('/es/panel?tab=adoptions');
  await signInByCode(page, VOLUNTEER);
  await page.getByRole('button', { name: 'Uno que ya estaba' }).click();
  await page.getByText('Perro', { exact: true }).click();
  const name = `Pipa ${Date.now() % 100000}`;
  await page.getByLabel('Nombre').fill(name);
  await page.getByText('Canela', { exact: true }).click();
  await page.getByText('Mediano', { exact: true }).click();
  await page.getByRole('button', { name: 'Ponerlo en adopción' }).click();
  const tile = page.getByRole('article', { name });
  await tile.getByText('Adoptado', { exact: true }).click();
  await tile.getByRole('button', { name: `Sí, ${name} está adoptado` }).click();
  await tile.getByLabel(/Correo de quien adopta/).fill(adopter);
  await tile.getByRole('button', { name: 'Generar el código' }).click();
  await expect(tile.getByRole('status')).toBeVisible();
  await context.close();
}

test.describe('adopting', () => {
  test.use({ geolocation: TRIANA });

  test('the link of the shelter gives the adopter the profile', async ({ page, browser }) => {
    test.setTimeout(120_000);
    const adopter = `adopta-${Date.now()}@example.test`;
    await handOverADog(browser, adopter);

    await page.goto(await linkSentTo(adopter, /https?:\/\/\S+\/e#a\.\w+/));
    await expect(
      page.getByRole('heading', { name: 'La ficha de tu animal adoptado' }),
    ).toBeVisible();
    await signInByCode(page, adopter);
    await page.getByRole('button', { name: 'Añadir la ficha a mi cuenta' }).click();
    await expect(page.getByRole('heading', { name: /ya es tuya/ })).toBeVisible();
    await page.getByRole('link', { name: 'Ver su ficha' }).click();
    await expect(page.getByRole('heading', { level: 1, name: /Ficha de Pipa/ })).toBeVisible();
  });
});
