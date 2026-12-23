import { createHash, createHmac, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { appKey } from '../rate-limit/index.js';

/** Android sends here the key it was given; a browser has it in a cookie. */
export const KNOWN_DEVICE_HEADER = 'x-known-device';

/** The longest a browser keeps a cookie. */
const LIFETIME_SECONDS = 400 * 24 * 60 * 60;
/** Per address: the oldest is forgotten first. */
const DEVICES_KEPT = 10;

export interface KnownDevice {
  id: string;
  token: string;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('base64url');

/**
 * Browsers and phones that have signed in to an address before. They get limits
 * of their own, which nobody else can use up. The key proves nothing about who
 * holds it and opens no session: it only says "this device has been here".
 */
@Injectable()
export class KnownDevices {
  private readonly key = appKey('known-device');

  constructor(private readonly prisma: PrismaService) {}

  /** The device of this request, if it has signed in to `email` before. */
  async recognise(request: Request, email: string): Promise<KnownDevice | null> {
    const inbox = this.inbox(email);
    const header = request.headers[KNOWN_DEVICE_HEADER];
    const cookies = request.cookies as Record<string, string> | undefined;
    const token = typeof header === 'string' ? header : cookies?.[this.cookieName(inbox)];
    if (!token || token.length > 100) return null;

    const device = await this.prisma.knownDevice.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    return device && device.emailHash === inbox && device.expiresAt > new Date()
      ? { id: device.id, token }
      : null;
  }

  /** Whether any device has signed in to `email`, whoever is asking now. */
  async hasAny(email: string): Promise<boolean> {
    const count = await this.prisma.knownDevice.count({
      where: { emailHash: this.inbox(email), expiresAt: { gt: new Date() } },
    });
    return count > 0;
  }

  /** Call it once the address is proven. Returns the key of the device. */
  async remember(tx: Tx, known: KnownDevice | null, email: string): Promise<string> {
    const emailHash = this.inbox(email);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + LIFETIME_SECONDS * 1000);
    if (known) {
      await tx.knownDevice.updateMany({
        where: { id: known.id },
        data: { lastUsedAt: now, expiresAt },
      });
      return known.token;
    }
    const token = randomBytes(32).toString('base64url');
    await tx.knownDevice.create({
      data: { tokenHash: hashToken(token), emailHash, lastUsedAt: now, expiresAt },
    });
    const old = await tx.knownDevice.findMany({
      where: { emailHash },
      orderBy: { lastUsedAt: 'desc' },
      skip: DEVICES_KEPT,
      select: { id: true },
    });
    await tx.knownDevice.deleteMany({ where: { id: { in: old.map(({ id }) => id) } } });
    return token;
  }

  setCookie(response: Response, email: string, token: string): void {
    response.cookie(this.cookieName(this.inbox(email)), token, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: LIFETIME_SECONDS * 1000,
    });
  }

  /** Forgets every device of the address but the one given. */
  async forget(email: string, keep: KnownDevice | null = null, tx: Tx = this.prisma) {
    await tx.knownDevice.deleteMany({
      where: { emailHash: this.inbox(email), ...(keep && { id: { not: keep.id } }) },
    });
  }

  /** The account changes address: only the device doing it stays known. */
  async move(tx: Tx, device: KnownDevice | null, from: string | null, to: string): Promise<void> {
    if (from) await this.forget(from, device, tx);
    await this.forget(to, device, tx);
    if (device) {
      await tx.knownDevice.updateMany({
        where: { id: device.id },
        data: { emailHash: this.inbox(to) },
      });
    }
  }

  private inbox(email: string): string {
    return createHmac('sha256', this.key).update(email).digest('base64url');
  }

  /** One cookie per address, so that two people can share a browser. */
  private cookieName(inbox: string): string {
    return `__Host-known-${inbox.slice(0, 12)}`;
  }
}
