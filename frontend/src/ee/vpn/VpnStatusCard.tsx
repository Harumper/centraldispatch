// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, XCircleIcon, QuestionMarkCircleIcon } from '@heroicons/react/24/outline';
import { formatDate } from '../../utils/formatDate';
import type { VpnView } from './vpnApi';

type Tone = 'ok' | 'bad' | 'unknown';
const ICON = { ok: CheckCircleIcon, bad: XCircleIcon, unknown: QuestionMarkCircleIcon };
const COLOR = { ok: 'text-green-400', bad: 'text-red-400', unknown: 'text-content-muted' };

function Row({ label, value, tone, hint }: { label: string; value: string; tone: Tone; hint?: string }) {
  const Icon = ICON[tone];
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <span className="text-sm text-content-secondary">{label}</span>
      <span className="text-right">
        <span className={`inline-flex items-center gap-1 text-sm ${COLOR[tone]}`}><Icon className="h-4 w-4" />{value}</span>
        {hint && <span className="block text-xs text-content-muted mt-0.5">{hint}</span>}
      </span>
    </div>
  );
}

/** Live state of the CD side of the VPN: its two containers (node, enrollment relay), host interface, CA. */
export default function VpnStatusCard({ view }: { view: VpnView }) {
  const { t } = useTranslation('vpn');
  const tone = (s: VpnView['container']): Tone => (s === 'running' ? 'ok' : view.serviceEnabled ? 'bad' : 'unknown');
  const offHint = !view.serviceEnabled && view.initialized ? t('status.serviceOffHint') : undefined;
  const ifaceTone: Tone = view.interfaceUp === null ? 'unknown' : view.interfaceUp ? 'ok' : 'bad';
  return (
    <div className="bg-surface-tertiary/50 rounded-lg px-4 divide-y divide-border" data-testid="vpn-status">
      <Row label={t('status.service')} value={t(`status.container.${view.container}`)} tone={tone(view.container)} hint={offHint} />
      <Row label={t('status.relay')} value={t(`status.container.${view.relay}`)} tone={tone(view.relay)} />
      <Row label={t('status.interface')} value={t(view.interfaceUp === null ? 'status.unknown' : view.interfaceUp ? 'status.up' : 'status.down')} tone={ifaceTone}
        hint={view.interfaceUp === null ? t('status.routesNotMounted') : undefined} />
      <Row label={t('status.authority')} tone={view.initialized ? 'ok' : 'unknown'}
        value={view.initialized && view.caExpiresAt ? t('status.caValidUntil', { date: formatDate(view.caExpiresAt) }) : t('status.notGenerated')} />
      {view.nodeAddress && <Row label={t('status.cdAddress')} value={view.nodeAddress} tone="ok" />}
    </div>
  );
}
