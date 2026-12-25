// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { openReport } from '../../testing/fixtures';
import { messages } from '../../testing/render';
import { codeOfPath, elsewhere, loadReport, requireReport } from './load';
import { reportMetadata } from './metadata';

const forwarded = vi.hoisted((): { value: string | null } => ({ value: '203.0.113.7' }));
vi.mock('next/headers', () => ({
  headers: () =>
    Promise.resolve(new Headers(forwarded.value ? { 'x-forwarded-for': forwarded.value } : {})),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getMessages: () => Promise.resolve(messages),
    getTranslations: ({ namespace }: { namespace: 'preview' }) =>
      Promise.resolve(createTranslator({ locale: 'es', messages, namespace })),
  };
});

const REPORT = 'GET /api/v1/public/lost-reports/L-7K2QX';

beforeEach(() => {
  forwarded.value = '203.0.113.7';
});

describe('reading a report on the server', () => {
  it('should only take codes written as on the posters', () => {
    expect(codeOfPath('l-7k2qx')).toBe('L-7K2QX');
    expect(codeOfPath('7K2QX')).toBeNull();
    expect(codeOfPath('L-000')).toBeNull();
    expect(codeOfPath('explore')).toBeNull();
  });

  it('should ask on behalf of the reader', async () => {
    const api = fakeApi({ [REPORT]: { data: openReport } });

    await expect(loadReport('L-7K2QX')).resolves.toMatchObject({ name: 'Toby' });
    expect(api.of(REPORT)[0]!.headers.get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('should name the reader when it shares a key with the API', async () => {
    vi.stubEnv('WEB_SERVER_KEY', 'k'.repeat(32));
    forwarded.value = '10.0.0.1, 203.0.113.7';
    const api = fakeApi({ [REPORT]: { data: openReport } });

    await loadReport('L-7K2QX');

    const sent = api.of(REPORT)[0]!.headers;
    expect(sent.get('x-web-server-key')).toBe('k'.repeat(32));
    expect(sent.get('x-web-client-address')).toBe('203.0.113.7');
    vi.unstubAllEnvs();
  });

  it('should take the private road to the API when it is told one', async () => {
    vi.stubEnv('API_INTERNAL_URL', 'http://api:3101');
    const api = fakeApi({ [REPORT]: { data: openReport } });

    await loadReport('L-7K2QX');

    expect(api.of(REPORT)).toHaveLength(1);
    expect((vi.mocked(fetch).mock.calls[0]![0] as URL).origin).toBe('http://api:3101');
    vi.unstubAllEnvs();
  });

  it('should ask without an address when there is none', async () => {
    forwarded.value = null;
    const api = fakeApi({ [REPORT]: { data: openReport } });

    await loadReport('L-7K2QX');

    expect(api.of(REPORT)[0]!.headers.get('x-forwarded-for')).toBeNull();
  });

  it('should answer nothing for what is not there, and fail for what is broken', async () => {
    fakeApi({ [REPORT]: { error: 'NOT_AVAILABLE', status: 404 } });
    await expect(loadReport('L-7K2QX')).resolves.toBeNull();
    await expect(loadReport('nothing')).resolves.toBeNull();
    await expect(requireReport('nothing')).rejects.toThrow('404');

    fakeApi({ [REPORT]: { error: 'BAD_REQUEST' } });
    await expect(loadReport('L-7K2QX')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('a code that is not of a report', () => {
  const CODE = 'GET /api/v1/public/codes/L-7K2QX';

  it('should tell the animal in adoption it is of, on behalf of the reader', async () => {
    const animal = {
      code: 'L-7K2QX',
      status: 'ADOPTION_AVAILABLE',
      name: 'Luna',
      species: 'DOG',
      colors: [],
      breedKey: null,
      size: null,
      sex: null,
      coatLength: null,
      collar: null,
      collarColor: null,
      marks: [],
      marksNote: null,
      approxAgeMonths: null,
      neutered: null,
      temperament: null,
      adoptionRequirements: null,
      chipLast4: null,
      photos: [],
    };
    const shelter = { id: '01890000-0000-7000-8000-000000000081', name: 'Protectora de muestra' };
    const api = fakeApi({ [CODE]: { data: { kind: 'adoption', animal, shelter } } });

    await expect(elsewhere('l-7k2qx', 'es')).resolves.toBe('/es/shelters?animal=L-7K2QX');
    expect(api.of(CODE)[0]!.headers.get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('should lead to the report of the animal that carries it, and never to itself', async () => {
    fakeApi({ [CODE]: { data: { kind: 'report', report: { ...openReport, code: 'L-22222' } } } });
    await expect(elsewhere('L-7K2QX', 'es')).resolves.toBe('/es/L-22222');

    fakeApi({ [CODE]: { data: { kind: 'report', report: openReport } } });
    await expect(elsewhere('L-7K2QX', 'es')).resolves.toBeNull();
  });

  it('should be of nobody for whoever tries one after another', async () => {
    fakeApi({ [CODE]: { error: 'TOO_MANY_REQUESTS', status: 429 } });

    await expect(elsewhere('L-7K2QX', 'es')).resolves.toBeNull();
  });

  it('should tell nothing when it is of nobody, and fail for what is broken', async () => {
    fakeApi({ [CODE]: { error: 'NOT_AVAILABLE', status: 404 } });
    await expect(elsewhere('L-7K2QX', 'es')).resolves.toBeNull();
    await expect(elsewhere('nothing', 'es')).resolves.toBeNull();

    fakeApi({ [CODE]: { error: 'BAD_REQUEST' } });
    await expect(elsewhere('L-7K2QX', 'es')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('what a message shows of the link', () => {
  it('should be indexable, with its picture, while the report is open', async () => {
    const metadata = await reportMetadata('es', openReport);

    expect(metadata.title).toBe('¿Has visto a Toby? Se perdió por Triana');
    expect(metadata.description).toContain('Perro, marrón y blanco.');
    expect(metadata.description).toContain('a las 18:30 por Triana.');
    expect(metadata.robots).toBeUndefined();
    expect(metadata.alternates?.canonical).toBe('http://localhost:3100/L-7K2QX');
    expect(metadata.openGraph?.images).toEqual([
      expect.objectContaining({
        url: 'http://localhost:3100/es/L-7K2QX/image',
        type: 'image/jpeg',
        width: 1200,
        height: 630,
        alt: 'PERDIDO. Toby. Triana. Lunes 21 de diciembre',
      }),
    ]);
    expect(metadata.twitter).toEqual({ card: 'summary_large_image' });
  });

  it('should do without a name, a place or a photo', async () => {
    const metadata = await reportMetadata('es', {
      ...openReport,
      name: null,
      sex: 'FEMALE',
      areaLabel: null,
      photos: [],
      colors: [],
    });

    expect(metadata.title).toBe('¿Has visto a Perra? Se ha perdido');
    // It says it with words and a drawing, and never with somebody else's photo.
    expect(metadata.openGraph?.images).toEqual([
      expect.objectContaining({ alt: 'PERDIDA. Una perra. Lunes 21 de diciembre' }),
    ]);
  });

  it('should only have a picture for a closed report when the animal is home', async () => {
    const closed = { code: 'L-7K2QX', name: 'Toby' };
    const home = await reportMetadata('es', { ...closed, state: 'CLOSED_FOUND' });
    const other = await reportMetadata('es', { ...closed, state: 'CLOSED_OTHER' });

    expect(home.openGraph?.images).toEqual([expect.objectContaining({ url: '/share/home.jpg' })]);
    expect(other.openGraph).toBeUndefined();
    expect(other.twitter).toBeUndefined();
  });

  it.each(['CLOSED_FOUND', 'CLOSED_OTHER'] as const)(
    'should keep a %s report out of search engines',
    async (state) => {
      const metadata = await reportMetadata('es', { code: 'L-7K2QX', state, name: 'Toby' });

      expect(metadata.robots).toEqual({ index: false, follow: false });
      expect(metadata.title).toBe('Toby · Levy');
      await expect(
        reportMetadata('es', { code: 'L-7K2QX', state, name: null }),
      ).resolves.toMatchObject({ title: 'Levy' });
    },
  );

  it('should not list what does not exist', async () => {
    await expect(reportMetadata('es', null)).resolves.toMatchObject({
      robots: { index: false, follow: false },
    });
  });
});
