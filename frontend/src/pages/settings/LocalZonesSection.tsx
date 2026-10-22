// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings › DNS, Lot 2: overview of the internally-resolved zones — Technitium
 * health, zone count (GET /dns/zones) and every local domain with its S4 check,
 * each row opening the domain's DNS tab. Same data source as the dashboard tile
 * (useLocalDnsSummary); explicit empty state when no domain is resolved internally.
 * Settings socle: a SettingsSection, the counters as tiles (a placeholder while loading, never a silent 0), tokens.
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useLocalDnsSummary } from '../../hooks/useLocalDnsSummary';
import LocalDnsHealthBadge from '../../components/LocalDnsHealthBadge';
import SettingsSection from '../../components/settings/SettingsSection';
import StatTiles from '../../components/settings/StatTiles';
import { LOCAL_CHECK_STYLE, formatCheckedAt } from '../../lib/localCheck';
import type { Domain } from '../../types/models';

function DomainRow({ d }: { d: Domain }) {
  const { t } = useTranslation(['domains', 'settings']);
  const style = d.localCheckStatus ? LOCAL_CHECK_STYLE[d.localCheckStatus] : null;
  const Icon = style?.icon;
  return (
    <li>
      <Link to={`/domains/${d.id}?tab=dns`} className="flex items-center justify-between gap-4 px-4 py-2.5 hover:bg-surface-tertiary/60 transition-colors">
        <span className="text-sm text-content-primary truncate">{d.name}</span>
        <span className="flex items-center gap-3 shrink-0">
          {d.localCheckedAt && <span className="text-xs text-content-muted hidden sm:inline">{t('domains:localCheck.lastCheck', { date: formatCheckedAt(d.localCheckedAt) })}</span>}
          {style && Icon
            ? <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded ${style.className}`}><Icon className="h-3.5 w-3.5" />{t(`domains:localCheck.${d.localCheckStatus}`)}</span>
            : <span className="text-xs px-2 py-0.5 rounded badge-neutral">{t('settings:dnsTab.zones.unchecked')}</span>}
        </span>
      </Link>
    </li>
  );
}

export default function LocalZonesSection() {
  const { t } = useTranslation(['settings', 'dashboard']);
  const { domainsLoaded, local, alerts, status, zones, zonesError } = useLocalDnsSummary({ withZones: true });

  return (
    <SettingsSection title={t('settings:dnsTab.zones.title')} testId="local-zones" actions={local.length > 0 ? <LocalDnsHealthBadge status={status} /> : undefined}>
      {domainsLoaded && local.length === 0 && (
        <p className="text-sm text-content-secondary">{t('settings:dnsTab.zones.empty')}</p>
      )}
      {(!domainsLoaded || local.length > 0) && (
        <StatTiles loading={!domainsLoaded} items={[
          { key: 'zones', label: t('settings:dnsTab.zones.technitiumZones'), value: zones ? zones.length : zonesError ? '—' : '…' },
          { key: 'local', label: t('settings:dnsTab.zones.localDomains'), value: local.length },
          { key: 'alerts', label: t('dashboard:localDns.alerts'), value: alerts.length, tone: alerts.length > 0 ? 'danger' : 'neutral' },
        ]} />
      )}
      {local.length > 0 && (
        <ul className="divide-y divide-border border border-border rounded-lg overflow-hidden">
          {local.map(d => <DomainRow key={d.id} d={d} />)}
        </ul>
      )}
    </SettingsSection>
  );
}
