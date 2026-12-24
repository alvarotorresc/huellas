import { describe, expect, it } from 'vitest';
import { drawable, fitting } from './words';

describe('the words of a picture', () => {
  it.each([
    ['Toby', 'Toby'],
    ['  Ñoña   de  Güímar ', 'Ñoña de Güímar'],
    ['Toby 🐶❤️', 'Toby'],
    ['Őszi Łucja', 'Oszi ucja'],
    ['Ｔｏｂｙ', 'Toby'],
    ['álamo', 'álamo'],
    ['To‮by​\u0000', 'Toby'],
    ['<b>"L\'Hospi" & co</b>', '<b>"L\'Hospi" & co</b>'],
  ])('should write %j with the letters of the typeface', (text, drawn) => {
    expect(drawable(text)).toBe(drawn);
  });

  it.each([null, '', '   ', '🐈🐈', '東京', 'Барсик', '... !!'])(
    'should say that there is nothing to read in %j',
    (text) => {
      expect(drawable(text)).toBeNull();
    },
  );

  it('should set a long text smaller, and never too small to read', () => {
    expect(fitting('Toby', 500, 92, 2)).toBe(92);
    expect(fitting('Don Gato de la Esquina', 500, 74, 2)).toBeLessThan(74);
    expect(fitting('x'.repeat(200), 500, 74, 2)).toBeGreaterThanOrEqual(38);
  });
});
