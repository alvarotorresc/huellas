import { Global, Module } from '@nestjs/common';

// Global: whoever needs NotificationPort injects the port without importing this module.
@Global()
@Module({})
export class NotificationsModule {}
