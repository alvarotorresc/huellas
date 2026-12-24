import { describe, expect, it } from 'vitest';
import reading from '../../messages/es.reading.json';
import { messages } from '../testing/render';
import { interactiveTexts, READING_NAMESPACES } from './reading';

describe('the texts of the pages to read', () => {
  it('should be the ones in their own file', () => {
    expect(Object.keys(reading).toSorted()).toEqual([...READING_NAMESPACES].toSorted());
  });

  it('should not travel to the browser as data', () => {
    const sent = Object.keys(interactiveTexts(messages as Parameters<typeof interactiveTexts>[0]));

    expect(sent).toContain('home');
    for (const name of READING_NAMESPACES) expect(sent).not.toContain(name);
  });
});
