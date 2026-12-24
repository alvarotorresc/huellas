import type { Locale } from '@huellas/shared';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { API_URL } from '../api/config';
import { contentSecurityPolicy } from '../config/csp';
import { PlatformShell } from '../native/slots';
import { gabarito, hanken } from '../ui/fonts';
import '../ui/styles/tokens.css';
import '../ui/styles/base.css';

export function Document({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} className={`${gabarito.variable} ${hanken.variable}`}>
      {/* The packaged app has no server to send this as a header. */}
      {process.env.BUILD_TARGET === 'static' && (
        <head>
          <meta
            httpEquiv="Content-Security-Policy"
            content={contentSecurityPolicy(API_URL, { meta: true })}
          />
        </head>
      )}
      <body>
        {/* The interactive components read their texts from here. */}
        <NextIntlClientProvider locale={locale}>
          <PlatformShell>{children}</PlatformShell>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
