// The router of Next, which only exists inside it.
import { vi } from 'vitest';

export const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() };

let query = new URLSearchParams();

export function setQuery(text: string): void {
  query = new URLSearchParams(text);
}

const getRouter = () => router;
const getSearchParams = () => query;

export { getRouter as useRouter, getSearchParams as useSearchParams };
