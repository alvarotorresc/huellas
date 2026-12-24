import { describe, expect, it } from 'vitest';
import { turns } from './turns';

/** Work that ends when it is told to. */
function held() {
  let end!: () => void;
  const ended = new Promise<void>((resolve) => (end = resolve));
  return { end, ended };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('taking turns', () => {
  it('should run a few at a time, make a few wait and refuse the rest', async () => {
    const take = turns(2, 1);
    const works = [held(), held(), held(), held()];
    const started: number[] = [];
    const run = (at: number) =>
      take(async () => {
        started.push(at);
        await works[at]!.ended;
        return at;
      });

    const [first, second, third] = [run(0), run(1), run(2)];
    expect(await run(3)).toBeNull();
    expect(started).toEqual([0, 1]);

    works[0]!.end();
    expect(await first).toBe(0);
    await settle();
    expect(started).toEqual([0, 1, 2]);

    works[1]!.end();
    works[2]!.end();
    expect(await Promise.all([second, third])).toEqual([1, 2]);
  });

  it('should give its place back when the work fails', async () => {
    const take = turns(1, 0);

    await expect(take(() => Promise.reject(new Error('no')))).rejects.toThrow('no');

    expect(await take(() => Promise.resolve('yes'))).toBe('yes');
  });
});
