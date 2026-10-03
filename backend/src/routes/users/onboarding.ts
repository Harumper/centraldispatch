// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Guided tour completion, per user (mounted under /api/users, behind the auth gate):
 *   POST /me/onboarding-done — the signed-in user finished the tour or chose "Don't show again".
 *   POST /me/checklist-hidden — the signed-in user hid the first-steps checklist (separate flag).
 * Skip / Esc / reload never call it, so the tour stays re-offerable. Idempotent: the first date is kept.
 */
import { Router } from 'express';
import prisma from '../../config/database.js';

const router = Router();

router.post('/me/onboarding-done', async (req, res) => {
  const dbUserId = req.session?.user?.dbUserId;
  if (!dbUserId) return res.status(400).json({ error: 'No user account for this session', code: 'NO_ACCOUNT' });
  try {
    await stampOnce(dbUserId, 'onboardingDoneAt');
    res.json({ success: true });
  } catch (error) {
    console.error('[Onboarding] completion failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to record the guided tour completion' });
  }
});

/** Stamps a per-user onboarding flag once (first date kept). */
async function stampOnce(dbUserId: string, field: 'onboardingDoneAt' | 'checklistHiddenAt'): Promise<void> {
  await prisma.user.updateMany({ where: { id: dbUserId, [field]: null }, data: { [field]: new Date() } });
}

router.post('/me/checklist-hidden', async (req, res) => {
  const dbUserId = req.session?.user?.dbUserId;
  if (!dbUserId) return res.status(400).json({ error: 'No user account for this session', code: 'NO_ACCOUNT' });
  try {
    await stampOnce(dbUserId, 'checklistHiddenAt');
    res.json({ success: true });
  } catch (error) {
    console.error('[Onboarding] checklist hide failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to hide the checklist' });
  }
});

export default router;
