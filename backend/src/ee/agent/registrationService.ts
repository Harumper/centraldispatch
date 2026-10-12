// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — registration, on the model of the VPN throwaway enrollment: an admin
 * mints a one-time nonce for a Backend (only its SHA-256 is kept; 15 min; a new one supersedes the
 * previous), the agent generates its key ON the backend and sends nonce + CSR; CD signs a client
 * certificate bound to the backend's consumer. Single use, every refusal the same (no oracle). The
 * agent attaches to the existing Backend concept (LAN or VPN remote backend): one agent per backend,
 * identity = a CertConsumer with `backendId` (its broker perimeter, its revocation).
 */
import { createHash, randomBytes } from 'node:crypto';
import prisma from '../../config/database.js';
import { hashSecret, newSecret } from '../delegation/certBroker/consumerToken.js';
import { ensureAgentPki, signAgentCsr } from './agentPki.js';
import { agentPort, REGISTRATION_TTL_MS } from './agentConstants.js';
import { cut } from './agentRegistry.js';

export class RegistrationRefused extends Error { constructor() { super('registration refused'); } }
export class BackendNotFoundError extends Error {}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const NONCE = /^[A-Za-z0-9_-]{43}$/;

/** Where agents dial CD (AGENT_PUBLIC_URL, else SERVER_HOST:AGENT_PORT). */
export const agentPublicUrl = () => process.env.AGENT_PUBLIC_URL || `https://${process.env.SERVER_HOST || 'traefik-manager-api'}:${agentPort()}`;

async function consumerFor(backend: { id: string; name: string }) {
  const existing = await prisma.certConsumer.findUnique({ where: { backendId: backend.id }, select: { id: true } });
  if (existing) return existing;
  // the broker Basic secret is never used by an agent (it is authenticated by its certificate): a random, discarded one
  return prisma.certConsumer.create({ data: { name: `agent:${backend.name}`, tokenHash: hashSecret(newSecret()), custody: 'ISOLATED', backendId: backend.id }, select: { id: true } });
}

export interface MintedRegistration { consumerId: string; url: string; caPem: string; nonce: string; expiresAt: Date; command: string }

export async function mint(backendId: string): Promise<MintedRegistration> {
  const backend = await prisma.backend.findUnique({ where: { id: backendId }, select: { id: true, name: true } });
  if (!backend) throw new BackendNotFoundError(backendId);
  return mintFor((await consumerFor(backend)).id);
}

/** A one-time registration for an existing agent identity (a backend's, or a Master standby host's — étape 5). */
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

/** The agent's registration: nonce (single use) + CSR made on the backend → its client certificate. */
export async function register(body: { token?: unknown; csr?: unknown }): Promise<{ consumerId: string; certPem: string; caPem: string }> {
  const token = typeof body.token === 'string' ? body.token : '';
  const csr = typeof body.csr === 'string' ? body.csr : '';
  if (!NONCE.test(token) || csr.length > 8192) throw new RegistrationRefused();
  const row = await prisma.agentRegistration.findUnique({ where: { nonceHash: sha256(token) } });
  if (!row || row.status !== 'PENDING' || row.expiresAt <= new Date()) throw new RegistrationRefused();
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
