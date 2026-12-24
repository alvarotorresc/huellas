import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_MS, inTime, NoAnswer, PERSON } from './answer';

const silence = () => new Promise<string>(() => undefined);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a question to the phone', () => {
  it('should be asked once when it is answered, or refused', async () => {
    const answered = vi.fn(() => Promise.resolve('yes'));
    const refused = vi.fn(() => Promise.reject(new Error('no')));

    await expect(inTime(answered)).resolves.toBe('yes');
    await expect(inTime(refused)).rejects.toThrow('no');
    await vi.advanceTimersByTimeAsync(ANSWER_MS * 3);

    expect(answered).toHaveBeenCalledTimes(1);
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it('should be asked again, and given up in the end', async () => {
    const ask = vi.fn(silence);
    const outcome = inTime(ask).catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(ANSWER_MS);
    expect(ask).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(ANSWER_MS);

    await expect(outcome).resolves.toBeInstanceOf(NoAnswer);
  });

  it('should take the answer to the first one while the second travels', async () => {
    let answer: (value: string) => void = () => undefined;
    const ask = vi.fn(silence);
    ask.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const outcome = inTime(ask);

    await vi.advanceTimersByTimeAsync(ANSWER_MS);
    answer('late');

    await expect(outcome).resolves.toBe('late');
  });

  it('should leave a person their time, and ask them only once', async () => {
    const ask = vi.fn(silence);
    const given = vi.fn();
    void inTime(ask, PERSON).catch(given);

    await vi.advanceTimersByTimeAsync(PERSON.ms - 1);
    expect(given).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(given).toHaveBeenCalled();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
