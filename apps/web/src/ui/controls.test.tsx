import { COLORS } from '@huellas/shared';
import type { Color } from '@huellas/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fakeFeedback, renderWithTexts } from '../testing/render';
import { Button, IconButton } from './Button';
import { ColorPicker } from './ColorPicker';
import { MarksPicker } from './MarksPicker';
import type { Marks } from './MarksPicker';
import { RadiusSlider } from './RadiusSlider';
import { Segmented } from './Segmented';
import { Switch } from './Switch';
import { TextField } from './TextField';
import { ToggleChip } from './ToggleChip';

describe('Button', () => {
  it('should be a plain button that does not submit', async () => {
    const onClick = vi.fn();
    renderWithTexts(<Button onClick={onClick}>Seguir</Button>);

    await userEvent.click(screen.getByRole('button', { name: 'Seguir' }));

    expect(screen.getByRole('button')).toHaveProperty('type', 'button');
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('should keep the focus and ignore presses while it loads', async () => {
    const onClick = vi.fn();
    renderWithTexts(
      <Button loading loadingLabel="Publicando" onClick={onClick}>
        Publicar
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Publicando' });

    button.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(button);

    expect(onClick).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-busy')).toBe('true');
  });

  it('should name an icon button for a screen reader', () => {
    renderWithTexts(
      <IconButton label="Guardar">
        <svg />
      </IconButton>,
    );

    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDefined();
  });
});

describe('TextField', () => {
  it('should tie the label and the hint to the input', () => {
    renderWithTexts(<TextField label="Teléfono" hint="Solo lo ve su familia." privateHint />);
    const input = screen.getByRole('textbox', { name: 'Teléfono' });

    const described = document.getElementById(input.getAttribute('aria-describedby')!);
    expect(described?.textContent).toBe('Solo lo ve su familia.');
    expect(input.getAttribute('aria-invalid')).toBeNull();
  });

  it('should announce an error instead of the hint', () => {
    renderWithTexts(<TextField label="Teléfono" hint="Ayuda" error="Faltan números." />);

    expect(screen.getByRole('textbox').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('Faltan números.');
    expect(screen.queryByText('Ayuda')).toBeNull();
  });

  it('should say what it is checking, also on several lines', () => {
    renderWithTexts(<TextField multiline label="Chip" pending="Comprobando el chip" />);
    const input = screen.getByRole('textbox', { name: 'Chip' });

    expect(input.tagName).toBe('TEXTAREA');
    expect(input.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByText('Comprobando el chip')).toBeDefined();
  });
});

function Colors({ initial = [] as Color[] }) {
  const [value, setValue] = useState(initial);
  return <ColorPicker value={value} onChange={setValue} />;
}

const pressed = (name: string) =>
  screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true';

describe('ColorPicker', () => {
  it('should offer the colours of the catalogue', () => {
    renderWithTexts(<Colors />);

    // One per colour, and "I could not say".
    expect(screen.getAllByRole('button')).toHaveLength(COLORS.length + 1);
  });

  it('should stop at the number of colours the catalogue allows', async () => {
    renderWithTexts(<Colors initial={['TAN', 'WHITE']} />);

    await userEvent.click(screen.getByRole('button', { name: 'Negro' }));

    expect(screen.getByRole('button', { name: 'Gris' })).toHaveProperty('disabled', true);
    await userEvent.click(screen.getByRole('button', { name: 'Negro' }));
    expect(screen.getByRole('button', { name: 'Gris' })).toHaveProperty('disabled', false);
  });

  it('should do without "I could not say" where it is not an answer', () => {
    renderWithTexts(<ColorPicker plain value={[]} onChange={() => undefined} />);

    expect(screen.queryByRole('button', { name: 'No sabría decir el color' })).toBeNull();
  });

  it('should clear them when the colour is unknown', async () => {
    renderWithTexts(<Colors initial={['TAN']} />);

    await userEvent.click(screen.getByRole('button', { name: 'No sabría decir el color' }));

    expect(pressed('Canela')).toBe(false);
    expect(pressed('No sabría decir el color')).toBe(true);
  });
});

function MarkList() {
  const [value, setValue] = useState<Marks>({ marks: [], noMarksSeen: false });
  return <MarksPicker value={value} onChange={setValue} />;
}

describe('MarksPicker', () => {
  it('should not let marks and "none seen" be chosen together', async () => {
    renderWithTexts(<MarkList />);

    await userEvent.click(screen.getByRole('button', { name: 'Cojea' }));
    await userEvent.click(screen.getByRole('button', { name: 'Oreja partida' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cojea' }));
    expect([pressed('Cojea'), pressed('Oreja partida')]).toEqual([false, true]);

    await userEvent.click(screen.getByRole('button', { name: 'Ninguna que viera' }));
    expect([pressed('Oreja partida'), pressed('Ninguna que viera')]).toEqual([false, true]);
  });
});

describe('Segmented', () => {
  it('should be a group of radios moved through with the arrows', async () => {
    const onChange = vi.fn();
    renderWithTexts(
      <Segmented
        label="Tamaño"
        options={[
          { value: 'small', label: 'Pequeño' },
          { value: 'large', label: 'Grande' },
        ]}
        value="small"
        onChange={onChange}
      />,
    );

    screen.getByRole('radio', { name: 'Pequeño' }).focus();
    await userEvent.keyboard('{ArrowRight}');

    expect(screen.getByRole('group', { name: 'Tamaño' })).toBeDefined();
    expect(onChange).toHaveBeenCalledWith('large');
  });
});

describe('ToggleChip and Switch', () => {
  it('should report the new position', async () => {
    const chip = vi.fn();
    const change = vi.fn();
    renderWithTexts(
      <>
        <ToggleChip pressed={false} onChange={chip} status="seen">
          Vistos
        </ToggleChip>
        <Switch checked label="Silencio de noche" detail="De 23:00 a 8:00" onChange={change} />
      </>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Vistos' }));
    await userEvent.click(screen.getByRole('switch', { name: /Silencio de noche/ }));

    expect(chip).toHaveBeenCalledWith(true);
    expect(change).toHaveBeenCalledWith(false);
  });
});

describe('RadiusSlider', () => {
  it('should jump between the steps of an alert zone with a tick each', async () => {
    const feedback = fakeFeedback();
    const onChange = vi.fn();
    renderWithTexts(<RadiusSlider value={500} onChange={onChange} />, feedback);
    const slider = screen.getByRole('slider', { name: 'Avísame hasta' });

    expect(slider.getAttribute('aria-valuetext')).toBe('500 m');
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(slider, { target: { value: '2' } });
    fireEvent.change(slider, { target: { value: '0' } });

    expect(onChange).toHaveBeenCalledExactlyOnceWith(2000);
    expect(feedback.vibrate).toHaveBeenCalledExactlyOnceWith('tick');
  });

  it('should write kilometres in words people use', () => {
    renderWithTexts(<RadiusSlider value={10000} onChange={vi.fn()} />);

    expect(screen.getByText('10 km')).toBeDefined();
  });
});
