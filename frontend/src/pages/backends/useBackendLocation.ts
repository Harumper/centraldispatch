// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useFeatures } from '../../hooks/useFeatures';
import type { Backend } from '../../types/models';

export interface LocationBadge { label: string; className: string }

const REMOTE_STYLE = { PENDING: 'bg-amber-500/20 text-amber-300', ACTIVE: 'bg-cyan-500/20 text-cyan-300', REVOKED: 'bg-red-500/20 text-red-300' } as const;

/**
 * How a backend is reached: « LAN » or « VPN · <state> » (remote: pending / connected /
 * access cut). The LAN badge only appears when the VPN module is on — otherwise every
 * backend is local and the badge would be noise. A remote backend always says so.
 */
export function useBackendLocation(b: Pick<Backend, 'meshNodeId' | 'meshNode'>): LocationBadge | null {
  const { t } = useTranslation('backends');
  const { vpn } = useFeatures();
  if (b.meshNodeId || b.meshNode) {
    const state = b.meshNode?.status ?? 'PENDING';
    return { label: t('location.vpn', { state: t(`location.state.${state}`) }), className: REMOTE_STYLE[state] };
  }
  return vpn ? { label: t('location.lan'), className: 'bg-surface-tertiary text-content-secondary' } : null;
}
