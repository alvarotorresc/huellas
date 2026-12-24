import { appConfig } from '@huellas/shared';
import { describe, expect, it } from 'vitest';
import { targetOf, webAddressOf } from './links';

const site = `https://${appConfig.domain}`;
const code = `${appConfig.codePrefix}-7K2QX`;
const at = (path: string) => targetOf(`${site}${path}`)?.href;

describe('a link of the product', () => {
  it('should load the screen of an email anew, with its token in the fragment', () => {
    expect(targetOf(`${site}/e#c.abc.def`)).toEqual({ href: '/e#c.abc.def', reload: true });
  });

  it('should open a notification by its id', () => {
    expect(targetOf(`${site}/n/0b5c0f4e`)).toEqual({ href: '/n?id=0b5c0f4e', reload: false });
  });

  it('should open the report and the poster of a code, however it was typed', () => {
    expect(at(`/${code}`)).toBe(`/es/report?code=${code}`);
    expect(at(`/${code.toLowerCase()}`)).toBe(`/es/report?code=${code}`);
    expect(at(`/es/${code}`)).toBe(`/es/report?code=${code}`);
    expect(at(`/${code}/poster`)).toBe(`/es/report/poster?code=${code}`);
  });

  it('should keep the screens the application has, and the shelter of a page', () => {
    expect(at('/es/explore?sighting=1')).toBe('/es/explore?sighting=1');
    expect(at('/es/shelters/abc')).toBe('/es/shelters?id=abc');
  });

  it('should go home for an address it does not know', () => {
    expect(at('/')).toBe('/es');
    expect(at('/something/else')).toBe('/es');
    expect(at('/lost')).toBe('/es');
  });

  it('should never follow an address that is not ours', () => {
    expect(targetOf('https://elsewhere.test/n/1')).toBeNull();
    expect(targetOf(`http://${appConfig.domain}/n/1`)).toBeNull();
    expect(targetOf('javascript:alert(1)')).toBeNull();
    expect(targetOf('not an address')).toBeNull();
  });
});

describe('the web address of a page of the app', () => {
  const app = 'https://localhost';
  const web = 'http://localhost:3100';

  it('should be the public one of the report, the poster and the shelter', () => {
    expect(webAddressOf(`${app}/es/report?code=${code}`, app)).toBe(`${web}/${code}`);
    expect(webAddressOf(`/es/report/poster?code=${code}`, app)).toBe(`${web}/${code}/poster`);
    expect(webAddressOf('/es/shelters?id=abc', app)).toBe(`${web}/es/shelters/abc`);
    expect(webAddressOf('/es/explore?sighting=1', app)).toBe(`${web}/es/explore?sighting=1`);
  });

  it('should leave other sites as they are', () => {
    expect(webAddressOf('https://wa.me/?text=x', app)).toBeNull();
  });

  it('should not turn what only exists in memory into a page of the web', () => {
    // A photo drawn from memory has the origin of the application too.
    expect(webAddressOf(`blob:${app}/5f0c1f6e`, app)).toBeNull();
    expect(webAddressOf('data:image/png;base64,AA==', app)).toBeNull();
  });
});
