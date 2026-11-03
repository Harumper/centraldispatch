// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Agent port — registration of a Master's standby host (étape 5), on the model of the VPN throwaway
 * enrollment: an admin adds a standby host, which mints a one-time nonce (only its SHA-256 is kept;
 * 15 min; a new one supersedes the previous); cd-agent generates its key ON the host and sends nonce + CSR;
 * CD signs a client certificate bound to the standby's identity. Single use, every refusal the same (no
 * oracle). Retrait de l'agent (lot 3): no backend agent any more — a nonce left for a backend's identity
 * is refused like any other.
 */
import { createHash, randomBytes } from 'node:crypto';
import prisma from '../../config/database.js';
import { ensureAgentPki, signAgentCsr } from './agentPki.js';
import { agentPort, REGISTRATION_TTL_MS } from './agentConstants.js';
import { cut } from './agentRegistry.js';

export class RegistrationRefused extends Error { constructor() { super('registration refused'); } }

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const NONCE = /^[A-Za-z0-9_-]{43}$/;

/** Where agents dial CD (AGENT_PUBLIC_URL, else SERVER_HOST:AGENT_PORT). */
export const agentPublicUrl = () => process.env.AGENT_PUBLIC_URL || `https://${process.env.SERVER_HOST || 'traefik-manager-api'}:${agentPort()}`;

export interface MintedRegistration { consumerId: string; url: string; caPem: string; nonce: string; expiresAt: Date; command: string }

/** A one-time registration for a Master standby host's identity (étape 5). */
export async function mintFor(consumerId: string): Promise<MintedRegistration> {
  const consumer = { id: consumerId };
  const { caCert } = await ensureAgentPki();
  await prisma.agentRegistration.updateMany({ where: { consumerId: consumer.id, status: 'PENDING' }, data: { status: 'SUPERSEDED' } });
  const nonce = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + REGISTRATION_TTL_MS);
  await prisma.agentRegistration.create({ data: { consumerId: consumer.id, nonceHash: sha256(nonce), expiresAt } });
  const url = agentPublicUrl();
  const ca = Buffer.from(caCert).toString('base64');
  return { consumerId: consumer.id, url, caPem: caCert, nonce, expiresAt, command: `sudo cd-agent register --url ${url} --ca ${ca} --token ${nonce}` };
}

/** The standby host's registration: nonce (single use) + CSR made on the host → its client certificate. */
export async function register(body: { token?: unknown; csr?: unknown }): Promise<{ consumerId: string; certPem: string; caPem: string }> {
  const token = typeof body.token === 'string' ? body.token : '';
  const csr = typeof body.csr === 'string' ? body.csr : '';
  if (!NONCE.test(token) || csr.length > 8192) throw new RegistrationRefused();
  const row = await prisma.agentRegistration.findUnique({ where: { nonceHash: sha256(token) }, include: { consumer: { select: { standbyHost: { select: { id: true } } } } } });
  if (!row || row.status !== 'PENDING' || row.expiresAt <= new Date()) throw new RegistrationRefused();
  if (!row.consumer.standbyHost) throw new RegistrationRefused(); // lot 3: a backend's former identity no longer enrolls
  const consumed = await prisma.agentRegistration.updateMany({ where: { id: row.id, status: 'PENDING' }, data: { status: 'USED', usedAt: new Date() } });
  if (consumed.count !== 1) throw new RegistrationRefused(); // raced: single use
  let signed: Awaited<ReturnType<typeof signAgentCsr>>;
  try { signed = await signAgentCsr(csr, row.consumerId); } catch { throw new RegistrationRefused(); }
  // a new registration is an explicit admin act: it replaces the previous certificate and lifts a revocation
  // lot C3: the previous certificate AND its rotation-overlap one stop opening the channel; a live one is cut
  await prisma.certConsumer.update({ where: { id: row.consumerId }, data: { agentFingerprint: signed.fingerprint, agentPrevFingerprint: null, agentCertExpiresAt: signed.notAfter, revokedAt: null } });
  cut(row.consumerId, 're-registered');
  const { caCert } = await ensureAgentPki();
  console.log(`[Agent] consumer ${row.consumerId} registered (certificate until ${signed.notAfter.toISOString()})`);
  return { consumerId: row.consumerId, certPem: signed.certPem, caPem: caCert };
}

/** Expired registrations are marked so (the nonce is useless anyway). */
export async function sweepRegistrations(now: Date = new Date()): Promise<number> {
  return (await prisma.agentRegistration.updateMany({ where: { status: 'PENDING', expiresAt: { lte: now } }, data: { status: 'EXPIRED' } })).count;
}
