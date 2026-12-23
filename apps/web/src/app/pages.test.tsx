import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import messages from '../../messages/es.json';
import DefaultLayout from './(default)/layout';
import DefaultPage, { generateMetadata as defaultMetadata } from './(default)/page';
import LocaleLayout, { generateStaticParams } from './[locale]/layout';
import LocalePage, { generateMetadata } from './[locale]/page';
import ExplorePage, { generateMetadata as exploreMetadata } from './[locale]/explore/page';
import LostPage, { generateMetadata as lostMetadata } from './[locale]/lost/page';
import GlobalNotFound from './global-not-found';

// Outside the React Server Components runtime these only work as stand-ins.
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const { default: catalog } = await import('../../messages/es.json');
  return {
    setRequestLocale: vi.fn(),
    getMessages: () => Promise.resolve(catalog),
    getTranslations: ({ namespace }: { namespace: 'meta' }) =>
      Promise.resolve(createTranslator({ locale: 'es', messages: catalog, namespace })),
  };
});
vi.mock('next/navigation', async () => ({
  ...(await import('../testing/navigation')),
  notFound: () => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  },
}));
const render = (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="es" messages={messages} timeZone="Europe/Madrid">
      {node}
    </NextIntlClientProvider>,
  );

const params = (locale: string) => Promise.resolve({ locale });

describe('pages', () => {
  it('should render the home page in its language', async () => {
    const html = render(
      await LocaleLayout({
        params: params('es'),
        children: await LocalePage({ params: params('es') }),
      }),
    );

    expect(html).toContain('<html lang="es"');
    expect(html).toContain('He visto o encontrado un animal');
    expect(html).toContain('He perdido a mi mascota');
    expect(html).toContain('OpenStreetMap');
  });

  it('should render the default language at the root', () => {
    const html = render(
      <DefaultLayout>
        <DefaultPage />
      </DefaultLayout>,
    );

    expect(html).toContain('<html lang="es"');
    expect(html).toContain('He visto o encontrado un animal');
  });

  it('should build one page per supported language', () => {
    expect(generateStaticParams()).toEqual([{ locale: 'es' }]);
  });

  it('should answer an unsupported language with a 404', async () => {
    await expect(LocaleLayout({ params: params('fr'), children: null })).rejects.toThrow('404');
    await expect(LocalePage({ params: params('fr') })).rejects.toThrow('404');
  });

  it('should point every variant of the home to the address with the language', async () => {
    const expected = {
      title: 'Huellas: mascotas perdidas y vistas cerca de ti',
      alternates: { canonical: '/es' },
    };

    await expect(generateMetadata({ params: params('es') })).resolves.toMatchObject(expected);
    await expect(defaultMetadata()).resolves.toMatchObject(expected);
  });

  it('should list the map and leave the placeholder out of search engines', async () => {
    await expect(exploreMetadata({ params: params('es') })).resolves.toMatchObject({
      robots: undefined,
    });
    await expect(lostMetadata({ params: params('es') })).resolves.toMatchObject({
      robots: { index: false },
    });
    expect(render(await ExplorePage({ params: params('es') }))).toBeDefined();
  });

  it('should say honestly that a loss cannot be published yet', async () => {
    const html = render(await LostPage({ params: params('es') }));

    expect(html).toContain('Todavía no se puede publicar');
    expect(html).toContain('/es/explore?type=seen');
  });

  it('should explain in the default language that a page does not exist', () => {
    const html = render(<GlobalNotFound />);

    expect(html).toContain('<html lang="es"');
    expect(html).toContain('No hemos encontrado esta página.');
  });
});
