// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared helpers — normalize backends input into junction rows.
 *
 * Three input shapes are accepted:
 *   { backendId, port, protocol?, weight? }   reference an existing Backend
 *   { host,      port, protocol?, weight? }   "Quick IP": upsert a Backend
 *                                              tagged auto-created from the host
 *   { url,                       weight? }    legacy YAML/JSON import shape
 */
import prisma from '../../config/database.js';

export interface LegacyBackendInput {
  url: string;
  weight?: number;
}

export interface NewBackendInput {
  backendId: string;
  port: number;
  protocol?: string;
  weight?: number;
}

export interface QuickHostBackendInput {
  host: string;
  port: number;
  protocol?: string;
  weight?: number;
  ephemeral?: boolean;
}

export type BackendInput = LegacyBackendInput | NewBackendInput | QuickHostBackendInput;

export interface NormalizedJunction {
  backendId: string;
  port: number;
  protocol: string;
  weight: number;
}

function sanitizeName(host: string): string {
  return `auto-${host.replace(/[^a-zA-Z0-9-]/g, '-')}`.slice(0, 60);
}

function defaultPortFor(protocol: string): number {
  if (protocol === 'https') return 443;
  if (protocol === 'http') return 80;
  return 0;
}

async function upsertBackendByHost(host: string, ephemeral = false, onCreated?: (id: string) => Promise<void>): Promise<string> {
  const existing = await prisma.backend.findUnique({ where: { host } });
  if (existing) return existing.id;
  const created = await prisma.backend.create({
    data: {
      name: sanitizeName(host),
      host,
      ephemeral,
      tags: ephemeral ? ['auto-created', 'ephemeral'] : ['auto-created'],
    },
  });
  await onCreated?.(created.id); // P1 v2: a scoped operator gets FULL on the backend its entry just created
  return created.id;
}

/**
 * Delete every ephemeral Backend no longer referenced by any service.
 * Called after a junction is removed so one-off endpoints (iDRAC, IPMI, …)
 * clean themselves up once they are no longer in use.
 *
 * SAFETY — this is delete logic, so the guarantees are explicit:
 * - It is a SINGLE conditional `deleteMany`, i.e. atomic at the SQL-statement
 *   level: the "is it referenced?" test IS the WHERE clause (`services: none`
 *   → `NOT EXISTS` sub-query), evaluated inside the same statement. There is no
 *   read-then-delete gap to race.
 * - `ephemeral: true` lives in the WHERE and is NOT bypassable: a normal
 *   backend can never match, so it is never touched.
 * - `services: { none: {} }` deletes only when ZERO junctions remain, so a
 *   backend still shared by another service survives (proven by runtime test).
 *   The count is over the raw junction relation, independent of the list's
 *   ephemeral-masking filter.
 * - Concurrency backstop: ServiceBackend.backend is `onDelete: Restrict`
 *   (schema.prisma) — the DB refuses to delete a backend that gained a junction,
 *   so a racing attach can only fail the ATTACH (transient FK error), never
 *   orphan a junction.
 * Isolation: ReadCommitted (Prisma default) is sufficient given the above; the
 * only residual race needs concurrent attach of the same one-off host at the
 * same instant — out of scenario for iDRAC/IPMI endpoints. Serializable was
 * judged over-dimensioned (adds retry-on-serialization-failure for a
 * non-existent threat at this scale).
 */
export async function cleanupOrphanEphemeralBackends(): Promise<number> {
  const { count } = await prisma.backend.deleteMany({
    where: { ephemeral: true, services: { none: {} } },
  });
  if (count > 0) {
    console.log(`[Backends] Cleaned up ${count} orphan ephemeral backend(s)`);
  }
  return count;
}

async function upsertBackendFromUrl(url: string, onCreated?: (id: string) => Promise<void>): Promise<{ backendId: string; port: number; protocol: string } | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const protocol = parsed.protocol.replace(':', '') || 'http';
  const host = parsed.hostname;
  const port = parsed.port ? parseInt(parsed.port, 10) : defaultPortFor(protocol);
  if (!host || !port) return null;
  const backendId = await upsertBackendByHost(host, false, onCreated);
  return { backendId, port, protocol };
}

/**
 * G2 — the target a scoped operator writes in a route URL (a route linked to an existing service, an edited serviceUrl):
 * an unknown host becomes a backend row granted FULL to it (onCreated), as POST /api/backends does — visible on its
 * grants, governed by them from then on. No junction: a TCP / UDP route serves its serviceUrl, not the junctions.
 */
export async function upsertRouteTarget(url: string, onCreated: (id: string) => Promise<void>): Promise<void> {
  await upsertBackendFromUrl(url, onCreated);
}

/**
 * Takes raw `backends` input from a service create/update payload and
 * returns a list of junction rows ready to be inserted.
 */
export async function normalizeBackends(inputs: unknown, opts: { onCreated?: (backendId: string) => Promise<void> } = {}): Promise<NormalizedJunction[]> {
  if (!Array.isArray(inputs)) return [];
  const out: NormalizedJunction[] = [];

  for (const raw of inputs) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<LegacyBackendInput & NewBackendInput & QuickHostBackendInput>;

    // 1. Reference to a managed Backend
    if (item.backendId && typeof item.port === 'number') {
      out.push({
        backendId: item.backendId,
        port: item.port,
        protocol: item.protocol || 'http',
        weight: item.weight || 1
      });
      continue;
    }

    // 2. Quick IP — upsert a Backend tagged auto-created
    if (item.host && typeof item.port === 'number') {
      const backendId = await upsertBackendByHost(item.host, item.ephemeral === true, opts.onCreated);
      out.push({
        backendId,
        port: item.port,
        protocol: item.protocol || 'http',
        weight: item.weight || 1,
      });
      continue;
    }

    // 3. Legacy YAML/JSON URL — upsert from full URL
    if (item.url) {
      const parsed = await upsertBackendFromUrl(item.url, opts.onCreated);
      if (parsed) {
        out.push({
          backendId: parsed.backendId,
          port: parsed.port,
          protocol: parsed.protocol,
          weight: item.weight || 1
        });
      }
    }
  }

  // Deduplicate on (backendId, port) — keep first
  const seen = new Set<string>();
  return out.filter((j) => {
    const key = `${j.backendId}:${j.port}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
