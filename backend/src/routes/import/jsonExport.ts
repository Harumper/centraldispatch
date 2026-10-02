// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { parseFilters, fetchDomainsWithRoutes, primaryScheme, type DomainWithRoutes, type ExportDetail } from './exportShared.js';

const router = Router();

/** Reduce a domain to only the fields matching the requested detail level. */
function projectDomain(d: DomainWithRoutes, detail: ExportDetail): Record<string, unknown> {
  const routes = d.routes.map(r => projectRoute(r, detail));
  if (detail === 'minimal') return { name: d.name, routes };
  if (detail === 'standard') {
    return {
      name: d.name,
      description: d.description,
      provider: d.provider,
      certificateType: d.certificateType,
      certMode: d.certMode,
      traefikId: d.traefikId,
      routes,
    };
  }
  return { ...d, routes };
}

function projectRoute(r: DomainWithRoutes['routes'][number], detail: ExportDetail): Record<string, unknown> {
  if (detail === 'minimal') {
    return { subdomain: r.subdomain, serviceUrl: r.serviceUrl };
  }
  if (detail === 'standard') {
    return {
      name: r.name,
      subdomain: r.subdomain,
      serviceUrl: r.serviceUrl,
      pathPrefix: r.pathPrefix,
      tlsEnabled: r.tlsEnabled,
      websocket: r.websocket,
      service: r.service ? {
        name: r.service.name,
        protocol: primaryScheme(r.service),
        insecureSkipVerify: r.service.insecureSkipVerify,
        environment: r.service.environment,
        tags: r.service.tags,
        healthEndpoint: r.service.healthEndpoint,
      } : null,
    };
  }
  return r;
}

/** Export configuration as JSON — honours detail level (minimal/standard/full). */
router.get('/json/export', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const detail = filters.detail || 'standard';
    const domains = await fetchDomainsWithRoutes(filters);

    const projected = domains.map(d => projectDomain(d, detail));

    const output = {
      exportedAt: new Date().toISOString(),
      version: '2.0',
      detail,
      filter: Object.entries(filters).some(([k, v]) => k !== 'detail' && v) ? filters : null,
      stats: {
        domains: domains.length,
        routes: domains.reduce((sum, d) => sum + d.routes.length, 0),
      },
      domains: projected,
    };

    res.type('application/json').send(JSON.stringify(output, null, 2));
  } catch (error) {
    console.error('JSON export error:', error);
    res.status(500).json({ error: 'Export failed: ' + (error as Error).message });
  }
});

export default router;
