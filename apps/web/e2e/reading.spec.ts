// Somebody arrives without knowing what this is, reads and finds out what to do.
import { expect, test } from './fixtures';

test('from the front door to the guide that answers what has happened', async ({ page }) => {
  await page.goto('/es');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Ver cómo funciona, paso a paso' }).click();
  await expect(page.getByRole('heading', { name: 'Cuando se acaba' })).toBeVisible();

  await page.goto('/es/help');
  await page
    .getByRole('searchbox', { name: /Escribe lo que te pasa/ })
    .fill('me piden dinero por devolverme al perro');
  await main.getByRole('link', { name: /Que no te estafen/ }).click();

  await expect(page).toHaveURL(/\/es\/help\/scams$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Que no te estafen' })).toBeVisible();
});

test('a link to a part of the transparency page leaves its title in sight', async ({ page }) => {
  await page.goto('/es');
  await page.getByRole('link', { name: 'Todo lo que guardamos y cuánto tiempo' }).click();

  await expect(page).toHaveURL(/\/es\/transparency#data$/);
  const title = page.getByRole('heading', { name: 'Qué guardamos y cuánto tiempo' });
  await expect(title).toBeInViewport();
  const header = (await page.getByRole('banner').boundingBox())!;
  await expect
    .poll(async () => (await title.boundingBox())!.y)
    .toBeGreaterThanOrEqual(header.y + header.height);
});

test.describe('before any script has run', () => {
  test.use({ javaScriptEnabled: false });

  test('the guides and the answers can be read', async ({ page }) => {
    await page.goto('/es/help');
    await page.getByText('¿Va a salir mi dirección?').click();
    await expect(page.getByText(/nunca el punto exacto/)).toBeVisible();

    await page
      .getByRole('link', { name: /la primera hora/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Si es un gato' })).toBeVisible();
  });
});
