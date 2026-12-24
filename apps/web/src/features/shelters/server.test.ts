// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { shelterId } from '../../testing/panel-fixtures';
import { loadShelter } from './load';

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers({ 'x-forwarded-for': '10.0.0.1, 203.0.113.7' })),
}));

describe('reading a shelter on the server', () => {
  it('should name the reader, so that the API limits them and not this server', async () => {
    vi.stubEnv('WEB_SERVER_KEY', 'k'.repeat(32));
    const read = `GET /api/v1/public/shelters/${shelterId}`;
    const api = fakeApi({ [read]: { error: 'NOT_AVAILABLE', status: 404 } });

    await expect(loadShelter(shelterId)).resolves.toBeNull();

    const sent = api.of(read)[0]!.headers;
    expect(sent.get('x-web-server-key')).toBe('k'.repeat(32));
    expect(sent.get('x-web-client-address')).toBe('203.0.113.7');
    vi.unstubAllEnvs();
  });
});
