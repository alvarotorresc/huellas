// The pages of a list asked for after the first one, kept while the question is the
// same: reading the first page again does not take them away.
import { useState } from 'react';

export interface Slice<Item> {
  items: Item[];
  cursor: string | null;
}

export function useMore<Item>(
  question: string,
  first: Slice<Item> | undefined,
  after: (cursor: string) => Promise<Slice<Item>>,
  keyOf: (item: Item) => string,
) {
  const [kept, setKept] = useState<Slice<Item> & { question: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ question: string; cause: unknown }>();
  const more = kept?.question === question ? kept : undefined;
  const cursor = more ? more.cursor : (first?.cursor ?? null);
  const seen = new Set(first?.items.map(keyOf));
  const items = [
    ...(first?.items ?? []),
    ...(more?.items.filter((item) => !seen.has(keyOf(item))) ?? []),
  ];

  const load = async () => {
    if (!cursor) return;
    setBusy(true);
    setError(undefined);
    try {
      const next = await after(cursor);
      setKept({ question, items: [...(more?.items ?? []), ...next.items], cursor: next.cursor });
    } catch (cause) {
      setError({ question, cause });
    } finally {
      setBusy(false);
    }
  };

  return {
    items,
    hasMore: cursor !== null,
    load: () => void load(),
    busy,
    error: error?.question === question ? error.cause : undefined,
  };
}
