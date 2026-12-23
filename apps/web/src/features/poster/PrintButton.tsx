'use client';

import { Printer } from '@phosphor-icons/react/dist/ssr';
import { Button } from '../../ui/Button';
import { useHydrated } from '../shell/useHydrated';

/** Waits for the photo, or the paper would come out with a gap. */
async function print() {
  const images = Array.from(document.querySelectorAll<HTMLImageElement>('[data-poster] img'));
  await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
  window.print();
}

export function PrintButton({ label }: { label: string }) {
  const ready = useHydrated();
  // Without scripts the browser's own menu still prints the sheet.
  if (!ready) return null;

  return (
    <Button icon={<Printer weight="bold" aria-hidden="true" />} onClick={() => void print()}>
      {label}
    </Button>
  );
}
