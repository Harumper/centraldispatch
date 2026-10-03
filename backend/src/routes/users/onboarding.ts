// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Guided tour completion, per user (mounted under /api/users, behind the auth gate):
 *   POST /me/onboarding-done — the signed-in user finished the tour or chose "Don't show again".
 * Skip / Esc / reload never call it, so the tour stays re-offerable. Idempotent: the first date is kept.
 */
import { Router } from 'express';
import prisma from '../../config/database.js';

const router = Router();

router.post('/me/onboarding-done', async (req, res) => {
  const dbUserId = req.session?.user?.dbUserId;
  if (!dbUserId) return res.status(400).json({ error: 'No user account for this session', code: 'NO_ACCOUNT' });
  try {
    await prisma.user.updateMany({ where: { id: dbUserId, onboardingDoneAt: null }, data: { onboardingDoneAt: new Date() } });
    res.json({ success: true });
  } catch (error) {
    console.error('[Onboarding] completion failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to record the guided tour completion' });
  }
});

export default router;
