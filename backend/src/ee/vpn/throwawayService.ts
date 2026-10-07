// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Throwaway-identity enrollment (v2) — the security core.
 *  - mint: a 10-min cert of the pending group with a UNIQUE pending address, plus a single-use
 *    nonce (only its SHA-256 is stored). The throwaway key pair is handed out once, never stored.
 *  - phase 2: the machine, joined with the throwaway, sends its real PUBLIC key + the nonce from
 *    its pending VPN address (authenticated by Nebula's Noise handshake, relayed as-is). CD signs
 *    that public key (`sign -in-pub`): the machine's private key never reaches CD.
 *  - the throwaway is blocklisted once used or superseded; its pending address is released.
 * Any refused phase-2 request gets the same answer (no oracle).
 */
import { createHash, randomBytes, randomInt } from 'crypto';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { decrypt } from '../../utils/encryption.js';
import { signCert, signPublicKey, certInfo, isNebulaPublicKey } from './nebulaCert.js';
import { parseCidr, pendingPoolIps } from './cidr.js';
import vpnService from './vpnService.js';
import { MACHINE_GROUP, NODE_DURATION, PENDING_GROUP, THROWAWAY_DURATION, ENROLL_PORT, publicPort } from './vpnConstants.js';

export type ThrowawayErrorCode = 'NOT_FOUND' | 'NOT_REMOTE' | 'NOT_PENDING' | 'VPN_NOT_READY' | 'NO_ENDPOINT' | 'PENDING_POOL_FULL';
export class ThrowawayError extends Error {
  constructor(public code: ThrowawayErrorCode) { super(code); }
}
/** Phase 2 refused: `malformed` (bad input shape) or `forbidden` (everything else — one answer, no oracle). */
export class Phase2Refused extends Error {
  constructor(public reason: 'malformed' | 'forbidden') { super(reason); }
}

/** Everything the enrollment script needs — returned ONCE by mint, never stored as a whole. */
export interface ThrowawayMaterials {
  sessionId: string;
  nodeName: string;
  pendingIp: string;
  expiresAt: Date;
  caCert: string;
  cert: string;
  key: string;
  nonce: string;
  lighthouseIp: string;
  endpoint: string;
  enrollPort: number;
}

export type ThrowawayState = 'PENDING' | 'USED' | 'EXPIRED' | 'SUPERSEDED';
export interface ThrowawayView { sessionId: string; status: ThrowawayState; expiresAt: Date; pendingIp: string | null }

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const NONCE = /^[A-Za-z0-9_-]{43}$/;
/** Blocklist entries of throwaways expired for longer than this are pruned (Nebula refuses an expired cert anyway). */
const PRUNE_AFTER_MS = 60 * 60 * 1000;

async function readyVpn() {
  const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' } });
  if (!vpn?.caCert || !vpn.caKeyEnc || !vpn.nodeAddress) throw new ThrowawayError('VPN_NOT_READY');
  if (!vpn.publicHost) throw new ThrowawayError('NO_ENDPOINT');
  return { cidr: vpn.cidr, ca: { certPem: vpn.caCert, keyPem: decrypt(vpn.caKeyEnc)! }, cdIp: vpn.nodeAddress.split('/')[0], publicHost: vpn.publicHost, blocklist: vpn.blocklist ?? [] };
}

/** Add fingerprints to the CD node's blocklist and signal Nebula (the certs are refused at once). */
async function blocklist(fingerprints: string[], extra?: Prisma.PrismaPromise<unknown>[]): Promise<void> {
  const fps = fingerprints.filter(Boolean);
  if (!fps.length && !extra?.length) return;
  const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' }, select: { blocklist: true } });
  const next = [...new Set([...(vpn?.blocklist ?? []), ...fps])];
  await prisma.$transaction([prisma.vpnSettings.update({ where: { id: 'vpn' }, data: { blocklist: next } }), ...(extra ?? [])]);
  await vpnService.reload().catch((e) => console.error('[VPN] Blocklist saved but Nebula not signalled:', (e as Error).message));
}

async function pendingNode(backendId: string) {
  const backend = await prisma.backend.findUnique({ where: { id: backendId }, include: { meshNode: true } });
  if (!backend) throw new ThrowawayError('NOT_FOUND');
  if (!backend.meshNode) throw new ThrowawayError('NOT_REMOTE');
  if (backend.meshNode.status !== 'PENDING') throw new ThrowawayError('NOT_PENDING');
  return backend.meshNode;
}

const isUniqueClash = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

class ThrowawayService {
  /** New throwaway session for a remote backend whose machine has not joined; live sessions of it are superseded. */
  async mint(backendId: string): Promise<ThrowawayMaterials> {
    const node = await pendingNode(backendId);
    const vpn = await readyVpn();
    const range = parseCidr(vpn.cidr)!;
    const live = await prisma.vpnPendingEnrollment.findMany({ where: { meshNodeId: node.id, status: 'PENDING' }, select: { id: true, throwawayFingerprint: true } });
    if (live.length) {
      await blocklist(live.map((s) => s.throwawayFingerprint),
        [prisma.vpnPendingEnrollment.updateMany({ where: { id: { in: live.map((s) => s.id) } }, data: { status: 'SUPERSEDED', pendingIp: null } })]);
    }
    for (let attempt = 0; attempt < 8; attempt++) {
      const held = new Set((await prisma.vpnPendingEnrollment.findMany({ where: { pendingIp: { not: null } }, select: { pendingIp: true } })).map((s) => s.pendingIp));
      const free = pendingPoolIps(range).filter((ip) => !held.has(ip));
      if (!free.length) throw new ThrowawayError('PENDING_POOL_FULL');
      // a RANDOM free address: concurrent mints rarely aim at the same one (the unique column settles any clash)
      const pendingIp = free[randomInt(free.length)];
      const signed = await signCert({ name: `enroll-${node.name}`, address: `${pendingIp}/${range.prefix}`, groups: [PENDING_GROUP], duration: THROWAWAY_DURATION, ca: vpn.ca });
      const info = await certInfo(signed.certPem);
      const nonce = randomBytes(32).toString('base64url');
      try {
        // pendingIp is UNIQUE: a concurrent session that took this address makes the insert fail → next address.
        const row = await prisma.vpnPendingEnrollment.create({ data: { meshNodeId: node.id, pendingIp, nonceHash: sha(nonce), throwawayFingerprint: info.fingerprint, expiresAt: info.notAfter } });
        console.log(`[VPN] Throwaway enrollment session for "${node.name}" at ${pendingIp} (until ${info.notAfter.toISOString()}).`);
        return { sessionId: row.id, nodeName: node.name, pendingIp, expiresAt: info.notAfter, caCert: vpn.ca.certPem, cert: signed.certPem, key: signed.keyPem,
          nonce, lighthouseIp: vpn.cdIp, endpoint: `${vpn.publicHost}:${publicPort()}`, enrollPort: ENROLL_PORT };
      } catch (e) {
        if (!isUniqueClash(e)) throw e;
      }
    }
    throw new ThrowawayError('PENDING_POOL_FULL');
  }

  /**
   * Phase 2: `sourceIp` is the requester's VPN address as seen on the CD node (Noise-authenticated).
   * Returns the real cert (PEM) for the machine's own public key.
   */
  async phase2({ sourceIp, nonce, publicKeyPem }: { sourceIp: string; nonce: unknown; publicKeyPem: unknown }, now = new Date()): Promise<string> {
    if (typeof nonce !== 'string' || !NONCE.test(nonce) || typeof publicKeyPem !== 'string' || !isNebulaPublicKey(publicKeyPem)) throw new Phase2Refused('malformed');
    const s = await prisma.vpnPendingEnrollment.findUnique({ where: { nonceHash: sha(nonce) }, include: { meshNode: true } });
    if (!s || s.status !== 'PENDING' || s.expiresAt <= now || s.pendingIp !== sourceIp || s.meshNode.status !== 'PENDING') throw new Phase2Refused('forbidden');
    // single use, atomically: a concurrent replay of the same nonce loses here
    const won = await prisma.vpnPendingEnrollment.updateMany({
      where: { id: s.id, status: 'PENDING', pendingIp: sourceIp, expiresAt: { gt: now } },
      data: { status: 'USED', usedAt: now, pendingIp: null },
    });
    if (won.count !== 1) throw new Phase2Refused('forbidden');
    const vpn = await readyVpn();
    const range = parseCidr(vpn.cidr)!;
    const certPem = await signPublicKey({ name: s.meshNode.name, address: `${s.meshNode.meshIp}/${range.prefix}`, groups: [MACHINE_GROUP], duration: NODE_DURATION, ca: vpn.ca, publicKeyPem });
    const info = await certInfo(certPem);
    // the throwaway dies now; a cert this machine got earlier (relaunch) too — one live cert per machine
    await blocklist([s.throwawayFingerprint, s.meshNode.certFingerprint ?? ''],
      [prisma.meshNode.update({ where: { id: s.meshNodeId }, data: { certFingerprint: info.fingerprint, certExpiresAt: info.notAfter } })]);
    console.log(`[VPN] Machine "${s.meshNode.name}" enrolled with its own key (throwaway revoked).`);
    return certPem;
  }

  /** Expire stale sessions (release their address) and prune the blocklist of long-expired throwaways. */
  async sweep(now = new Date()): Promise<{ expired: number; pruned: number }> {
    const expired = (await prisma.vpnPendingEnrollment.updateMany({ where: { status: 'PENDING', expiresAt: { lte: now } }, data: { status: 'EXPIRED', pendingIp: null } })).count;
    const old = await prisma.vpnPendingEnrollment.findMany({ where: { expiresAt: { lt: new Date(now.getTime() - PRUNE_AFTER_MS) } }, select: { throwawayFingerprint: true } });
    const stale = new Set(old.map((s) => s.throwawayFingerprint));
    const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' }, select: { blocklist: true } });
    const kept = (vpn?.blocklist ?? []).filter((fp) => !stale.has(fp));
    const pruned = (vpn?.blocklist.length ?? 0) - kept.length;
    if (pruned > 0) {
      await prisma.vpnSettings.update({ where: { id: 'vpn' }, data: { blocklist: kept } });
      await vpnService.reload().catch((e) => console.error('[VPN] Blocklist pruned but Nebula not signalled:', (e as Error).message));
    }
    return { expired, pruned };
  }

  /** State of a machine's latest throwaway session (null = none). */
  async latest(meshNodeId: string, now = new Date()): Promise<ThrowawayView | null> {
    const s = await prisma.vpnPendingEnrollment.findFirst({ where: { meshNodeId }, orderBy: { createdAt: 'desc' } });
    if (!s) return null;
    const status: ThrowawayState = s.status === 'PENDING' && s.expiresAt <= now ? 'EXPIRED' : s.status;
    return { sessionId: s.id, status, expiresAt: s.expiresAt, pendingIp: s.pendingIp };
  }

  startSweep(intervalMs = 60_000): NodeJS.Timeout {
    const timer = setInterval(() => { this.sweep().catch((e) => console.error('[VPN] Throwaway sweep failed:', (e as Error).message)); }, intervalMs);
    timer.unref();
    return timer;
  }
}

export default new ThrowawayService();
