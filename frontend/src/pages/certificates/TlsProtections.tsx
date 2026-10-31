// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS, lot IA-1b — the Protections tab of a domain: who filters its traffic, READ + LINKS only (one place edits
 * each setting, never a second one here): the WAF (DomainWafTab — its page /waf edits it), lan-only — finally visible
 * (B4): its computed state, its ranges, its per-domain exception, and who applies it (the TLS terminator) — and the HTTPS
 * and www / apex redirections (the domain's General tab edits them, and the lan-only exception; Settings › DNS the ranges).
 */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { settingsApi } from '../../services/api';
import { subsectionPath } from '../../lib/settingsSections';
import { lanOnlyView } from '../../lib/lanOnlyView';
import DomainWafTab from '../domains/DomainWafTab';
import type { DomainTls } from '../../lib/tlsHouse';
import type { AppSettings } from '../../types';

const ROW = 'grid gap-x-4 gap-y-1 sm:grid-cols-[12rem_minmax(0,1fr)]';
const LINK = 'text-xs text-link hover:text-link-hover';
const STATE_TONE = { on: 'badge-success', optedOut: 'badge-warning', public: 'badge-neutral' } as const;

export default function TlsProtections({ v }: { v: DomainTls }) {
  const { t } = useTranslation(['certificates', 'common']);
  const d = v.domain;
  const { data: settings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r) => r.data), retry: false });
  const lan = lanOnlyView(d, (settings as { lanRanges?: string[] } | undefined)?.lanRanges, v.termination.active);
  const general = `/domains/${d.id}?tab=general`;
  const www = d.wwwRedirect && d.wwwRedirect !== 'NONE' ? t(`house.protections.www.${d.wwwRedirect}`, { name: d.name }) : t('house.protections.www.NONE');
  return (
    <div className="space-y-6" data-testid="tls-protections">
      <section data-testid="tls-protections-waf">{/* DomainWafTab brings its own title */}
        <DomainWafTab domain={d} />
      </section>
      <section className="space-y-3 border-t border-border/50 pt-6" data-testid="tls-protections-lan">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-semibold text-content-primary">{t('house.protections.lanOnly')}</h4>
          <span className={`text-xs px-2 py-0.5 rounded ${STATE_TONE[lan.state]}`} data-testid="tls-lan-state" data-state={lan.state}>{t(`house.protections.lan.${lan.state}`)}</span>
        </div>
        <p className="text-xs text-content-muted">{t(`house.protections.lan.${lan.state}Help`)}</p>
        {lan.state === 'on' && (
          <div className={ROW}>
            <span className="text-xs text-content-secondary">{t('house.protections.lan.ranges')}</span>
            {/* never the defaults while the real ranges are unknown (loading, or settings not readable): « — » */}
            <span className="text-xs text-content-primary break-all" data-testid="tls-lan-ranges">{settings ? `${lan.ranges.join(', ')}${lan.defaults ? ` (${t('house.protections.lan.defaults')})` : ''}` : '—'}</span>
            <span className="text-xs text-content-secondary">{t('house.protections.lan.appliedBy')}</span>
            <span className="text-xs text-content-primary" data-testid="tls-lan-applied-by">{t(`house.protections.lan.by.${lan.appliedBy}`)}</span>
          </div>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {d.localZone && <Link to={general} className={LINK} data-testid="tls-lan-exception-link">{t('house.protections.lan.editException')} →</Link>}
          <Link to={subsectionPath('dns', 'server')} className={LINK} data-testid="tls-lan-ranges-link">{t('house.protections.lan.editRanges')} →</Link>
        </div>
      </section>
      <section className="space-y-3 border-t border-border/50 pt-6" data-testid="tls-protections-redirects">
        <h4 className="text-sm font-semibold text-content-primary">{t('house.protections.redirects')}</h4>
        <div className={ROW}>
          <span className="text-xs text-content-secondary">{t('house.protections.forceHttps')}</span>
          <span className="text-xs text-content-primary" data-testid="tls-force-https">{d.forceHttps !== false ? t('common:yes') : t('common:no')}</span>
          <span className="text-xs text-content-secondary">{t('house.protections.wwwLabel')}</span>
          <span className="text-xs text-content-primary" data-testid="tls-www">{www}</span>
        </div>
        <Link to={general} className={LINK} data-testid="tls-redirects-link">{t('house.protections.editRedirects')} →</Link>
      </section>
    </div>
  );
}
