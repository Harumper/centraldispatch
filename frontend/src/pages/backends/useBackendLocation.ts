// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useFeatures } from '../../hooks/useFeatures';
import type { Backend } from '../../types/models';

export interface LocationBadge { label: string; className: string }

/**
 * Where a backend lives: « VPN · <machine> » (off-LAN, reached through the VPN) or « LAN ».
 * The LAN badge only appears when the VPN module is on — otherwise every backend is local
 * and the badge would be noise. An off-LAN backend always says so, module on or not.
 */
export function useBackendLocation(b: Pick<Backend, 'meshNodeId' | 'meshNode'>): LocationBadge | null {
  const { t } = useTranslation('backends');
  const { vpn } = useFeatures();
  if (b.meshNodeId || b.meshNode) {
    return { label: t('location.vpn', { machine: b.meshNode?.name ?? '?' }), className: 'bg-cyan-500/20 text-cyan-300' };
  }
  return vpn ? { label: t('location.lan'), className: 'bg-surface-tertiary text-content-secondary' } : null;
}
