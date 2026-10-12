// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * /api/cert-manager/master — lot UI-2b: the Master's TLS source seen and switched from the UI. What a
 * switch would do and why it is refused now (the preflight, the CLI's guards, the same texts), the
 * acme.json import previewed (dry run); the switch and the import themselves are jobs the API runs,
 * reserved to an administrator.
 */
import { Router, type Response } from 'express';
import prisma from '../config/database.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { adminOnly } from '../middleware/adminOnly.js';
import { masterFilesPreflight } from '../services/certSocle/master/preflight.js';
import { enableRefusal, disableRefusal } from '../services/certSocle/master/masterSwitch.js';
import { importSummary, requestApiJob } from '../services/certManager/masterJobs.js';
import { ActionRefused } from '../services/certManager/uiActions.js';
import { API_JOB_KINDS } from '../services/certManager/jobRunner.js';

export const masterRouter = Router();

function failed(res: Response, error: unknown, what: string) {
  if (error instanceof ActionRefused) return res.status(error.status).json({ error: error.message, code: error.code });
  console.error(`[CertMasterRoute] ${what}:`, (error as Error).message);
  return res.status(500).json({ error: `Failed: ${what}` });
}

masterRouter.get('/master', requirePermission('settings:read'), async (_req, res) => {
  try {
    const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
    const [preflight, enable, disable, job] = await Promise.all([
      masterFilesPreflight(), enableRefusal({ refuseIfAlready: true }), disableRefusal({ refuseIfAlready: true }),
      prisma.certJob.findFirst({ where: { kind: { in: API_JOB_KINDS } }, orderBy: { createdAt: 'desc' } }),
    ]);
    const refusal = (r: typeof enable) => (r ? { code: r.code, refused: r.refused } : null);
    res.json({ masterTlsSource: s?.masterTlsSource ?? 'TRAEFIK_ACME', preflight, enable: refusal(enable), disable: refusal(disable), lastJob: job });
  } catch (error) { return failed(res, error, 'master status'); }
});

masterRouter.get('/master/import-preview', requirePermission('settings:write'), adminOnly('import the Master\'s certificates'), async (_req, res) => {
  try { res.json(await importSummary(false)); } catch (error) { return failed(res, error, 'import preview'); }
});

masterRouter.post('/master/enable', requirePermission('settings:write'), adminOnly('switch the Master\'s TLS source'), async (req, res) => {
  try {
    const r = await enableRefusal({ refuseIfAlready: true });
    if (r) return res.status(409).json({ error: r.refused, code: r.code, preflight: r.preflight ?? null });
    res.status(202).json(await requestApiJob('MASTER_ENABLE', req.session?.user?.id ?? 'ui'));
  } catch (error) { return failed(res, error, 'enable'); }
});

masterRouter.post('/master/disable', requirePermission('settings:write'), adminOnly('switch the Master\'s TLS source'), async (req, res) => {
  try {
    const r = await disableRefusal({ refuseIfAlready: true });
    if (r) return res.status(409).json({ error: r.refused, code: r.code });
    res.status(202).json(await requestApiJob('MASTER_DISABLE', req.session?.user?.id ?? 'ui'));
  } catch (error) { return failed(res, error, 'disable'); }
});

masterRouter.post('/master/import', requirePermission('settings:write'), adminOnly('import the Master\'s certificates'), async (req, res) => {
  try { res.status(202).json(await requestApiJob('ACME_IMPORT', req.session?.user?.id ?? 'ui')); } catch (error) { return failed(res, error, 'import'); }
});
