// SPDX-License-Identifier: AGPL-3.0-or-later
export interface LoginCredentials {
  email: string;
  password: string;
}

export interface JwtPayload {
  id: string;
  email: string;
  role: string;
  keycloakId?: string;
  iat?: number;
  exp?: number;
}

export interface KeycloakTokenPayload {
  sub: string;
  email: string;
  preferred_username?: string;
  name?: string;
  realm_access?: {
    roles: string[];
  };
  resource_access?: Record<string, { roles: string[] }>;
}

export interface SessionData {
  userId: string;
  email: string;
  role: string;
  loginAt: Date;
}
