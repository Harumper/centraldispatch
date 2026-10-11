// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { safeHostName } from '../../services/traefik/dispatcherTls/masterPassthrough.js';
import yaml from 'js-yaml';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import dnsService from '../../services/dnsService.js';
import { ServiceType, Prisma } from '@prisma/client';
import {
  groupEntriesByDomain,
  buildSummary,
  type ImportResults,
  type ParsedEntry,
  type YamlEntry
} from './yamlParsingHelpers.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { findServiceByIdentity } from '../../services/snapshot/matching.js';
import { upsertBackendForHost } from '../../services/snapshot/recordRestorers.js';

const router = Router();

/**
 * Process a single domain group — create/find the domain,
 * then iterate its entries to create services and routes.
 */
async function processDomainGroup(
  domainName: string,
  entries: ParsedEntry[],
  traefikId: string | undefined,
  dryRun: boolean,
  results: ImportResults
): Promise<void> {
  const isLocal = dnsService.isLocalDomain(domainName);

  let domain = await prisma.domain.findUnique({
    where: { name: domainName }
  });

  if (!domain) {
    if (dryRun) {
      results.domains.push({
        name: domainName,
        isLocal,
        provider: isLocal ? 'LOCAL' : 'MANUAL',
        certificateType: 'LETSENCRYPT',
        wouldCreate: true,
        dryRun: true
      });
    } else {
      const provider = isLocal ? 'LOCAL' : 'MANUAL';
      const certType = 'LETSENCRYPT';

      domain = await prisma.domain.create({
        data: {
          name: domainName,
          description: 'Imported from YAML',
          provider,
          certificateType: certType,
          traefikId: traefikId || null
        }
      });

      if (isLocal) {
        try {
          await dnsService.setupLocalDomain(domainName);
        } catch (e) {
          console.error('Error setting up local domain:', e);
        }
      }

      results.domains.push({
        name: domainName,
        id: domain.id,
        isLocal,
        created: true
      });
    }
  } else {
    results.domains.push({
      name: domainName,
      id: domain.id,
      isLocal,
      created: false,
      existing: true
    });
  }

  for (const entry of entries) {
    await processEntry(entry, domain, isLocal, dryRun, results);
  }
}

/**
 * Process a single YAML entry — create/find the service, then
 * create the route if it doesn't already exist.
 */
async function processEntry(
  entry: ParsedEntry,
  domain: { id: string; name: string } | null,
  isLocal: boolean,
  dryRun: boolean,
  results: ImportResults
): Promise<void> {
  let service = await findServiceByIdentity(entry.name, {
    host: entry.targetInfo.host,
    port: entry.targetInfo.port,
  });

  if (!service && !dryRun) {
    const backendId = await upsertBackendForHost(entry.targetInfo.host);
    service = await prisma.service.create({
      data: {
        name: entry.name,
        description: `Backend for ${entry.fullDomain}`,
        type: entry.targetInfo.protocol.toUpperCase() as ServiceType,
        // `option: insecureTransport` in the YAML → skip backend cert verification.
        insecureSkipVerify: entry.insecure,
        backends: {
          create: [{
            backendId,
            port: entry.targetInfo.port,
            protocol: entry.targetInfo.protocol,
            weight: 1,
          }],
        },
      },
    });

    results.services.push({
      name: entry.name,
      id: service.id,
      host: entry.targetInfo.host,
      port: entry.targetInfo.port,
      created: true
    });
  } else if (service) {
    results.services.push({
      name: entry.name,
      id: service?.id,
      host: entry.targetInfo.host,
      port: entry.targetInfo.port,
      created: false,
      existing: true
    });
  }

  const existingRoute = domain
    ? await prisma.route.findFirst({
        where: {
          domainId: domain.id,
          subdomain: entry.subdomain || '@'
        }
      })
    : null;

  if (existingRoute) {
    results.skipped.push({
      name: entry.name,
      domain: entry.fullDomain,
      reason: 'Route already exists'
    });
    return;
  }

  if (!dryRun && domain) {
    // TLS enabled (Let's Encrypt)
    const routeData: Prisma.RouteUncheckedCreateInput = {
      name: entry.name,
      domainId: domain.id,
      serviceId: service?.id,
      subdomain: entry.subdomain || '@',
      serviceUrl: entry.target,
      serviceName: entry.name,
      tlsEnabled: true,
      websocket: entry.websocket || false,
      // Only set certResolver for public domains
      certResolver: !isLocal ? 'letsencrypt' : undefined
    };

    const route = await prisma.route.create({ data: routeData });

    results.routes.push({
      name: entry.name,
      id: route.id,
      domain: entry.fullDomain,
      target: entry.target,
      created: true
    });
  } else if (dryRun) {
    results.routes.push({
      name: entry.name,
      domain: entry.fullDomain,
      target: entry.target,
      dryRun: true
    });
  }
}

export interface YamlImportOutcome {
  status: number;
  body: Record<string, unknown>;
}

/** Core YAML import — parses, validates, and processes. Returns a status+body to send. */
export async function runYamlImport(
  config: string,
  traefikId: string | undefined,
  dryRun: boolean,
  userId: string | undefined
): Promise<YamlImportOutcome> {
  if (!config) return { status: 400, body: { error: 'Config YAML is required' } };

  let parsed: Record<string, YamlEntry>;
  try {
    parsed = yaml.load(config) as Record<string, YamlEntry>;
  } catch (e: unknown) {
    return { status: 400, body: { error: 'Invalid YAML: ' + (e as Error).message } };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { status: 400, body: { error: 'YAML must be an object with route definitions' } };
  }

  const results: ImportResults = { domains: [], services: [], routes: [], errors: [], skipped: [] };
  const domainGroups = groupEntriesByDomain(parsed, results);

  // Lot C2: lower-cased (one domain per name, whatever the case in the YAML), then validated — these
  // names end up in Traefik rules (Host, HostSNIRegexp).
  const groups = new Map<string, ParsedEntry[]>();
  for (const [raw, entries] of Object.entries(domainGroups)) {
    const domainName = raw.trim().toLowerCase().replace(/\.$/, '');
    if (!safeHostName(domainName)) return { status: 400, body: { error: `Invalid domain name in import: "${raw}"` } };
    groups.set(domainName, [...(groups.get(domainName) ?? []), ...entries]);
  }

  for (const [domainName, entries] of groups) {
    await processDomainGroup(domainName, entries, traefikId, dryRun, results);
  }

  if (!dryRun) {
    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'Import',
      resourceId: 'yaml-import',
      resourceName: 'YAML Import',
      newState: {
        domainsCreated: results.domains.filter((d) => d.created).length,
        servicesCreated: results.services.filter((s) => s.created).length,
        routesCreated: results.routes.filter((r) => r.created).length,
      },
      userId,
    });
  }

  return {
    status: 200,
    body: { success: true, dryRun, summary: buildSummary(results), details: results },
  };
}

/**
 * Import routes from YAML configuration
 */
router.post('/yaml', requirePermission('import:write'), async (req, res) => {
  try {
    const { config, traefikId, dryRun = false } = req.body;
    const outcome = await runYamlImport(config, traefikId, dryRun, req.session?.user?.id);
    res.status(outcome.status).json(outcome.body);
  } catch (error: unknown) {
    console.error('Import error:', error);
    res.status(500).json({ error: 'Import failed: ' + (error as Error).message });
  }
});

/**
 * Preview import without making changes
 */
router.post('/yaml/preview', requirePermission('import:write'), async (req, res) => {
  req.body.dryRun = true;
  const originalJson = res.json.bind(res);
  res.json = (data: Record<string, unknown>) => originalJson({ ...data, preview: true });

  return (router as unknown as { handle: (req: unknown, res: unknown, next: () => void) => void }).handle(req, res, () => {});
});

export default router;
