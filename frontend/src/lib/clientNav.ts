// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — what a CLIENT account navigates to (core: the CLIENT role exists in the core). Cosmetic only: every other page would
 * just collect 403s (the server enforces the perimeter); the layout sends the client back here.
 */
export const CLIENT_HOME = '/canvas';
export const CLIENT_PATHS = ['/canvas', '/perimeter', '/docs'];
export const CLIENT_NAV_KEYS = ['canvas', 'perimeter', 'documentation'];

export const isClientPath = (path: string) => CLIENT_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
