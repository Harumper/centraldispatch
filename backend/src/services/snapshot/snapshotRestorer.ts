/**
 * Unified snapshot restorer — single entry point for every source of truth:
 * backup files, YAML/JSON imports, future encrypted tarballs.
 *
 * Walks a `SnapshotPayload` in topological order and delegates each record to
 * a typed restorer in `recordRestorers.ts`. Matching rules live in
 * `matching.ts` so duplication is impossible.
 *
 * Guarantees (fresh-database restore is THE scenario snapshots exist for):
 *  - inter-entity FKs are resolved by natural name through `ids`, never by
 *    reinjecting the source database's UUIDs;
 *  - instances are created parent-first, with a fixup pass for children listed
 *    before their parent;
 *  - the whole walk runs in ONE interactive transaction: any failure rolls
 *    everything back, there is no partial state. Side effects a transaction
 *    cannot undo (certificate files) run only after the commit.
 *  - a non-empty target database is refused unless `confirmed` (the UI warns
 *    and asks); a dry run never writes and never needs confirmation.
 */
import prisma from '../../config/database.js';
import {
  restoreInstance, restoreBackend, restoreDomain, restoreService,
  restoreRoute, fixupParents,
} from './recordRestorers.js';
import { restoreDnsRecord, restoreMiddlewarePreset } from './recordRestorersDns.js';
import {
  restoreUser, restoreOvhCredential, restoreLocalCertificate, restoreDynHostConfig,
} from './recordRestorersFull.js';
import {
  emptyStats, type SnapshotPayload, type RestoreOptions, type SnapshotRestoreStats, type Db, type RestoreIdMaps,
} from './types.js';

const TX_TIMEOUT_MS = 120_000;
const TX_MAX_WAIT_MS = 10_000;

export interface DbOccupancy { instances: number; domains: number; services: number; routes: number }

/** Thrown when the target database is not empty and the caller did not confirm. */
export class RestoreConfirmationRequiredError extends Error {
  readonly requiresConfirmation = true;
  constructor(readonly existing: DbOccupancy) {
    super(`Target database is not empty (${existing.instances} instances, ${existing.domains} domains, ${existing.services} services, ${existing.routes} routes). A restore is designed for an empty database; confirm to proceed anyway.`);
    this.name = 'RestoreConfirmationRequiredError';
  }
}

export async function getDbOccupancy(db: Db = prisma): Promise<DbOccupancy> {
  const [instances, domains, services, routes] = await Promise.all([
    db.traefikInstance.count(), db.domain.count(), db.service.count(), db.route.count(),
  ]);
  return { instances, domains, services, routes };
}

interface Ctx {
  options: RestoreOptions;
  counter: { created: number; skipped: number };
  ids: RestoreIdMaps;
  db: Db;
  deferred: Array<() => Promise<void>>;
  pendingParents: Array<{ childId: string; parentName: string | null; parentId: string | null }>;
}

const hasParent = (raw: Record<string, unknown>): boolean => !!(raw.parentName || raw.parentId);

async function walk(payload: SnapshotPayload, opts: RestoreOptions, db: Db, deferred: Array<() => Promise<void>>): Promise<SnapshotRestoreStats> {
  const stats = emptyStats();
  const ids: RestoreIdMaps = {
    domains: new Map(), services: new Map(), instances: new Map(), ovhCredentials: new Map(),
  };
  const pendingParents: Ctx['pendingParents'] = [];
  const mkCtx = (counter: Ctx['counter']): Ctx => ({ options: opts, counter, ids, db, deferred, pendingParents });

  for (const raw of payload.users || []) await restoreUser(raw, mkCtx(stats.users));
  for (const raw of payload.ovhCredentials || []) await restoreOvhCredential(raw, mkCtx(stats.ovhCredentials));

  // Parent-first: masters (no parent) before dispatchers, then link any child
  // whose parent was still unknown when it was created.
  const instances = [...(payload.instances || [])].sort((a, b) => Number(hasParent(a)) - Number(hasParent(b)));
  for (const raw of instances) stats.entryPoints.created += await restoreInstance(raw, mkCtx(stats.instances));
  if (!opts.dryRun) await fixupParents(mkCtx(stats.instances));

  for (const raw of payload.backends || []) await restoreBackend(raw, mkCtx(stats.backends));
  for (const raw of payload.domains || []) await restoreDomain(raw, mkCtx(stats.domains));
  for (const raw of payload.dnsRecords || []) await restoreDnsRecord(raw, mkCtx(stats.dnsRecords));
  for (const raw of payload.localCertificates || []) await restoreLocalCertificate(raw, mkCtx(stats.localCertificates));
  for (const raw of payload.dynhostConfigs || []) await restoreDynHostConfig(raw, mkCtx(stats.dynhostConfigs));
  for (const raw of payload.services || []) await restoreService(raw, mkCtx(stats.services));
  for (const raw of payload.middlewarePresets || []) await restoreMiddlewarePreset(raw, mkCtx(stats.middlewarePresets));
  for (const raw of payload.routes || []) await restoreRoute(raw, mkCtx(stats.routes));

  return stats;
}

/**
 * Restore a snapshot payload into the database, atomically.
 *
 * Idempotent in merge mode: running it twice on the same payload produces the
 * same DB state, with every second-run record reported as `skipped`.
 */
export async function restoreSnapshot(
  payload: SnapshotPayload,
  options: RestoreOptions = {}
): Promise<SnapshotRestoreStats> {
  const opts: RestoreOptions = {
    strategy: 'merge',
    dryRun: options.dryRun ?? false,
    confirmed: options.confirmed ?? false,
    defaultTraefikId: options.defaultTraefikId ?? null,
  };

  if (!opts.dryRun && !opts.confirmed) {
    const existing = await getDbOccupancy();
    if (existing.instances + existing.domains + existing.services + existing.routes > 0) {
      throw new RestoreConfirmationRequiredError(existing);
    }
  }

  const deferred: Array<() => Promise<void>> = [];
  const stats = await prisma.$transaction(
    (tx) => walk(payload, opts, tx, deferred),
    { timeout: TX_TIMEOUT_MS, maxWait: TX_MAX_WAIT_MS }
  );
  for (const run of deferred) await run(); // committed → safe to touch the disk
  return stats;
}
