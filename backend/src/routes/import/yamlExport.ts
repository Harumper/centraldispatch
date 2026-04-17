import { Router } from 'express';
import yaml from 'js-yaml';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';

const router = Router();

interface RouteForExport {
  name: string | null;
  subdomain: string;
  serviceName: string | null;
  serviceUrl: string;
  pathPrefix: string | null;
  service: {
    name: string;
    protocol: string | null;
    environment: string | null;
    tags: string[];
    healthEndpoint: string | null;
  } | null;
}

/** Build the YAML body for a single domain's routes. */
function buildDomainYaml(domainName: string, routes: RouteForExport[]): string {
  const entries: Record<string, unknown> = {};
  for (const route of routes) {
    const fullDomain = route.subdomain === '@' ? domainName : `${route.subdomain}.${domainName}`;
    const key = route.name || route.serviceName || fullDomain.replace(/\./g, '_');
    const entry: Record<string, unknown> = {
      domain: fullDomain,
      target: route.serviceUrl,
    };
    if (route.pathPrefix) entry.pathPrefix = route.pathPrefix;
    if (route.service?.protocol === 'https') entry.option = 'insecureTransport';
    if (route.service?.environment) entry.environment = route.service.environment;
    if (route.service?.tags.length) entry.tags = route.service.tags;
    if (route.service?.healthEndpoint) entry.healthEndpoint = route.service.healthEndpoint;
    entries[key] = entry;
  }
  return yaml.dump(entries, { indent: 2, lineWidth: -1, noRefs: true });
}

/** Export configuration to YAML, grouped and commented per domain. */
router.get('/yaml/export', async (req, res) => {
  try {
    const { traefikId } = req.query;
    const where: Prisma.DomainWhereInput = {};
    if (traefikId) where.traefikId = traefikId as string;

    const domains = await prisma.domain.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        traefik: { select: { name: true } },
        routes: {
          orderBy: { subdomain: 'asc' },
          include: {
            service: {
              select: { name: true, protocol: true, environment: true, tags: true, healthEndpoint: true },
            },
          },
        },
      },
    });

    const totalRoutes = domains.reduce((sum, d) => sum + d.routes.length, 0);
    const now = new Date().toISOString();

    let output = '';
    output += '# ==========================================================\n';
    output += '# CentralDispatch — Configuration Export\n';
    output += '# ==========================================================\n';
    output += `# Exported at: ${now}\n`;
    output += `# Domains:     ${domains.length}\n`;
    output += `# Routes:      ${totalRoutes}\n`;
    if (traefikId) output += `# Filter:      traefikId=${traefikId}\n`;
    output += '# ==========================================================\n\n';

    if (domains.length === 0) {
      output += '# No domains to export.\n';
      res.type('text/yaml').send(output);
      return;
    }

    for (const domain of domains) {
      output += '# ----------------------------------------------------------\n';
      output += `# Domain: ${domain.name}\n`;
      if (domain.description) output += `#   ${domain.description}\n`;
      let meta = `# Provider: ${domain.provider}`;
      if (domain.certificateType) meta += ` · Cert: ${domain.certificateType}`;
      if (domain.traefik) meta += ` · Traefik: ${domain.traefik.name}`;
      output += `${meta}\n`;
      output += `# Routes: ${domain.routes.length}\n`;
      output += '# ----------------------------------------------------------\n';
      if (domain.routes.length === 0) {
        output += '# (no routes defined)\n\n';
        continue;
      }
      output += buildDomainYaml(domain.name, domain.routes);
      output += '\n';
    }

    res.type('text/yaml').send(output);
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({ error: 'Export failed: ' + (error as Error).message });
  }
});

/** Export configuration as JSON — full structured format for tooling / backups. */
router.get('/json/export', async (req, res) => {
  try {
    const { traefikId } = req.query;
    const where: Prisma.DomainWhereInput = {};
    if (traefikId) where.traefikId = traefikId as string;

    const domains = await prisma.domain.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        traefik: { select: { id: true, name: true, role: true } },
        routes: {
          orderBy: { subdomain: 'asc' },
          include: {
            service: { include: { backends: { include: { backend: true } } } },
          },
        },
      },
    });

    const output = {
      exportedAt: new Date().toISOString(),
      version: '2.0',
      filter: traefikId ? { traefikId } : null,
      stats: {
        domains: domains.length,
        routes: domains.reduce((sum, d) => sum + d.routes.length, 0),
      },
      domains,
    };

    res.type('application/json').send(JSON.stringify(output, null, 2));
  } catch (error) {
    console.error('JSON export error:', error);
    res.status(500).json({ error: 'Export failed: ' + (error as Error).message });
  }
});

export default router;
