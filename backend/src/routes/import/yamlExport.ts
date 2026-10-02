// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import yaml from 'js-yaml';
import { parseFilters, filtersToText, fetchDomainsWithRoutes, serviceSkipsVerify, type DomainWithRoutes, type ExportDetail } from './exportShared.js';

const router = Router();

type RouteForExport = DomainWithRoutes['routes'][number];

/** Build the YAML body for a single domain's routes, filtered by detail level. */
function buildDomainYaml(domainName: string, routes: RouteForExport[], detail: ExportDetail): string {
  const entries: Record<string, unknown> = {};
  for (const route of routes) {
    const fullDomain = route.subdomain === '@' ? domainName : `${route.subdomain}.${domainName}`;
    const key = route.name || route.serviceName || fullDomain.replace(/\./g, '_');
    const entry: Record<string, unknown> = {
      domain: fullDomain,
      target: route.serviceUrl,
    };
    if (detail === 'minimal') { entries[key] = entry; continue; }

    if (route.pathPrefix) entry.pathPrefix = route.pathPrefix;
    if (serviceSkipsVerify(route.service)) entry.option = 'insecureTransport';
    if (route.service?.environment) entry.environment = route.service.environment;
    if (route.service?.tags.length) entry.tags = route.service.tags;
    if (route.service?.healthEndpoint) entry.healthEndpoint = route.service.healthEndpoint;

    if (detail === 'full') {
      entry.tlsEnabled = route.tlsEnabled;
      if (route.websocket) entry.websocket = true;
      if (route.certResolver) entry.certResolver = route.certResolver;
      if (route.service) {
        const backends = route.service.backends.map(j => ({
          name: j.backend?.name,
          host: j.backend?.host,
          port: j.port,
          protocol: j.protocol,
          ...(j.weight ? { weight: j.weight } : {}),
        }));
        const svcEntry: Record<string, unknown> = {
          name: route.service.name,
          type: route.service.type,
        };
        if (route.service.loadBalancer) {
          svcEntry.loadBalancer = true;
          if (route.service.lbStrategy) svcEntry.lbStrategy = route.service.lbStrategy;
          svcEntry.backends = backends;
        } else if (backends.length > 0) {
          const first = backends[0];
          svcEntry.host = first.host;
          svcEntry.port = first.port;
          svcEntry.protocol = first.protocol;
        }
        entry.service = svcEntry;
      }
    }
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

    const detail = filters.detail || 'standard';
    let output = '';
    if (detail !== 'minimal') {
      output += '# ==========================================================\n';
      output += '# CentralDispatch — Configuration Export\n';
      output += '# ==========================================================\n';
      output += `# Exported at: ${now}\n`;
      output += `# Detail:      ${detail}\n`;
      output += `# Domains:     ${domains.length}\n`;
      output += `# Routes:      ${totalRoutes}\n`;
      output += `# Filter:      ${filtersToText(filters)}\n`;
      output += '# ==========================================================\n\n';
    }

    if (domains.length === 0) {
      output += '# No domains match the export criteria.\n';
      res.type('text/yaml').send(output);
      return;
    }

    for (const domain of domains) {
      if (detail !== 'minimal') {
        output += '# ----------------------------------------------------------\n';
        output += `# Domain: ${domain.name}\n`;
        if (domain.description) output += `#   ${domain.description}\n`;
        let meta = `# Provider: ${domain.provider}`;
        if (domain.certificateType) meta += ` · Cert: ${domain.certificateType}`;
        if (domain.traefik) meta += ` · Traefik: ${domain.traefik.name}`;
        output += `${meta}\n`;
        output += `# Routes: ${domain.routes.length}\n`;
        output += '# ----------------------------------------------------------\n';
      }
      if (domain.routes.length === 0) {
        if (detail !== 'minimal') output += '# (no routes defined)\n\n';
        continue;
      }
      output += buildDomainYaml(domain.name, domain.routes, detail);
      output += '\n';
    }

    res.type('text/yaml').send(output);
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({ error: 'Export failed: ' + (error as Error).message });
  }
});

export default router;
