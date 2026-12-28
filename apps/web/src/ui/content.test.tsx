import { appConfig, WARNING_TEXTS } from '@levy/shared';
import { Bell, Eye, House, MagnifyingGlass } from '@phosphor-icons/react/dist/ssr';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTexts } from '../testing/render';
import { BigAction } from './BigAction';
import { AnswerChip, Block, Question, TopBar } from './Block';
import { Wordmark } from './brand/Wordmark';
import { ContactCard } from './ContactCard';
import { DraftCard } from './DraftCard';
import { MatchExplanation } from './MatchExplanation';
import { NavBar } from './NavBar';
import { OptionCard } from './OptionCard';
import { ReportCard, ReportCardSkeleton } from './ReportCard';
import { SightingCard } from './SightingCard';
import { EmptyState, ErrorState, LoadingList, OfflineBanner } from './States';
import { StatusTag } from './StatusTag';

const photo = { src: '/toby.jpg' };
const report = {
  status: 'lost',
  sex: 'FEMALE',
  name: 'Nala',
  description: 'Perra mediana, canela',
  place: 'Triana, a menos de 1 km',
  time: 'Hoy',
  photo,
} as const;

describe('status tags', () => {
  it.each([
    ['lost', 'FEMALE', 'Perdida'],
    ['lost', 'MALE', 'Perdido'],
    ['seen', null, 'Visto'],
    ['inCustody', 'FEMALE', 'Encontrada'],
    ['home', null, 'En casa'],
  ] as const)('should say %s for %s with a word and an icon', (status, sex, word) => {
    const { container } = renderWithTexts(<StatusTag status={status} sex={sex} />);

    expect(container.textContent).toBe(word);
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

describe('report card', () => {
  it('should be a single control named by everything it says', async () => {
    const onSelect = vi.fn();
    renderWithTexts(<ReportCard {...report} onSelect={onSelect} />);

    await userEvent.click(screen.getByRole('button', { name: /Perdida.*Nala.*Triana.*Hoy/ }));

    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('should be a link when it leads to a page', () => {
    renderWithTexts(<ReportCard {...report} href="/es/anuncio" />);

    expect(screen.getByRole('link', { name: /Nala/ }).getAttribute('href')).toBe('/es/anuncio');
  });

  it('should keep its placeholder away from a screen reader', () => {
    const { container } = renderWithTexts(<ReportCardSkeleton />);

    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('sighting card', () => {
  it('should say the score in words', async () => {
    const onSelect = vi.fn();
    renderWithTexts(
      <SightingCard
        place="Triana"
        time="Jueves"
        status="accepted"
        score={100}
        photo={photo}
        onSelect={onSelect}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /Es el tuyo.*100 % de parecido/ }));

    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('should show no score when there was nothing to compare', () => {
    renderWithTexts(
      <SightingCard place="Triana" time="Hoy" status="pending" photo={photo} href="/es/aviso" />,
    );

    expect(screen.getByRole('link').textContent).not.toContain('%');
  });
});

describe('match explanation', () => {
  it.each([
    [85, false, 'Se parece mucho.'],
    [78, false, 'Se parece bastante.'],
    [25, false, 'Se parece poco.'],
    [100, true, 'El chip coincide entero.'],
  ])('should explain %i %% in words', (score, sameChip, words) => {
    renderWithTexts(
      <MatchExplanation
        score={score}
        sameChip={sameChip}
        agrees={['Color canela']}
        doubts={['No se ve el collar']}
      />,
    );

    expect(screen.getByText(words)).toBeDefined();
    const [agree, doubt] = screen.getAllByRole('listitem');
    expect(agree!.textContent).toBe('Coincide: Color canela');
    expect(doubt!.textContent).toBe('No cuadra o no se sabe: No se ve el collar');
    // Judged by eye, except for a chip.
    expect(screen.queryByText(/El porcentaje es orientativo/) === null).toBe(sameChip);
  });
});

describe('navigation', () => {
  it('should mark where you are and that something is waiting', () => {
    renderWithTexts(
      <NavBar
        items={[
          { key: 'home', label: 'Inicio', href: '/es', icon: House, current: true },
          { key: 'zones', label: 'Zonas', href: '/es/zonas', icon: Bell, badge: true },
        ]}
      />,
    );

    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Inicio' }).getAttribute('aria-current')).toBe('page');
    const zones = screen.getByRole('link', { name: /Zonas.*Hay avisos por mirar/ });
    expect(zones.getAttribute('aria-current')).toBeNull();
  });
});

describe('contact', () => {
  it('should offer the call and always warn about money', async () => {
    const user = userEvent.setup();
    renderWithTexts(
      <ContactCard
        name="Lucía"
        district="Triana"
        phone="600 000 000"
        email="lucia@ejemplo.es"
        photo={photo}
      />,
    );

    expect(screen.getByRole('link', { name: 'Llamar' }).getAttribute('href')).toBe('tel:600000000');
    expect(screen.getByText(WARNING_TEXTS.es.SCAM_WARNING)).toBeDefined();

    await user.click(screen.getByRole('button', { name: /Copiar el correo/ }));
    expect(await screen.findByText('Correo copiado')).toBeDefined();
    await expect(navigator.clipboard.readText()).resolves.toBe('lucia@ejemplo.es');
  });

  it('should work without an email', () => {
    renderWithTexts(<ContactCard name="Lucía" district="Triana" phone="600" photo={photo} />);

    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('states', () => {
  it('should say in words what is loading', () => {
    renderWithTexts(<LoadingList message="Buscando por Triana" count={2} />);

    expect(screen.getByRole('status').textContent).toBe('Buscando por Triana');
  });

  it('should explain a failure, keep what there was and offer to retry', async () => {
    const onRetry = vi.fn();
    renderWithTexts(
      <ErrorState
        title="El anuncio no ha salido"
        body="Está todo guardado."
        retryLabel="Volver a intentarlo"
        onRetry={onRetry}
      >
        <DraftCard photo={photo} title="Toby" note="Sin publicar" failed />
        <DraftCard photo={photo} title="Toby" note="Guardado" />
      </ErrorState>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Volver a intentarlo' }));

    expect(screen.getByRole('alert').textContent).toContain('Está todo guardado.');
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it.each([
    [true, 'Sin conexión. Tu borrador está guardado.'],
    [false, 'Sin conexión.'],
  ])('should say there is no connection (draft: %s)', (draft, words) => {
    renderWithTexts(<OfflineBanner draft={draft} />);

    expect(screen.getByRole('status').textContent).toBe(words);
  });

  it('should leave it to the Android app, which says it over every screen', () => {
    const { container } = renderWithTexts(<OfflineBanner packaged />);

    expect(container.textContent).toBe('');
  });

  it('should only let the cat sleep where nothing is the matter', () => {
    const quiet = renderWithTexts(<EmptyState companion title="Tranquilo" body="Nada cerca." />);
    expect(quiet.container.querySelector('[data-pack="loafcat"]')).not.toBeNull();
    quiet.unmount();

    const { container } = renderWithTexts(
      <EmptyState title="Sin avisos" body="Aún nadie." action={<button>Ampliar</button>} />,
    );
    expect(container.querySelector('[data-pack]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ampliar' })).toBeDefined();
  });
});

describe('layout pieces', () => {
  it('should step back, close and go back to an answer', async () => {
    const calls = { back: vi.fn(), close: vi.fn(), answer: vi.fn() };
    renderWithTexts(
      <Block>
        <TopBar onBack={calls.back} onClose={calls.close} />
        <AnswerChip media={<svg />} label="Foto lista" onClick={calls.answer} />
        <Question title="¿Cómo se le reconoce?">Cambia lo que haga falta.</Question>
      </Block>,
    );

    for (const name of ['Volver', 'Cerrar', 'Cambiar: Foto lista']) {
      await userEvent.click(screen.getByRole('button', { name }));
    }

    expect(Object.values(calls).map((spy) => spy.mock.calls.length)).toEqual([1, 1, 1]);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('¿Cómo se le reconoce?');
  });

  it('should render a bare top bar and question', () => {
    renderWithTexts(
      <>
        <TopBar />
        <Question title="¿Cuándo?" />
      </>,
    );

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('should lead through the two doors and take an answer', async () => {
    const onClick = vi.fn();
    renderWithTexts(
      <>
        <BigAction
          tone="lost"
          title="He perdido"
          detail="Avisamos"
          icon={MagnifyingGlass}
          href="/es/p"
        />
        <OptionCard icon={Eye} title="Lo he visto" onClick={onClick} />
        <OptionCard icon={Eye} title="Está conmigo" detail="Un teléfono" onClick={onClick} />
      </>,
    );

    expect(screen.getByRole('link', { name: /He perdido/ }).getAttribute('href')).toBe('/es/p');
    await userEvent.click(screen.getByRole('button', { name: 'Lo he visto' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('should draw the brand with the configured name', () => {
    const { container } = renderWithTexts(<Wordmark />);

    expect(screen.getByRole('img', { name: appConfig.displayName })).toBeDefined();
    // One drawing for each theme: the stylesheet shows a single one.
    expect(container.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
  });
});
