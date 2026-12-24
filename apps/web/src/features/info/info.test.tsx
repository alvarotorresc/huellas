import { WARNING_TEXTS } from '@huellas/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { messages, renderWithTexts } from '../../testing/render';
import { LegalPage } from '../legal/LegalPage';
import { GUIDES } from '../shell/routes';
import { CreditsPage } from './CreditsPage';
import { CREDITS, EXAMPLES } from './examples';
import { GuidePage } from './GuidePage';
import { HelpPage } from './HelpPage';
import { HowItWorksPage } from './HowItWorksPage';
import { TransparencyPage } from './TransparencyPage';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const READING: [string, ReactElement][] = [
  ['help', <HelpPage key="help" />],
  ['how it works', <HowItWorksPage key="how" />],
  ['transparency', <TransparencyPage key="transparency" />],
  ['credits', <CreditsPage key="credits" />],
  ['about', <LegalPage key="about" document="about" />],
  ['privacy', <LegalPage key="privacy" document="privacy" />],
  ['terms', <LegalPage key="terms" document="terms" />],
  ...GUIDES.map((guide): [string, ReactElement] => [
    guide,
    <GuidePage key={guide} guide={guide} />,
  ]),
];

const main = () => screen.getByRole('main');
const data = () =>
  JSON.parse(document.querySelector('script[type="application/ld+json"]')!.textContent) as Record<
    string,
    unknown
  >;

describe.each(READING)('the page to read: %s', (_, page) => {
  it('should have one title, whole sentences and links inside that lead somewhere', () => {
    renderWithTexts(page);

    expect(within(main()).getAllByRole('heading', { level: 1 })).toHaveLength(1);
    // A tag or a value that nobody filled would be read as it is written.
    expect(main().textContent).not.toMatch(/[<{][a-z]+[>}]/i);
    for (const link of main().querySelectorAll('a[href^="#"]')) {
      expect(document.getElementById(link.getAttribute('href')!.slice(1))).not.toBeNull();
    }
  });
});

describe('the guides', () => {
  it('should be whole, and tell a search engine what they are', () => {
    renderWithTexts(<GuidePage guide="first-hour" />);

    const { sections } = messages.guides['first-hour'];
    const contents = within(screen.getByRole('navigation', { name: 'En esta guía' }));
    expect(contents.getAllByRole('link').map((link) => link.textContent)).toEqual(
      sections.map(({ title }) => title),
    );
    expect(screen.getByText(/Tienes 48 horas/)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Ley 7/2023, artículo 24' })).toBeDefined();
    expect(JSON.stringify(data())).toContain('"Article"');
    expect(JSON.stringify(data())).toContain('/es/help/first-hour');
  });

  it('should say the one sentence about money in the guide of the scams', () => {
    renderWithTexts(<GuidePage guide="scams" />);

    expect(within(main()).getByText(WARNING_TEXTS.es.SCAM_WARNING)).toBeDefined();
  });

  it('should lead to the others and to all of them', () => {
    renderWithTexts(<GuidePage guide="found" />);

    const aside = within(screen.getByRole('complementary'));
    expect(aside.getAllByRole('link')).toHaveLength(GUIDES.length - 1);
    expect(within(main()).getByRole('link', { name: 'Todas las guías' }).getAttribute('href')).toBe(
      '/es/help',
    );
  });
});

describe('the help', () => {
  const field = () => screen.getByRole('searchbox', { name: /Escribe lo que te pasa/ });

  it('should find a guide from a sentence, and leave the rest aside meanwhile', async () => {
    renderWithTexts(<HelpPage />);
    await userEvent.type(field(), 'me piden dinero por mi perro');

    const results = within(await screen.findByRole('region', { name: /resultados? para/ }));
    expect(results.getAllByRole('link')[0]!.getAttribute('href')).toBe('/es/help/scams');
    expect(screen.queryByRole('heading', { name: 'Guías' })).toBeNull();

    await userEvent.clear(field());
    expect(await screen.findByRole('heading', { name: 'Guías' })).toBeDefined();
  });

  it('should say that there is nothing, and give the way back', async () => {
    renderWithTexts(<HelpPage />);
    await userEvent.type(field(), 'croquetas{Enter}');

    expect(await screen.findByText('No hay nada con «croquetas»')).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Ver todas las guías' }));

    expect(screen.getByRole('heading', { name: 'Guías' })).toBeDefined();
    expect(document.activeElement).toBe(field());
  });

  it('should give the questions to search engines as they are read', () => {
    renderWithTexts(<HelpPage />);

    const { mainEntity } = data() as { mainEntity: { name: string }[] };
    expect(mainEntity.map(({ name }) => name).toSorted()).toEqual(
      Object.values(messages.questions)
        .map(({ question }) => question)
        .toSorted(),
    );
    expect(JSON.stringify(mainEntity)).not.toMatch(/<[a-z]+>/i);
  });
});

describe('the transparency page', () => {
  it('should show no figure of what does not exist yet', () => {
    renderWithTexts(<TransparencyPage />);

    const cost = document.getElementById('cost')!;
    const usage = document.getElementById('usage')!;
    expect(cost.textContent).toMatch(/no está publicada/);
    expect(usage.textContent).toMatch(/no hay cifras/);
    expect(cost.textContent + usage.textContent).not.toMatch(/\d/);
  });

  it('should keep to the periods that the privacy page gives', () => {
    const { rows, erasing } = messages.transparency.parts.data;
    const privacy = JSON.stringify(messages.legal.privacy);
    const periods = [...rows.flat(), erasing].join(' ').match(/\d+ (meses|días)/g)!;

    expect(periods.length).toBeGreaterThan(5);
    for (const period of periods) expect(privacy).toContain(period);
  });
});

describe('the photos of the examples', () => {
  const folder = join(import.meta.dirname, '../../../public');

  it('should be there, with their origin next to them and on the page of credits', () => {
    const origins = readFileSync(join(folder, 'examples/README.md'), 'utf8');
    for (const { src } of Object.values(EXAMPLES)) {
      expect(existsSync(join(folder, src))).toBe(true);
      expect(origins).toContain(src.split('/').at(-1));
    }

    renderWithTexts(<CreditsPage />);
    for (const { author, href } of CREDITS) {
      expect(origins).toContain(href);
      expect(
        within(main())
          .getAllByRole('link', { name: author })
          .map((link) => link.getAttribute('href')),
      ).toContain(href);
    }
  });

  it('should say that they are an example wherever they tell a case', () => {
    renderWithTexts(<HowItWorksPage />);

    expect(screen.getAllByText('Ejemplo').length).toBeGreaterThanOrEqual(2);
    expect(within(main()).getByText(/^Una historia inventada/)).toBeDefined();
  });
});
