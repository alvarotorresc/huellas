import { describe, expect, it } from 'vitest';
import { outdatedPage } from './outdated-page.ts';

describe('the page of a phone too old for the app', () => {
  it('should say it without running anything', () => {
    const page = outdatedPage('Actualiza <ya>', 'Tú & yo');

    expect(page).toContain('<h1>Actualiza &lt;ya&gt;</h1>');
    expect(page).toContain('<p>Tú &amp; yo</p>');
    expect(page).toContain("default-src 'none'");
    expect(page).not.toContain('<script');
  });
});
