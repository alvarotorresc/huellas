// A list that comes in pages:
//
//   @RespondPage(cardSchema)
//   list(): Promise<Page<Card>> { return new Page(items, nextCursor); }
//
// It is answered as `{ data: items, meta: { nextCursor, hasMore } }`.

export class Page<Item> {
  constructor(
    readonly items: Item[],
    readonly nextCursor: string | null,
  ) {}
}
