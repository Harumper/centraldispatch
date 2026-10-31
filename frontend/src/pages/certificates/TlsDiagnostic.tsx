// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS, lot IA-1b — the Diagnostic tab of a domain: does its TLS work end to end? READ + LINKS only — the Transit
 * graph (every path from the Internet to the backends) then the posture of the hop to the backend per service, with the
 * two places that set its verification (E1, E2). Nothing is edited here.
 */
import { useTranslation } from 'react-i18next';
import TransitTlsSection from '../domains/transit/TransitTlsSection';
import TlsBackendsPanel from './TlsBackendsPanel';
import type { DomainTls } from '../../lib/tlsHouse';

export default function TlsDiagnostic({ v }: { v: DomainTls }) {
  const { t } = useTranslation('certificates');
  return (
    <div className="space-y-6" data-testid="tls-diagnostic">
      <TransitTlsSection domain={v.domain} />
      <section className="space-y-2 border-t border-border/50 pt-6" data-testid="tls-diagnostic-services">
        <h4 className="text-sm font-semibold text-content-primary">{t('house.diagnostic.services')}</h4>
        <TlsBackendsPanel v={v} />
      </section>
    </div>
  );
}
