'use client';

import { createContext, use } from 'react';
import { webFeedback } from './feedback';
import type { Feedback } from './feedback';

const FeedbackContext = createContext<Feedback>(webFeedback());

/** Wrap the application in it to replace the browser's sound and vibration. */
export const FeedbackProvider = FeedbackContext.Provider;

export const useFeedback = () => use(FeedbackContext);
