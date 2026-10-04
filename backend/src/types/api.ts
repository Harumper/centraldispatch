// SPDX-License-Identifier: AGPL-3.0-or-later
import { Request } from 'express';
import { User } from '@prisma/client';


/** Session user object attached by auth middleware */
export interface SessionUser {
  id: string;
  email: string;
  name?: string;
  role?: string;
  devMode?: boolean;
  emergencyAccess?: boolean;
  localAuth?: boolean;
  dbUserId?: string;
  keycloakId?: string;
  roles?: string[];
  keycloakRoles?: string[];
}

/** Module augmentation so req.session.user is typed */
declare module 'express-session' {
  interface SessionData {
    user?: SessionUser;
    codeVerifier?: string;
    /** OIDC state issued at /auth/login, verified at the callback (CSRF). */
    oauthState?: string;
    tokens?: {
      access_token?: string;
      refresh_token?: string;
      id_token?: string;
      expires_at?: number;
      [key: string]: unknown;
    };
  }
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    name?: string;
    role: string;
    keycloakId?: string;
  };
  userRecord?: User;
  userRole?: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ValidationError {
  field: string;
  message: string;
}

export interface BulkOperationResult {
  total: number;
  successful: number;
  failed: number;
  errors: Array<{ id: string; error: string }>;
}
