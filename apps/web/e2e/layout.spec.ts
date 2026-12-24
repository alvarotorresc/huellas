// What only a real browser can tell: that screens keep the width of a phone.
import type { Page } from '@playwright/test';
import { sql } from './database';
import { SEEDED, TRIANA, WEB_URL } from './environment';
import { expect, sawADog, signInByCode, test } from './fixtures';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

/** The width the page really takes: a phone zooms out to fit anything wider. */
const widthOfPage = () => document.documentElement.scrollWidth;

test('the moments fit inside the page and do not widen it', async ({ page }) => {
  await page.goto('/es/sighting');
  await sawADog(page);
  await expect(page.getByRole('radio', { name: 'Ahora mismo' })).toBeAttached();

  expect(await page.evaluate(widthOfPage)).toBe(390);
});

test('what a finder told lines up with the rest of the sighting', async ({ page }) => {
  await page.goto('/es/explore?sighting=5eed0000-0000-4000-8000-000000000044');
  const label = page.getByText('Lo que contó quien avisó');
  const words = page.locator('blockquote');
  await expect(words).toContainText('veterinario');

  expect((await words.boundingBox())!.x).toBe((await label.boundingBox())!.x);
});

test('the credits of the data run on instead of taking a line each', async ({ page }) => {
  await page.goto('/es/about');
  const credits = page.getByRole('list', { name: 'Datos de' });
  await expect(credits.getByRole('link')).toHaveCount(4);

  // Four links stacked at the height of a finger would take 176 pixels.
  expect((await credits.boundingBox())!.height).toBeLessThan(100);
});

test('no link wears the blue of the browser', async ({ page }) => {
  await page.goto('/es/shelters/5eed0000-0000-4000-8000-000000000071');
  const mail = page.getByRole('link', { name: 'hola@example.test' });
  await expect(mail).toBeVisible();

  const colors = await page
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => getComputedStyle(link).color));
  expect(colors).not.toContain('rgb(0, 0, 238)');
});

test('a very long name does not push the other places out of the bar', async ({ page }) => {
  const long = 'Maximiliano Bartolomé de la Santísima Trini';
  const rename = (from: string, to: string) =>
    sql(`UPDATE lost_reports SET name = '${to}' WHERE name = '${from}';`);
  rename(SEEDED.name, long);
  try {
    await page.goto('/es/account');
    await signInByCode(page, 'marta@example.test');
    await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    await page.goto('/es');
    const bar = page.getByRole('navigation', { name: 'Principal' });
    await expect(bar.getByRole('link', { name: long })).toBeVisible();

    expect((await bar.boundingBox())!.height).toBeLessThan(90);
    expect(await page.evaluate(widthOfPage)).toBe(390);
  } finally {
    rename(long, SEEDED.name);
  }
});

test('loading words with nothing above them keep off the top edge', async ({ page }) => {
  await page.goto('/es/account');
  await signInByCode(page, 'pedro@example.test');
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
  // The list of reports never comes.
  await page.route('**/api/v1/lost-reports', () => undefined);
  await page.goto('/es/mine');
  const words = page.getByRole('status').filter({ hasText: 'Un momento' });
  await expect(words).toBeVisible();

  const room = await words.evaluate((element) => {
    const { top } = element.getBoundingClientRect();
    return top + parseFloat(getComputedStyle(element).paddingTop);
  });
  expect(room).toBeGreaterThanOrEqual(16);
});

test('what is brought into view stays clear of the bar at the bottom', async ({ page }) => {
  await page.goto('/es');
  const locate = page.getByRole('button', { name: 'Usar mi ubicación' });
  await locate.evaluate((element) => element.scrollIntoView({ block: 'end' }));

  const button = (await locate.boundingBox())!;
  const bar = (await page.getByRole('navigation', { name: 'Principal' }).boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
});

test('the addresses that are found show above the bar at the bottom', async ({ page }) => {
  await page.route('**/api/v1/geocoding/suggestions*', (route) =>
    route.fulfill({
      json: { data: [{ label: 'CALLE BETIS', areaLabel: 'Sevilla', lat: 37.38, lng: -5.99 }] },
      headers: {
        'access-control-allow-origin': WEB_URL,
        'access-control-allow-credentials': 'true',
      },
    }),
  );
  await page.goto('/es');
  // As it is reached with a finger: the field in sight, and nothing below it.
  const field = page.getByLabel('Busca una ciudad o el código de un cartel');
  await field.evaluate((element) => element.scrollIntoView({ block: 'end' }));
  await field.pressSequentially('Calle Betis');

  const result = page.getByRole('button', { name: /CALLE BETIS/ });
  await expect(result).toBeVisible();
  const bar = (await page.getByRole('navigation', { name: 'Principal' }).boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await result.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(bar.y);
});

test.describe('with the text twice as big', () => {
  const bigger = async (page: Page) => page.addStyleTag({ content: 'html { font-size: 200% }' });

  test('the bar at the bottom keeps every name whole', async ({ page }) => {
    await page.goto('/es');
    await bigger(page);

    const cut = await page
      .getByRole('navigation', { name: 'Principal' })
      .locator('a span')
      .evaluateAll((names) => names.filter((n) => n.scrollWidth > n.clientWidth).length);
    expect(cut).toBe(0);
  });

  test('the panel of a shelter still fits the phone', async ({ page }) => {
    await page.goto('/es/panel');
    await signInByCode(page, 'protectora@example.test');
    await expect(page.getByRole('heading', { name: 'Encontrados', level: 1 })).toBeVisible();
    await bigger(page);

    expect(await page.evaluate(widthOfPage)).toBe(390);
  });
});

test('nothing on the page asks for what the content policy forbids', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked: string[] = [];
    Object.assign(window, { blocked });
    document.addEventListener('securitypolicyviolation', (event) =>
      blocked.push(`${event.violatedDirective} ${event.blockedURI}`),
    );
  });
  await page.goto('/es');
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await expect(page.getByRole('button', { name: 'Volver a toda España' })).toBeVisible();

  expect(await page.evaluate(() => (window as unknown as { blocked: string[] }).blocked)).toEqual(
    [],
  );
});

test.describe('before any script has run', () => {
  test.use({ javaScriptEnabled: false });

  test('the home page already says what it needs to show what is near', async ({ page }) => {
    await page.goto('/es');

    await expect(page.getByText('Para ver qué hay cerca, dinos dónde.')).toBeVisible();
  });
});

test.describe('with a mouse', () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  /** Choices past the edge of a row that cannot be dragged. */
  const outOfReach = (labels: (HTMLElement | SVGElement)[]) =>
    labels.filter((label) => {
      const row = label.parentElement!;
      return label.getBoundingClientRect().right > row.getBoundingClientRect().right;
    }).length;

  test('every moment of a sighting can be chosen', async ({ page }) => {
    await page.goto('/es/sighting');
    await sawADog(page);
    await expect(page.getByRole('radio', { name: 'En otro momento' })).toBeAttached();

    const rows = page.getByRole('group', { name: '¿Cuándo fue?' }).locator('label');
    expect(await rows.evaluateAll(outOfReach)).toBe(0);
  });

  test('every date of the map can be chosen', async ({ page }) => {
    await page.goto('/es/explore');
    await page.getByText('Fecha y distancia').click();
    const dates = page.getByRole('group', { name: 'Desde cuándo' }).locator('label');
    await expect(dates.first()).toBeVisible();

    expect(await dates.evaluateAll(outOfReach)).toBe(0);
  });
});

test.describe('on a system in dark', () => {
  test.use({ colorScheme: 'dark' });

  test('the web is light, and dark is one tap away and stays on every page', async ({ page }) => {
    const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.goto('/es');
    expect(await paper()).toBe('rgb(255, 255, 255)');

    await page.getByRole('button', { name: 'Poner el modo oscuro' }).click();
    await expect.poll(paper).not.toBe('rgb(255, 255, 255)');
    const dark = await paper();
    await page.goto('/es/explore');

    expect(await paper()).toBe(dark);
  });
});
