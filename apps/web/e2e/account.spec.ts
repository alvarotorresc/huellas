// The account of somebody who wants it moved and then gone.
import { codeSentTo, expect, test } from './fixtures';

const address = (name: string) =>
  `${name}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@example.test`;

test('the email changes and the account is deleted, each after a new code', async ({ page }) => {
  const first = address('before');
  const second = address('after');

  await page.goto('/es/account');
  await page.getByLabel('Tu correo').fill(first);
  await page.getByRole('button', { name: 'Mandadme un código' }).click();
  const entry = await codeSentTo(first);
  await page.getByLabel('Código de 6 cifras').fill(entry);
  await expect(page.getByText('Este dispositivo', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Cambiar el correo' }).click();
  await page.getByRole('button', { name: 'Mandadme el código' }).click();
  await page.getByLabel('Código de 6 cifras').fill(await codeSentTo(first, entry));
  await page.getByLabel('Correo nuevo').fill(second);
  await page.getByRole('button', { name: 'Mandadme un código' }).click();
  const moved = await codeSentTo(second);
  await page.getByLabel('Código de 6 cifras').fill(moved);
  await expect(page.getByText(/Correo cambiado/)).toBeVisible();

  await page.getByRole('button', { name: 'Borrar mi cuenta' }).click();
  await expect(page.getByText('Tu correo se borra.')).toBeVisible();
  await page.getByRole('button', { name: 'Seguir' }).click();
  // Proved a moment ago for the email: the code is asked again all the same.
  await page.getByRole('button', { name: 'Mandadme el código' }).click();
  await page.getByLabel('Código de 6 cifras').fill(await codeSentTo(second, moved));
  await page.getByRole('button', { name: 'Sí, borrar mi cuenta' }).click();

  await expect(page.getByText(/Ya no tenemos tus datos/)).toBeVisible();
});
