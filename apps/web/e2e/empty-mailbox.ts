// Every run starts without mail. The seed repeats its ids, so an email left by a
// run against another database would pass for one of this.
import { rm } from 'node:fs/promises';
import { MAIL_DIR } from './environment';

export default () => rm(MAIL_DIR, { recursive: true, force: true });
