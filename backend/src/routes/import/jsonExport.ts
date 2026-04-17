import { Router } from 'express';
import { parseFilters, fetchDomainsWithRoutes } from './exportShared.js';

const router = Router();

/** Export configuration as JSON — full structured format for tooling / backups. */
router.get('/json/export', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const domains = await fetchDomainsWithRoutes(filters);

    const output = {
      exportedAt: new Date().toISOString(),
      version: '2.0',
      filter: Object.values(filters).some(v => v) ? filters : null,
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
