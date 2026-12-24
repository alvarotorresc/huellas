import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement, ReactNode } from 'react';
import { vi } from 'vitest';
import texts from '../../messages/es.json';
import reading from '../../messages/es.reading.json';
import type { Feedback } from '../platform/feedback';
import { FeedbackProvider } from '../platform/FeedbackContext';

/** Every text of the web, as the server has them. */
export const messages = { ...texts, ...reading };

/** A feedback that only remembers what it was asked. */
export const fakeFeedback = () => ({ play: vi.fn(), vibrate: vi.fn() }) satisfies Feedback;

/** Nobody of the pack is in the screen, and it is marked so that the foot has nobody. */
export const packIsAway = () =>
  document.querySelector('main [data-pack]') === null &&
  document.querySelector('main [data-grave]') !== null;

/** Renders with the Spanish texts and, if asked, a feedback to look into. */
export function renderWithTexts(
  ui: ReactElement,
  feedback: Feedback = fakeFeedback(),
  moreTexts: Record<string, object> = {},
) {
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <NextIntlClientProvider
      locale="es"
      messages={{ ...messages, ...moreTexts }}
      timeZone="Europe/Madrid"
    >
      <FeedbackProvider value={feedback}>{children}</FeedbackProvider>
    </NextIntlClientProvider>
  );
  return render(ui, { wrapper: Wrapper });
}
