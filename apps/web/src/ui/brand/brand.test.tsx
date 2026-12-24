import { appConfig } from '@huellas/shared';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ON_DARK_SMALL, ON_LIGHT_SMALL } from './drawings';
import { ON_DARK, ON_LIGHT } from './large';
import { Logo } from './Logo';
import { Wordmark } from './Wordmark';

const file = (name: string) =>
  readFileSync(join(import.meta.dirname, '../../../../../brand', name), 'utf8');

/** What is painted, in order: where, what shape and with which colour. */
function painted(svg: Element) {
  return [...svg.querySelectorAll('path')].map((path) => [
    Number(/[\d.]+/.exec(path.getAttribute('transform') ?? '')?.[0] ?? 0),
    path.getAttribute('d'),
    path.getAttribute('fill')!.toUpperCase(),
  ]);
}

const parsed = (name: string) =>
  new DOMParser().parseFromString(file(name), 'image/svg+xml').documentElement;

describe('the logo', () => {
  it.each([
    ['logo.svg', ON_LIGHT],
    ['logo-small.svg', ON_LIGHT_SMALL],
    ['logo-on-dark.svg', ON_DARK],
    ['logo-on-dark-small.svg', ON_DARK_SMALL],
  ])('should be the one of %s', (name, drawing) => {
    const { container } = render(<Logo drawing={drawing} />);
    const svg = container.querySelector('svg')!;
    const original = parsed(name);

    expect(svg.getAttribute('viewBox')).toBe(original.getAttribute('viewBox'));
    expect(painted(svg)).toEqual(painted(original));
  });

  it('should be of a single colour when it is asked for one', () => {
    const { container } = render(<Logo drawing={ON_LIGHT} ink="#000" height={50} />);
    const svg = container.querySelector('svg')!;

    expect(painted(svg)).toEqual(painted(parsed('logo-one-ink.svg')));
    expect(svg.getAttribute('width')).toBe('126.05');
  });

  it('should be only the one for the dark on a ground that is always dark', () => {
    render(<Wordmark ground="dark" />);
    const source = screen.getByRole('img', { name: appConfig.displayName }).getAttribute('src')!;
    const served = readFileSync(join(import.meta.dirname, '../../../public', source), 'utf8');

    expect(served).toBe(file('logo-on-dark.svg'));
  });
});
