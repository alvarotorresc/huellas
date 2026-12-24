// Somebody opens a link from WhatsApp, and whoever reported comes back through
// the link of the email.
import { SEEDED, TRIANA, WEB_URL } from './environment';
import { expect, linkSentTo, placeAndTime, sawADog, test, thanked } from './fixtures';

test('the preview of the link carries the title and the text', async ({ request }) => {
  const response = await request.get(`/${SEEDED.code}`, {
    headers: { 'user-agent': 'WhatsApp/2.23' },
  });
  const html = await response.text();

  expect(response.status()).toBe(200);
  expect(html).toContain(`<meta property="og:title" content="¿Has visto a ${SEEDED.name}?`);
  expect(html).toContain('Si lo ves, avisa sin cuenta.');
  expect(html).not.toContain('noindex');

  // Drawn for this report, in the size that every messaging application takes.
  const [, address] = /<meta property="og:image" content="([^"]+)"/.exec(html)!;
  expect(address).toBe(`${WEB_URL}/es/${SEEDED.code}/image`);
  const picture = await request.get(address!);
  expect(picture.headers()).toMatchObject({
    'content-type': 'image/jpeg',
    'cache-control': 'no-store',
  });
  expect((await picture.body()).length).toBeLessThan(600_000);
});

test('the link of a sighting says what was seen, without leaving the map', async ({ request }) => {
  const sighting = '5eed0000-0000-4000-8000-000000000044';
  const response = await request.get(`/es/explore?sighting=${sighting}`, {
    headers: { 'user-agent': 'WhatsApp/2.23' },
  });
  const html = await response.text();

  expect(html).toContain('<meta property="og:title" content="Perro encontrado en Triana"');
  expect(html).toContain(`${WEB_URL}/es/explore/${sighting}/image`);
  const picture = await request.get(`/es/explore/${sighting}/image`);
  expect(picture.headers()['content-type']).toBe('image/jpeg');
  // Nothing by that name: the map, with the picture of every page.
  const other = await request.get('/es/explore?sighting=lo-que-sea');
  expect(await other.text()).toContain(`${WEB_URL}/share/default.jpg`);
});

test('an unknown code answers a neutral page', async ({ page }) => {
  const response = await page.goto('/L-22222');

  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: /no está disponible/ })).toBeVisible();
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('the page of a report still reads and still leads on', async ({ page }) => {
    await page.goto(`/${SEEDED.code}`);

    await expect(page.getByRole('heading', { name: `¿Has visto a ${SEEDED.name}?` })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Lo he visto' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Enviar por WhatsApp' })).toBeVisible();
    await expect(page.getByRole('button')).toHaveCount(0);
  });
});

test('the poster has the code and the QR, and no phone, and prints on one A4', async ({ page }) => {
  await page.goto(`/es/${SEEDED.code}/poster?bn=1`);

  await expect(
    page.getByRole('img', { name: new RegExp(`PERDIDO: ${SEEDED.name}`) }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: /Código QR/ })).toBeVisible();
  await expect(page.locator('[data-poster]')).not.toContainText('+34');

  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
});

test.describe('from the email', () => {
  test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

  test('the link corrects and closes the sighting', async ({ page }) => {
    const email = `finder-${Date.now()}@example.test`;
    await page.goto('/es/sighting');
    await sawADog(page);
    await placeAndTime(page);
    await page.getByRole('button', { name: 'Seguir' }).click();
    await page.getByLabel('Correo (opcional)').fill(email);
    await page.getByRole('button', { name: 'Enviar el aviso' }).click();
    await expect(thanked(page)).toBeVisible();

    const link = await linkSentTo(email);
    expect(link.startsWith(`${WEB_URL}/e#`)).toBe(true);
    await page.goto(link);
    await page.getByLabel('¿Algo que ayude a encontrarlo?').fill('Iba hacia el puente.');
    await page.getByRole('button', { name: 'Guardar los cambios' }).click();
    await expect(page.getByText('Cambios guardados.')).toBeVisible();
    // The token does not stay in the address bar.
    expect(page.url()).toBe(`${WEB_URL}/e`);

    await page.getByRole('button', { name: 'Cerrar este aviso' }).click();
    await page.getByRole('button', { name: 'Sí, cerrar el aviso' }).click();
    await expect(page.getByRole('heading', { name: 'Aviso cerrado' })).toBeVisible();
  });
});
