// A family recognises their dog among the animals of a shelter: it asks, the
// shelter answers, and both sides see where it stands.
import { TRIANA } from './environment';
import { bigPhoto, expect, signInByCode, test } from './fixtures';
import { phone } from './roles';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

const VOLUNTEER = 'protectora@example.test';

test('asking for an animal a shelter holds, and the shelter saying yes', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const shelter = await (await phone(browser)).newPage();
  await shelter.goto('/es/panel?tab=intakes&add=1');
  await signInByCode(shelter, VOLUNTEER);
  await shelter.locator('input[type=file]').setInputFiles({
    name: 'found.jpg',
    mimeType: 'image/jpeg',
    buffer: await bigPhoto(shelter, 900, 700),
  });
  await shelter.getByRole('group', { name: 'Animal 1' }).getByText('Perro').click();
  const published = shelter.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /\/shelters\/[^/]+\/sightings$/.test(response.url()),
  );
  await shelter.getByRole('button', { name: 'Publicar 1 encontrado' }).click();
  const sighting = ((await (await published).json()) as { data: { id: string } }).data.id;

  await test.step('the owner says it is theirs, which is a question', async () => {
    await page.goto('/es/mine');
    await signInByCode(page, 'marta@example.test');
    await expect(page.getByRole('heading', { name: 'Toby' })).toBeVisible();
    await page.goto(`/es/explore?sighting=${sighting}`);
    await page.getByRole('button', { name: '¿Es Toby? Añadirlo a su anuncio' }).click();
    await expect(page.getByText(/Lo tiene Protectora de muestra/)).toBeVisible();
    await page.getByRole('button', { name: 'Es Toby', exact: true }).click();
    // The same tap twice is not an answer.
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Sí, es Toby/ }).click();
    await expect(
      page.getByRole('heading', { name: 'Se lo hemos preguntado a la protectora' }),
    ).toBeVisible();
  });

  await test.step('the shelter looks at the animal and says yes', async () => {
    await shelter.goto(`/es/panel?tab=intakes&intake=${sighting}`);
    const match = shelter.getByRole('article', { name: '¿Es Toby?' }).filter({ visible: true });
    await match.getByRole('button', { name: 'Es suyo', exact: true }).click();
    await match.getByRole('button', { name: 'Sí, es suyo' }).click();
    await expect(shelter.getByText(/Habéis confirmado que es Toby/).first()).toBeVisible();
  });

  await test.step('and the owner reads it', async () => {
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'La protectora confirma que es Toby' }),
    ).toBeVisible();
  });
});
