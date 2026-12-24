'use client';

// Everything that makes the static export an application on a phone, around the
// same pages as the web.
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Share } from '@capacitor/share';
import { DEFAULT_LOCALE } from '@huellas/shared';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { keepSecretsIn } from '../api/credentials';
import { routesFor } from '../features/shell/routes';
import { FeedbackProvider } from '../platform/FeedbackContext';
import { NotificationsProvider } from '../platform/NotificationsContext';
import { goBackOneStep } from './back';
import { nativeFeedback } from './feedback';
import { targetOf, webAddressOf } from './links';
import { nativeNotifications } from './notifications';
import { inApp, Push, Shell, Vault } from './plugins';
import { textZoom, watchEdges } from './screen';
import { vaultSecrets } from './secrets';
import { installPrint, installShare } from './share';

// Before any page asks for anything: the first request already needs the session.
if (inApp()) {
  keepSecretsIn(vaultSecrets(Vault));
  installShare(Share);
  installPrint(Shell);
}

const feedback = inApp() ? nativeFeedback(Shell) : undefined;
const notifications = inApp() ? nativeNotifications(Push) : undefined;

function PhoneBehaviour() {
  const router = useRouter();

  useEffect(() => {
    if (!inApp()) return;
    const home = routesFor(DEFAULT_LOCALE, 'static').home;
    const back = App.addListener('backButton', ({ canGoBack }) =>
      goBackOneStep({
        canGoBack,
        atHome: ['/', home].includes(window.location.pathname),
        goBack: () => window.history.back(),
        goHome: () => router.replace(home),
        leave: () => void App.minimizeApp(),
      }),
    );
    const opened = App.addListener('appUrlOpen', ({ url }) => {
      const target = targetOf(url);
      if (!target) return;
      if (target.reload) window.location.assign(target.href);
      else router.push(target.href);
    });
    return () => {
      void back.then((listener) => listener.remove());
      void opened.then((listener) => listener.remove());
    };
  }, [router]);

  useEffect(() => {
    if (!inApp()) return;
    // A link meant for a new tab opens its web page over the app, which stays as it was.
    const inTab = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[target="_blank"]');
      const address = link && webAddressOf(link.href);
      if (!address) return;
      event.preventDefault();
      void Browser.open({ url: address });
    };
    document.addEventListener('click', inTab, true);
    return () => document.removeEventListener('click', inTab, true);
  }, []);

  // A change of the text size restarts the activity, so once is enough.
  useEffect(() => {
    if (!inApp()) return;
    document.documentElement.style.setProperty('--text-zoom', String(textZoom()));
  }, []);

  useEffect(() => {
    if (!inApp()) return;
    return watchEdges((edges) => void Shell.paint(edges).catch(() => undefined));
  }, []);

  return null;
}

export default function NativeShell({ children }: { children: ReactNode }) {
  const content = (
    <>
      {children}
      <PhoneBehaviour />
    </>
  );
  // In a browser the providers of the web stay as they are.
  if (!feedback || !notifications) return content;

  return (
    <FeedbackProvider value={feedback}>
      <NotificationsProvider value={notifications}>{content}</NotificationsProvider>
    </FeedbackProvider>
  );
}
