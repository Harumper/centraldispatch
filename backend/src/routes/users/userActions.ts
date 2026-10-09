// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * User Action Routes — Update, Delete, Approve, Reject, Stats
 * Admin-only endpoints for user lifecycle management
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import { USER_PUBLIC_SELECT } from './userSelect.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { clientRoleProblem, CLIENT_ROLE_MESSAGE } from '../../utils/clientRolePolicy.js';
import { validateBody } from '../../middleware/validateBody.js';
import { UpdateUserSchema } from '../../schemas/user.js';
import { removesLastUsableAdmin } from '../../utils/adminUsable.js';
import { revokeUserSessions } from '../../services/passwordManagement.js';

/** 400 body when a change would leave no administrator able to sign in. */
const LAST_USABLE_ADMIN = { error: 'This is the last administrator who can sign in with the current login settings', code: 'LAST_USABLE_ADMIN' };

const router = Router();

// ============================================
// Admin-only endpoints — Update & Delete
// ============================================

/**
 * PUT /api/users/:id
 * Update a user (Admin only)
 */
router.put('/:id', requirePermission('users:write'), validateBody(UpdateUserSchema), async (req, res) => {
  try {
    const { name, role, status, useKeycloakRole, notes } = req.body;

    const existingUser = await prisma.user.findUnique({
      where: { id: req.params.id }
    });

    if (!existingUser) {
      return res.status(404).json({ error: 'User not found' });
    }
    const roleProblem = clientRoleProblem(role, { local: !!existingUser.passwordHash });
    if (roleProblem) return res.status(400).json({ error: CLIENT_ROLE_MESSAGE[roleProblem], code: roleProblem });

    // Never demote / deactivate the last admin who can actually sign in (usable admin)
    if ((role !== undefined || status !== undefined) && await removesLastUsableAdmin(existingUser, { ...(role !== undefined && { role }), ...(status !== undefined && { status }) })) {
      return res.status(400).json(LAST_USABLE_ADMIN);
    }

    // Delegation: an administrator is never scoped — promoting a scoped account drops its perimeter
    // (and its sessions), so a later demotion never silently revives a forgotten one.
    const promoted = role === 'ADMIN' && existingUser.role !== 'ADMIN' && await prisma.userInstanceGrant.count({ where: { userId: existingUser.id } }) > 0;
    if (promoted) await prisma.userInstanceGrant.deleteMany({ where: { userId: existingUser.id } });
    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: {
        ...(name !== undefined && { name }),
        ...(role !== undefined && { role }),
        ...(status !== undefined && { status }),
        ...(useKeycloakRole !== undefined && { useKeycloakRole }),
        ...(notes !== undefined && { notes })
      },
      select: USER_PUBLIC_SELECT
    });
    if (promoted) await revokeUserSessions(existingUser.id);

    res.json(user);
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

/**
 * DELETE /api/users/:id
 * Delete a user (Admin only)
 */
router.delete('/:id', requirePermission('users:delete'), async (req, res) => {
  try {
    const existingUser = await prisma.user.findUnique({
      where: { id: req.params.id }
    });

    if (!existingUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Never delete the last admin who can actually sign in (usable admin)
    if (await removesLastUsableAdmin(existingUser, 'delete')) {
      return res.status(400).json(LAST_USABLE_ADMIN);
    }

    // Prevent self-deletion
    if (existingUser.email === req.session!.user!.email) {
      return res.status(400).json({
        error: 'Cannot delete your own account'
      });
    }

    await prisma.user.delete({
      where: { id: req.params.id }
    });

    res.json({ success: true, message: 'User deleted' });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// ============================================
// Admin-only endpoints — Approve & Reject
// ============================================

/**
 * POST /api/users/:id/approve
 * Approve a pending user (Admin only)
 */
router.post('/:id/approve', requirePermission('users:write'), async (req, res) => {
  try {
    const { role } = req.body;

    const user = await prisma.user.findUnique({
      where: { id: req.params.id }
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.status !== 'PENDING') {
      return res.status(400).json({ error: 'User is not pending approval' });
    }
    const roleProblem = clientRoleProblem(role, { local: !!user.passwordHash });
    if (roleProblem) return res.status(400).json({ error: CLIENT_ROLE_MESSAGE[roleProblem], code: roleProblem });

    const updatedUser = await prisma.user.update({
      where: { id: req.params.id },
      data: {
        status: 'ACTIVE',
        role: role || 'VIEWER',
        createdBy: req.session!.user!.email
      },
      select: USER_PUBLIC_SELECT
    });

    res.json(updatedUser);
  } catch (error) {
    console.error('Approve user error:', error);
    res.status(500).json({ error: 'Failed to approve user' });
  }
});

/**
 * POST /api/users/:id/reject
 * Reject/deactivate a user (Admin only)
 */
router.post('/:id/reject', requirePermission('users:write'), async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id }
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Prevent self-deactivation
    if (user.email === req.session!.user!.email) {
      return res.status(400).json({
        error: 'Cannot deactivate your own account'
      });
    }

    if (await removesLastUsableAdmin(user, { status: 'INACTIVE' })) {
      return res.status(400).json(LAST_USABLE_ADMIN);
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.params.id },
      data: {
        status: 'INACTIVE'
      },
      select: USER_PUBLIC_SELECT
    });

    res.json(updatedUser);
  } catch (error) {
    console.error('Reject user error:', error);
    res.status(500).json({ error: 'Failed to reject user' });
  }
});

// ============================================
// Admin-only endpoints — Statistics
// ============================================

/**
 * GET /api/users/stats/summary
 * Get user statistics (Admin only)
 */
router.get('/stats/summary', requirePermission('users:read'), async (req, res) => {
  try {
    const [total, byStatus, byRole, recentLogins] = await Promise.all([
      prisma.user.count(),
      prisma.user.groupBy({
        by: ['status'],
        _count: { id: true }
      }),
      prisma.user.groupBy({
        by: ['role'],
        _count: { id: true }
      }),
      prisma.user.count({
        where: {
          lastLoginAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000) // Last 24h
          }
        }
      })
    ]);

    res.json({
      total,
      byStatus: byStatus.reduce((acc: Record<string, number>, s: { status: string; _count: { id: number } }) => ({ ...acc, [s.status]: s._count.id }), {} as Record<string, number>),
      byRole: byRole.reduce((acc: Record<string, number>, r: { role: string; _count: { id: number } }) => ({ ...acc, [r.role]: r._count.id }), {} as Record<string, number>),
      recentLogins
    });
  } catch (error) {
    console.error('Get user stats error:', error);
    res.status(500).json({ error: 'Failed to get user statistics' });
  }
});

export default router;
