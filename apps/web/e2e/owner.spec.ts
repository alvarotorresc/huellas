// Marta loses her dog. Javi sees him loose from his bike, Lucía takes him in, and
// Marta follows it all the way home, through the screens only.
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { TRIANA } from './environment';
import { bigPhoto, codeSentTo, expect, isolate, linkSentTo, placeAndTime, test } from './fixtures';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

/** Not Toby, whom the seeded database already has lost. */
const PET = 'Bruno';

const email = () => `marta-${Date.now()}-${Math.floor(Math.random() * 1e4)}@example.test`;

/** Somebody else, on their own phone. */
async function anotherPhone(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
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
  return { context, page: await context.newPage() };
}

async function photoOf(page: Page) {
  return { name: 'toby.jpg', mimeType: 'image/jpeg', buffer: await bigPhoto(page, 900, 700) };
}

/** The first four questions of a loss told from scratch. */
async function tellTheLoss(page: Page) {
  await page.getByText('Perro', { exact: true }).click();
  await page.getByLabel('¿Cómo se llama?').fill(PET);
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.locator('input[type=file]').setInputFiles(await photoOf(page));
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByRole('button', { name: 'Marrón' }).click();
  await page.getByText('Mediano', { exact: true }).click();
  await page.getByRole('button', { name: 'Seguir' }).click();
  await whereAndWhen(page);
}

async function whereAndWhen(page: Page) {
  await page.getByRole('button', { name: 'Estoy aquí' }).click();
  await expect(page.getByText('Donde estás ahora')).toBeVisible();
  await page.getByText('Hace una hora', { exact: true }).click();
}

const publish = (page: Page) => page.getByRole('button', { name: 'Publicar el anuncio' }).click();

/** Past the suggestions, if the database has something that looks like him. */
async function published(page: Page) {
  const done = page.getByRole('heading', { name: /está publicado/ });
  const review = page.getByRole('heading', { name: 'Antes de publicar, mira esto' });
  await expect(done.or(review)).toBeVisible();
  if (await review.isVisible()) await publish(page);
  await expect(done).toBeVisible();
}

async function enterWithCode(page: Page, address: string) {
  await page.getByLabel('Tu correo').fill(address);
  await page.getByRole('button', { name: 'Mandadme un código' }).click();
  await page.getByLabel('Código de 6 cifras').fill(await codeSentTo(address));
}

/** The code of the report, as it goes in the message to the neighbours. */
async function codeOf(page: Page): Promise<string> {
  const text = await page
    .getByText(/\/L-[0-9A-Z]+/)
    .first()
    .textContent();
  return text!.match(/L-[0-9A-Z]+/)![0];
}

/** Tells of a sighting from the page of the report, without an account. */
async function sighting(
  browser: Browser,
  code: string,
  { custody, contact }: { custody: boolean; contact?: string },
) {
  const { context, page } = await anotherPhone(browser);
  await page.goto(`/${code}`);
  await page.getByRole('link', { name: 'Lo he visto' }).click();
  await expect(page.getByText(`Vas a avisar a la familia de ${PET}.`)).toBeVisible();
  await page.getByRole('button', { name: custody ? /Sí, he encontrado/ : /No, he visto/ }).click();
  await placeAndTime(page);
  await page.locator('input[type=file]').setInputFiles(await photoOf(page));
  // The photo is made small first: moving on before would send the sighting bare.
  await expect(page.getByRole('button', { name: 'Quitar la foto' })).toBeVisible();
  await page.getByRole('button', { name: 'Seguir' }).click();
  if (custody) await page.getByText('En mi casa', { exact: true }).click();
  if (contact) await page.getByRole('textbox', { name: /Correo/ }).fill(contact);
  await page.getByRole('button', { name: 'Enviar el aviso' }).click();
  const pick = page.getByRole('button', { name: `Creo que es ${PET}` });
  const thanks = page.getByRole('heading', { name: 'Gracias' });
  await expect(pick.or(thanks)).toBeVisible();
  if (await pick.isVisible()) {
    await pick.click();
    await page.getByRole('button', { name: 'Terminar' }).click();
  }
  await expect(thanks).toBeVisible();
  await context.close();
}

test('Marta loses her dog, two people see him and he comes home', async ({ page, browser }) => {
  const marta = email();
  const lucia = `lucia-${Date.now()}@example.test`;
  let code = '';

  await test.step('she publishes and is only then asked who she is', async () => {
    await page.goto('/es');
    await page
      .getByRole('main')
      .getByRole('link', { name: /He perdido a mi animal/ })
      .click();
    await tellTheLoss(page);
    await publish(page);
    await expect(page.getByRole('heading', { name: 'Tu correo, para publicar' })).toBeVisible();
    await enterWithCode(page, marta);
    await published(page);
    code = await codeOf(page);
    // Placed with the location of the phone, the message still names the town.
    await expect(page.getByText(`Se ha perdido ${PET} por Sevilla.`)).toBeVisible();
  });

  await test.step('Javi sees him loose, Lucía takes him in', async () => {
    await sighting(browser, code, { custody: false });
    await sighting(browser, code, { custody: true, contact: lucia });
  });

  await test.step('back on the home screen she finds what is waiting', async () => {
    await page.goto('/es');
    await expect(page.getByRole('heading', { name: PET })).toBeVisible();
    await expect(page.getByText(/avisos? por mirar\./)).toBeVisible();
    await page.getByRole('link', { name: /Ver sus avisos/ }).click();
  });

  await test.step('she is not sure of one, and takes it back', async () => {
    await page
      .getByRole('link', { name: /Por mirar/ })
      .filter({ hasNotText: 'lo tiene' })
      .first()
      .click();
    await page.getByRole('button', { name: 'No lo sé' }).click();
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.getByRole('button', { name: `Es ${PET}`, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Volver' }).click();
  });

  await test.step('the second tap on the same spot shows how to reach Lucía', async () => {
    await page
      .getByRole('link', { name: /lo tiene alguien/ })
      // Hers: the one the database was seeded with names a neighbourhood.
      .filter({ hasNotText: 'Triana' })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: new RegExp(`parece a ${PET}`) })).toBeVisible();
    await page.getByRole('button', { name: `Es ${PET}`, exact: true }).click();
    // The same tap twice is not an answer.
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: `Sí, es ${PET}: ver su contacto` }).click();
    await expect(
      page.getByRole('main').getByText(/^Recuperar a tu animal es gratis/),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Escribir un correo' })).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(lucia) })).toBeVisible();
  });

  await test.step('he is home', async () => {
    await page.getByRole('button', { name: `¿${PET} ya está en casa?` }).click();
    await page.getByRole('button', { name: 'Sí, está en casa' }).click();
    await expect(page.getByRole('heading', { name: `${PET} ya está en casa` })).toBeVisible();
    await expect(page.getByRole('img', { name: `${PET}, en casa` })).toBeVisible();
    // What can be done sits at the very bottom, with no strip of colour under it.
    const gap = await page
      .locator('section', { has: page.getByRole('heading', { level: 1 }) })
      .evaluate(
        (section) =>
          section.getBoundingClientRect().bottom -
          section.lastElementChild!.getBoundingClientRect().bottom,
      );
    expect(gap).toBe(0);
  });

  await test.step('the public page says so to whoever opens the poster', async () => {
    await page.goto(`/${code}`);
    await expect(page.getByRole('heading', { name: `${PET} ya está en casa` })).toBeVisible();
  });
});

test('from her profile it takes four taps, and closing for another reason is quiet', async ({
  page,
}) => {
  await test.step('a profile made on a calm day', async () => {
    await page.goto('/es/animals');
    await enterWithCode(page, email());
    await page.getByRole('link', { name: 'Añadir un animal' }).click();
    await page.getByText('Perro', { exact: true }).click();
    await page.locator('input[type=file]').setInputFiles(await photoOf(page));
    await page.getByRole('textbox', { name: 'Nombre' }).fill('Misi');
    await page.getByRole('button', { name: 'Marrón' }).click();
    await page.getByText('Mediano', { exact: true }).click();
    await page.getByRole('button', { name: 'Guardar la ficha' }).click();
    await expect(page.getByText('Ficha guardada.')).toBeVisible();
  });

  await test.step('two taps to choose who, then where and when', async () => {
    await page.goto('/es');
    await page
      .getByRole('main')
      .getByRole('link', { name: /He perdido a mi animal/ })
      .click();
    await page.getByRole('button', { name: /Misi/ }).click();
    await whereAndWhen(page);
    await publish(page);
    await published(page);
  });

  await test.step('closing without having found them', async () => {
    await page.getByRole('link', { name: 'Ir a los avisos de Misi' }).click();
    await page.getByRole('link', { name: '¿Has encontrado a Misi?' }).click();
    await page.getByRole('button', { name: 'No. Cierro por otro motivo' }).click();
    await page.getByRole('button', { name: 'Cerrar el anuncio' }).click();
    await expect(
      page.getByRole('heading', { name: 'El anuncio de Misi está cerrado' }),
    ).toBeVisible();
    await expect(page.locator('[data-pack]:visible')).toHaveCount(0);
  });
});

test('the signal drops while publishing and it goes out when it comes back', async ({
  page,
  context,
}) => {
  await page.goto('/es/lost');
  await tellTheLoss(page);
  await publish(page);
  await context.setOffline(true);
  await page.getByLabel('Tu correo').fill(email());
  await page.getByRole('button', { name: 'Mandadme un código' }).click();
  await expect(page.getByText('Sin conexión.', { exact: true })).toBeVisible();
  await context.setOffline(false);

  const address = email();
  await enterWithCode(page, address);
  // Cut again with everything already told.
  await page.route('**/api/v1/lost-reports/*/publish', (route) =>
    route.abort('internetdisconnected'),
  );
  const review = page.getByRole('heading', { name: 'Antes de publicar, mira esto' });
  const failed = page.getByRole('heading', { name: 'El anuncio no ha salido' });
  await expect(failed.or(review)).toBeVisible({ timeout: 30_000 });
  if (await review.isVisible()) await publish(page);
  await expect(failed).toBeVisible({ timeout: 30_000 });

  await page.unroute('**/api/v1/lost-reports/*/publish');
  await page.reload();
  // Nothing is lost: it carries on from where it was.
  await published(page);
});

test('the link of the email signs in another tab and the first one goes on', async ({
  page,
  context,
}) => {
  const address = email();
  await page.goto('/es/lost');
  await tellTheLoss(page);
  await publish(page);
  await page.getByLabel('Tu correo').fill(address);
  await page.getByRole('button', { name: 'Prefiero un enlace' }).click();
  await expect(page.getByText(`Te hemos mandado un enlace a ${address}.`)).toBeVisible();

  const mail = await context.newPage();
  await mail.goto(await linkSentTo(address));
  await expect(
    mail
      .getByRole('heading', { name: /está publicado/ })
      .or(mail.getByRole('heading', { name: 'Antes de publicar, mira esto' })),
  ).toBeVisible();

  // The tab left waiting finds out on its own.
  await page.bringToFront();
  await expect(
    page
      .getByRole('heading', { name: /está publicado/ })
      .or(page.getByRole('heading', { name: 'Antes de publicar, mira esto' })),
  ).toBeVisible();
});

test('the email leads to the sighting, a second contact waits for a yes, and the report is corrected', async ({
  page,
  browser,
}) => {
  const marta = email();
  let code = '';

  await page.goto('/es/lost');
  await tellTheLoss(page);
  await publish(page);
  await enterWithCode(page, marta);
  await published(page);
  code = await codeOf(page);
  await sighting(browser, code, { custody: true, contact: `first-${Date.now()}@example.test` });

  await test.step('the link of the email opens that very sighting', async () => {
    await page.goto(await linkSentTo(marta, /https?:\/\/\S+\/n\/[\w-]+/));
    await expect(page.getByRole('heading', { name: new RegExp(`parece a ${PET}`) })).toBeVisible();
    await accept(page);
    await expect(page.getByRole('link', { name: 'Escribir un correo' })).toBeVisible();
  });

  await test.step('the next contact has to be asked for', async () => {
    await sighting(browser, code, { custody: true, contact: `second-${Date.now()}@example.test` });
    await page.goto('/es/mine');
    await page
      .getByRole('link', { name: /lo tiene alguien/ })
      .filter({ hasText: 'Por mirar' })
      .filter({ hasNotText: 'Triana' })
      .first()
      .click();
    await accept(page);
    await expect(page.getByText(/Hemos pedido permiso/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Escribir un correo' })).toHaveCount(0);
  });

  await test.step('a correction of the report is saved', async () => {
    await page.goto('/es/mine');
    await page.getByRole('link', { name: 'Editar el anuncio' }).click();
    await page.getByRole('textbox', { name: 'Nombre' }).fill(`${PET} Segundo`);
    await page.getByRole('button', { name: 'Guardar los cambios' }).click();
    await expect(page.getByText('Cambios guardados.')).toBeVisible();
    await page.goto(`/${code}`);
    await expect(page.getByRole('heading', { name: `¿Has visto a ${PET} Segundo?` })).toBeVisible();
  });
});

/** "It is mine", with its second tap on the same spot. */
async function accept(page: Page) {
  await page.getByRole('button', { name: `Es ${PET}`, exact: true }).click();
  // The same tap twice is not an answer.
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: `Sí, es ${PET}: ver su contacto` }).click();
}
