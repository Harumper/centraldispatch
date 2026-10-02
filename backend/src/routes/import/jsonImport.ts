// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import yaml from 'js-yaml';
import { requirePermission } from '../../middleware/roleAuth.js';
import { runYamlImport } from './yamlImport.js';

const router = Router();

interface JsonRoute {
  name?: string | null;
  subdomain: string;
  serviceUrl: string;
  pathPrefix?: string | null;
  websocket?: boolean;
  service?: { protocol?: string | null; insecureSkipVerify?: boolean | null; backends?: Array<{ protocol?: string | null }> } | null;
}

interface JsonDomain {
  name: string;
  routes?: JsonRoute[];
}

interface JsonExport {
  version?: string;
  domains?: JsonDomain[];
}

/** Convert structured JSON export back into a flat YAML entry map. */
function jsonToFlat(data: JsonExport): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const domain of data.domains || []) {
    for (const route of domain.routes || []) {
      const fullDomain = route.subdomain === '@' ? domain.name : `${route.subdomain}.${domain.name}`;
      const key = route.name || fullDomain.replace(/\./g, '_');
      const entry: Record<string, unknown> = {
        domain: fullDomain,
        target: route.serviceUrl,
      };
      if (route.pathPrefix) entry.pathPrefix = route.pathPrefix;
      if (route.websocket) entry.websocket = true;
      // Exports ≥ this version carry the real flag. Older files only had the scheme
      // (standard: `protocol`, full: backends[]) — keep that heuristic as fallback.
      const flag = route.service?.insecureSkipVerify;
      const insecure = typeof flag === 'boolean'
        ? flag
        : route.service?.protocol === 'https' || !!route.service?.backends?.some(b => b.protocol === 'https');
      if (insecure) entry.option = 'insecureTransport';
      out[key] = entry;
    }
  }
  return out;
}

/** Import configuration from structured JSON (as produced by /json/export). */
router.post('/json', requirePermission('import:write'), async (req, res) => {
  try {
    const body = req.body as { config?: unknown; traefikId?: string; dryRun?: boolean };
    if (!body.config) return res.status(400).json({ error: 'JSON config is required' });

    let data: JsonExport;
    try {
      data = typeof body.config === 'string' ? JSON.parse(body.config) : (body.config as JsonExport);
    } catch (e) {
      return res.status(400).json({ error: 'Invalid JSON: ' + (e as Error).message });
    }

    if (!data.domains || !Array.isArray(data.domains)) {
      return res.status(400).json({ error: 'JSON must contain a "domains" array (use /json/export format)' });
    }

    const flat = jsonToFlat(data);
    const yamlConfig = yaml.dump(flat, { indent: 2, lineWidth: -1, noRefs: true });

    const outcome = await runYamlImport(yamlConfig, body.traefikId, body.dryRun === true, req.session?.user?.id);
    res.status(outcome.status).json(outcome.body);
  } catch (error) {
    console.error('JSON import error:', error);
    res.status(500).json({ error: 'Import failed: ' + (error as Error).message });
  }
});

export default router;
