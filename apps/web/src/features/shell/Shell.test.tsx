import { appConfig, WARNING_TEXTS } from '@levy/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/es.json';
import { renderWithTexts } from '../../testing/render';
import { FlowFrame, FlowHelp, StepHead } from './FlowFrame';
import { Footer } from './Footer';
import { GUIDES, TRANSPARENCY_PARTS } from './routes';
import { Shell } from './Shell';
import { ADOPTION_ANCHOR } from '../shelters/AdoptionsSection';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const app = join(import.meta.dirname, '../../app/[locale]');
const banner = () => within(screen.getByRole('banner'));
const opened = (name: string) =>
  banner().getByRole('button', { name }).getAttribute('aria-expanded');

/** Whether a build has a page at an address of ours. */
function exists(href: string): boolean {
  const [address = '', part] = href.split('#');
  const [path = ''] = address.split('?');
  const [guide] = /(?<=^\/es\/help\/).+/.exec(path) ?? [];
  if (guide) return (GUIDES as readonly string[]).includes(guide);
  const parts: readonly string[] = path === '/es/shelters' ? [ADOPTION_ANCHOR] : TRANSPARENCY_PARTS;
  if (part && !parts.includes(part)) return false;
  const folder = join(app, path.replace(/^\/es\/?/, ''));
  return existsSync(folder) && readdirSync(folder).some((file) => /^page\.tsx$/.test(file));
}

const ours = (root: HTMLElement) =>
  [...root.querySelectorAll('a')]
    .map((link) => link.getAttribute('href')!)
    .filter((href) => href.startsWith('/'));

afterEach(() => localStorage.clear());

describe('the frame of a page', () => {
  it('should lead only to pages that exist, from the header and from the foot', async () => {
    const { container } = renderWithTexts(<Shell>Hola</Shell>);
    const seen = new Set(ours(container));
    for (const name of ['Ayuda', 'Mi cuenta', 'Menú']) {
      await userEvent.click(banner().getByRole('button', { name }));
      ours(container).forEach((href) => seen.add(href));
    }

    expect(seen.size).toBeGreaterThan(20);
    expect([...seen].filter((href) => !exists(href))).toEqual([]);
  });

  it('should mark where one is, also on what is inside a menu', () => {
    const { unmount } = renderWithTexts(<Shell current="shelters">Hola</Shell>);
    expect(banner().getByRole('link', { name: 'Protectoras' }).getAttribute('aria-current')).toBe(
      'page',
    );
    unmount();

    renderWithTexts(<Shell current="zones">Hola</Shell>);
    const account = banner().getByRole('button', { name: 'Mi cuenta' });
    expect(account.closest('[data-current]')).not.toBeNull();
  });

  it('should open one menu at a time, and close it with Escape or outside', async () => {
    renderWithTexts(<Shell>Hola</Shell>);

    await userEvent.click(banner().getByRole('button', { name: 'Ayuda' }));
    expect(opened('Ayuda')).toBe('true');
    await userEvent.click(banner().getByRole('button', { name: 'Mi cuenta' }));
    expect(opened('Ayuda')).toBe('false');
    expect(opened('Mi cuenta')).toBe('true');

    await userEvent.keyboard('{Escape}');
    expect(opened('Mi cuenta')).toBe('false');
    expect(document.activeElement?.textContent).toBe('Mi cuenta');

    await userEvent.click(banner().getByRole('button', { name: 'Ayuda' }));
    await userEvent.click(screen.getByText('Hola'));
    expect(opened('Ayuda')).toBe('false');
  });

  it('should close the menu that the keyboard leaves behind', async () => {
    renderWithTexts(<Shell>Hola</Shell>);
    await userEvent.click(banner().getByRole('button', { name: 'Mi cuenta' }));

    for (let presses = 0; presses < 6; presses++) await userEvent.tab();

    expect(opened('Mi cuenta')).toBe('false');
  });

  it('should offer to sign in, and the account to whoever already has', async () => {
    const { unmount } = renderWithTexts(<Shell>Hola</Shell>);
    await userEvent.click(banner().getByRole('button', { name: 'Mi cuenta' }));
    expect(banner().getByRole('link', { name: /^Entrar o crear una cuenta/ })).toBeDefined();
    unmount();

    localStorage.setItem(`${appConfig.applicationId}:session`, '{"email":"marta@example.test"}');
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    renderWithTexts(<Shell>Hola</Shell>);
    await userEvent.click(banner().getByRole('button', { name: 'Mi cuenta' }));
    expect(
      banner()
        .getByRole('link', { name: /^Mi cuenta/ })
        .getAttribute('href'),
    ).toBe('/es/account');
  });

  it('should offer its panel to whoever runs a shelter, and to nobody else', async () => {
    const enter = (session: object) => {
      localStorage.setItem(`${appConfig.applicationId}:session`, JSON.stringify(session));
      vi.stubGlobal('fetch', () => new Promise(() => undefined));
      return renderWithTexts(<Shell>Hola</Shell>);
    };
    const { unmount } = enter({ email: 'marta@example.test', shelters: [] });
    await userEvent.click(banner().getByRole('button', { name: 'Mi cuenta' }));
    expect(banner().queryByRole('link', { name: /Mi protectora/ })).toBeNull();
    unmount();

    enter({ email: 'prote@example.test', shelters: ['Refugio El Azahar'] });
    await userEvent.click(banner().getByRole('button', { name: 'Mi cuenta' }));
    const panel = banner().getByRole('link', { name: /Mi protectora/ });
    expect(panel.textContent).toContain('Refugio El Azahar');
    expect(panel.getAttribute('href')).toBe('/es/panel');
    await userEvent.click(banner().getByRole('button', { name: 'Menú' }));
    const menu = within(screen.getByRole('dialog', { name: 'Menú' }));
    expect(menu.getByRole('link', { name: 'Mi protectora' })).toBeDefined();
  });

  it('should have everything in the menu of a phone, with the urgent first', async () => {
    renderWithTexts(<Shell current="help">Hola</Shell>);
    await userEvent.click(banner().getByRole('button', { name: 'Menú' }));

    const menu = within(screen.getByRole('dialog', { name: 'Menú' }));
    expect(menu.getAllByRole('link')[0]!.textContent).toBe('He perdido a mi animal');
    expect(menu.getByRole('link', { name: 'Ayuda y guías' }).getAttribute('aria-current')).toBe(
      'page',
    );

    await userEvent.click(menu.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('should have no control that could not work before the scripts run', () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="es" messages={messages}>
        <Shell>Hola</Shell>
      </NextIntlClientProvider>,
    );

    expect(html).not.toContain('<button');
    expect(html).toContain('href="#places"');
    expect(html).toContain('id="places"');
  });

  it('should leave the bar of a phone out of a form', () => {
    renderWithTexts(<Shell tabs={false}>Hola</Shell>);

    expect(screen.queryByRole('navigation', { name: 'Principal' })).toBeNull();
  });
});

describe('the foot', () => {
  it('should say the one sentence about money and who the data comes from', () => {
    renderWithTexts(<Footer packaged={false} />);

    expect(screen.getByText(WARNING_TEXTS.es.SCAM_WARNING)).toBeDefined();
    expect(
      within(screen.getByRole('list', { name: 'Datos de' })).getAllByRole('link'),
    ).toHaveLength(4);
  });

  it('should be only its last part inside the application', () => {
    const { container } = renderWithTexts(<Footer packaged />);

    expect(screen.getByRole('link', { name: 'Privacidad' })).toBeDefined();
    expect(screen.getByRole('list', { name: 'Datos de' })).toBeDefined();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.querySelector('[data-pack]')).toBeNull();
  });
});

describe('the frame of a form', () => {
  const names = ['Qué animal es', 'Su foto', 'Cómo es'];

  it('should keep the steps in sight and go back to one that is done', async () => {
    const onStep = vi.fn();
    const onBack = vi.fn();
    renderWithTexts(
      <FlowFrame
        title="He perdido a mi animal"
        lead="Tres pasos."
        steps={{ names, current: 2, onStep }}
        aside={<FlowHelp title="Qué foto elegir">Con luz.</FlowHelp>}
      >
        <StepHead title="Una foto" onBack={onBack}>
          Vale una vieja.
        </StepHead>
      </FlowFrame>,
    );

    const steps = within(screen.getByRole('list', { name: 'Pasos' }));
    expect(steps.getAllByRole('listitem')[1]!.getAttribute('aria-current')).toBe('step');
    expect(steps.getAllByRole('button')).toHaveLength(1);
    await userEvent.click(steps.getByRole('button', { name: /Qué animal es.*hecho/ }));
    expect(onStep).toHaveBeenCalledExactlyOnceWith(1);

    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(onBack).toHaveBeenCalledOnce();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('He perdido a mi animal');
    expect(screen.getByRole('complementary').textContent).toContain('Con luz.');
  });

  it('should say that only sending is left after the last one', () => {
    renderWithTexts(
      <FlowFrame title="He perdido a mi animal" steps={{ names, current: 4 }}>
        Tu correo
      </FlowFrame>,
    );

    expect(screen.getByText('Último paso')).toBeDefined();
    const steps = within(screen.getByRole('list', { name: 'Pasos' }));
    expect(steps.queryByRole('button')).toBeNull();
    expect(steps.getAllByText(', hecho')).toHaveLength(3);
  });
});
