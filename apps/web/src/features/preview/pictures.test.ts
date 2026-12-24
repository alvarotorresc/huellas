// @vitest-environment node
import { PHOTO_MAX_BYTES } from '@levy/shared';
import type { PhotoDto } from '@levy/shared';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { openReport, photo, publicSighting, sightingId } from '../../testing/fixtures';
import { cropAround, photoFor } from './photo';
import { shelterPhoto } from './pictures';
import { reportPicture, shelterPicture, sightingPicture } from './responses';

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next-intl/server', async () => {
  const { messages } = await import('../../testing/render');
  return { getMessages: () => Promise.resolve(messages) };
});

const CODE = 'L-7K2QX';
const REPORT = `GET /api/v1/public/lost-reports/${CODE}`;
const SIGHTING = `GET /api/v1/public/sightings/${sightingId}`;
const shelterId = '01890000-0000-7000-8000-000000000099';
const SHELTER = `GET /api/v1/public/shelters/${shelterId}`;

const shelter = {
  id: shelterId,
  name: 'Protectora de muestra',
  kind: 'RESCUE',
  address: 'Calle de Muestra, Sevilla',
  location: { lat: 37.4, lng: -6 },
  openingHours: null,
  publicPhone: null,
  publicEmail: 'hola@example.test',
  description: null,
  needs: [],
  verified: true,
};

const RED = { r: 230, g: 10, b: 10 };
const plain = (background: typeof RED, width = 800, height = 600) =>
  sharp({ create: { width, height, channels: 3, background } })
    .webp()
    .toBuffer();

const real = fetch;

/** The API, and its photos: whatever else is asked for fails the test. */
function api(
  answers: Parameters<typeof fakeApi>[0],
  media: () => Response | Promise<Response> = async () =>
    new Response(new Uint8Array(await plain(RED))),
) {
  fakeApi(answers);
  const answer = fetch;
  const photos: string[] = [];
  vi.stubGlobal('fetch', (input: URL | string, init?: RequestInit) => {
    const { origin, pathname, protocol } = new URL(String(input));
    // The drawing loads its own code that way.
    if (protocol === 'data:') return real(input, init);
    if (origin !== 'http://localhost:3101') throw new Error(`Asked for ${String(input)}`);
    if (!pathname.startsWith('/api/v1/media/')) return answer(input, init);
    photos.push(pathname);
    return Promise.resolve(media());
  });
  return photos;
}

/** What the picture is painted with around a point. */
async function colorAt(response: Response, left: number, top: number) {
  const { dominant } = await sharp(Buffer.from(await response.clone().arrayBuffer()))
    .extract({ left, top, width: 20, height: 20 })
    .toBuffer()
    .then((part) => sharp(part).stats());
  return dominant;
}
const isRed = ({ r, g, b }: { r: number; g: number; b: number }) => r > 200 && g < 60 && b < 60;

describe('the picture of a link', () => {
  it('should be a large JPEG with the photo and the colour of what happened', async () => {
    const photos = api({ [REPORT]: { data: openReport } });

    const response = await reportPicture(CODE);

    expect(response.headers.get('content-type')).toBe('image/jpeg');
    const bytes = Buffer.from(await response.clone().arrayBuffer());
    await expect(sharp(bytes).metadata()).resolves.toMatchObject({
      format: 'jpeg',
      width: 1200,
      height: 630,
    });
    // Messaging applications leave out what is heavier.
    expect(bytes.length).toBeLessThan(300_000);
    expect(photos).toEqual([photo.urls.full]);
    expect(isRed(await colorAt(response, 100, 300))).toBe(true);
    // The ruby of an animal that is lost.
    expect((await colorAt(response, 1170, 10)).b).toBeGreaterThan(40);
  });

  it('should be drawn and asked for anew each time, and kept by nobody', async () => {
    const photos = api({ [REPORT]: { data: openReport } });

    const first = await reportPicture(CODE);
    await reportPicture(CODE);

    expect(first.headers.get('cache-control')).toBe('no-store');
    expect(photos).toHaveLength(2);
  });

  it('should be refused, before asking for its photo, while too many are drawn', async () => {
    let send!: () => void;
    const sent = new Promise<void>((resolve) => (send = resolve));
    const bytes = new Uint8Array(await plain(RED, 60, 60));
    const photos = api({ [REPORT]: { data: openReport } }, async () => {
      await sent;
      return new Response(bytes);
    });

    const asked = Array.from({ length: 30 }, () => reportPicture(CODE));
    const refused = await Promise.race(asked);
    expect(refused.status).toBe(503);
    expect(refused.headers.get('retry-after')).toBe('10');
    expect(photos.length).toBeLessThanOrEqual(2);

    send();
    const statuses = (await Promise.all(asked)).map(({ status }) => status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(12);
    expect(statuses.filter((status) => status === 503)).toHaveLength(18);
    expect((await reportPicture(CODE)).status).toBe(200);
  }, 60_000);

  it('should be of a seen or a found animal, and of a shelter', async () => {
    api({
      [SIGHTING]: { data: publicSighting },
      [SHELTER]: { data: { shelter, animals: [], sightings: [publicSighting] } },
    });

    // Amber, and coral.
    expect((await colorAt(await sightingPicture(sightingId), 1170, 10)).r).toBeGreaterThan(240);
    expect((await colorAt(await shelterPicture(shelterId), 1170, 10)).r).toBeGreaterThan(240);

    api({ [SIGHTING]: { data: { ...publicSighting, inCustody: true, sex: 'FEMALE' } } });
    expect((await colorAt(await sightingPicture(sightingId), 1170, 10)).b).toBeGreaterThan(140);
  });

  it.each([
    ['a report that closed', { code: CODE, state: 'CLOSED_FOUND', name: 'Toby' }],
    ['one that closed for another reason', { code: CODE, state: 'CLOSED_OTHER', name: null }],
  ])('should not exist for %s, nor ask for its photo', async (_name, report) => {
    const photos = api({ [REPORT]: { data: report } });

    const response = await reportPicture(CODE);

    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(photos).toEqual([]);
  });

  it('should not exist for what is not public', async () => {
    const gone = { error: 'NOT_AVAILABLE', status: 404 } as const;
    api({ [REPORT]: gone, [SIGHTING]: gone, [SHELTER]: gone });

    for (const response of [
      reportPicture(CODE),
      reportPicture('nothing'),
      sightingPicture(sightingId),
      sightingPicture('nothing'),
      shelterPicture(shelterId),
    ]) {
      await expect(response).resolves.toMatchObject({ status: 404 });
    }
  });

  it.each(['CLOSED', 'ARCHIVED'] as const)('should not exist for a %s sighting', async (status) => {
    const photos = api({ [SIGHTING]: { data: { ...publicSighting, status } } });

    await expect(sightingPicture(sightingId)).resolves.toMatchObject({ status: 404 });
    expect(photos).toEqual([]);
  });

  it('should never show a sensitive photo', async () => {
    const sensitive = { ...photo, sensitive: true };
    const photos = api({
      [SIGHTING]: { data: { ...publicSighting, photo: sensitive } },
      [REPORT]: { data: { ...openReport, photos: [sensitive] } },
    });

    expect((await sightingPicture(sightingId)).status).toBe(200);
    expect((await reportPicture(CODE)).status).toBe(200);
    expect(photos).toEqual([]);
  });

  it.each([
    'Toby 🐶',
    '東京のねこ',
    'Барсик',
    'x'.repeat(120),
    'Don Gato de la Esquina del Barrio de Triana y de Todos los Tejados',
    '<script>alert(1)</script>',
  ])('should hold any name, asking nobody else for its letters: %s', async (name) => {
    api({ [REPORT]: { data: { ...openReport, name, areaLabel: name } } });

    const response = await reportPicture(CODE);

    expect(response.status).toBe(200);
    // What is written stays clear of the edges.
    for (const [left, top] of [
      [1175, 300],
      [900, 605],
    ] as const) {
      const { r, g } = await colorAt(response, left, top);
      expect(r).toBeGreaterThan(150);
      expect(g).toBeLessThan(80);
    }
  });
});

describe('the photo of a picture', () => {
  const ask = (changes: Partial<PhotoDto>) => photoFor({ ...photo, ...changes }, 600, 630);
  const at = (full: string) => ({ urls: { ...photo.urls, full } });

  it.each([
    'https://evil.example/api/v1/media/a/original',
    '//evil.example/api/v1/media/a/original',
    'http://169.254.169.254/latest/meta-data',
    'file:///etc/passwd',
    '/api/v1/media/../me',
    '/api/v1/admin/queue',
  ])('should not be fetched from %s', async (address) => {
    const asked = vi.fn();
    vi.stubGlobal('fetch', asked);

    await expect(ask(at(address))).resolves.toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it('should not follow the API anywhere else', async () => {
    const asked = vi.fn(() => Promise.reject(new TypeError('redirected')));
    vi.stubGlobal('fetch', asked);

    await expect(ask({})).resolves.toBeNull();
    expect(asked).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ redirect: 'error', cache: 'no-store' }),
    );
  });

  it('should stop reading one that is too heavy', async () => {
    const piece = new Uint8Array(1024 * 1024);
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += piece.length;
        controller.enqueue(piece);
      },
    });
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(endless)));

    await expect(ask({})).resolves.toBeNull();
    expect(sent).toBeLessThan(PHOTO_MAX_BYTES * 2);
  });

  it.each([
    ['is gone', () => new Response(null, { status: 404 })],
    ['cannot be read', () => new Response('not a photo')],
  ])('should be left out when it %s', async (_name, answer) => {
    vi.stubGlobal('fetch', () => Promise.resolve(answer()));

    await expect(ask({})).resolves.toBeNull();
  });

  it('should be left out when it is enormous for its weight', async () => {
    const bomb = await plain(RED, 4100, 4100);
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(new Uint8Array(bomb))));

    await expect(ask({})).resolves.toBeNull();
  });

  it('should be cut around the face, inside the photo', () => {
    const size = { width: 800, height: 600 };

    expect(cropAround(size, { x: 0.5, y: 0.5 }, 1)).toEqual({
      left: 100,
      top: 0,
      width: 600,
      height: 600,
    });
    expect(cropAround(size, { x: 1, y: 0 }, 1).left).toBe(200);
    expect(cropAround({ width: 600, height: 800 }, { x: 0, y: 1 }, 600 / 630)).toEqual({
      left: 0,
      top: 170,
      width: 600,
      height: 630,
    });
  });

  it('should be, for a shelter, of an animal that still looks for a home', () => {
    const of = (id: string, changes: object) => ({ photos: [{ ...photo, id }], ...changes });
    const page = {
      shelter,
      animals: [
        of('adopted', { status: 'ADOPTED' }),
        { status: 'ADOPTION_AVAILABLE', photos: [{ ...photo, id: 'hard', sensitive: true }] },
        of('free', { status: 'ADOPTION_AVAILABLE' }),
      ],
      sightings: [publicSighting],
    } as unknown as Parameters<typeof shelterPhoto>[0];

    expect(shelterPhoto(page)?.id).toBe('free');
    expect(shelterPhoto({ ...page, animals: [] })?.id).toBe(publicSighting.photo!.id);
    expect(shelterPhoto({ ...page, animals: [], sightings: [] })).toBeUndefined();
  });
});
