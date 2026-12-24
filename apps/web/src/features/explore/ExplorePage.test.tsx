import { screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import * as ReactDom from 'react-dom';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/es.json';
import { API_URL } from '../../api/config';
import { renderWithTexts } from '../../testing/render';
import { ExplorePage } from './ExplorePage';

vi.mock('react-dom', async (original) => ({
  ...(await original<typeof ReactDom>()),
  preconnect: vi.fn(),
}));
vi.mock('next/navigation', () => import('../../testing/navigation'));
vi.mock('../shell/Shell', () => ({
  Shell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock('./ExploreScreen', () => ({ ExploreScreen: () => <p>the screen</p> }));

describe('ExplorePage', () => {
  it('should be drawn by the server with the list on its way', () => {
    const html = renderToString(
      <NextIntlClientProvider locale="es" messages={messages} timeZone="Europe/Madrid">
        <ExplorePage />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('Mapa de animales');
    expect(html).toContain('Mirando esta zona…');
    expect(html).not.toContain('the screen');
  });

  it('should show the screen once script runs, with the way to the API open', () => {
    renderWithTexts(<ExplorePage />);

    expect(screen.getByText('the screen')).toBeTruthy();
    expect(ReactDom.preconnect).toHaveBeenCalledWith(API_URL, { crossOrigin: 'use-credentials' });
  });
});
