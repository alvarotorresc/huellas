// A double of the session port for the tests of signed-in routes:
//
//   createTestApp({ ...fakeSessions });
//   request(server).get('/api/v1/animals').set(TEST_USER_HEADER, userId);
import type { TestAppOptions } from '../../../test/app.js';
import { SESSION_PORT } from '../ports/session.port.js';
import type { SessionPort } from '../ports/session.port.js';

export const TEST_USER_HEADER = 'x-test-user';

const sessions: SessionPort = {
  authenticate(request) {
    const userId = request.get(TEST_USER_HEADER);
    return Promise.resolve(
      userId ? { userId, sessionId: 'test-session', reauthenticatedAt: null } : null,
    );
  },
};

/** Options of `createTestApp` that replace the real session check. */
export const fakeSessions = {
  overrides: [[SESSION_PORT, sessions]],
} satisfies TestAppOptions;
