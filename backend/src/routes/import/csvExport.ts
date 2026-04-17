import { Router } from 'express';
import { parseFilters, fetchDomainsWithRoutes } from './exportShared.js';

const router = Router();

/** CSV-escape a cell value (double-quote and escape inner quotes). */
function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Export configuration as CSV — flat table of routes. Suitable for Excel/Sheets. */
router.get('/csv/export', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const domains = await fetchDomainsWithRoutes(filters);

    const headers = [
      'domain', 'subdomain', 'fullDomain', 'routeName', 'target',
      'pathPrefix', 'tlsEnabled', 'websocket', 'certResolver',
      'serviceName', 'serviceHost', 'servicePort', 'serviceProtocol', 'serviceType',
      'environment', 'tags', 'healthEndpoint',
      'provider', 'certificateType', 'traefik',
    ];

    const rows: string[] = [headers.join(',')];

    for (const domain of domains) {
      if (domain.routes.length === 0) continue;
      for (const route of domain.routes) {
        const fullDomain = route.subdomain === '@' ? domain.name : `${route.subdomain}.${domain.name}`;
        const cells = [
          domain.name,
          route.subdomain,
          fullDomain,
          route.name || '',
          route.serviceUrl,
          route.pathPrefix || '',
          route.tlsEnabled ? 'true' : 'false',
          route.websocket ? 'true' : 'false',
          route.certResolver || '',
          route.service?.name || '',
          route.service?.host || '',
          route.service?.port ?? '',
          route.service?.protocol || '',
          route.service?.type || '',
          route.service?.environment || '',
          route.service?.tags.join(';') || '',
          route.service?.healthEndpoint || '',
          domain.provider,
          domain.certificateType,
          domain.traefik?.name || '',
        ].map(csvCell);
        rows.push(cells.join(','));
      }
    }

    res.type('text/csv').send(rows.join('\n'));
  } catch (error) {
    console.error('CSV export error:', error);
    res.status(500).json({ error: 'Export failed: ' + (error as Error).message });
  }
});

export default router;
