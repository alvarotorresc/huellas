import { appConfig } from '@huellas/shared';
import { describe, expect, it } from 'vitest';
import { parseWebUrl } from './notifications.config.js';

describe('parseWebUrl', () => {
  it('should take the address of the web application without its last slash', () => {
    expect(parseWebUrl({ WEB_URL: 'https://app.example.org/' }, 'production')).toBe(
      'https://app.example.org',
    );
  });

  it('should fall back to the domain, or to the local web application', () => {
    expect(parseWebUrl({}, 'production')).toBe(`https://${appConfig.domain}`);
    expect(parseWebUrl({ WEB_URL: '' }, 'development')).toBe('http://localhost:3100');
  });

  it('should refuse something that is not a web address', () => {
    expect(() => parseWebUrl({ WEB_URL: 'javascript:alert(1)' }, 'test')).toThrow('WEB_URL');
  });
});
