// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Topology events — one internal bus telling the UI "something in the topology changed, refetch".
 *
 * Fed by the Prisma query extension in config/database.ts (every write on a topology model)
 * plus two explicit touches for state that never goes through Prisma (canvas JSON, container
 * recreate/update jobs). Coarse by design: the event carries the touched MODEL names, never
 * business payload — the client invalidates its queries and refetches.
 *
 * Two guards keep it quiet:
 *  - coalescing: writes within COALESCE_MS collapse into one event (a deploy = N writes = 1 event);
 *  - timestamp-only updates are ignored: the sweeps (backend reachability every 5 min, service
 *    health every 30 s, cert / split-DNS) rewrite `lastCheckedAt`-like fields on every tick even
 *    when nothing changed; only a substantive field (status, reachable, certCheckStatus…) counts.
 */
import { EventEmitter } from 'events';

export const TOPOLOGY_MODELS: ReadonlySet<string> = new Set(['TraefikInstance', 'Domain', 'Service', 'Route', 'Backend', 'ServiceBackend', 'EntryPoint']);
/** Pure bookkeeping timestamps (schema DateTime fields that never carry state). certNotAfter / archivedAt DO carry state and are not here. */
export const TIMESTAMP_ONLY_FIELDS: ReadonlySet<string> = new Set(['createdAt', 'updatedAt', 'lastConfigAppliedAt', 'lastSyncAt', 'localCheckedAt', 'certCheckedAt', 'lastCheckedAt', 'lastHealthCheck']);
const WRITE_OPERATIONS: ReadonlySet<string> = new Set(['create', 'createMany', 'createManyAndReturn', 'update', 'updateMany', 'updateManyAndReturn', 'upsert', 'delete', 'deleteMany']);
export const COALESCE_MS = 300;

export interface TopologyEvent { models: string[]; writes: number; at: number }

/** Decide whether a Prisma operation is a substantive topology write. Pure. */
export function isTopologyWrite(model: string | undefined, operation: string, args: unknown): boolean {
  if (!model || !TOPOLOGY_MODELS.has(model) || !WRITE_OPERATIONS.has(operation)) return false;
  if (operation !== 'update' && operation !== 'updateMany' && operation !== 'updateManyAndReturn') return true;
  const data = (args as { data?: Record<string, unknown> } | undefined)?.data;
  if (!data || typeof data !== 'object') return true;
  const keys = Object.keys(data);
  if (keys.length === 0) return false;
  return keys.some(k => !TIMESTAMP_ONLY_FIELDS.has(k));
}

export class TopologyEmitter extends EventEmitter {
  private pending = new Set<string>();
  private writes = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly coalesceMs: number = COALESCE_MS) { super(); }

  /** Record a write on `model`; the event fires once the quiet window has elapsed. */
  touch(model: string): void {
    this.pending.add(model);
    this.writes += 1;
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), this.coalesceMs);
    this.timer.unref?.();
  }

  /** Emit what is pending now (tests, shutdown). */
  flush(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.pending.size === 0) return;
    const event: TopologyEvent = { models: [...this.pending].sort(), writes: this.writes, at: Date.now() };
    this.pending.clear();
    this.writes = 0;
    this.emit('topology', event);
  }

  onTopology(listener: (e: TopologyEvent) => void): () => void {
    this.on('topology', listener);
    return () => { this.off('topology', listener); };
  }
}

export const topologyEvents = new TopologyEmitter();
