/**
 * Unified `/api/snapshots` REST surface — replaces the legacy `/api/system/backups`
 * endpoints. The old endpoints stay online as deprecated aliases but every
 * operation ultimately routes through this service now.
 */
import { Router, raw } from 'express';
import { RestoreConfirmationRequiredError } from '../services/snapshot/snapshotRestorer.js';
import snapshotService from '../services/snapshotService.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { CreateSnapshotSchema, RestoreSnapshotSchema } from '../schemas/snapshot.js';
import type { SnapshotLevel } from '../services/snapshot/types.js';

const router = Router();

const VALID_LEVELS: ReadonlyArray<SnapshotLevel> = ['metadata', 'config', 'full'];

function parseLevel(raw: unknown): SnapshotLevel | undefined {
  if (typeof raw !== 'string') return undefined;
  return (VALID_LEVELS as readonly string[]).includes(raw) ? raw as SnapshotLevel : undefined;
}

const isValidName = (name: string): boolean => /^[\w\-.]+\.tar\.gz$/.test(name);

router.get('/', requirePermission('backup:read'), async (req, res) => {
  try {
    const level = parseLevel(req.query.level);
    const items = await snapshotService.list(level);
    res.json(items);
  } catch (error) {
    console.error('[snapshots] list failed:', error);
    res.status(500).json({ error: 'Failed to list snapshots' });
  }
});

router.post('/', requirePermission('backup:write'), validateBody(CreateSnapshotSchema), async (req, res) => {
  try {
    const level = (req.body.level as SnapshotLevel | undefined) || 'full';
    const userId = req.session?.user?.id || null;
    const created = await snapshotService.create({ level, source: 'manual', createdBy: userId });
    res.status(201).json(created);
  } catch (error) {
    console.error('[snapshots] create failed:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

router.get('/:name', requirePermission('backup:read'), async (req, res) => {
  try {
    const { name } = req.params;
    if (!isValidName(name)) return res.status(400).json({ error: 'Invalid snapshot name' });
    const item = await snapshotService.get(name);
    if (!item) return res.status(404).json({ error: 'Snapshot not found' });
    res.json(item);
  } catch (error) {
    console.error('[snapshots] get failed:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

router.get('/:name/download', requirePermission('backup:read'), async (req, res) => {
  try {
    const { name } = req.params;
    if (!isValidName(name)) return res.status(400).json({ error: 'Invalid snapshot name' });
    const p = await snapshotService.downloadPath(name);
    if (!p) return res.status(404).json({ error: 'Snapshot not found' });
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.sendFile(p);
  } catch (error) {
    console.error('[snapshots] download failed:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

router.post('/:name/restore', requirePermission('backup:write'), validateBody(RestoreSnapshotSchema), async (req, res) => {
  try {
    const { name } = req.params;
    if (!isValidName(name)) return res.status(400).json({ error: 'Invalid snapshot name' });
    const body = req.body as { dryRun?: boolean; strategy?: 'merge' | 'replace'; confirmed?: boolean };
    const userId = req.session?.user?.id || null;
    const result = await snapshotService.restore(
      name,
      { dryRun: body.dryRun === true, strategy: body.strategy || 'merge', confirmed: body.confirmed === true },
      userId
    );
    res.json(result);
  } catch (error) {
    if (error instanceof RestoreConfirmationRequiredError) {
      // Not a failure: the target DB is not empty and the caller must confirm.
      return res.status(409).json({ error: error.message, requiresConfirmation: true, existing: error.existing });
    }
    console.error('[snapshots] restore failed:', error);
    res.status(500).json({ error: 'Failed to restore: ' + (error as Error).message });
  }
});

router.delete('/:name', requirePermission('backup:write'), async (req, res) => {
  try {
    const { name } = req.params;
    if (!isValidName(name)) return res.status(400).json({ error: 'Invalid snapshot name' });
    const userId = req.session?.user?.id || null;
    const result = await snapshotService.delete(name, userId);
    res.json(result);
  } catch (error) {
    console.error('[snapshots] delete failed:', error);
    res.status(500).json({ error: 'Failed to delete' });
  }
});

/**
 * Upload a snapshot archive. Expects a raw `application/gzip` body; the
 * `X-Filename` header (or `filename` query param) carries the original
 * filename. Size capped at 50 MB.
 */
router.post(
  '/upload',
  requirePermission('backup:write'),
  raw({ type: 'application/gzip', limit: '50mb' }),
  async (req, res) => {
    try {
      const body = req.body as Buffer | undefined;
      if (!body || !Buffer.isBuffer(body) || body.length === 0) {
        return res.status(400).json({ error: 'Empty upload' });
      }
      const filename = (req.header('X-Filename') as string) || (req.query.filename as string) || `snapshot-upload-${Date.now()}.tar.gz`;
      const saved = await snapshotService.saveUpload(body, filename);
      res.status(201).json({ name: saved });
    } catch (error) {
      console.error('[snapshots] upload failed:', error);
      res.status(400).json({ error: (error as Error).message });
    }
  }
);

export default router;
