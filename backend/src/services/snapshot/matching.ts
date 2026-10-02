// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Standardized matching rules used across the snapshot system.
 *
 * One rule per record type keeps merge semantics consistent between backup
 * restore and import flows.
 */
import prisma from '../../config/database.js';
import type { Backend, Domain, Route, Service, TraefikInstance, MiddlewarePreset } from '@prisma/client';
import type { Db } from './types.js';

export async function findInstanceByName(name: string, db: Db = prisma): Promise<TraefikInstance | null> {
  if (!name) return null;
  return db.traefikInstance.findFirst({ where: { name } });
}

export async function findDomainByName(name: string, db: Db = prisma): Promise<Domain | null> {
  if (!name) return null;
  return db.domain.findUnique({ where: { name } });
}

export async function findBackendByHost(host: string, db: Db = prisma): Promise<Backend | null> {
  if (!host) return null;
  return db.backend.findUnique({ where: { host } });
}

/**
 * Service is matched by name first. If no name-match, we attempt a soft match
 * by primary backend (host+port) to avoid duplicates from legacy imports that
 * auto-generated service names.
 */
export async function findServiceByIdentity(
  name: string,
  primaryBackend?: { host?: string; port?: number },
  db: Db = prisma
): Promise<Service | null> {
  if (name) {
    const byName = await db.service.findFirst({ where: { name } });
    if (byName) return byName;
  }
  if (primaryBackend?.host && primaryBackend.port) {
    const svc = await db.service.findFirst({
      where: {
        backends: {
          some: {
            port: primaryBackend.port,
            backend: { host: primaryBackend.host },
          },
        },
      },
    });
    if (svc) return svc;
  }
  return null;
}

/** Route is uniquely identified inside a domain by (subdomain, pathPrefix). */
export async function findRouteByIdentity(
  domainId: string,
  subdomain: string,
  pathPrefix: string | null,
  db: Db = prisma
): Promise<Route | null> {
  return db.route.findFirst({
    where: {
      domainId,
      subdomain,
      pathPrefix: pathPrefix || null,
    },
  });
}

export async function findMiddlewarePresetByName(name: string, db: Db = prisma): Promise<MiddlewarePreset | null> {
  if (!name) return null;
  return db.middlewarePreset.findUnique({ where: { name } });
}

/** Sanitize an auto-generated backend name from a host string. */
export function sanitizeBackendName(host: string): string {
  return `auto-${host.replace(/[^a-zA-Z0-9-]/g, '-')}`.slice(0, 60);
}
