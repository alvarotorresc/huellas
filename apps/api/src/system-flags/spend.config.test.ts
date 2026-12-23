import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diskProbe, parseMailDailyCap } from './spend.config.js';

describe('parseMailDailyCap', () => {
  it('should follow the plan of the provider unless told otherwise', () => {
    expect(parseMailDailyCap({}, 'production')).toBe(300);
    expect(parseMailDailyCap({ MAIL_DAILY_CAP: '20000' }, 'production')).toBe(20_000);
    expect(() => parseMailDailyCap({ MAIL_DAILY_CAP: '0' }, 'production')).toThrow();
  });
});

describe('diskProbe', () => {
  it('should measure the disk of a folder that does not exist yet', async () => {
    const { used, capacity } = await diskProbe(join(tmpdir(), 'not', 'there', 'yet'))();

    expect(capacity).toBeGreaterThan(0);
    expect(used).toBeGreaterThanOrEqual(0);
    expect(used).toBeLessThanOrEqual(capacity);
  });
});
