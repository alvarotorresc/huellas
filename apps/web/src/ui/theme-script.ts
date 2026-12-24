// Apart from the rest of the theme, because the server writes it into the page.
import { appConfig } from '@huellas/shared';

/** Under which the browser keeps the choice. */
export const THEME_NAME = 'theme';

/**
 * Runs before anything is painted, so that a page never flashes in the other
 * theme. Light needs nothing: it is how the web is. It is written into the document and cannot import anything.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(`${appConfig.applicationId}:${THEME_NAME}`)});if(t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;
