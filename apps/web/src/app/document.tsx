import type { Locale } from '@huellas/shared';
import type { ReactNode } from 'react';

export function Document({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale}>
      <body>{children}</body>
    </html>
  );
}
