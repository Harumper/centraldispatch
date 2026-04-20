/**
 * Standardized matching rules used across the snapshot system.
 *
 * One rule per record type keeps merge semantics consistent between backup
 * restore and import flows.
 */
import prisma from '../../config/database.js';
import type { Backend, Domain, Route, Service, TraefikInstance, MiddlewarePreset } from '@prisma/client';

export async function findInstanceByName(name: string): Promise<TraefikInstance | null> {
  if (!name) return null;
  return prisma.traefikInstance.findFirst({ where: { name } });
}

export async function findDomainByName(name: string): Promise<Domain | null> {
  if (!name) return null;
  return prisma.domain.findUnique({ where: { name } });
}

export async function findBackendByHost(host: string): Promise<Backend | null> {
  if (!host) return null;
  return prisma.backend.findUnique({ where: { host } });
}

/**
 * Service is matched by name first. If no name-match, we attempt a soft match
 * by primary backend (host+port) to avoid duplicates from legacy imports that
 * auto-generated service names.
 */
export async function findServiceByIdentity(
  name: string,
  primaryBackend?: { host?: string; port?: number }
): Promise<Service | null> {
  if (name) {
    const byName = await prisma.service.findFirst({ where: { name } });
    if (byName) return byName;
  }
  if (primaryBackend?.host && primaryBackend.port) {
    const svc = await prisma.service.findFirst({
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
  pathPrefix: string | null
): Promise<Route | null> {
  return prisma.route.findFirst({
    where: {
      domainId,
      subdomain,
      pathPrefix: pathPrefix || null,
    },
  });
}

export async function findMiddlewarePresetByName(name: string): Promise<MiddlewarePreset | null> {
  if (!name) return null;
  return prisma.middlewarePreset.findUnique({ where: { name } });
}

/** Sanitize an auto-generated backend name from a host string. */
export function sanitizeBackendName(host: string): string {
  return `auto-${host.replace(/[^a-zA-Z0-9-]/g, '-')}`.slice(0, 60);
}
