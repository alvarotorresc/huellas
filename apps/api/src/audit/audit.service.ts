import { Injectable } from '@nestjs/common';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';

export interface AuditEntry {
  adminUserId: string;
  action: string;
  targetType: string;
  targetId?: string;
  /** Required by the database to read a contact. */
  reason?: string;
  /** Identifiers, numbers and enum values only. Never personal data. */
  details?: Record<string, string | number | boolean>;
}

/** The record of what administrators do. The database forbids changing it. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Call it with the transaction of the change it records. */
  async record(tx: Tx, entry: AuditEntry): Promise<void> {
    await tx.adminAuditLog.create({ data: entry });
  }

  /** Newest first. The cursor is the identifier of the last entry seen. */
  list(cursor: string | undefined, limit: number) {
    return this.prisma.adminAuditLog.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
      select: {
        id: true,
        adminUserId: true,
        action: true,
        targetType: true,
        targetId: true,
        reason: true,
        details: true,
        createdAt: true,
      },
    });
  }
}
