// The packaged screens, one by one, and what only the app does with them.
import { appConfig } from '@levy/shared';
import type { Page } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { callsTo, emit, expect, test, violations } from './phone.ts';
import { APP_URL, MAIL_DIR } from './settings.ts';

const code = `${appConfig.codePrefix}-7K2QX`;
const site = `https://${appConfig.domain}`;
const shots = fileURLToPath(new URL('../test-results/screens', import.meta.url));

/** A screen loaded anew has to listen again before Android can tell it anything. */
const listening = (page: Page) =>
  expect.poll(() => callsTo(page, 'App.addListener').then((c) => c.length)).toBe(2);

const SCREENS: [name: string, path: string][] = [
  ['home', '/'],
  ['explore', '/es/explore'],
  ['lost', '/es/lost'],
  ['sighting', '/es/sighting'],
  ['sighting-form', '/es/sighting?kind=seen'],
  ['credits', '/es/credits'],
  ['mine', '/es/mine'],
  ['animals', '/es/animals'],
  ['account', '/es/account'],
  ['zones', '/es/zones'],
  ['saved', '/es/saved'],
  ['shelters', '/es/shelters'],
  ['panel', '/es/panel'],
  ['admin', '/es/admin'],
  ['about', '/es/about'],
  ['privacy', '/es/privacy'],
  ['terms', '/es/terms'],
  ['how-it-works', '/es/how-it-works'],
  ['help', '/es/help'],
  ['guide', '/es/help/first-hour'],
  ['transparency', '/es/transparency'],
  ['report', `/es/report?code=${code}`],
  ['poster', `/es/report/poster?code=${code}`],
  ['email-link', '/e#s.not-a-real-token'],
  ['notification', '/n?id=00000000-0000-4000-8000-000000000000'],
];

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`in ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    for (const [name, path] of SCREENS) {
      test(`shows ${name} whole, with its policy and no errors`, async ({ page, problems }) => {
        await page.goto(`${APP_URL}${path}`);
        await expect(page.locator('h1').first()).toBeAttached();
        await expect
          .poll(() => callsTo(page, 'Shell.paint').then((c) => c.length))
          .toBeGreaterThan(0);
        await page.waitForLoadState('networkidle');

        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width).toBeLessThanOrEqual(390);
        expect(await violations(page)).toEqual([]);
        expect(problems).toEqual([]);
        await page.screenshot({ path: join(shots, scheme, `${name}.png`) });
      });
    }

    // The app is light whatever the phone says, until somebody chooses dark in it.
    test('paints the system bars with the edges of the screen', async ({ page }) => {
      const top = () =>
        expect.poll(() => callsTo(page, 'Shell.paint').then((c) => c.at(-1)?.options.top));
      await page.goto(APP_URL);
      await top().toBe('#ffffff');

      await page.getByRole('button', { name: 'Poner el modo oscuro' }).click();

      await top().toBe('#1c1819');
    });
  });
}

test.describe('opened by the link of a poster', () => {
  test.use({ android: { launch: `${site}/${code}` } });

  test('lands on the report, goes back home and leaves from there', async ({ page }) => {
    await page.goto(APP_URL);

    await expect(page.getByRole('heading', { name: /Toby/ }).first()).toBeVisible();
    await expect(page).toHaveURL(`${APP_URL}/es/report?code=${code}`);

    await emit(page, 'backButton', { canGoBack: true });
    await expect(page).toHaveURL(`${APP_URL}/`);
    await listening(page);

    await emit(page, 'backButton', { canGoBack: true });
    await expect.poll(() => callsTo(page, 'App.minimizeApp').then((c) => c.length)).toBe(1);
  });
});

test.describe('opened by the link of an email', () => {
  test.use({ android: { launch: `${site}/e#s.not-a-real-token` } });

  test('loads the screen that reads the token, and hides it', async ({ page }) => {
    await page.goto(APP_URL);

    await expect(page).toHaveURL(`${APP_URL}/e`);
    await expect(page.locator('h1').first()).toBeVisible();
  });
});

test.describe('opened by a notification', () => {
  test.use({ android: { launch: `${site}/n/00000000-0000-4000-8000-000000000000` } });

  test('asks the API what it was about, on its own page', async ({ page }) => {
    await page.goto(APP_URL);

    await expect(page).toHaveURL(`${APP_URL}/n?id=00000000-0000-4000-8000-000000000000`);
    // There is no such notification, which is what the page says.
    await expect(page.getByText('Esto ya no está disponible')).toBeVisible();
  });
});

// The oldest WebView the app takes does not stretch what is inside a button, as
// the Chrome of this check does.
test('gives the picture of a card its height in an older WebView', async ({ page }) => {
  await page.goto(`${APP_URL}/es/explore`);
  // The first child is the photo of a card, or the drawing that holds its place.
  const card = page.getByRole('button', { name: /Puente de San Telmo/ });
  const picture = card.locator(':scope > span').first();
  await expect(picture).toBeAttached();

  await page.addStyleTag({ content: ':where(button) { align-items: flex-start }' });

  await expect.poll(async () => (await picture.boundingBox())?.height).toBeGreaterThan(100);
});

// A WebView multiplies every font size by the text size of the phone, so the names
// of the bar are asked for that much smaller: they end up as wide as the screen says.
test('keeps the names of the bar in their places with large text', async ({ page }) => {
  await page.goto(APP_URL);
  const name = page.getByRole('navigation').last().getByRole('link', { name: 'Avisar' });
  const size = () => name.evaluate((link) => Number.parseFloat(getComputedStyle(link).fontSize));
  await expect.poll(() => callsTo(page, 'Shell.paint').then((c) => c.length)).toBeGreaterThan(0);

  await page.evaluate(() => document.documentElement.style.setProperty('--text-zoom', '2'));

  await expect.poll(size).toBeLessThanOrEqual((390 * 0.044) / 2 + 0.1);
});

test('refuses a script that was not packaged', async ({ page }) => {
  await page.goto(APP_URL);
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.injected = true';
    document.body.append(script);
  });

  expect(await page.evaluate(() => 'injected' in window)).toBe(false);
  expect(await violations(page)).toContain('script-src-elem inline');
});

test('closes a dialog with the back button and stays on the screen', async ({ page }) => {
  await page.goto(`${APP_URL}/es/explore`);
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await emit(page, 'backButton', { canGoBack: true });

  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page).toHaveURL(`${APP_URL}/es/explore`);
});

test.describe('where the phone is', () => {
  test.use({
    geolocation: { latitude: 37.3836, longitude: -6.0021 },
    permissions: ['local-network-access', 'geolocation'],
  });

  test('goes back one question of a flow, as its arrow does', async ({ page }) => {
    await page.goto(APP_URL);
    await page.getByRole('main').getByRole('link', { name: 'He visto un animal' }).click();
    // The front page has animals of its own: the question is on the next one.
    await expect(page).toHaveURL(/\/es\/sighting/);
    const title = page.locator('main h2').first();
    const arrow = page.locator('[data-back]');
    const next = page.getByRole('button', { name: 'Seguir', exact: true });
    const dog = page.getByRole('radio', { name: 'Perro' });
    await expect(title).toHaveText('¿Qué animal has visto?');
    await page.getByText('Perro', { exact: true }).click();
    await next.click();
    await expect(title).toHaveText('¿Dónde y cuándo?');

    await arrow.click();
    await expect(title).toHaveText('¿Qué animal has visto?');
    await expect(dog).toBeChecked();

    // The button of the phone does the same, one question at a time.
    await next.click();
    await expect(title).toHaveText('¿Dónde y cuándo?');
    await page.getByRole('button', { name: 'Estoy aquí' }).click();
    await expect(page.getByText('Donde estás ahora')).toBeVisible();
    await next.click();
    await expect(title).toHaveText('Una foto y cómo es');

    await emit(page, 'backButton', { canGoBack: true });
    await expect(title).toHaveText('¿Dónde y cuándo?');
    await emit(page, 'backButton', { canGoBack: true });
    await expect(title).toHaveText('¿Qué animal has visto?');
    await expect(dog).toBeChecked();
    await expect(page).toHaveURL(`${APP_URL}/es/sighting`);
  });
});

// Android may close the app behind the camera: what comes back has no history.
test('goes back one question of a form taken up again, instead of leaving it', async ({ page }) => {
  await page.goto(`${APP_URL}/es/sighting?kind=seen`);
  const title = page.locator('main h2').first();
  await page.getByText('Perro', { exact: true }).click();
  await page.getByRole('button', { name: 'Seguir', exact: true }).click();
  await expect(title).toHaveText('¿Dónde y cuándo?');
  await page.goto(`${APP_URL}/es/sighting`);
  await expect(title).toHaveText('¿Dónde y cuándo?');
  await listening(page);

  await emit(page, 'backButton', { canGoBack: false });

  await expect(title).toHaveText('¿Qué animal has visto?');
  await expect(page).toHaveURL(`${APP_URL}/es/sighting`);
});

test('goes back to whether the animal is with them, which is asked first', async ({ page }) => {
  await page.goto(`${APP_URL}/es/sighting`);
  const kind = page.getByRole('heading', { name: '¿Lo tienes contigo?' });
  await page.getByRole('button', { name: /he visto un animal suelto/ }).click();
  await expect(page.locator('main h2').first()).toHaveText('¿Qué animal has visto?');

  await emit(page, 'backButton', { canGoBack: true });

  await expect(kind).toBeVisible();
  await expect(page).toHaveURL(`${APP_URL}/es/sighting`);
});

test('lets go of the bar at the bottom when the keyboard takes half the screen', async ({
  page,
}) => {
  await page.goto(APP_URL);
  const bar = page
    .locator('nav')
    .filter({ has: page.locator('a[aria-current="page"]') })
    .last();
  await expect(bar).toBeInViewport();

  // What Android leaves of the page with the keyboard open, or with the phone on its side.
  await page.setViewportSize({ width: 390, height: 500 });

  await expect(bar).not.toBeInViewport();
});

test.describe('with the phone on its side', () => {
  test.use({ viewport: { width: 866, height: 364 } });

  test('lets go of the header, so that a form has the whole screen', async ({ page }) => {
    await page.goto(`${APP_URL}/es/sighting?kind=seen`);
    await expect(page.getByRole('radio', { name: 'Perro' })).toBeAttached();
    const title = page.locator('main h2').first();

    await title.evaluate((element) => element.scrollIntoView({ block: 'start' }));

    await expect(page.locator('header').first()).not.toBeInViewport();
  });

  test('keeps the buttons of the map apart', async ({ page }) => {
    await page.goto(`${APP_URL}/es/explore`);
    const spain = await page.getByRole('button', { name: 'Toda España' }).boundingBox();
    const filters = await page.getByRole('button', { name: /^Filtros/ }).boundingBox();

    const apart =
      spain!.x >= filters!.x + filters!.width ||
      spain!.y >= filters!.y + filters!.height ||
      spain!.y + spain!.height <= filters!.y;
    expect(apart).toBe(true);
  });
});

test('shares with the sheet of the phone and sends the poster as a picture', async ({ page }) => {
  await page.goto(`${APP_URL}/es/report/poster?code=${code}`);
  await page.getByRole('button', { name: 'Compartir el cartel' }).click();

  await expect.poll(() => callsTo(page, 'Share.share').then((c) => c.length)).toBe(1);
  const [capture] = await callsTo(page, 'Shell.capture');
  const options = capture!.options as Record<'width' | 'y' | 'height', number>;
  expect(options.width).toBeGreaterThan(300);
  expect(options.y + options.height).toBeLessThanOrEqual(845);

  await page.getByRole('button', { name: 'Imprimir' }).click();
  await expect.poll(() => callsTo(page, 'Shell.print').then((c) => c.length)).toBe(1);
});

test('signs in with a code and keeps the session in the phone, not the page', async ({ page }) => {
  // An account of the seed: new ones may be paused when the disk of the computer is full.
  const email = 'marta@example.test';
  rmSync(MAIL_DIR, { recursive: true, force: true });
  await page.goto(`${APP_URL}/es/account`);
  await page.locator('input[type="email"]').fill(email);
  await page.getByRole('button', { name: /código/i }).click();

  let digits = '';
  await expect
    .poll(() => {
      const mail = (existsSync(MAIL_DIR) ? readdirSync(MAIL_DIR) : [])
        .map((file) => readFileSync(join(MAIL_DIR, file), 'utf8'))
        .find((text) => text.includes(email));
      digits = /\b\d{6}\b/.exec(mail ?? '')?.[0] ?? '';
      return digits;
    })
    .toMatch(/^\d{6}$/);
  await page.locator('input[autocomplete="one-time-code"]').fill(digits);

  await expect.poll(() => callsTo(page, 'Vault.set').then((c) => c.length)).toBeGreaterThan(0);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(stored).not.toContain('session-token');
  expect(stored).not.toContain('device-key');

  // A full load reads the session back from the phone and uses it.
  const me = page.waitForRequest((request) => request.url().endsWith('/api/v1/me'));
  await page.reload();
  expect((await me).headers().authorization).toMatch(/^Bearer /);
});
