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

async function upsertBackendByHost(host: string): Promise<string> {
  const existing = await prisma.backend.findUnique({ where: { host } });
  if (existing) return existing.id;
  const created = await prisma.backend.create({
    data: { name: sanitizeName(host), host, tags: ['auto-created'] },
  });
  return created.id;
}

async function upsertBackendFromUrl(url: string): Promise<{ backendId: string; port: number; protocol: string } | null> {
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
  const backendId = await upsertBackendByHost(host);
  return { backendId, port, protocol };
}

/**
 * Takes raw `backends` input from a service create/update payload and
 * returns a list of junction rows ready to be inserted.
 */
export async function normalizeBackends(inputs: unknown): Promise<NormalizedJunction[]> {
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
      const backendId = await upsertBackendByHost(item.host);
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
      const parsed = await upsertBackendFromUrl(item.url);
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
