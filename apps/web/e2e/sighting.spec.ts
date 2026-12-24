// Javi, on a bicycle, sees a loose dog. No app, no account, half a minute.
import { SEEDED, TRIANA } from './environment';
import { bigPhoto, choose, expect, placeAndTime, test, thanked } from './fixtures';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

test('somebody tells of a loose dog with a photo in under thirty seconds', async ({ page }) => {
  await page.goto('/es');
  const photo = await bigPhoto(page, 900, 700);
  const started = Date.now();

  await page.getByRole('main').getByRole('link', { name: 'He visto un animal' }).click();
  await choose(page, 'Perro');
  await placeAndTime(page);
  await page.locator('input[type=file]').setInputFiles({
    name: 'dog.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  });
  await expect(page.getByRole('button', { name: /Toca su cara/ })).toBeVisible();
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByRole('button', { name: 'Enviar el aviso' }).click();
  await expect(thanked(page)).toBeVisible();

  const seconds = (Date.now() - started) / 1000;
  test.info().annotations.push({ type: 'seconds', description: seconds.toFixed(1) });
  expect(seconds).toBeLessThan(30);

  const none = page.getByRole('button', { name: 'Ninguno se parece' });
  if (await none.isVisible()) await none.click();
  await page.getByRole('link', { name: 'Corregirlo o cerrarlo' }).click();
  await expect(page.getByRole('button', { name: 'Cerrar este aviso' })).toBeVisible();
});

test('a family is told when a sighting looks like their dog', async ({ page }) => {
  await page.goto(`/es/sighting?report=${SEEDED.code}`);
  await expect(page.getByText(`Vas a avisar a la familia de ${SEEDED.name}.`)).toBeVisible();
  // Its page already says that it is a dog.
  await page.getByRole('button', { name: /No, he visto un animal suelto/ }).click();
  await placeAndTime(page);
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByRole('button', { name: 'Enviar el aviso' }).click();
  await expect(thanked(page)).toBeVisible();

  // Born linked, or offered to be linked: either way the family hears of it.
  const pick = page.getByRole('button', { name: `Creo que es ${SEEDED.name}` });
  if (await pick.isVisible()) {
    await pick.click();
    await page.getByRole('button', { name: 'Terminar' }).click();
  }
  await expect(page.getByText('La familia ya tiene tu aviso.')).toBeVisible();
});

test('each entry of the menu comes with its answer, which can be changed', async ({ page }) => {
  await page.goto('/es');
  const menu = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Menú' }).click();
  await menu.getByRole('link', { name: 'He encontrado un animal' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('He encontrado un animal');
  await expect(page).toHaveURL(/\/es\/sighting$/);

  await page.getByText('Gato', { exact: true }).click();
  await page.getByRole('button', { name: 'Solo lo he visto' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('He visto un animal');

  // From inside the form too, and what was answered stays.
  await page.getByRole('button', { name: 'Menú' }).click();
  await menu.getByRole('link', { name: 'He encontrado un animal' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('He encontrado un animal');
  await expect(page.getByRole('radio', { name: 'Gato' })).toBeChecked();
});

test('how it is looking says the town and never the street or the phone', async ({ page }) => {
  await page.goto('/es/sighting?kind=found');
  await page.getByText('Perro', { exact: true }).click();
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByLabel('Buscar una dirección').fill('calle betis');
  await page.getByRole('button', { name: /CALLE BETIS/ }).click();
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByLabel('Teléfono').fill('600 000 000');

  await page.getByText('Así va quedando').click();
  const preview = page.locator('details', { hasText: 'Así va quedando' });
  await expect(preview.getByText('Perro encontrado')).toBeVisible();
  await expect(preview.getByText('Sevilla', { exact: true })).toBeVisible();
  await expect(preview).not.toContainText(/BETIS|600/);
});
