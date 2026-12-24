'use client';

// Where the web hands over to the application. The served build drops all of it:
// the branches that import it are never taken.
import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';

const packaged = process.env.BUILD_TARGET === 'static';

const Shell = packaged ? dynamic(() => import('./NativeShell')) : null;
const Poster = packaged ? dynamic(() => import('./PosterShare'), { ssr: false }) : null;
const Google =
  packaged && process.env.GOOGLE_SERVER_CLIENT_ID
    ? dynamic(() => import('./GoogleButton'), { ssr: false })
    : null;

export const PlatformShell = ({ children }: { children: ReactNode }) =>
  Shell ? <Shell>{children}</Shell> : children;

export const SharePosterSlot = () => Poster && <Poster />;

export const GoogleSlot = ({ onSignedIn }: { onSignedIn?: () => void }) =>
  Google && <Google onSignedIn={onSignedIn} />;
