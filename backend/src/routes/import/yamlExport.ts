import { Router } from 'express';
import yaml from 'js-yaml';
import { parseFilters, filtersToText, fetchDomainsWithRoutes, type DomainWithRoutes } from './exportShared.js';

const router = Router();

type RouteForExport = DomainWithRoutes['routes'][number];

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
    const filters = parseFilters(req);
    const domains = await fetchDomainsWithRoutes(filters);

    const totalRoutes = domains.reduce((sum, d) => sum + d.routes.length, 0);
    const now = new Date().toISOString();

    let output = '';
    output += '# ==========================================================\n';
    output += '# CentralDispatch — Configuration Export\n';
    output += '# ==========================================================\n';
    output += `# Exported at: ${now}\n`;
    output += `# Domains:     ${domains.length}\n`;
    output += `# Routes:      ${totalRoutes}\n`;
    output += `# Filter:      ${filtersToText(filters)}\n`;
    output += '# ==========================================================\n\n';

    if (domains.length === 0) {
      output += '# No domains match the export criteria.\n';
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

export default router;
