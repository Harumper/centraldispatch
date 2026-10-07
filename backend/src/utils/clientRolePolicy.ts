// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — when may an account be given the CLIENT role? One rule, applied on every path
 * that sets a role (admin creation, admin update, approval of a pending account):
 *  - only when the delegation module is on AND part of this edition (loaded);
 *  - only for a LOCAL (password) account in this MVP — Keycloak client accounts come later.
 */
import { isDelegationEnabled } from './features.js';
import { isEeLoaded } from '../eeRegistry.js';

export type ClientRoleProblem = 'DELEGATION_DISABLED' | 'CLIENT_LOCAL_ONLY';

export function clientRoleProblem(role: string | undefined | null, account: { local: boolean }): ClientRoleProblem | null {
  if (role !== 'CLIENT') return null;
  if (!isDelegationEnabled() || !isEeLoaded('delegation')) return 'DELEGATION_DISABLED';
  if (!account.local) return 'CLIENT_LOCAL_ONLY';
  return null;
}

export const CLIENT_ROLE_MESSAGE: Record<ClientRoleProblem, string> = {
  DELEGATION_DISABLED: 'The CLIENT role needs the delegation module (DELEGATION_ENABLED, full edition)',
  CLIENT_LOCAL_ONLY: 'A CLIENT account must be a local (password) account',
};
