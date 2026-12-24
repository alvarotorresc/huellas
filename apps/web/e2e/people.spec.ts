// What the rest do: keep a report at hand, recognise their animal in a sighting,
// keep their own sighting alive and say that an animal came home.
import { sql } from './database';
import { SEEDED, TRIANA } from './environment';
import { expect, linkSentTo, placeAndTime, signInByCode, test } from './fixtures';
import { phone, reportASighting, uniqueWord } from './roles';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

test('a report is kept at hand and let go', async ({ page }) => {
  await page.goto(`/${SEEDED.code}`);
  await page.getByRole('link', { name: 'Guardar' }).click();
  await signInByCode(page, `guarda-${Date.now()}@example.test`);
  await expect(page.getByRole('button', { name: `Quitar a ${SEEDED.name}` })).toBeVisible();

  await page.goto(`/${SEEDED.code}`);
  await expect(page.getByRole('button', { name: 'Guardado' })).toBeVisible();
  await page.goto('/es/saved');
  await page.getByRole('button', { name: `Quitar a ${SEEDED.name}` }).click();
  await expect(page.getByText(/Todavía no has guardado/)).toBeVisible();
});

test('the owner recognises their dog in a sighting on the map', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const neighbour = await (await phone(browser)).newPage();
  const sighting = await reportASighting(neighbour, { comment: `Cojea un poco, ${uniqueWord()}` });

  await page.goto('/es/mine');
  await signInByCode(page, 'marta@example.test');
  await expect(page.getByRole('heading', { name: SEEDED.name })).toBeVisible();
  await page.goto(`/es/explore?sighting=${sighting}`);
  await page.getByRole('button', { name: `¿Es ${SEEDED.name}? Añadirlo a su anuncio` }).click();
  await expect(page).toHaveURL(/\/es\/mine\?report=.+&match=.+/);
  await expect(page.getByRole('button', { name: 'No aplica' })).toBeVisible();
});

test('whoever has the animal says it is still with them', async ({ page }) => {
  const email = `acoge-${Date.now()}@example.test`;
  await page.goto('/es/sighting');
  await page.getByRole('radio', { name: 'Gato' }).check({ force: true });
  await page.getByRole('button', { name: /Sí, está conmigo/ }).click();
  await placeAndTime(page);
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByText('En mi casa', { exact: true }).click();
  await page.getByRole('textbox', { name: /Correo/ }).fill(email);
  await page.getByRole('button', { name: 'Enviar el aviso' }).click();

  const link = await linkSentTo(email, /https?:\/\/\S+\/e#s\.[\w.-]+/);
  await page.goto(link);
  await page.getByRole('button', { name: 'Sigue conmigo' }).click();
  await expect(page.getByText('Anotado. Sigue en el mapa.')).toBeVisible();
});

test('an animal nobody found is said to be home', async ({ page }) => {
  const email = `vuelve-${Date.now()}@example.test`;
  await page.goto('/es/animals?new=1');
  await signInByCode(page, email);
  await page.getByText('Perro', { exact: true }).click();
  await page.getByLabel('Nombre').fill('Nube');
  await page.getByRole('button', { name: 'Guardar la ficha' }).click();
  await expect(page.getByText('Ficha guardada.')).toBeVisible();
  sql(`UPDATE animals SET status = 'UNRESOLVED' WHERE name = 'Nube' AND id IN
       (SELECT animal_id FROM animal_owners o JOIN users u ON u.id = o.user_id
        WHERE u.email = '${email}');`);
  await page.reload();
  await page.getByRole('button', { name: 'Nube ha vuelto a casa' }).click();
  await page.getByRole('button', { name: 'Sí, ha vuelto' }).click();
  await expect(page.getByRole('heading', { name: 'No llegó a aparecer' })).toHaveCount(0);
});
