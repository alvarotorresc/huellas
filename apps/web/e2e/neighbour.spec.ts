// A neighbour looks at the map, searches a street and reads a code off a lamp post.
import { SEEDED, TRIANA } from './environment';
import { expect, test } from './fixtures';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

test('the map lists what is around and opens a report by its code', async ({ page }) => {
  await page.goto('/es/explore');
  await expect(page.getByRole('heading', { name: /animales? en esta zona/ })).toBeVisible();

  await page.getByLabel('Dirección o código del cartel').fill('calle betis');
  await page.getByRole('button', { name: /CALLE BETIS/ }).click();
  await expect(page.getByRole('link', { name: new RegExp(SEEDED.name) })).toBeVisible();
  const onlySightings = async () => {
    await page.getByRole('button', { name: /^Filtros/ }).click();
    await page.getByRole('button', { name: 'Vistos' }).click();
    await page.getByRole('button', { name: /^Ver: / }).click();
  };
  await onlySightings();
  await expect(page.getByRole('link', { name: new RegExp(SEEDED.name) })).toHaveCount(0);
  await onlySightings();

  await page.getByLabel('Dirección o código del cartel').fill(SEEDED.code);
  await page.getByRole('button', { name: `Abrir el anuncio ${SEEDED.code}` }).click();
  await expect(page.getByRole('heading', { name: `¿Has visto a ${SEEDED.name}?` })).toBeVisible();
});

test('nothing asks for the location until it is wanted', async ({ page }) => {
  await page.goto('/es');
  await expect(page.getByText(/Para ver qué hay cerca/)).toBeVisible();

  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();

  // Whatever is nearest by now, something is listed.
  await expect(
    page
      .getByRole('region', { name: /Cerca de/ })
      .getByRole('listitem')
      .first(),
  ).toBeVisible();
});

test('no screen spills sideways, from a small phone to a desktop', async ({ page }) => {
  // One of the widest screens takes its time to draw.
  test.slow();
  const paths = [
    '/es',
    '/es/explore',
    '/es/sighting',
    `/${SEEDED.code}`,
    '/es/lost',
    '/e',
    '/es/how-it-works',
    '/es/help',
    '/es/help/scams',
    '/es/transparency',
    '/es/privacy',
    '/es/credits',
  ];
  for (const width of [360, 390, 768, 1440, 3440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeAttached();
      const spill = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(spill, `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});
