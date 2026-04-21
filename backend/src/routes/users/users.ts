/**
 * User Routes — Public & Read/Create
 * Public endpoints (me, roles) and admin list/get/create
 */
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import {
  requirePermission,
  getEffectiveRole,
  getPermissionsForRole,
  getAllRoles,
  getRoleInfo
} from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateUserSchema } from '../../schemas/user.js';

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
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { keycloakId: sessionUser.id },
          { email: sessionUser.email }
        ]
      }
    });

    // Get effective role
    const role = await getEffectiveRole(sessionUser);
    const permissions = getPermissionsForRole(role ?? '');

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
// Admin-only endpoints — Read & Create
// ============================================

/**
 * GET /api/users
 * List all users (Admin only)
 */
router.get('/', requirePermission('users:read'), async (req, res) => {
  try {
    const { status, role, search } = req.query;

    const where: Prisma.UserWhereInput = {};

    if (status) {
      where.status = String(status) as Prisma.UserWhereInput['status'];
    }

    if (role) {
      where.role = String(role) as Prisma.UserWhereInput['role'];
    }

    if (search) {
      where.OR = [
        { email: { contains: String(search), mode: 'insensitive' } },
        { name: { contains: String(search), mode: 'insensitive' } }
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
router.post('/', requirePermission('users:write'), validateBody(CreateUserSchema), async (req, res) => {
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
        createdBy: req.session!.user!.email
      }
    });

    res.status(201).json(user);
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

export default router;
