// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import yaml from 'js-yaml';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { groupEntriesByDomain, type YamlEntry, type ImportResults } from './yamlParsingHelpers.js';

const router = Router();

interface DiffEntry {
  type: 'domain' | 'route';
  status: 'added' | 'removed' | 'modified' | 'unchanged';
  domain: string;
  route?: string;
  current?: string;
  incoming?: string;
}

interface DiffResult {
  summary: { added: number; removed: number; modified: number; unchanged: number };
  entries: DiffEntry[];
}

/** Diff the submitted YAML against current DB state. Returns per-route added/removed/modified. */
router.post('/diff', requirePermission('import:write'), async (req, res) => {
  try {
    const { config } = req.body as { config?: string };
    if (!config) return res.status(400).json({ error: 'YAML config is required' });

    let parsed: Record<string, YamlEntry>;
    try {
      parsed = yaml.load(config) as Record<string, YamlEntry>;
    } catch (e) {
      return res.status(400).json({ error: 'Invalid YAML: ' + (e as Error).message });
    }

    const scratch: ImportResults = { domains: [], services: [], routes: [], errors: [], skipped: [] };
    const incoming = groupEntriesByDomain(parsed, scratch);

    const incomingKey = (fullDomain: string): string => fullDomain.toLowerCase();

    const incomingMap = new Map<string, { target: string; domainName: string }>();
    for (const entries of Object.values(incoming)) {
      for (const entry of entries) {
        incomingMap.set(incomingKey(entry.fullDomain), { target: entry.target, domainName: entry.fullDomain });
      }
    }

    const domains = await prisma.domain.findMany({
      include: { routes: true },
    });

    const currentMap = new Map<string, { target: string; domainName: string }>();
    for (const d of domains) {
      for (const r of d.routes) {
        const full = r.subdomain === '@' ? d.name : `${r.subdomain}.${d.name}`;
        currentMap.set(incomingKey(full), { target: r.serviceUrl, domainName: full });
      }
    }

    const entries: DiffEntry[] = [];
    const allKeys = new Set([...currentMap.keys(), ...incomingMap.keys()]);
    for (const key of allKeys) {
      const cur = currentMap.get(key);
      const inc = incomingMap.get(key);
      const domainName = (cur || inc)!.domainName;
      if (cur && !inc) {
        entries.push({ type: 'route', status: 'removed', domain: domainName, current: cur.target });
      } else if (!cur && inc) {
        entries.push({ type: 'route', status: 'added', domain: domainName, incoming: inc.target });
      } else if (cur && inc && cur.target !== inc.target) {
        entries.push({ type: 'route', status: 'modified', domain: domainName, current: cur.target, incoming: inc.target });
      } else if (cur && inc) {
        entries.push({ type: 'route', status: 'unchanged', domain: domainName, current: cur.target });
      }
    }

    entries.sort((a, b) => a.domain.localeCompare(b.domain));

    const result: DiffResult = {
      summary: {
        added: entries.filter(e => e.status === 'added').length,
        removed: entries.filter(e => e.status === 'removed').length,
        modified: entries.filter(e => e.status === 'modified').length,
        unchanged: entries.filter(e => e.status === 'unchanged').length,
      },
      entries,
    };

    res.json(result);
  } catch (error) {
    console.error('Diff error:', error);
    res.status(500).json({ error: 'Diff failed: ' + (error as Error).message });
  }
});

export default router;
