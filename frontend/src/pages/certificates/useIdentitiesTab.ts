// SPDX-License-Identifier: AGPL-3.0-or-later
import { useAuthStore } from '../../stores/authStore';
import { useFeatures } from '../../hooks/useFeatures';
import { agentsNavVisible } from '../../lib/clientNav';
import { isEeAvailable } from '../../eeModules';

/**
 * Lots NAV-1 / NAV-3 — whether the TLS page offers its « Machine identities » tab: an ADMIN, the agent or delegation
 * module on, the Pro code present (never in the core edition). The tab and the links to it follow this one rule.
 */
export function useIdentitiesTab(): boolean {
  const role = useAuthStore((s) => s.user?.role);
  return agentsNavVisible(role, useFeatures()) && isEeAvailable('agent');
}
