import { describe, expect, it } from 'vitest';
import { addressesFor, properties, versionCodeOf } from './build-settings.ts';

describe('where a build talks to', () => {
  it('should reach the computer while developing and the domain once published', () => {
    expect(addressesFor('debug', {}, 'example.org')).toEqual({
      apiUrl: 'http://localhost:3101',
      webUrl: 'http://localhost:3100',
    });
    expect(addressesFor('release', {}, 'example.org')).toEqual({
      apiUrl: 'https://api.example.org',
      webUrl: 'https://example.org',
    });
  });

  it('should take the addresses it is given', () => {
    expect(addressesFor('debug', { API_URL: 'http://192.0.2.1:3101' }, 'example.org').apiUrl).toBe(
      'http://192.0.2.1:3101',
    );
  });

  it('should never publish a build that talks without encryption', () => {
    expect(() =>
      addressesFor('release', { API_URL: 'http://api.example.org' }, 'example.org'),
    ).toThrow('HTTPS');
    expect(() => addressesFor('release', { WEB_URL: 'ftp://example.org' }, 'example.org')).toThrow(
      'HTTPS',
    );
    expect(() => addressesFor('debug', { API_URL: 'ws://localhost' }, 'example.org')).toThrow(
      'HTTPS',
    );
  });
});

describe('the number of a version', () => {
  it('should grow with each version', () => {
    expect(versionCodeOf('0.1.0')).toBe(100);
    expect(versionCodeOf('1.2.3')).toBe(10_203);
    expect(versionCodeOf('1.2.3', '40')).toBe(40);
  });

  it('should refuse what Play would', () => {
    expect(() => versionCodeOf('0.0.0')).toThrow();
    expect(() => versionCodeOf('1.0')).toThrow();
    expect(() => versionCodeOf('1.0.0-beta')).toThrow();
    expect(() => versionCodeOf('1.0.0', '0')).toThrow();
  });
});

describe('the properties Gradle reads', () => {
  it('should keep each value on its line', () => {
    expect(properties({ name: 'A\\B\nC', code: 1 })).toBe('name=A\\\\B\\nC\ncode=1\n');
  });
});
