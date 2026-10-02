// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { parseFilters, fetchDomainsWithRoutes, type ExportDetail } from './exportShared.js';

const router = Router();

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Columns for each detail level. */
const COLUMNS: Record<ExportDetail, string[]> = {
  minimal: ['fullDomain', 'target'],
  standard: [
    'domain', 'subdomain', 'fullDomain', 'routeName', 'target',
    'pathPrefix', 'environment', 'tags', 'provider',
  ],
  full: [
    'domain', 'subdomain', 'fullDomain', 'routeName', 'target',
    'pathPrefix', 'tlsEnabled', 'websocket', 'certResolver',
    'serviceName', 'serviceHost', 'servicePort', 'serviceProtocol', 'serviceType',
    'environment', 'tags', 'healthEndpoint',
    'provider', 'certificateType', 'traefik',
  ],
};

/** Export configuration as CSV — honours detail level (minimal/standard/full). */
router.get('/csv/export', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const detail = filters.detail || 'standard';
    const columns = COLUMNS[detail];
    const domains = await fetchDomainsWithRoutes(filters);

    const rows: string[] = [columns.join(',')];

    for (const domain of domains) {
      if (domain.routes.length === 0) continue;
      for (const route of domain.routes) {
        const fullDomain = route.subdomain === '@' ? domain.name : `${route.subdomain}.${domain.name}`;
        const rowData: Record<string, string | number | null | undefined> = {
          domain: domain.name,
          subdomain: route.subdomain,
          fullDomain,
          routeName: route.name || '',
          target: route.serviceUrl,
          pathPrefix: route.pathPrefix || '',
          tlsEnabled: route.tlsEnabled ? 'true' : 'false',
          websocket: route.websocket ? 'true' : 'false',
          certResolver: route.certResolver || '',
          serviceName: route.service?.name || '',
          serviceHost: route.service?.backends?.[0]?.backend?.host || '',
          servicePort: route.service?.backends?.[0]?.port ?? '',
          serviceProtocol: route.service?.backends?.[0]?.protocol || '',
          serviceType: route.service?.type || '',
          environment: route.service?.environment || '',
          tags: route.service?.tags.join(';') || '',
          healthEndpoint: route.service?.healthEndpoint || '',
          provider: domain.provider,
          certificateType: domain.certificateType,
          traefik: domain.traefik?.name || '',
        };
        rows.push(columns.map(c => csvCell(rowData[c])).join(','));
      }
    }

    res.type('text/csv').send(rows.join('\n'));
  } catch (error) {
    console.error('CSV export error:', error);
    res.status(500).json({ error: 'Export failed: ' + (error as Error).message });
  }
});

export default router;
