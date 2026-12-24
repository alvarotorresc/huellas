// The map screen on a slow connection: the animals first, the map behind them,
// and nothing asked for twice.
import { SEEDED, TRIANA } from './environment';
import { expect, test } from './fixtures';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

test('the list comes before the map, which loads one view', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/v1/public/explore' && request.method() === 'GET') asked.push('list');
    if (url.hostname !== 'tiles.openfreemap.org') return;
    const zoom = /\/empty\/(\d+)\//.exec(url.pathname)?.[1];
    if (zoom) asked.push(`tile ${zoom}`);
    else if (url.pathname === '/planet') asked.push('map');
  });

  await page.goto('/es/explore');
  const list = page.getByRole('region', { name: /en esta zona/ });
  await expect(list.getByRole('listitem').first()).toBeVisible();
  await expect
    .poll(() => asked.filter((what) => what.startsWith('tile')).length)
    .toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: 'Toda España' })).toBeVisible();

  expect(asked.slice(0, 2)).toEqual(['list', 'map']);
  // The country is framed from the start: no tiles of a view nobody gets to see.
  expect(new Set(asked.filter((what) => what.startsWith('tile'))).size).toBe(1);
  expect(asked.filter((what) => what === 'list')).toHaveLength(1);
});

test('going back from a page leaves the map screen as it was', async ({ page }) => {
  await page.goto('/es/explore?type=lost');
  await page.getByRole('link', { name: new RegExp(SEEDED.name) }).click();
  await expect(page).toHaveURL(new RegExp(SEEDED.code));

  await page.goBack();

  await expect(page).toHaveURL(/\/es\/explore\?type=lost$/);
  await page.getByRole('button', { name: /Filtros/ }).click();
  await expect(page.getByRole('button', { name: 'Perdidos' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
