// The poster as a picture, to send it or keep it: what is on the screen, as it is.
import type { SharePlugin } from '@capacitor/share';
import { inTime, PERSON } from './answer';
import type { ShellPlugin } from './plugins';

const frame = () => new Promise((resolve) => window.requestAnimationFrame(resolve));

export async function sharePoster(
  sheet: HTMLElement,
  shell: ShellPlugin,
  share: Pick<SharePlugin, 'share'>,
): Promise<void> {
  await Promise.all(
    Array.from(sheet.querySelectorAll('img'), (image) => image.decode().catch(() => undefined)),
  );
  const { zoom } = sheet.style;
  const root = document.documentElement;
  let uri: string;
  try {
    // Nothing that stays in sight may stand over it: the header scrolls away too.
    root.dataset.capture = '';
    // The whole sheet has to be in sight, also on a short screen.
    const fit = Math.min(1, window.innerHeight / sheet.getBoundingClientRect().height);
    if (fit < 1) sheet.style.zoom = String(fit);
    sheet.scrollIntoView({ block: 'start', behavior: 'instant' });
    // Two frames: the first lays it out, the second has painted it.
    await frame();
    await frame();
    const { x, y, width, height } = sheet.getBoundingClientRect();
    ({ uri } = await inTime(() => shell.capture({ x, y, width, height })));
  } finally {
    sheet.style.zoom = zoom;
    delete root.dataset.capture;
  }
  try {
    await inTime(() => share.share({ files: [uri] }), PERSON);
  } catch (error) {
    if (!(error instanceof Error && /cancel/i.test(error.message))) throw error;
  }
}
