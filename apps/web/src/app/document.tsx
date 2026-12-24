import type { Locale } from '@huellas/shared';
import { NextIntlClientProvider, useMessages } from 'next-intl';
import type { ReactNode } from 'react';
import { API_URL } from '../api/config';
import { contentSecurityPolicy } from '../config/csp';
import { interactiveTexts } from '../i18n/reading';
import { PlatformShell } from '../native/slots';
import { gabarito, hanken } from '../ui/fonts';
import { THEME_SCRIPT } from '../ui/theme-script';
import '../ui/styles/tokens.css';
import '../ui/styles/base.css';

export function Document({ locale, children }: { locale: Locale; children: ReactNode }) {
  const messages = useMessages();

  return (
    // The script below writes the chosen theme on it before React arrives.
    <html
      lang={locale}
      className={`${gabarito.variable} ${hanken.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* The packaged app has no server to send this as a header. */}
        {process.env.BUILD_TARGET === 'static' && (
          <meta
            httpEquiv="Content-Security-Policy"
            content={contentSecurityPolicy(API_URL, { meta: true })}
          />
        )}
        {/* A constant of ours: nothing anybody wrote gets into it. */}
        {/* eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {/* The interactive components read their texts from here. */}
        <NextIntlClientProvider locale={locale} messages={interactiveTexts(messages)}>
          <PlatformShell>{children}</PlatformShell>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
