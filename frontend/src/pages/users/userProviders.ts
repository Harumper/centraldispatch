// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AuthProviders } from '../../services/api';

export type NewUserProvider = 'local' | 'sso';

/** Providers an admin may create accounts with, in display order (local first). */
export function availableProviders(p: AuthProviders | undefined): NewUserProvider[] {
  if (!p) return [];
  return [...(p.local ? ['local' as const] : []), ...(p.keycloak ? ['sso' as const] : [])];
}
