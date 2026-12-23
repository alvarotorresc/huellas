import type { Locale } from '@huellas/shared';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { gabarito, hanken } from '../ui/fonts';
import '../ui/styles/tokens.css';
import '../ui/styles/base.css';

export function Document({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} className={`${gabarito.variable} ${hanken.variable}`}>
      <body>
        {/* The interactive components read their texts from here. */}
        <NextIntlClientProvider locale={locale}>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
