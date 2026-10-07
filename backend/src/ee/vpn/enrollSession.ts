// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Just-in-time enrollment windows. Opening one gives a strong random token (only its SHA-256
 * is stored), valid ENROLL_TTL_MS, single use; it replaces any earlier window of the same
 * machine (relaunch). The public endpoint answers only for a live window — otherwise 404.
 */
import { randomBytes, createHash } from 'crypto';
import prisma from '../../config/database.js';

export const ENROLL_TTL_MS = 10 * 60 * 1000;
export type WindowStatus = 'PENDING' | 'USED' | 'EXPIRED';
export interface EnrollWindow { status: WindowStatus; expiresAt: Date; usedAt: Date | null }

const hash = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

class EnrollSessionService {
  /** New window for a machine (any earlier one is dropped). Returns the token: shown once, never stored. */
  async open(meshNodeId: string, baseUrl: string, now = new Date()): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now.getTime() + ENROLL_TTL_MS);
    await prisma.$transaction([
      prisma.vpnEnrollmentSession.deleteMany({ where: { meshNodeId } }),
      prisma.vpnEnrollmentSession.create({ data: { meshNodeId, tokenHash: hash(token), baseUrl, expiresAt } }),
    ]);
    return { token, expiresAt };
  }

  /** The live window of a token (pending, not expired, machine still pending) — or null. Consumes nothing. */
  async live(token: unknown, now = new Date()) {
    if (typeof token !== 'string' || !TOKEN_FORMAT.test(token)) return null;
    const session = await prisma.vpnEnrollmentSession.findUnique({ where: { tokenHash: hash(token) }, include: { meshNode: true } });
    if (!session || session.status !== 'PENDING' || session.expiresAt <= now || session.meshNode.status !== 'PENDING') return null;
    return session;
  }

  /** Atomically closes the window (single use). Two concurrent fetches: only one wins. */
  async consume(token: unknown, now = new Date()) {
    const session = await this.live(token, now);
    if (!session) return null;
    const won = await prisma.vpnEnrollmentSession.updateMany({
      where: { id: session.id, status: 'PENDING', expiresAt: { gt: now } },
      data: { status: 'USED', usedAt: now },
    });
    return won.count === 1 ? session : null;
  }

  /** State of the machine's latest window, for the wizard (null = none opened). */
  async latest(meshNodeId: string, now = new Date()): Promise<EnrollWindow | null> {
    const s = await prisma.vpnEnrollmentSession.findFirst({ where: { meshNodeId }, orderBy: { createdAt: 'desc' } });
    if (!s) return null;
    const status: WindowStatus = s.status === 'USED' ? 'USED' : s.expiresAt <= now ? 'EXPIRED' : 'PENDING';
    return { status, expiresAt: s.expiresAt, usedAt: s.usedAt };
  }
}

export default new EnrollSessionService();
