// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — what a CLIENT account navigates to (core: the CLIENT role exists in the core). Cosmetic only: every other page would
 * just collect 403s (the server enforces the perimeter); the layout sends the client back here.
 */
export const CLIENT_HOME = '/canvas';
export const CLIENT_PATHS = ['/canvas', '/perimeter', '/docs', '/account']; // /account: own password (lot 2; the server already allows it)
export const CLIENT_NAV_KEYS = ['canvas', 'perimeter', 'documentation'];

export const isClientPath = (path: string) => CLIENT_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * A SCOPED viewer / operator (granted containers, module on — `user.scoped` from /auth/check) works in
 * the content pages of its perimeter. Cosmetic too: the dashboard, canvas and admin pages read global
 * endpoints the server refuses to a scoped account; the layout sends it back to its containers.
 */
export const SCOPED_HOME = '/containers';
export const SCOPED_PATHS = ['/containers', '/domains', '/waf', '/services', '/backends', '/docs', '/account'];
export const SCOPED_NAV_KEYS = ['containers', 'domains', 'waf', 'services', 'backends', 'documentation'];

export const isScopedPath = (path: string) => SCOPED_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Lot agent-2 — the Pro « Agents » entry (/agents: backend certificate agents + the broker's consumers): an ADMIN
 * only (its API needs settings:read and is refused to every delegated account), when one of its modules is on.
 */
export const agentsNavVisible = (role: string | undefined, features: { agent: boolean; delegation: boolean }): boolean =>
  role === 'ADMIN' && (features.agent || features.delegation);
