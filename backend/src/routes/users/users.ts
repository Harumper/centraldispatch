// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * User Routes — Public & Read/Create
 * Public endpoints (me, roles) and admin list/get/create
 */
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { USER_PUBLIC_SELECT } from './userSelect.js';
import { toPublicUser } from '../../utils/authProvider.js';
import { createUserByAdmin, type CreateUserInput } from '../../services/userCreation.js';
import {
  requirePermission,
  getEffectiveRole,
  getPermissionsForRole,
  getAllRoles,
  getRoleInfo
} from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateUserSchema } from '../../schemas/user.js';
import { CLIENT_ROLE_MESSAGE } from '../../utils/clientRolePolicy.js';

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
      select: { ...USER_PUBLIC_SELECT, passwordHash: true }
    });

    res.json(users.map(toPublicUser));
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
      select: { ...USER_PUBLIC_SELECT, passwordHash: true }
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only derived facts about the password leave the server, never the hash.
    res.json(toPublicUser(user));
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
    const me = req.session!.user!;
    const result = await createUserByAdmin(req.body as CreateUserInput, { id: me.dbUserId ?? me.id, email: me.email, ip: req.ip });
    if (!result.ok) {
      const message: Record<typeof result.code, string> = {
        LOCAL_AUTH_DISABLED: 'Local password accounts are disabled on this server (LOCAL_AUTH_ENABLED)',
        KEYCLOAK_DISABLED: 'SSO-only accounts need Keycloak, which is disabled on this server (KEYCLOAK_ENABLED)',
        EMAIL_TAKEN: 'User with this email already exists',
        ...CLIENT_ROLE_MESSAGE,
      };
      return res.status(400).json({ error: message[result.code], code: result.code });
    }
    // The temporary password leaves the server here, once; the hash never does.
    res.status(201).json({ ...toPublicUser(result.user), ...(result.temporaryPassword ? { temporaryPassword: result.temporaryPassword } : {}) });
  } catch (error) {
    console.error('Create user error:', (error as Error).message);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

export default router;
