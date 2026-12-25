import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTexts } from '../../testing/render';
import { AnimalExample } from '../animals/AnimalExample';
import { MineExample } from '../mine/MineExample';
import { SavedExample } from '../saved/SavedExample';
import { ZonesExample } from '../zones/ZonesExample';
import { EXAMPLE_PHOTOS } from './examples';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('the examples of what is inside', () => {
  it('should only name photos that are there', () => {
    for (const { src } of Object.values(EXAMPLE_PHOTOS)) {
      expect(existsSync(join(import.meta.dirname, '../../../public', src)), src).toBe(true);
    }
  });

  it('should answer a sighting, and take the answer back', async () => {
    renderWithTexts(<MineExample />);
    const [first] = screen.getAllByRole('listitem');
    const answer = within(first!).getByRole('button', { name: 'Es Toby' });

    await userEvent.click(answer);
    expect(answer.getAttribute('aria-pressed')).toBe('true');
    expect(within(first!).getByRole('status').textContent).toMatch(/cómo contactar/);

    await userEvent.click(answer);
    expect(within(first!).getByRole('status').textContent).toBe('');
  });

  it('should say what the button of a profile does, without leaving', async () => {
    renderWithTexts(<AnimalExample />);

    await press('Se ha perdido');

    expect(screen.getByRole('status').textContent).toMatch(/dónde y cuándo/);
  });

  it('should change the size of the zone', () => {
    renderWithTexts(<ZonesExample />);
    const map = () => screen.getByRole('group', { name: 'Ejemplo de zona en Madrid' });
    expect(map().dataset.area).toBe('1000');

    const slider = screen.getByRole<HTMLInputElement>('slider');
    fireEvent.change(slider, { target: { value: '2' } });

    expect(map().dataset.area).toBe('2000');
  });

  it('should have nothing to press in the picture of a list', () => {
    renderWithTexts(<SavedExample />);

    expect(screen.getByRole('img', { name: /Dos anuncios guardados/ })).toBeTruthy();
    expect(document.querySelector('[inert] button')).not.toBeNull();
  });
});
