// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS C3 — the TLS settings, in the TLS home: the SAME views as Settings → Certificates (CertificatesSection:
 * Emission — ACME, hub, delegation, DNS credentials; Engine — cert-manager; the Master's TLS source — its preflight
 * and explicit confirmation; Monitoring — sweep cadence, probe freshness; Consumers, Pro), the same components and
 * routes, nothing re-implemented. `?view=settings&sub=<key>` picks the sub-view.
 */
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import CertificatesSection from '../settings/CertificatesSection';
import { useFeatures } from '../../hooks/useFeatures';
import { subsectionLabelKey, visibleSubsections } from '../../lib/settingsSections';

export default function TlsSettings() {
  const { t } = useTranslation(['settings', 'certificates']);
  const features = useFeatures();
  const [params, setParams] = useSearchParams();
  const subs = visibleSubsections('certificates', features);
  const active = subs.find((s) => s.key === params.get('sub'))?.key ?? subs[0]?.key;
  return (
    <div className="space-y-4" data-testid="tls-settings">
      <div role="tablist" aria-label={t('certificates:house.view.settings')} className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {subs.map((s) => (
          <button key={s.key} type="button" role="tab" aria-selected={active === s.key} data-testid={`tls-settings-${s.key}`}
            onClick={() => setParams({ view: 'settings', sub: s.key }, { replace: true })}
            className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${active === s.key ? 'bg-surface-tertiary text-content-primary font-medium' : 'text-content-secondary hover:text-content-primary'}`}>
            {t(subsectionLabelKey('certificates', s))}
          </button>
        ))}
      </div>
      <div className="bg-surface-secondary rounded-xl border border-border p-4 sm:p-6">
        <CertificatesSection subsection={active} />
      </div>
    </div>
  );
}
