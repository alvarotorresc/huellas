// Nothing that is asked of the phone is waited for without end.

/**
 * For what the phone does on its own. A slow one takes seconds to get to the
 * answer while its first page starts.
 */
export const ANSWER_MS = 6000;
/** For what waits for a person: a sheet to close, a permission to grant. */
export const PERSON = { ms: 5 * 60_000, tries: 1 };

export class NoAnswer extends Error {
  constructor() {
    super('The phone did not answer');
    this.name = 'NoAnswer';
  }
}

/**
 * The first answer to a question that is asked `tries` times, `ms` apart. An
 * earlier one still counts: a busy phone may answer it after the next was sent.
 */
export function inTime<Value>(
  ask: () => Promise<Value>,
  { ms = ANSWER_MS, tries = 2 } = {},
): Promise<Value> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    const attempt = (left: number) => {
      timer = setTimeout(() => (left > 1 ? attempt(left - 1) : reject(new NoAnswer())), ms);
      ask().then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error: Error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    };
    attempt(tries);
  });
}
