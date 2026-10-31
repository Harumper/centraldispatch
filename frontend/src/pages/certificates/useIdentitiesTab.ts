// SPDX-License-Identifier: AGPL-3.0-or-later
import { useAuthStore } from '../../stores/authStore';
import { useFeatures } from '../../hooks/useFeatures';
import { identitySections, identitiesTabVisible, type IdentitySections } from '../../lib/clientNav';
import { isEeAvailable } from '../../eeModules';

/**
 * Lots NAV-1 / NAV-3 / IA-3a — which sections of the « Machine identities » tab are offered (admin + module + Pro code,
 * each section its own module), and whether the tab exists at all. The tab and the links to it follow this one rule.
 */
export function useIdentitySections(): IdentitySections {
  const role = useAuthStore((s) => s.user?.role);
  return identitySections(role, useFeatures(), { agent: isEeAvailable('agent'), delegation: isEeAvailable('delegation') });
}

export function useIdentitiesTab(): boolean {
  return identitiesTabVisible(useIdentitySections());
}
