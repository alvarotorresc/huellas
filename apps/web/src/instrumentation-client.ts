// Runs before the code of the page. The content policy forbids evaluating
// strings, which the schemas would try in order to be quicker, and the browser
// would report every attempt.
import { z } from 'zod';

z.config({ jitless: true });
