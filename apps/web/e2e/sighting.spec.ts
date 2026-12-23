// Javi, on a bicycle, sees a loose dog. No app, no account, half a minute.
import { SEEDED, TRIANA } from './environment';
import { bigPhoto, expect, placeAndTime, sawADog, test, thanked } from './fixtures';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

test('somebody tells of a loose dog with a photo in under thirty seconds', async ({ page }) => {
  await page.goto('/es');
  const photo = await bigPhoto(page, 900, 700);
  const started = Date.now();

  await page.getByRole('link', { name: /He visto o encontrado/ }).click();
  await sawADog(page);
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

  const none = page.getByRole('button', { name: 'Ninguno me suena' });
  if (await none.isVisible()) await none.click();
  await page.getByRole('link', { name: 'Corregirlo o cerrarlo' }).click();
  await expect(page.getByRole('button', { name: 'Cerrar este aviso' })).toBeVisible();
});

test('a family is told when a sighting looks like their dog', async ({ page }) => {
  await page.goto(`/es/sighting?report=${SEEDED.code}`);
  await expect(page.getByText(`Sobre ${SEEDED.name}`)).toBeVisible();
  await sawADog(page);
  await placeAndTime(page);
  await page.getByRole('button', { name: 'Marrón' }).click();
  await page.getByRole('radio', { name: 'Mediano' }).check({ force: true });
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
