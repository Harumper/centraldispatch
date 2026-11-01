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
 * Lot agent-2, NAV-1, IA-3a — the « Machine identities » tab of the TLS page and its TWO sections, each its own Pro
 * module: the certificate agents (agent) and the DNS-01 broker's clients (client delegation). A section is offered to an
 * ADMIN (the broker's API needs settings:read; lot T6c: the agents' also to an OPERATOR, the server applying the 1:1 rule) when its module is ON and its Pro code is
 * PRESENT; the tab exists when at least one section does — never in the core edition (no section: no tab at all).
 */
export interface IdentitySections { agents: boolean; broker: boolean }
export const identitySections = (role: string | undefined, features: { agent: boolean; delegation: boolean }, code: { agent: boolean; delegation: boolean }): IdentitySections => ({
  agents: (role === 'ADMIN' || role === 'OPERATOR') && features.agent && code.agent, // lot T6c: the server filters a scoped operator's agents
  broker: role === 'ADMIN' && features.delegation && code.delegation,
});
export const identitiesTabVisible = (s: IdentitySections): boolean => s.agents || s.broker;

/** Lot NAV-1 — the home of the machine identities: the TLS / SSL page's tab (/agents and the settings' former Consumers redirect here). */
export const IDENTITIES_PATH = '/certificates?view=identities';
