import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { openReport } from '../testing/fixtures';
import { messages } from '../testing/render';
import DefaultLayout from './(default)/layout';
import DefaultPage, { generateMetadata as defaultMetadata } from './(default)/page';
import ManagePage, { generateMetadata as manageMetadata } from './(default)/e/page';
import LocaleLayout, { generateStaticParams } from './[locale]/layout';
import LocalePage, { generateMetadata } from './[locale]/page';
import ExplorePage, { generateMetadata as exploreMetadata } from './[locale]/explore/page';
import LostPage, { generateMetadata as lostMetadata } from './[locale]/lost/page';
import SightingPage, { generateMetadata as sightingMetadata } from './[locale]/sighting/page';
import ReportPage, { generateMetadata as reportMetadata } from './[locale]/[code]/page.server';
import PosterPage, {
  generateMetadata as posterMetadata,
} from './[locale]/[code]/poster/page.server';
import ReportError from './[locale]/[code]/error';
import CodeLayout from './[locale]/[code]/layout';
import PageNotFound from './[locale]/not-found';
import ReportNotFound from './[locale]/[code]/not-found';
import { GET } from './[locale]/[code]/image/route.server';
import PackagedReportPage from './[locale]/report/page.static';
import PackagedPosterPage from './[locale]/report/poster/page.static';
import GlobalNotFound from './global-not-found';
import HelpPage, { generateMetadata as helpMetadata } from './[locale]/help/page';
import GuidePage, {
  generateMetadata as guideMetadata,
  generateStaticParams as guideParams,
} from './[locale]/help/[guide]/page';
import HowItWorksPage, { generateMetadata as howMetadata } from './[locale]/how-it-works/page';
import TransparencyPage, {
  generateMetadata as transparencyMetadata,
} from './[locale]/transparency/page';

// Outside the React Server Components runtime these only work as stand-ins.
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const { messages: catalog } = await import('../testing/render');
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
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT;${path}`);
  },
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
const loaded = vi.hoisted(() => ({ report: vi.fn(), elsewhere: vi.fn() }));
vi.mock('../features/report/load', async (original) => ({
  ...(await original<typeof import('../features/report/load')>()),
  loadReport: loaded.report,
  requireReport: loaded.report,
  elsewhere: loaded.elsewhere,
}));

const render = (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="es" messages={messages} timeZone="Europe/Madrid">
      {node}
    </NextIntlClientProvider>,
  );

const params = (locale: string) => Promise.resolve({ locale });
const coded = () => Promise.resolve({ locale: 'es', code: 'L-7K2QX' });

describe('pages', () => {
  it('should render the home page in its language', async () => {
    const html = render(
      await LocaleLayout({
        params: params('es'),
        children: await LocalePage({ params: params('es') }),
      }),
    );

    expect(html).toContain('<html lang="es"');
    expect(html).toContain('¿Has perdido o encontrado un perro o un gato?');
    expect(html).toContain('He perdido a mi animal');
    expect(html).toContain('OpenStreetMap');
  });

  it('should render the default language at the root', () => {
    const html = render(
      <DefaultLayout>
        <DefaultPage />
      </DefaultLayout>,
    );

    expect(html).toContain('<html lang="es"');
    expect(html).toContain('¿Has perdido o encontrado un perro o un gato?');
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
      title: 'Levy: perros y gatos perdidos y encontrados',
      alternates: { canonical: '/es' },
    };

    await expect(generateMetadata({ params: params('es') })).resolves.toMatchObject(expected);
    await expect(defaultMetadata()).resolves.toMatchObject(expected);
  });

  it('should list the map and leave the forms out of search engines', async () => {
    await expect(exploreMetadata({ params: params('es') })).resolves.toMatchObject({
      robots: undefined,
    });
    for (const metadata of [
      sightingMetadata({ params: params('es') }),
      lostMetadata({ params: params('es') }),
      manageMetadata(),
    ]) {
      await expect(metadata).resolves.toMatchObject({ robots: { index: false } });
    }
  });

  it.each([
    [HowItWorksPage, howMetadata, 'Cómo funciona', '/es/how-it-works'],
    [HelpPage, helpMetadata, '¿En qué te ayudamos?', '/es/help'],
    [TransparencyPage, transparencyMetadata, 'Transparencia', '/es/transparency'],
  ])('should explain itself, and be found: %#', async (Page, metadata, title, canonical) => {
    expect(render(await Page({ params: params('es') }))).toContain(`<h1>${title}</h1>`);
    await expect(metadata({ params: params('es') })).resolves.toMatchObject({
      alternates: { canonical },
      description: expect.stringMatching(/\.$/) as string,
    });
  });

  it('should have a page for each guide, and none for any other word', async () => {
    const guides = guideParams();
    expect(guides).toHaveLength(5);
    for (const { guide } of guides) {
      const { title, lead } = messages.help.guides[guide];
      const props = { params: Promise.resolve({ locale: 'es', guide }) };

      expect(render(await GuidePage(props))).toContain(`<h1>${title}</h1>`);
      await expect(guideMetadata(props)).resolves.toMatchObject({
        title: `${title} · Levy`,
        description: lead,
        alternates: { canonical: `/es/help/${guide}` },
      });
    }

    const other = { params: Promise.resolve({ locale: 'es', guide: 'lo-que-sea' }) };
    await expect(GuidePage(other)).rejects.toThrow('404');
  });

  it('should render the screens that fill themselves in the browser', async () => {
    expect(render(await LostPage({ params: params('es') }))).toBeDefined();
    expect(render(await ExplorePage({ params: params('es') }))).toBeDefined();
    expect(render(await SightingPage({ params: params('es') }))).toContain('activar JavaScript');
    expect(render(ManagePage())).toBeDefined();
    expect(render(await PackagedReportPage({ params: params('es') }))).toBeDefined();
    expect(render(await PackagedPosterPage({ params: params('es') }))).toBeDefined();
  });

  it('should render the page of a report and its poster on the server', async () => {
    loaded.report.mockResolvedValue(openReport);

    expect(render(await ReportPage({ params: coded() }))).toContain('¿Has visto a Toby?');
    const poster = render(
      await PosterPage({ params: coded(), searchParams: Promise.resolve({ bn: '1' }) }),
    );
    expect(poster).toContain('PERDIDO');
    await expect(reportMetadata({ params: coded() })).resolves.toMatchObject({
      title: '¿Has visto a Toby? Se perdió por Triana',
    });
    await expect(
      posterMetadata({ params: coded(), searchParams: Promise.resolve({}) }),
    ).resolves.toMatchObject({ title: 'Cartel de Toby', robots: { index: false } });
  });

  it('should take a code that is not of a report where it leads', async () => {
    loaded.report.mockResolvedValue(null);
    loaded.elsewhere.mockResolvedValue('/es/shelters?animal=L-7K2QX');

    await expect(ReportPage({ params: coded() })).rejects.toThrow(
      'NEXT_REDIRECT;/es/shelters?animal=L-7K2QX',
    );
  });

  it.each([
    [{ code: 'L-7K2QX', state: 'CLOSED_OTHER', name: 'Toby' }, 'Cartel de L-7K2QX'],
    [{ code: 'L-7K2QX', state: 'CLOSED_FOUND', name: null }, 'Cartel de L-7K2QX'],
  ])('should name the poster of a closed report by its code: %o', async (report, title) => {
    loaded.report.mockResolvedValue(report);

    await expect(
      posterMetadata({ params: coded(), searchParams: Promise.resolve({}) }),
    ).resolves.toMatchObject({ title });
  });

  it('should answer the pages of a report that fails or does not exist', async () => {
    expect(render(<ReportNotFound />)).toContain('Este anuncio no está disponible');
    expect(render(<ReportError reset={vi.fn()} />)).toContain('No podemos cargar el anuncio');
    loaded.report.mockResolvedValue(null);
    await expect(GET(new Request('http://x'), { params: coded() })).resolves.toMatchObject({
      status: 404,
    });
  });

  it('should say that a page does not exist to an address that is no code', async () => {
    const under = (code: string) =>
      CodeLayout({ params: Promise.resolve({ locale: 'es', code }), children: 'the report' });

    await expect(under('lo-que-sea')).rejects.toThrow('404');
    // A code with no report behind it is answered by the report, in its own words.
    await expect(under('L-7K2QX')).resolves.toBe('the report');
    expect(render(<PageNotFound />)).toContain('Esta página no está');
  });

  it('should explain in the default language that a page does not exist', () => {
    const html = render(<GlobalNotFound />);

    expect(html).toContain('<html lang="es"');
    expect(html).toContain('Esta página no está');
  });
});
