import { Injectable } from '@nestjs/common';
import type {
  MemberStatus,
  ShelterStatus,
  VerificationStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';

/** The signed-in account as its own owner sees it. */
export interface Me {
  id: string;
  email: string | null;
  locale: string;
  countryCode: string;
  emailOptIn: boolean;
  quietHours: { startMinute: number; endMinute: number } | null;
  zoneAlertDailyCap: number;
  preferences: { reportUpdates: boolean; reportReminders: boolean; quietDigest: boolean };
  isAdmin: boolean;
  shelters: {
    id: string;
    name: string;
    status: ShelterStatus;
    verification: VerificationStatus | null;
  }[];
}

const ACTIVE: MemberStatus = 'ACTIVE';

@Injectable()
export class MeView {
  constructor(private readonly prisma: PrismaService) {}

  async of(userId: string): Promise<Me> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        memberships: {
          where: { status: ACTIVE },
          include: { shelter: { include: { verification: true } } },
        },
      },
    });
    const { quietHoursStartMinute: start, quietHoursEndMinute: end } = user;
    return {
      id: user.id,
      email: user.email,
      locale: user.locale,
      countryCode: user.countryCode,
      emailOptIn: user.emailOptIn,
      quietHours: start === null || end === null ? null : { startMinute: start, endMinute: end },
      zoneAlertDailyCap: user.zoneAlertDailyCap,
      preferences: {
        reportUpdates: user.reportUpdatesEnabled,
        reportReminders: user.reportRemindersEnabled,
        quietDigest: user.quietDigestEnabled,
      },
      isAdmin: user.isAdmin,
      shelters: user.memberships.map(({ shelter }) => ({
        id: shelter.id,
        name: shelter.name,
        status: shelter.status,
        verification: shelter.verification?.status ?? null,
      })),
    };
  }
}
