// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — the entry point: issue a name set and store it. Gated by the issuer flag,
 * rate-limited (per domain / name set / consumer) BEFORE anything reaches the ACME server, every
 * attempt logged (the limits count them). CD-issued certificates are CENTRAL (CD holds the key,
 * encrypted); ISOLATED rows come from consumers in later lots. Nothing here touches the Master.
 */
import prisma from '../../config/database.js';
import { issueCertificate, type IssuerPorts } from './issuer.js';
import { normalizeNames, nameKeyOf, baseDomainOf } from './certNames.js';
import { acmeDirectory, issuerEnabled, IssuerDisabledError } from './certDirectory.js';
import { countAttempts, rateLimitReason, logAttempt, RateLimitedError } from './rateLimit.js';
import { saveIssued, type Challenge, type Custody } from './certStore.js';
import { buildAcmeOrderPort } from './acmeOrder.js';
import { buildDnsPort } from './dnsPort.js';
import { prismaHttp01Port } from './http01.js';
import { refreshMasterTls } from './master/masterTls.js';
import { refreshDispatcherTls } from '../traefik/dispatcherTls/refresh.js';
import { certAgentHooks } from '../../eeRegistry.js';
import { withIssuanceLock } from './issuanceLock.js';
import { engineLocal, isCertManager } from '../certManager/role.js';
import { enqueueCertJob, waitForJob } from '../certManager/certJobs.js';

/** A certificate stored while a request waited counts as fresh when it is valid this much longer. */
const FRESH_FOR_MS = 30 * 86_400_000;
/** An issuance asked of the cert-manager: DNS propagation (≤ 3 min) + order + a queue ahead of it. */
const REMOTE_ISSUE_TIMEOUT_MS = 10 * 60_000;

export interface IssueRequest { names: string[]; challenge?: Challenge; custody?: Custody; consumerId?: string | null }
/** Injectable for tests and the Pebble bench (the ports) — production passes nothing. */
export interface IssuanceDeps { ports?: Partial<IssuerPorts>; directory?: string; pollTimeoutMs?: number; pollIntervalMs?: number }

export interface IssuedSummary { id: string; names: string[]; directory: string; custody: string; fingerprint: string; notAfter: Date }

const summary = (row: { id: string; names: string[]; directory: string; custody: string; fingerprint: string; notAfter: Date }): IssuedSummary =>
  ({ id: row.id, names: row.names, directory: row.directory, custody: row.custody, fingerprint: row.fingerprint, notAfter: row.notAfter });

/**
 * Serialized (issuanceLock.ts) and idempotent: a set issued by another caller while this one waited is
 * returned, not re-issued. Lot CM: outside the cert-manager the request becomes an ISSUE job it runs
 * (the API never issues itself); injected ports (tests, the Pebble bench) keep it in-process.
 */
export async function issueAndStore(req: IssueRequest, deps: IssuanceDeps = {}): Promise<IssuedSummary> {
  if (!issuerEnabled()) throw new IssuerDisabledError();
  if (!engineLocal() && !deps.ports) return issueViaCertManager(req);
  const directory = deps.directory ?? acmeDirectory();
  const names = normalizeNames(req.names);
  const nameKey = nameKeyOf(names);
  const custody: Custody = req.custody ?? 'CENTRAL';
  const queuedAt = new Date();
  return withIssuanceLock(async () => {
    const fresh = await prisma.issuedCertificate.findUnique({ where: { nameKey_directory_owner: { nameKey, directory, owner: req.consumerId ?? '' } } });
    if (fresh && fresh.updatedAt >= queuedAt && fresh.custody === custody && fresh.notAfter > new Date(Date.now() + FRESH_FOR_MS)) {
      console.log(`[Certs] ${nameKey} was issued while this request waited — reused, not re-issued`);
      return summary(fresh);
    }
    return issueLocked(req, deps, { directory, names, nameKey, custody });
  });
}

async function issueViaCertManager(req: IssueRequest): Promise<IssuedSummary> {
  const job = await enqueueCertJob('ISSUE', { names: req.names, challenge: req.challenge ?? 'DNS01', custody: req.custody ?? 'CENTRAL', consumerId: req.consumerId ?? null }, 'api');
  const done = await waitForJob(job.id, REMOTE_ISSUE_TIMEOUT_MS);
  const r = done.result as unknown as IssuedSummary;
  return { ...r, notAfter: new Date(r.notAfter) };
}

async function issueLocked(req: IssueRequest, deps: IssuanceDeps, k: { directory: string; names: string[]; nameKey: string; custody: Custody }): Promise<IssuedSummary> {
  const { directory, names, nameKey, custody } = k;
  const challenge: Challenge = req.challenge ?? 'DNS01';
  const consumerId = req.consumerId ?? null;
  const known = (await prisma.domain.findMany({ select: { name: true } })).map((d) => d.name);
  const baseDomain = baseDomainOf(names, known);

  const refused = rateLimitReason(await countAttempts({ baseDomain, nameKey, directory, consumerId }), baseDomain);
  if (refused) throw new RateLimitedError(refused);

  const ports: IssuerPorts = {
    acme: deps.ports?.acme ?? await buildAcmeOrderPort(directory),
    dns: deps.ports?.dns ?? (challenge === 'DNS01' ? await buildDnsPort() : undefined),
    http: deps.ports?.http ?? prismaHttp01Port(),
    sleep: deps.ports?.sleep,
  };
  let result: { certificate: string; privateKey: string };
  try {
    result = await issueCertificate(ports, {
      names, challenge: challenge === 'DNS01' ? 'dns-01' : 'http-01',
      pollTimeoutMs: deps.pollTimeoutMs, pollIntervalMs: deps.pollIntervalMs, log: (m) => console.log(m),
    });
  } catch (error) {
    await logAttempt({ nameKey, baseDomain, directory, consumerId, ok: false, error: (error as Error).message });
    throw error;
  }
  const row = await saveIssued({ names, directory, challenge, custody, certificate: result.certificate, privateKey: custody === 'CENTRAL' ? result.privateKey : null, consumerId });
  await logAttempt({ nameKey, baseDomain, directory, consumerId, ok: true });
  // Lot 2: a Master serving CD's certificates picks the new one up (new file name → tls.yml → hot reload).
  await refreshMasterTls().catch((e) => console.error('[Certs] Master tls.yml refresh failed:', (e as Error).message));
  if (!isCertManager()) { // lot CM: in the cert-manager these follow from the API (certFollower.ts: Docker and the agent channel live there)
    await refreshDispatcherTls().catch((e) => console.error('[Certs] Dispatcher refresh failed:', (e as Error).message)); // lot 5: CENTRAL Dispatchers
    if (consumerId && custody === 'CENTRAL') await certAgentHooks()?.certificateStored(consumerId).catch((e) => console.error('[Certs] agent push failed:', (e as Error).message)); // lot 6b
  }
  console.log(`[Certs] issued ${nameKey} (${challenge}, ${custody}) until ${row.notAfter.toISOString()} — ${directory}`);
  return summary(row);
}
