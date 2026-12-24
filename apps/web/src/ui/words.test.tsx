import { WARNING_TEXTS } from '@huellas/shared';
import { Clock, ShieldWarning } from '@phosphor-icons/react/dist/ssr';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { messages, renderWithTexts } from '../testing/render';
import { Breadcrumbs } from './Breadcrumbs';
import { ButtonLink } from './Button';
import { ExampleTag } from './ExampleTag';
import { Highlight, MoneyNotice } from './Notice';
import { Questions } from './Questions';
import { Section } from './Section';

describe('what is said about money', () => {
  it('should be the same sentence in a notice, with room for more', () => {
    renderWithTexts(<MoneyNotice>Y nada más.</MoneyNotice>);

    expect(screen.getByText(WARNING_TEXTS.es.SCAM_WARNING)).toBeDefined();
    expect(screen.getByText('Y nada más.')).toBeDefined();
  });

  it('should be written nowhere else in the texts of the web', () => {
    const said: string[] = [];
    const walk = (value: unknown, path: string) => {
      if (typeof value === 'string') {
        if (/dinero|\bpag(a|ar|ues|ue)\b|recompensa/i.test(value)) said.push(path);
      } else {
        Object.entries(value as object).forEach(([key, each]) => walk(each, `${path}.${key}`));
      }
    };
    walk(messages, '');

    // Two pages are about it: the guide of the scams, and where the money comes from.
    const about = /^\.(guides\.scams|transparency\.parts\.(cost|money))\./;
    // Besides, what a page says it is about, a reason to report somebody, the title
    // over the sentence itself, and the rule, in the guide of the shelters and the terms.
    expect(said.filter((path) => !about.test(path))).toEqual([
      '.meta.helpDescription',
      '.meta.transparencyDescription',
      '.help.money.title',
      '.finder.reasons.SCAM',
      '.guides.shelters.sections.4.blocks.0.text',
      '.legal.terms.sections.2.items.1',
    ]);
  });
});

describe('pieces of a page', () => {
  it('should open a question where it is, without scripts', () => {
    renderWithTexts(
      <Questions items={[{ question: '¿Cuánto tarda?', answer: 'Nada.', icon: Clock }]} />,
    );

    const question = screen.getByText('¿Cuánto tarda?').closest('details')!;
    expect(question.open).toBe(false);
    expect(within(question).getByText('Nada.')).toBeDefined();
  });

  it('should say the way back, or the whole path with the page at its end', () => {
    const { unmount } = renderWithTexts(
      <Breadcrumbs path={[{ label: 'Todas las guías', href: '/es/help' }]} />,
    );
    expect(screen.getByRole('link', { name: 'Todas las guías' })).toBeDefined();
    unmount();

    renderWithTexts(
      <Breadcrumbs path={[{ label: 'Ayuda', href: '/es/help' }]} current="La primera hora" />,
    );
    expect(screen.getByText('La primera hora').getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('navigation', { name: 'Dónde estás' })).toBeDefined();
  });

  it('should mark what is invented, in general or in its own words', () => {
    renderWithTexts(
      <>
        <ExampleTag />
        <ExampleTag>Datos de ejemplo</ExampleTag>
      </>,
    );

    expect(screen.getByText('Ejemplo')).toBeDefined();
    expect(screen.getByText('Datos de ejemplo')).toBeDefined();
  });

  it('should name a part of a page by its title, and lead on from it', () => {
    renderWithTexts(
      <Section surface="tint" labelledBy="title">
        <h2 id="title">Protectoras</h2>
        <Highlight icon={ShieldWarning} title="¿Te piden dinero?">
          <ButtonLink href="/es/shelters" variant="secondary" inline small>
            Verlas
          </ButtonLink>
        </Highlight>
      </Section>,
    );

    const part = screen.getByRole('region', { name: 'Protectoras' });
    expect(part.dataset.surface).toBe('tint');
    expect(within(part).getByRole('link', { name: 'Verlas' }).getAttribute('href')).toBe(
      '/es/shelters',
    );
  });
});
