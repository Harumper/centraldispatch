// SPDX-License-Identifier: AGPL-3.0-or-later
/** Technitium reachability pill (S5): grey while unknown, green online, red unreachable (error in the tooltip). */
import { useTranslation } from 'react-i18next';
import type { DnsStatus } from '../hooks/useLocalDnsSummary';

export default function LocalDnsHealthBadge({ status }: { status: DnsStatus | undefined }) {
  const { t } = useTranslation(['dashboard']);
  const online = status?.online;
  const cls = online === undefined ? 'bg-surface-tertiary text-content-secondary' : online ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300';
  const label = online === undefined ? t('dashboard:localDns.checking') : online ? t('dashboard:localDns.online') : t('dashboard:localDns.unreachable');
  return <span className={`text-xs px-2 py-0.5 rounded ${cls}`} title={status?.error}>{label}</span>;
}
