/**
 * User Management Routes
 * CRUD operations for users and role management
 */
import { Router } from 'express';
import prisma from '../config/database.js';
import {
  requirePermission,
  requireRole,
  getEffectiveRole,
  getPermissionsForRole,
  getAllRoles,
  getRoleInfo
} from '../middleware/roleAuth.js';

const router = Router();

// ============================================
// Public (authenticated) endpoints
// ============================================

/**
 * GET /api/users/me
 * Get current user info with role and permissions
 */
router.get('/me', async (req, res) => {
  try {
    const sessionUser = req.session?.user;
    if (!sessionUser) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    // Find or get user info
    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { keycloakId: sessionUser.id },
          { email: sessionUser.email }
        ]
      }
    });

    // Get effective role
    const role = await getEffectiveRole(sessionUser);
    const permissions = getPermissionsForRole(role);

    res.json({
      id: user?.id || sessionUser.id,
      email: sessionUser.email,
      name: sessionUser.name || user?.name,
      role,
      status: user?.status || 'ACTIVE',
      permissions,
      useKeycloakRole: user?.useKeycloakRole ?? true,
      keycloakRoles: sessionUser.roles || [],
      devMode: sessionUser.devMode || false
    });
  } catch (error) {
    console.error('Get current user error:', error);
    res.status(500).json({ error: 'Failed to get user info' });
  }
});

/**
 * GET /api/users/roles
 * Get all available roles with descriptions
 */
router.get('/roles', async (req, res) => {
  res.json({
    roles: getAllRoles(),
    roleInfo: getRoleInfo()
  });
});

// ============================================
// Admin-only endpoints
// ============================================

/**
 * GET /api/users
 * List all users (Admin only)
 */
router.get('/', requirePermission('users:read'), async (req, res) => {
  try {
    const { status, role, search } = req.query;

    const where = {};

    if (status) {
      where.status = status;
    }

    if (role) {
      where.role = role;
    }

    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } }
      ];
    }

    const users = await prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        keycloakId: true,
        keycloakRoles: true,
        useKeycloakRole: true,
        lastLoginAt: true,
        lastLoginIp: true,
        loginCount: true,
        createdBy: true,
        notes: true,
        createdAt: true,
        updatedAt: true
      }
    });

    res.json(users);
  } catch (error) {
    console.error('List users error:', error);
    res.status(500).json({ error: 'Failed to list users' });
  }
});

/**
 * GET /api/users/:id
 * Get a specific user (Admin only)
 */
router.get('/:id', requirePermission('users:read'), async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        keycloakId: true,
        keycloakRoles: true,
        useKeycloakRole: true,
        lastLoginAt: true,
        lastLoginIp: true,
        loginCount: true,
        createdBy: true,
        notes: true,
        createdAt: true,
        updatedAt: true
      }
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(user);
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: 'Failed to get user' });
  }
});

/**
 * POST /api/users
 * Create a new user manually (Admin only)
 */
router.post('/', requirePermission('users:write'), async (req, res) => {
  try {
    const { email, name, role, status, useKeycloakRole, notes } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email }
    });

    if (existingUser) {
      return res.status(400).json({ error: 'User with this email already exists' });
    }

    const user = await prisma.user.create({
      data: {
        email,
        name,
        role: role || 'VIEWER',
        status: status || 'ACTIVE',
        useKeycloakRole: useKeycloakRole ?? false,
        notes,
        createdBy: req.session.user.email
      }
    });

    res.status(201).json(user);
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

/**
 * PUT /api/users/:id
 * Update a user (Admin only)
 */
router.put('/:id', requirePermission('users:write'), async (req, res) => {
  try {
    const { name, role, status, useKeycloakRole, notes } = req.body;

    const existingUser = await prisma.user.findUnique({
      where: { id: req.params.id }
    });

    if (!existingUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Prevent demoting the last admin
    if (existingUser.role === 'ADMIN' && role && role !== 'ADMIN') {
      const adminCount = await prisma.user.count({
        where: { role: 'ADMIN', status: 'ACTIVE' }
      });

      if (adminCount <= 1) {
        return res.status(400).json({
          error: 'Cannot demote the last admin user'
        });
      }
    }

    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: {
        ...(name !== undefined && { name }),
        ...(role !== undefined && { role }),
        ...(status !== undefined && { status }),
        ...(useKeycloakRole !== undefined && { useKeycloakRole }),
        ...(notes !== undefined && { notes })
      }
    });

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

    // Prevent deleting the last admin
    if (existingUser.role === 'ADMIN') {
      const adminCount = await prisma.user.count({
        where: { role: 'ADMIN', status: 'ACTIVE' }
      });

      if (adminCount <= 1) {
        return res.status(400).json({
          error: 'Cannot delete the last admin user'
        });
      }
    }

    // Prevent self-deletion
    if (existingUser.email === req.session.user.email) {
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

    const updatedUser = await prisma.user.update({
      where: { id: req.params.id },
      data: {
        status: 'ACTIVE',
        role: role || 'VIEWER',
        createdBy: req.session.user.email
      }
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
    if (user.email === req.session.user.email) {
      return res.status(400).json({
        error: 'Cannot deactivate your own account'
      });
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.params.id },
      data: {
        status: 'INACTIVE'
      }
    });

    res.json(updatedUser);
  } catch (error) {
    console.error('Reject user error:', error);
    res.status(500).json({ error: 'Failed to reject user' });
  }
});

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
      byStatus: byStatus.reduce((acc, s) => ({ ...acc, [s.status]: s._count.id }), {}),
      byRole: byRole.reduce((acc, r) => ({ ...acc, [r.role]: r._count.id }), {}),
      recentLogins
    });
  } catch (error) {
    console.error('Get user stats error:', error);
    res.status(500).json({ error: 'Failed to get user statistics' });
  }
});

export default router;
