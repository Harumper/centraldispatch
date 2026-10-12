// SPDX-License-Identifier: AGPL-3.0-or-later
import { useSetupStatus } from './useSetupStatus';

/**
 * Opt-in modules, as reported by the server — THE single place the UI decides whether a
 * module is available (backend counterpart: backend/src/utils/features.ts). Every VPN
 * surface (nav entry, settings tab, routes, off-LAN choice in the backend wizard) goes
 * through this hook, so a future edition/licence check changes one function.
 */
export function useFeatures(): { ready: boolean; vpn: boolean; delegation: boolean; agent: boolean; masterHa: boolean } {
  const status = useSetupStatus();
  return { ready: !status.isPending, vpn: !!status.data?.features?.vpn, delegation: !!status.data?.features?.delegation, agent: !!status.data?.features?.agent, masterHa: !!status.data?.features?.masterHa }; // lot UI-4c: the edition carries Master HA
}
