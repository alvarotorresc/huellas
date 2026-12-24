// The check serves what goes inside the APK: the web is built and synced first.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { API_URL } from './settings.ts';

export default function build(): void {
  execFileSync('pnpm', ['sync'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: 'inherit',
    env: { ...process.env, API_URL },
  });
}
