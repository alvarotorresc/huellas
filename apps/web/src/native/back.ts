// The back button and gesture of Android close what is on top first, then go one
// step back, and leave the application only from its front door.

export interface Back {
  canGoBack: boolean;
  atHome: boolean;
  goBack: () => void;
  goHome: () => void;
  leave: () => void;
}

const isShown = (element: HTMLElement) => element.checkVisibility?.() ?? true;

export function goBackOneStep({ canGoBack, atHome, goBack, goHome, leave }: Back): void {
  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  const dialog = dialogs[dialogs.length - 1];
  if (dialog) {
    // As the Escape key does: whoever owns the dialog may keep it open.
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
    return;
  }

  // The same as the arrow on the screen, so that both always agree.
  const arrow = [...document.querySelectorAll<HTMLElement>('[data-back]')].find(isShown);
  if (arrow) {
    arrow.click();
    return;
  }

  const sheet = document.querySelector<HTMLElement>('[data-snap="full"] h2 button');
  if (sheet) {
    sheet.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    return;
  }

  if (atHome) leave();
  else if (canGoBack) goBack();
  else goHome();
}
