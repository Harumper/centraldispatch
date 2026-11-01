// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS, lot IA-1b — the Diagnostic tab of a domain: does its TLS work end to end? READ + LINKS only — the Transit
 * graph (every path from the Internet to the backends) then the posture of the hop to the backend per service, with the
 * two places that set its verification (E1, E2), and (lot IA-4b, C5) the backend probe's settings. Nothing is edited here.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore';
import { subsectionPath } from '../../lib/settingsSections';
import TransitTlsSection from '../domains/transit/TransitTlsSection';
import TlsBackendsPanel from './TlsBackendsPanel';
import type { DomainTls } from '../../lib/tlsHouse';

export default function TlsDiagnostic({ v }: { v: DomainTls }) {
  const { t } = useTranslation('certificates');
  // the global settings link for whoever sees Settings (the same rule as the TLS page's « Global settings »)
  const canSettings = useAuthStore((s) => s.user?.role !== 'CLIENT' && !s.user?.scoped);
  return (
    <div className="space-y-6" data-testid="tls-diagnostic">
      <TransitTlsSection domain={v.domain} />
      <section className="space-y-2 border-t border-border/50 pt-6" data-testid="tls-diagnostic-services">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-semibold text-content-primary">{t('house.diagnostic.services')}</h4>
          {/* lot IA-4b (C5): the backend probe's settings (how often, how fresh) */}
          {canSettings && <Link to={subsectionPath('certificates', 'monitoring')} className="ml-auto text-xs text-link hover:text-link-hover" data-testid="tls-diagnostic-probe-settings">{t('house.diagnostic.probeSettings')} →</Link>}
        </div>
        <TlsBackendsPanel v={v} />
      </section>
    </div>
  );
}
