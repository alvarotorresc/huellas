// A neighbour reports a sighting and somebody denounces it; the administrator,
// from a phone, judges it, puts it back, and works the switches.
import { sql } from './database';
import { TRIANA } from './environment';
import { expect, signInByCode, test } from './fixtures';
import { becomeAdmin, denounceSighting, phone, reportASighting, uniqueWord } from './roles';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

// A journey that stops halfway must not leave the doors shut for the others.
test.afterAll(() => {
  sql(`UPDATE system_flags SET value = 'false' WHERE key = 'signups.paused';`);
  sql(`UPDATE anonymous_posting_suspensions SET status = 'LIFTED', lifted_at = now()
       WHERE status = 'ACTIVE';`);
});

test('the administrator judges a denounced sighting and works the switches', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const comment = `Iba suelto junto al río, ${uniqueWord()}`;
  const neighbour = await (await phone(browser)).newPage();
  const sighting = await reportASighting(neighbour, {
    email: `vecina-${stamp}@example.test`,
    comment,
  });
  await denounceSighting(neighbour, sighting, `Me ha pedido dinero ${stamp}`);
  await becomeAdmin(page);

  await test.step('the case, with everything to decide it', async () => {
    await page.locator(`a[href*="${sighting}"]`).click();
    await expect(page.getByText(comment)).toBeVisible();
    await expect(page.getByText(`Me ha pedido dinero ${stamp}`)).toBeVisible();
    await expect(page.getByRole('img', { name: 'Foto 1' })).toBeVisible();
    await page.getByRole('button', { name: 'Leer el contacto de quien avisó' }).click();
    await page.getByRole('textbox', { name: 'Para qué lo necesitas' }).fill('Denuncia de estafa');
    await page.getByRole('button', { name: 'Leer y apuntarlo' }).click();
    await expect(page.getByRole('link', { name: `vecina-${stamp}@example.test` })).toBeVisible();
  });

  await test.step('two steps and a reason to take it down', async () => {
    await page.getByRole('button', { name: 'Retirar el aviso' }).click();
    await page.getByRole('button', { name: 'Sí, retirar el aviso' }).click();
    await expect(page.getByText('Escribe el motivo.')).toBeVisible();
    await page.getByRole('textbox', { name: 'Motivo' }).fill('Pide dinero');
    await page.getByRole('button', { name: 'Sí, retirar el aviso' }).click();
    await expect(page.getByText('Aviso retirado.')).toBeVisible();
    await neighbour.goto(`/es/explore?sighting=${sighting}`);
    await expect(neighbour.getByText('Este aviso ya no está disponible.')).toBeVisible();
  });

  await test.step('from the log, back again', async () => {
    await page.getByRole('link', { name: 'Registro' }).click();
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Retiró' })
      .filter({ hasText: 'Pide dinero' })
      .first()
      .getByRole('link', { name: 'Abrir el caso' })
      .click();
    await page.getByRole('button', { name: 'Reponer el aviso' }).click();
    await page.getByRole('textbox', { name: 'Motivo' }).fill('Comprobado, era un error');
    await page.getByRole('button', { name: 'Sí, reponerlo' }).click();
    await expect(page.getByText('Aviso repuesto.')).toBeVisible();
  });

  await test.step('new accounts stopped, and an address left', async () => {
    await page.getByRole('link', { name: 'Interruptores' }).click();
    await page.getByRole('button', { name: 'Parar las altas' }).click();
    await page.getByRole('button', { name: 'Sí, parar las altas' }).click();
    await expect(page.getByText('Altas paradas.')).toBeVisible();

    const newcomer = await (await phone(browser)).newPage();
    await newcomer.goto('/es/account');
    await signInByCode(newcomer, `nueva-${stamp}@example.test`);
    await expect(
      newcomer.getByRole('heading', { name: 'Ahora no se pueden crear cuentas nuevas' }),
    ).toBeVisible();
    await newcomer.getByRole('button', { name: 'Avisadme cuando abran' }).click();
    await expect(newcomer.getByText(/^Apuntado/)).toBeVisible();

    await page.getByRole('button', { name: 'Abrir las altas' }).click();
    await page.getByRole('button', { name: 'Sí, abrirlas' }).click();
    await expect(page.getByText('Altas abiertas.')).toBeVisible();
  });

  await test.step('reporting without an account stopped everywhere, and lifted', async () => {
    await page.getByRole('button', { name: 'Parar los avisos sin cuenta' }).click();
    await page.getByText('En toda España', { exact: true }).click();
    await page.getByRole('textbox', { name: 'Motivo' }).fill('Oleada de avisos falsos');
    await page.getByRole('button', { name: 'Sí, pararlos' }).click();
    await expect(page.getByText('Avisos sin cuenta parados.')).toBeVisible();
    await page.getByRole('button', { name: 'Levantar' }).click();
    await page.getByRole('button', { name: 'Sí, levantarlo' }).click();
    await expect(page.getByText('Levantado.')).toBeVisible();
  });

  await test.step('the ten figures', async () => {
    await page.getByRole('link', { name: 'Métricas' }).click();
    await expect(page.getByRole('term')).toHaveCount(10);
    await page.getByText('Todo', { exact: true }).click();
    await expect(page.getByRole('term')).toHaveCount(10);
  });
});
