// A double of the session port for the tests of signed-in routes:
//
//   createTestApp({ imports: [fakeSessions] });
//   request(server).get('/api/v1/animals').set(TEST_USER_HEADER, userId);
import type { DynamicModule } from '@nestjs/common';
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

class FakeSessionsModule {}

export const fakeSessions: DynamicModule = {
  module: FakeSessionsModule,
  global: true,
  providers: [{ provide: SESSION_PORT, useValue: sessions }],
  exports: [SESSION_PORT],
};
