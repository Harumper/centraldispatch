/**
 * Unified snapshot restorer — single entry point for every source of truth:
 * backup files, YAML/JSON imports, future encrypted tarballs.
 *
 * Walks a `SnapshotPayload` in topological order and delegates each record to
 * a typed restorer in `recordRestorers.ts`. Matching rules live in
 * `matching.ts` so duplication is impossible.
 */
import {
  restoreInstance, restoreBackend, restoreDomain, restoreService,
  restoreRoute, restoreMiddlewarePreset,
} from './recordRestorers.js';
import {
  restoreUser, restoreOvhCredential, restoreLocalCertificate, restoreDynHostConfig,
} from './recordRestorersFull.js';
import { emptyStats, type SnapshotPayload, type RestoreOptions, type SnapshotRestoreStats } from './types.js';

interface Ctx {
  options: RestoreOptions;
  counter: { created: number; updated: number; skipped: number };
  ids: { domains: Map<string, string>; services: Map<string, string> };
}

/**
 * Restore a snapshot payload into the database.
 *
 * The function is idempotent in merge mode: running it twice on the same
 * payload produces the same DB state, with every second-run record reported
 * as `skipped`.
 */
export async function restoreSnapshot(
  payload: SnapshotPayload,
  options: RestoreOptions = {}
): Promise<SnapshotRestoreStats> {
  const opts: RestoreOptions = {
    strategy: options.strategy || 'merge',
    dryRun: options.dryRun ?? false,
    defaultTraefikId: options.defaultTraefikId ?? null,
  };

  const stats = emptyStats();
  const ids = { domains: new Map<string, string>(), services: new Map<string, string>() };

  const mkCtx = (counter: Ctx['counter']): Ctx => ({ options: opts, counter, ids });

  for (const raw of payload.users || []) {
    await restoreUser(raw, { options: opts, counter: stats.users });
  }
  for (const raw of payload.ovhCredentials || []) {
    await restoreOvhCredential(raw, { options: opts, counter: stats.ovhCredentials });
  }
  for (const raw of payload.instances || []) {
    await restoreInstance(raw, mkCtx(stats.instances));
  }
  for (const raw of payload.backends || []) {
    await restoreBackend(raw, mkCtx(stats.backends));
  }
  for (const raw of payload.domains || []) {
    await restoreDomain(raw, mkCtx(stats.domains));
  }
  for (const raw of payload.localCertificates || []) {
    await restoreLocalCertificate(raw, { options: opts, counter: stats.localCertificates });
  }
  for (const raw of payload.dynhostConfigs || []) {
    await restoreDynHostConfig(raw, { options: opts, counter: stats.dynhostConfigs });
  }
  for (const raw of payload.services || []) {
    await restoreService(raw, mkCtx(stats.services));
  }
  for (const raw of payload.middlewarePresets || []) {
    await restoreMiddlewarePreset(raw, mkCtx(stats.middlewarePresets));
  }
  for (const raw of payload.routes || []) {
    await restoreRoute(raw, mkCtx(stats.routes));
  }

  return stats;
}
