// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';

export type ExportDetail = 'minimal' | 'standard' | 'full';

export interface ExportFilters {
  traefikId?: string;
  domainId?: string;
  tag?: string;
  environment?: string;
  detail?: ExportDetail;
}

export interface DomainWithRoutes {
  id: string;
  name: string;
  description: string | null;
  provider: string;
  certificateType: string;
  certMode?: string;
  traefikId: string | null;
  autoSync: boolean;
  wildcardSans: string[];
  wwwRedirect: string;
  forceHttps: boolean;
  traefik: { id: string; name: string; role: string } | null;
  routes: Array<{
    id: string;
    name: string | null;
    subdomain: string;
    serviceName: string | null;
    serviceUrl: string;
    pathPrefix: string | null;
    tlsEnabled: boolean;
    websocket: boolean;
    certResolver: string | null;
    service: {
      id: string;
      name: string;
      environment: string | null;
      tags: string[];
      healthEndpoint: string | null;
      type: string;
      loadBalancer: boolean;
      lbStrategy: string | null;
      insecureSkipVerify: boolean;
      backends: Array<{
        port: number;
        protocol: string;
        weight: number | null;
        backend: { host: string; name: string } | null;
      }>;
    } | null;
  }>;
}

const VALID_DETAILS: readonly ExportDetail[] = ['minimal', 'standard', 'full'] as const;

/** Scheme of the primary (first) backend junction — the only place a scheme lives. */
export function primaryScheme(service: { backends: Array<{ protocol: string }> } | null | undefined): string {
  return service?.backends?.[0]?.protocol || '';
}

/**
 * The `insecureTransport` export option mirrors the service's REAL
 * insecureSkipVerify flag (what the generator emits as serversTransport), not
 * the backend scheme: an https backend with a valid cert is not "insecure".
 */
export function serviceSkipsVerify(service: { insecureSkipVerify?: boolean } | null | undefined): boolean {
  return service?.insecureSkipVerify === true;
}

/** Parse filters from query parameters. */
export function parseFilters(req: Request): ExportFilters {
  const q = req.query as Record<string, string | undefined>;
  const rawDetail = q.detail as ExportDetail | undefined;
  return {
    traefikId: q.traefikId || undefined,
    domainId: q.domainId || undefined,
    tag: q.tag || undefined,
    environment: q.environment || undefined,
    detail: rawDetail && VALID_DETAILS.includes(rawDetail) ? rawDetail : 'standard',
  };
}

/** Build a human-readable filter summary (for metadata headers). */
export function filtersToText(filters: ExportFilters): string {
  const parts: string[] = [];
  if (filters.traefikId) parts.push(`traefikId=${filters.traefikId}`);
  if (filters.domainId) parts.push(`domainId=${filters.domainId}`);
  if (filters.tag) parts.push(`tag=${filters.tag}`);
  if (filters.environment) parts.push(`environment=${filters.environment}`);
  return parts.length ? parts.join(' · ') : 'none';
}

/** Fetch domains with routes applying filters. Tag/env filters are applied post-query on routes. */
export async function fetchDomainsWithRoutes(filters: ExportFilters): Promise<DomainWithRoutes[]> {
  const where: Prisma.DomainWhereInput = {};
  if (filters.traefikId) where.traefikId = filters.traefikId;
  if (filters.domainId) where.id = filters.domainId;

  const domains = await prisma.domain.findMany({
    where,
    orderBy: { name: 'asc' },
    include: {
      traefik: { select: { id: true, name: true, role: true } },
      routes: {
        orderBy: { subdomain: 'asc' },
        include: {
          service: {
            select: {
              id: true, name: true, environment: true,
              tags: true, healthEndpoint: true, type: true,
              loadBalancer: true, lbStrategy: true, insecureSkipVerify: true,
              backends: {
                select: {
                  port: true, protocol: true, weight: true,
                  backend: { select: { host: true, name: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!filters.tag && !filters.environment) return domains as DomainWithRoutes[];

  return (domains as DomainWithRoutes[])
    .map(d => ({
      ...d,
      routes: d.routes.filter(r => {
        if (filters.tag && !r.service?.tags.includes(filters.tag)) return false;
        if (filters.environment && r.service?.environment !== filters.environment) return false;
        return true;
      }),
    }))
    .filter(d => d.routes.length > 0 || filters.domainId === d.id);
}
