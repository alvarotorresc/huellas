// @vitest-environment node
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/es.json';
import { fakeApi } from '../../testing/fake-api';
import { openReport, photo } from '../../testing/fixtures';
import { codeOfPath, loadReport, requireReport } from './load';
import { reportMetadata } from './metadata';
import { previewImage, squareAround } from './preview-image';

const forwarded = vi.hoisted((): { value: string | null } => ({ value: '203.0.113.7' }));
vi.mock('next/headers', () => ({
  headers: () =>
    Promise.resolve(new Headers(forwarded.value ? { 'x-forwarded-for': forwarded.value } : {})),
}));
vi.mock('next-intl/server', () => ({ getMessages: () => Promise.resolve(messages) }));

const REPORT = 'GET /api/v1/public/lost-reports/H-7K2QX';

beforeEach(() => {
  forwarded.value = '203.0.113.7';
});

describe('reading a report on the server', () => {
  it('should only take codes written as on the posters', () => {
    expect(codeOfPath('h-7k2qx')).toBe('H-7K2QX');
    expect(codeOfPath('7K2QX')).toBeNull();
    expect(codeOfPath('H-000')).toBeNull();
    expect(codeOfPath('explore')).toBeNull();
  });

  it('should ask on behalf of the reader', async () => {
    const api = fakeApi({ [REPORT]: { data: openReport } });

    await expect(loadReport('H-7K2QX')).resolves.toMatchObject({ name: 'Toby' });
    expect(api.of(REPORT)[0]!.headers.get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('should name the reader when it shares a key with the API', async () => {
    vi.stubEnv('WEB_SERVER_KEY', 'k'.repeat(32));
    forwarded.value = '10.0.0.1, 203.0.113.7';
    const api = fakeApi({ [REPORT]: { data: openReport } });

    await loadReport('H-7K2QX');

    const sent = api.of(REPORT)[0]!.headers;
    expect(sent.get('x-web-server-key')).toBe('k'.repeat(32));
    expect(sent.get('x-web-client-address')).toBe('203.0.113.7');
    vi.unstubAllEnvs();
  });

  it('should take the private road to the API when it is told one', async () => {
    vi.stubEnv('API_INTERNAL_URL', 'http://api:3101');
    const api = fakeApi({ [REPORT]: { data: openReport } });

    await loadReport('H-7K2QX');

    expect(api.of(REPORT)).toHaveLength(1);
    expect((vi.mocked(fetch).mock.calls[0]![0] as URL).origin).toBe('http://api:3101');
    vi.unstubAllEnvs();
  });

  it('should ask without an address when there is none', async () => {
    forwarded.value = null;
    const api = fakeApi({ [REPORT]: { data: openReport } });

    await loadReport('H-7K2QX');

    expect(api.of(REPORT)[0]!.headers.get('x-forwarded-for')).toBeNull();
  });

  it('should answer nothing for what is not there, and fail for what is broken', async () => {
    fakeApi({ [REPORT]: { error: 'NOT_AVAILABLE', status: 404 } });
    await expect(loadReport('H-7K2QX')).resolves.toBeNull();
    await expect(loadReport('nothing')).resolves.toBeNull();
    await expect(requireReport('nothing')).rejects.toThrow('404');

    fakeApi({ [REPORT]: { error: 'BAD_REQUEST' } });
    await expect(loadReport('H-7K2QX')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('what a message shows of the link', () => {
  it('should be indexable, with its picture, while the report is open', async () => {
    const metadata = await reportMetadata('es', openReport);

    expect(metadata.title).toBe('¿Has visto a Toby? Se perdió por Triana');
    expect(metadata.description).toContain('Perro, marrón y blanco.');
    expect(metadata.description).toContain('a las 18:30 por Triana.');
    expect(metadata.robots).toBeUndefined();
    expect(metadata.alternates?.canonical).toBe('http://localhost:3100/H-7K2QX');
    expect(metadata.openGraph?.images).toEqual([
      expect.objectContaining({
        url: 'http://localhost:3100/es/H-7K2QX/image',
        type: 'image/jpeg',
      }),
    ]);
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
    expect(metadata.openGraph?.images).toBeUndefined();
    expect(metadata.twitter).toEqual({ card: 'summary' });
  });

  it.each(['CLOSED_FOUND', 'CLOSED_OTHER'] as const)(
    'should keep a %s report out of search engines',
    async (state) => {
      const metadata = await reportMetadata('es', { code: 'H-7K2QX', state, name: 'Toby' });

      expect(metadata.robots).toEqual({ index: false, follow: false });
      expect(metadata.title).toBe('Toby · Huellas');
      await expect(
        reportMetadata('es', { code: 'H-7K2QX', state, name: null }),
      ).resolves.toMatchObject({ title: 'Huellas' });
    },
  );

  it('should not list what does not exist', async () => {
    await expect(reportMetadata('es', null)).resolves.toMatchObject({
      robots: { index: false, follow: false },
    });
  });
});

describe('the picture of the preview', () => {
  it('should crop a square around the face, inside the photo', () => {
    expect(squareAround(800, 600, { x: 0.5, y: 0.5 })).toEqual({
      left: 100,
      top: 0,
      width: 600,
      height: 600,
    });
    expect(squareAround(800, 600, { x: 1, y: 0 }).left).toBe(200);
    expect(squareAround(600, 800, { x: 0, y: 1 }).top).toBe(200);
  });

  const webp = () =>
    sharp({ create: { width: 800, height: 600, channels: 3, background: '#888' } })
      .webp()
      .toBuffer();

  /** The API, and the photo that the server then downloads. */
  async function withPhoto(report: unknown, status = 200) {
    fakeApi({ [REPORT]: { data: report } });
    const api = fetch;
    const bytes = await webp();
    vi.stubGlobal('fetch', (input: URL | string, init?: RequestInit) =>
      String(input).includes('/media/')
        ? Promise.resolve(new Response(new Uint8Array(bytes), { status }))
        : api(input, init),
    );
  }

  it('should be served as a square JPEG', async () => {
    await withPhoto(openReport);

    const response = await previewImage('H-7K2QX');

    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    expect(metadata).toMatchObject({ format: 'jpeg', width: 600, height: 600 });
  });

  it.each([
    ['a closed report', { code: 'H-7K2QX', state: 'CLOSED_OTHER', name: null }, 200],
    ['a report without photos', { ...openReport, photos: [] }, 200],
    ['a photo that is gone', { ...openReport, photos: [photo] }, 404],
  ])('should not exist for %s', async (_name, report, status) => {
    await withPhoto(report, status);

    await expect(previewImage('H-7K2QX')).resolves.toMatchObject({ status: 404 });
  });
});
