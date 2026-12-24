import { renderHook, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/es.json';
import { lostCard, seenCard } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { CardList } from './CardList';
import { useAnimalText, useWhen } from './describe';
import { momentText, recencyText, timeZoneAt } from './time';

const wrapper = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="es" messages={messages} timeZone="Europe/Madrid">
    {children}
  </NextIntlClientProvider>
);

afterEach(() => vi.useRealTimers());

describe('times', () => {
  it('should read the Canary Islands an hour behind', () => {
    const canary = { lat: 28.1, lng: -15.4 };

    expect(timeZoneAt(canary)).toBe('Atlantic/Canary');
    expect(timeZoneAt(null)).toBe('Europe/Madrid');
    expect(momentText('2026-12-21T17:30:00Z').time).toBe('18:30');
    expect(momentText('2026-12-21T17:30:00Z', canary).time).toBe('17:30');
  });

  it('should say "a la" only for one o’clock', () => {
    expect(momentText('2026-12-21T00:15:00Z').oneOClock).toBe('one');
    expect(momentText('2026-12-21T17:30:00Z')).toMatchObject({
      day: 'lunes, 21 de diciembre',
      oneOClock: 'other',
    });
  });

  it.each([
    ['2026-12-23T08:00:00Z', 'today'],
    ['2026-12-22T21:00:00Z', 'yesterday'],
    ['2026-12-19T12:00:00Z', 'week'],
    ['2026-12-01T12:00:00Z', 'older'],
  ])('should call %s %s', (iso, recency) => {
    expect(recencyText(iso, null, new Date('2026-12-23T12:00:00Z')).recency).toBe(recency);
  });

  it('should word each distance in time', () => {
    vi.useFakeTimers({ now: new Date('2026-12-23T12:00:00Z') });
    const { result } = renderHook(() => useWhen(), { wrapper });

    expect(result.current.short('2026-12-23T08:00:00Z')).toBe('Hoy, 9:00');
    expect(result.current.short('2026-12-22T21:00:00Z')).toBe('Ayer, 22:00');
    expect(result.current.short('2026-12-19T12:00:00Z')).toBe('El sábado, 13:00');
    expect(result.current.short('2026-12-01T12:00:00Z')).toBe('1 de diciembre');
  });
});

describe('an animal in words', () => {
  const describer = () => renderHook(() => useAnimalText(), { wrapper }).result.current;

  it('should agree with the sex', () => {
    const text = describer();

    expect(
      text.summary({
        species: 'DOG',
        sex: 'FEMALE',
        breedKey: 'mixed',
        size: 'SMALL',
        colors: ['BLACK', 'WHITE'],
      }),
    ).toBe('Perra mestiza pequeña, negra y blanca');
    expect(text.summary({ species: 'CAT', breedKey: null })).toBe('Gato');
    expect(text.summary({ species: 'DOG', breedKey: 'beagle', colors: ['MIXED'] })).toBe(
      'Perro beagle, de varios colores',
    );
  });

  it('should say coat, collar and marks', () => {
    const text = describer();

    expect(
      text.details({
        species: 'DOG',
        coatLength: 'LONG',
        collar: 'YES',
        collarColor: 'BLACK',
        marks: ['LIMPS', 'OTHER', 'TORN_EAR'],
      }),
    ).toEqual(['Pelo largo.', 'Con collar negro.', 'Señas: cojea y oreja partida.']);
    expect(text.details({ species: 'CAT', collar: 'NO' })).toEqual(['Sin collar.']);
    expect(text.details({ species: 'CAT', collar: 'YES', collarColor: 'OTHER' })).toEqual([
      'Con collar.',
    ]);
  });

  it('should call a nameless one by what happened to it', () => {
    const text = describer();

    expect(text.titleOf({ species: 'DOG', name: 'Toby' })).toBe('Toby');
    expect(text.titleOf({ species: 'DOG', sex: 'FEMALE' })).toBe('Perra perdida');
    expect(text.titleOf({ species: 'CAT' }, 'SEEN')).toBe('Gato visto');
    expect(text.titleOf({ species: 'CAT', sex: 'FEMALE' }, 'IN_CUSTODY')).toBe('Gata encontrada');
  });
});

describe('CardList', () => {
  it('should say where, how far and link each to its place', () => {
    renderWithTexts(<CardList cards={[lostCard, seenCard]} />);

    expect(screen.getByText('Triana, a menos de 1 km')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Gato visto/ }).textContent).toContain('entre 1 y 3');
  });

  it('should leave the distance out when nothing was searched', () => {
    const onSelect = vi.fn();
    renderWithTexts(
      <CardList cards={[lostCard, seenCard]} distances={false} onSelectSighting={onSelect} />,
    );

    expect(screen.queryByText(/a menos de/)).toBeNull();
    screen.getByRole('button', { name: /Gato visto/ }).click();
    expect(onSelect).toHaveBeenCalledWith(seenCard.type === 'SEEN' ? seenCard.sightingId : '');
  });
});
