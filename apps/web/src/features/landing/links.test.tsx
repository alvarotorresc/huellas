// Nothing that an email or a push can carry may lead to a screen that is not
// there. Every message of the catalogue is walked, and every kind of token.
import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { screen } from '@testing-library/react';
import {
  appConfig,
  NOTIFICATION_KEYS,
  NOTIFICATION_TEXTS,
  NOTIFICATIONS,
  notificationDestinationSchema,
} from '@huellas/shared';
import type { NotificationKey } from '@huellas/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { matchId, reportId, sightingId } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { LINK_PREFIXES, linkKindOf } from '../manage/link-kind';
import { ManageSighting } from '../manage/ManageSighting';
import { TABS } from '../panel/ShelterPanel';
import { routesFor } from '../shell/routes';
import { screenOf, SCREENS } from './NotificationLanding';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const APP = join(import.meta.dirname, '../../app');

/** The addresses the served web has a page for, as patterns. */
function pages(folder = APP): RegExp[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return pages(path);
    if (!/^page(\.server)?\.tsx$/.test(entry.name)) return [];
    const route = relative(APP, folder)
      .split('/')
      .filter((part) => !part.startsWith('('))
      // The short address of a report only takes codes, not any word.
      .map((part) => (part === '[code]' ? `${appConfig.codePrefix}-\\w+` : part))
      .map((part) => (part.startsWith('[') ? '[^/]+' : part))
      .join('/');
    return [new RegExp(`^/${route}$`)];
  });
}

const routes = routesFor('es', 'server');
const known = pages();

function expectPage(address: string) {
  const url = new URL(address, 'https://example.test');
  expect(
    known.some((page) => page.test(url.pathname)),
    address,
  ).toBe(true);
  const tab = url.searchParams.get('tab');
  if (tab) expect(TABS as readonly string[], address).toContain(tab);
}

/** What the API says along with each destination. */
function answerFor(key: NotificationKey) {
  const { destination } = NOTIFICATIONS[key];
  const base = { key, destination, state: 'CURRENT' as const };
  switch (destination) {
    case 'MATCHED_SIGHTING':
      return { ...base, reportId, matchId, sightingId };
    case 'OWN_REPORT':
    case 'PUBLIC_REPORT':
      return { ...base, reportId, reportCode: 'H-7K2QX' };
    case 'OWN_SIGHTING':
    case 'PUBLIC_SIGHTING':
      return { ...base, sightingId };
    case 'SHELTER_SIGHTING':
      return { ...base, entity: { type: 'SIGHTING' as const, id: sightingId } };
    default:
      return { ...base, entity: { type: 'SHELTER' as const, id: reportId } };
  }
}

describe('where the links of emails and pushes lead', () => {
  it('should find the pages of the application', () => {
    expect(known.length).toBeGreaterThan(10);
    expect(existsSync(join(APP, '(default)/n/[id]/page.server.tsx'))).toBe(true);
    expectPage('/n/abc');
    expectPage('/e');
  });

  it.each(NOTIFICATION_KEYS.filter((key) => NOTIFICATIONS[key].destination !== 'NONE'))(
    'should have a screen for %s',
    (key) => {
      const answer = answerFor(key);
      expect(notificationDestinationSchema.safeParse(answer).success).toBe(true);
      const to = screenOf(answer, routes);
      // Removed content is explained on the landing itself.
      if (answer.destination === 'REMOVED_CONTENT') return expect(to).toBeNull();
      expect(to, key).not.toBeNull();
      expectPage(to!);
    },
  );

  it('should lead to a page from every destination it lists', () => {
    for (const [destination, to] of Object.entries(SCREENS)) {
      const address = to(
        {
          key: 'SIGHTING_LINKED',
          destination,
          state: 'CURRENT',
          reportId,
          reportCode: 'H-7K2QX',
          sightingId,
          entity: { type: 'ANIMAL', id: reportId },
        },
        routes,
      );
      if (destination !== 'NONE') expectPage(address!);
    }
  });

  it('should send no link in a message without a screen', () => {
    for (const key of NOTIFICATION_KEYS) {
      if (NOTIFICATIONS[key].destination !== 'NONE') continue;
      // The code to sign in is the exception: the API adds a sign-in link to it.
      expect(JSON.stringify(NOTIFICATION_TEXTS.es[key]), key).not.toContain('{link}');
    }
  });
});

describe('the links that carry a token', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  const view = {
    code: 'H-7K2QX',
    name: 'Toby',
    species: 'DOG',
    status: 'OPEN',
    action: 'RENEW',
  };

  it.each([
    [
      'report',
      `${LINK_PREFIXES.report}${reportId}.signature`,
      { 'POST /api/v1/report-links/view': { data: view } },
      '¿Sigues buscando a Toby?',
    ],
    ['adoption', `${LINK_PREFIXES.adoption}ABCDEFGHJK`, {}, 'La ficha de tu animal adoptado'],
    [
      'contact',
      `${LINK_PREFIXES.contact}${matchId}.signature`,
      { 'POST /api/v1/contact-requests/view': { error: 'LINK_EXPIRED' } },
      'Este enlace ya no sirve',
    ],
    [
      'sighting',
      `${LINK_PREFIXES.sighting}${sightingId}.signature`,
      { 'POST /api/v1/auth/sighting-link/exchange': { error: 'LINK_EXPIRED' } },
      'Este enlace ya no sirve',
    ],
    [
      'signIn',
      `${reportId}.signature`,
      { 'POST /api/v1/auth/link/view': { data: { email: 'marta@example.test' } } },
      '¿Entrar en tu cuenta?',
    ],
  ])('should open the screen of a %s link', async (kind, token, answers, heading) => {
    expect(linkKindOf(token)).toBe(kind);
    fakeApi(answers);
    window.history.replaceState(null, '', `/e#${token}`);
    renderWithTexts(<ManageSighting />);

    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy();
  });

  it('should follow a second link opened on the same page', async () => {
    fakeApi({
      'POST /api/v1/report-links/view': { data: view },
      'POST /api/v1/contact-requests/view': { error: 'LINK_EXPIRED' },
    });
    window.history.replaceState(null, '', `/e#r.${reportId}.signature`);
    renderWithTexts(<ManageSighting />);
    await screen.findByRole('heading', { name: '¿Sigues buscando a Toby?' });

    window.location.hash = `c.${matchId}.signature`;

    expect(await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })).toBeTruthy();
  });
});
