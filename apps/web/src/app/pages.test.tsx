import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import messages from '../../messages/es.json';
import DefaultLayout from './(default)/layout';
import DefaultPage, { generateMetadata as defaultMetadata } from './(default)/page';
import LocaleLayout, { generateStaticParams } from './[locale]/layout';
import LocalePage, { generateMetadata } from './[locale]/page';
import GlobalNotFound from './global-not-found';

// Outside the React Server Components runtime these only work as stand-ins.
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const { default: catalog } = await import('../../messages/es.json');
  return {
    setRequestLocale: vi.fn(),
    getTranslations: ({ namespace }: { namespace: 'meta' }) =>
      Promise.resolve(createTranslator({ locale: 'es', messages: catalog, namespace })),
  };
});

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

    expect(html).toContain('<html lang="es">');
    expect(html).toContain('<h1>Huellas</h1>');
    expect(html).toContain('Estamos construyendo Huellas.');
    expect(html).toContain('Versión servida en la web.');
  });

  it('should render the default language at the root', () => {
    const html = render(
      <DefaultLayout>
        <DefaultPage />
      </DefaultLayout>,
    );

    expect(html).toContain('<html lang="es">');
    expect(html).toContain('Estamos construyendo Huellas.');
  });

  it('should say when it is the packaged build', () => {
    vi.stubEnv('BUILD_TARGET', 'static');

    expect(render(<DefaultPage />)).toContain('Versión empaquetada para la app.');
    vi.unstubAllEnvs();
  });

  it('should build one page per supported language', () => {
    expect(generateStaticParams()).toEqual([{ locale: 'es' }]);
  });

  it('should answer an unsupported language with a 404', async () => {
    await expect(LocaleLayout({ params: params('fr'), children: null })).rejects.toThrow('404');
    await expect(LocalePage({ params: params('fr') })).rejects.toThrow('404');
  });

  it('should point every variant to the address with the language', async () => {
    const expected = { title: 'Huellas', alternates: { canonical: '/es' } };

    await expect(generateMetadata({ params: params('es') })).resolves.toMatchObject(expected);
    await expect(defaultMetadata()).resolves.toMatchObject(expected);
  });

  it('should explain in the default language that a page does not exist', () => {
    const html = render(<GlobalNotFound />);

    expect(html).toContain('<html lang="es">');
    expect(html).toContain('No hemos encontrado esta página.');
  });
});
