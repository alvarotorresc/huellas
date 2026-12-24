// What the Android project offers to the page. See `apps/android`.
import { Capacitor, registerPlugin } from '@capacitor/core';

export interface ShellPlugin {
  /** On and off milliseconds. `news` is what arrives, not what was touched. */
  vibrate(options: { pattern: number[]; news: boolean }): Promise<void>;
  print(): Promise<void>;
  /** A picture of a part of the screen, in CSS pixels, as a file in the cache. */
  capture(area: { x: number; y: number; width: number; height: number }): Promise<{ uri: string }>;
  /** The colours at the edges of the page, to paint under the system bars. */
  paint(colors: { top: string; bottom: string }): Promise<void>;
}

/** The session, sealed with a key of the phone. */
export interface VaultPlugin {
  get(options: { name: string }): Promise<{ value: string | null }>;
  set(options: { name: string; value: string }): Promise<void>;
  remove(options: { name: string }): Promise<void>;
}

export interface PushPlugin {
  status(): Promise<{ state: 'ask' | 'on' | 'denied' | 'unsupported' }>;
  /** Asks for the permission; the token is `null` without it. */
  subscribe(): Promise<{ token: string | null }>;
  current(): Promise<{ token: string | null }>;
  unsubscribe(): Promise<void>;
  openSettings(): Promise<void>;
}

export interface GoogleSignInPlugin {
  /** `null` when the person closes the sheet. */
  signIn(options: { clientId: string; nonce: string }): Promise<{ idToken: string | null }>;
}

export const Shell = registerPlugin<ShellPlugin>('Shell');
export const Vault = registerPlugin<VaultPlugin>('Vault');
export const Push = registerPlugin<PushPlugin>('Push');
export const GoogleSignIn = registerPlugin<GoogleSignInPlugin>('GoogleSignIn');

/** The static export also opens in a browser, where none of the above exists. */
export const inApp = (): boolean => Capacitor.isNativePlatform();
