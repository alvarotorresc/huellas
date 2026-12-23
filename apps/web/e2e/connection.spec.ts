// The same journey when things go wrong: no permission, a lost answer, no signal
// and a photo straight from a modern camera.
import { TRIANA } from './environment';
import { bigPhoto, expect, placeAndTime, sawADog, test, thanked } from './fixtures';

const PUBLISH = '**/api/v1/sightings';

test.describe('without permission to know where the phone is', () => {
  test.use({ permissions: [] });

  test('the street can be written instead', async ({ page }) => {
    await page.goto('/es/sighting');
    await sawADog(page);
    await page.getByRole('button', { name: 'Aquí: usar mi ubicación' }).click();
    await expect(page.getByText(/No tenemos permiso/)).toBeVisible();

    await page.getByLabel('Buscar una dirección').fill('calle betis');
    await page.getByRole('button', { name: /CALLE BETIS/ }).click();
    await page.getByRole('button', { name: 'Seguir' }).click();
    await page.getByRole('button', { name: 'Seguir' }).click();
    await page.getByRole('button', { name: 'Enviar el aviso' }).click();

    await expect(thanked(page)).toBeVisible();
  });
});

test.describe('with the location of the phone', () => {
  test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

  test('an answer lost on the way does not publish twice', async ({ page }) => {
    const keys: string[] = [];
    const published: string[] = [];
    await page.route(PUBLISH, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      keys.push(route.request().headers()['idempotency-key']!);
      const response = await route.fetch();
      const { data } = (await response.json()) as { data: { sighting: { id: string } } };
      published.push(data.sighting.id);
      // The server has it; the phone never hears back the first time.
      return keys.length === 1 ? route.abort('connectionreset') : route.fulfill({ response });
    });
    await page.goto('/es/sighting');
    await sawADog(page);
    await placeAndTime(page);
    await page.getByRole('button', { name: 'Seguir' }).click();
    await page.getByRole('button', { name: 'Enviar el aviso' }).click();

    await expect(thanked(page)).toBeVisible();
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(1);
    expect(new Set(published).size).toBe(1);
  });

  test('without signal it is kept, and sent when the signal returns', async ({ page, context }) => {
    await page.goto('/es/sighting');
    await sawADog(page);
    await placeAndTime(page);
    await page.getByRole('button', { name: 'Seguir' }).click();

    await context.setOffline(true);
    await page.getByRole('button', { name: 'Enviar el aviso' }).click();
    await expect(page.getByRole('heading', { name: 'El aviso no se ha enviado' })).toBeVisible();

    await context.setOffline(false);
    await expect(thanked(page)).toBeVisible();
  });

  test('closing the page halfway loses nothing', async ({ page }) => {
    await page.goto('/es/sighting');
    await sawADog(page);
    await placeAndTime(page);
    await page.getByRole('button', { name: 'Seguir' }).click();
    await page.getByLabel('Teléfono (opcional)').fill('600 000 000');

    await page.reload();

    await expect(page.getByLabel('Teléfono (opcional)')).toHaveValue('600 000 000');
    await expect(page.getByText('Hemos recuperado lo que llevabas.')).toBeVisible();
  });

  test('a 12 MB photo leaves the phone small and without its metadata', async ({ page }) => {
    await page.goto('/es/sighting');
    const photo = await bigPhoto(page, 4000, 3000);
    expect(photo.length).toBeGreaterThan(12_000_000);
    await sawADog(page);
    await placeAndTime(page);
    await page.locator('input[type=file]').setInputFiles({
      name: 'camera.jpg',
      mimeType: 'image/jpeg',
      buffer: photo,
    });
    await expect(page.getByRole('button', { name: /Toca su cara/ })).toBeVisible();

    const kept = await page.locator('button[aria-label*="Toca su cara"] img').getAttribute('src');
    const bytes = Buffer.from(kept!.split(',')[1]!, 'base64');
    expect(bytes.length).toBeLessThan(1_000_000);
    expect(bytes.includes('SecretCamera')).toBe(false);
    const size = await page.evaluate(async (src) => {
      const bitmap = await createImageBitmap(await (await fetch(src)).blob());
      return [bitmap.width, bitmap.height];
    }, kept!);
    expect(size).toEqual([1600, 1200]);

    await page.getByRole('button', { name: 'Seguir' }).click();
    await page.getByRole('button', { name: 'Enviar el aviso' }).click();
    await expect(thanked(page)).toBeVisible();
  });
});
