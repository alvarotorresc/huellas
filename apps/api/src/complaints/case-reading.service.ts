// Everything the administrator reads about people. Each reading is written down, in
// the same transaction, and a contact is never part of a list: it is read one at a
// time, with the reason said.
import { appConfig, formatCode } from '@huellas/shared';
import type {
  AccessedContact,
  CaseContent,
  CaseDetail,
  CaseKind,
  CaseListQuery,
  CaseSummary,
  RevealEntry,
  RevealQuery,
} from '@huellas/shared';
import { ACTIONS_OF_CASE } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { AppError } from '../common/app-error.js';
import { Page } from '../common/page.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { Tx } from '../common/ports/tx.js';
import { contactAad } from '../crypto/encrypted-columns.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { CustodyReview } from './custody-review.js';
import { CaseQueue } from './queue.service.js';
import { isComplaintTarget, targetOf, versionOfWaiting, WAITING } from './targets.js';

const notFound = () => new AppError('NOT_FOUND', 404);
const MAX_ROWS = 200;

const EMPTY: CaseContent = {
  status: null,
  withheld: false,
  name: null,
  species: null,
  texts: {},
  areaLabel: null,
  accountId: null,
  shelterId: null,
  reportId: null,
  sightingId: null,
  reportCode: null,
  createdAt: null,
  reopenable: false,
  photos: [],
  hasPhone: false,
  hasEmail: false,
};

export const adminPhotoUrl = (photoId: string) => `/api/v1/admin/photos/${photoId}/medium`;

const texts = (fields: Record<string, string | null>) =>
  Object.fromEntries(
    Object.entries(fields).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );

const code = (row: { code: string } | null) =>
  row ? formatCode(row.code, appConfig.codePrefix) : null;

const PHOTOS = { select: { id: true }, orderBy: { position: 'asc' } } as const;

@Injectable()
export class CaseReading {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: CaseQueue,
    private readonly custody: CustodyReview,
    private readonly audit: AuditService,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
  ) {}

  list(adminUserId: string, query: CaseListQuery): Promise<Page<CaseSummary>> {
    return this.prisma.$transaction(async (tx) => {
      const page = await this.queue.list(tx, query);
      await this.audit.record(tx, {
        adminUserId,
        action: 'CASES_VIEWED',
        targetType: 'CASE_QUEUE',
        details: { cases: page.items.length },
      });
      return page;
    });
  }

  detail(adminUserId: string, kind: CaseKind, id: string): Promise<CaseDetail> {
    return this.prisma.$transaction(async (tx) => {
      const content = await this.content(tx, kind, id);
      const found = await this.queue.find(tx, kind, id);
      // Content with nothing waiting can still be looked at, to take it down.
      if (!found && !isComplaintTarget(kind)) throw notFound();
      // Before the list: a report that arrives in between is not named as read.
      const version = versionOfWaiting(
        isComplaintTarget(kind)
          ? await tx.complaint.findMany({
              where: { ...targetOf(kind, id), status: { in: [...WAITING] } },
              select: { id: true },
            })
          : [],
      );
      const complaints = isComplaintTarget(kind)
        ? await tx.complaint.findMany({
            where: targetOf(kind, id),
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: MAX_ROWS,
          })
        : [];
      await this.audit.record(tx, {
        adminUserId,
        action: 'CASE_VIEWED',
        targetType: kind,
        targetId: id,
      });
      return {
        case: found ?? {
          kind,
          id,
          urgency: 'OTHER',
          since: content.createdAt ?? new Date().toISOString(),
          complaints: 0,
          reasons: [],
          claimed: false,
          dismissedBefore: 0,
          actions: [...ACTIONS_OF_CASE[kind]],
        },
        content,
        version,
        complaints: complaints.map((complaint) => ({
          reason: complaint.reason,
          details: complaint.details,
          status: complaint.status,
          signedIn: complaint.reporterUserId !== null,
          createdAt: complaint.createdAt.toISOString(),
          resolutionNote: complaint.resolutionNote,
        })),
        reveals: await this.revealsAround(tx, kind, id, content),
        confirmationsUndone: await this.undone(tx, kind, id),
      };
    });
  }

  /** Who read which contact, and when. The contacts themselves are not here. */
  reveals(adminUserId: string, { userId, sightingId }: RevealQuery): Promise<RevealEntry[]> {
    return this.prisma.$transaction(async (tx) => {
      const entries = await this.entries(
        tx,
        userId ? { revealedByUserId: userId } : { sightingId },
      );
      await this.audit.record(tx, {
        adminUserId,
        action: 'REVEALS_VIEWED',
        targetType: userId ? 'ACCOUNT' : 'SIGHTING',
        targetId: userId ?? sightingId,
      });
      return entries;
    });
  }

  /** The contact of one sighting. Without the record, nothing is read. */
  contact(adminUserId: string, sightingId: string, reason: string): Promise<AccessedContact> {
    return this.prisma.$transaction(async (tx) => {
      const contact = await tx.sightingContact.findUnique({ where: { sightingId } });
      if (!contact) throw notFound();
      await tx.contactReveal.create({
        data: { sightingId, viewer: 'ADMIN', revealedByUserId: adminUserId, reason },
      });
      await this.audit.record(tx, {
        adminUserId,
        action: 'CONTACT_READ',
        targetType: 'SIGHTING',
        targetId: sightingId,
        reason,
      });
      const read = (data: Uint8Array | null, column: string) =>
        data
          ? this.crypto.decrypt(
              data,
              contact.keyVersion,
              contactAad('sighting_contacts', sightingId, column),
            )
          : null;
      return {
        phone: read(contact.phoneCiphertext, 'phone_ciphertext'),
        email: read(contact.emailCiphertext, 'email_ciphertext'),
      };
    });
  }

  /** The stored file of any photo, also of what was taken down. */
  photo(adminUserId: string, photoId: string): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      const photo = await tx.photo.findUnique({
        where: { id: photoId },
        select: { storageKey: true },
      });
      if (!photo) throw notFound();
      await this.audit.record(tx, {
        adminUserId,
        action: 'PHOTO_VIEWED',
        targetType: 'PHOTO',
        targetId: photoId,
      });
      return photo.storageKey;
    });
  }

  private async entries(tx: Tx, where: Prisma.ContactRevealWhereInput): Promise<RevealEntry[]> {
    const reveals = await tx.contactReveal.findMany({
      where,
      orderBy: [{ revealedAt: 'desc' }, { id: 'desc' }],
      take: MAX_ROWS,
    });
    return reveals.map((reveal) => ({
      viewer: reveal.viewer,
      accountId: reveal.revealedByUserId,
      sightingId: reveal.sightingId,
      reportId: reveal.lostReportId,
      phoneOnly: reveal.phoneOnly,
      reason: reveal.reason,
      revealedAt: reveal.revealedAt.toISOString(),
    }));
  }

  private revealsAround(tx: Tx, kind: CaseKind, id: string, content: CaseContent) {
    if (kind === 'REPORT') return this.entries(tx, { lostReportId: id });
    if (kind === 'ACCOUNT') return this.entries(tx, { revealedByUserId: id });
    if (kind === 'CONTACT_REQUEST') {
      return content.accountId
        ? this.entries(tx, { revealedByUserId: content.accountId })
        : Promise.resolve([]);
    }
    return content.sightingId
      ? this.entries(tx, { sightingId: content.sightingId })
      : Promise.resolve([]);
  }

  private undone(tx: Tx, kind: CaseKind, id: string): Promise<number> {
    const match =
      kind === 'REPORT'
        ? { lostReportId: id }
        : kind === 'SIGHTING'
          ? { sightingId: id }
          : kind === 'ACCOUNT'
            ? { lostReport: { ownerUserId: id } }
            : null;
    if (!match) return Promise.resolve(0);
    return tx.contactRequest.count({
      where: {
        status: 'DECLINED',
        match: { ...match, decisions: { some: { toStatus: 'ACCEPTED' } } },
      },
    });
  }

  private content(tx: Tx, kind: CaseKind, id: string): Promise<CaseContent> {
    switch (kind) {
      case 'REPORT':
        return this.report(tx, id);
      case 'SIGHTING':
      case 'HELD_SIGHTING':
      case 'HANDOVER':
        return this.sighting(tx, id);
      case 'SHELTER':
      case 'FROZEN_SHELTER':
        return this.shelter(tx, id);
      case 'LISTING':
        return this.listing(tx, id);
      case 'ACCOUNT':
        return this.account(tx, id);
      case 'CONTACT_REQUEST':
        return this.contactRequest(tx, id);
      case 'VERIFICATION':
        return this.verification(tx, id);
    }
  }

  private async report(tx: Tx, id: string): Promise<CaseContent> {
    const report = await tx.lostReport.findUnique({
      where: { id },
      include: { photos: PHOTOS, shortCode: { select: { code: true } } },
    });
    if (!report) throw notFound();
    return {
      ...EMPTY,
      status: report.status,
      withheld: report.withdrawnAt !== null,
      name: report.name,
      species: report.species,
      texts: texts({ marksNote: report.marksNote }),
      areaLabel: report.areaLabel,
      accountId: report.ownerUserId,
      reportId: report.id,
      reportCode: code(report.shortCode),
      createdAt: report.createdAt.toISOString(),
      photos: report.photos.map((photo) => adminPhotoUrl(photo.id)),
      hasPhone: report.ownerPhoneCiphertext !== null,
    };
  }

  private async sighting(tx: Tx, id: string): Promise<CaseContent> {
    const sighting = await tx.sighting.findUnique({
      where: { id },
      include: {
        photos: PHOTOS,
        contact: { select: { phoneCiphertext: true, emailDigest: true } },
        transfers: { select: { handedOverByNote: true }, where: { status: 'ACCEPTED' } },
      },
    });
    if (!sighting) throw notFound();
    return {
      ...EMPTY,
      status: sighting.status,
      withheld: sighting.withdrawnAt !== null,
      species: sighting.species,
      texts: texts({
        comment: sighting.comment,
        marksNote: sighting.marksNote,
        handedOverByNote:
          sighting.transfers.find((transfer) => transfer.handedOverByNote)?.handedOverByNote ??
          null,
      }),
      areaLabel: sighting.areaLabel,
      accountId: sighting.authorUserId,
      shelterId: sighting.shelterId,
      sightingId: sighting.id,
      createdAt: sighting.publishedAt.toISOString(),
      reopenable:
        Boolean(await this.custody.claimToTakeBack(tx, id)) &&
        (await this.custody.canTakeBack(tx, id)),
      photos: sighting.photos.map((photo) => adminPhotoUrl(photo.id)),
      hasPhone: Boolean(sighting.contact?.phoneCiphertext),
      hasEmail: Boolean(sighting.contact?.emailDigest),
    };
  }

  private async shelter(tx: Tx, id: string): Promise<CaseContent> {
    const shelter = await tx.shelter.findUnique({
      where: { id },
      include: { needs: { orderBy: { position: 'asc' } } },
    });
    if (!shelter) throw notFound();
    return {
      ...EMPTY,
      status: shelter.status,
      name: shelter.name,
      texts: texts({
        address: shelter.address,
        description: shelter.description,
        needs: shelter.needs.map(({ title, detail }) => `${title}: ${detail}`).join('\n'),
        openingHours: shelter.openingHours,
        publicEmail: shelter.publicEmail,
        publicPhone: shelter.publicPhone,
      }),
      shelterId: shelter.id,
      createdAt: shelter.createdAt.toISOString(),
      hasPhone: shelter.publicPhone !== null,
      hasEmail: true,
    };
  }

  private async listing(tx: Tx, id: string): Promise<CaseContent> {
    const animal = await tx.animal.findUnique({
      where: { id },
      include: { photos: PHOTOS, shortCode: { select: { code: true } } },
    });
    if (!animal?.shelterId) throw notFound();
    return {
      ...EMPTY,
      status: animal.status,
      withheld: animal.withdrawnAt !== null,
      name: animal.name,
      species: animal.species,
      texts: texts({
        temperament: animal.temperament,
        adoptionRequirements: animal.adoptionRequirements,
        marksNote: animal.marksNote,
      }),
      shelterId: animal.shelterId,
      reportCode: code(animal.shortCode),
      createdAt: animal.createdAt.toISOString(),
      photos: animal.photos.map((photo) => adminPhotoUrl(photo.id)),
    };
  }

  private async account(tx: Tx, id: string): Promise<CaseContent> {
    const user = await tx.user.findUnique({
      where: { id },
      select: { status: true, createdAt: true },
    });
    if (!user) throw notFound();
    return {
      ...EMPTY,
      status: user.status,
      accountId: id,
      createdAt: user.createdAt.toISOString(),
    };
  }

  private async contactRequest(tx: Tx, id: string): Promise<CaseContent> {
    const request = await tx.contactRequest.findUnique({
      where: { id },
      include: { match: true },
    });
    if (!request) throw notFound();
    const sighting = await this.sighting(tx, request.match.sightingId);
    const report = await this.report(tx, request.match.lostReportId);
    return {
      ...sighting,
      status: request.status,
      name: report.name,
      accountId: request.requestedByUserId,
      reportId: report.reportId,
      reportCode: report.reportCode,
      createdAt: request.createdAt.toISOString(),
      photos: [...report.photos, ...sighting.photos],
    };
  }

  /** A verified shelter asking to change who it is. */
  private async shelterChange(tx: Tx, id: string): Promise<CaseContent> {
    const change = await tx.shelterChange.findUnique({
      where: { id },
      include: { shelter: { select: { address: true } } },
    });
    if (!change) throw notFound();
    return {
      ...EMPTY,
      status: change.status,
      name: change.name,
      texts: texts({
        address: change.shelter.address,
        contactEmail: change.publicEmail,
        contactPhone: change.publicPhone,
      }),
      shelterId: change.shelterId,
      accountId: change.requestedByUserId,
      createdAt: change.createdAt.toISOString(),
      hasPhone: change.publicPhone !== null,
      hasEmail: true,
    };
  }

  private async verification(tx: Tx, id: string): Promise<CaseContent> {
    const request = await tx.verificationRequest.findUnique({ where: { id } });
    if (!request) return this.shelterChange(tx, id);
    return {
      ...EMPTY,
      status: request.status,
      name: request.organisationName,
      texts: texts({
        address: request.address,
        website: request.website,
        taxId: request.taxId,
        contactEmail: request.contactEmail,
        contactPhone: request.contactPhone,
      }),
      accountId: request.requesterUserId,
      createdAt: request.createdAt.toISOString(),
      hasPhone: request.contactPhone !== null,
      hasEmail: true,
    };
  }
}
