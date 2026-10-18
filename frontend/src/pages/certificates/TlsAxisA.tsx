// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS C1 — axis A of a domain, EDITABLE here: which certificate (TlsCertConfig) and where the public TLS ends
 * (TerminationSection, reused as is: admin-only, refused under a WAF, `validateTermination` on PUT /domains/:id).
 * A domain that cannot end its TLS elsewhere than the Master (not served by a Dispatcher behind a Master) says so.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { traefikApi } from '../../services/api';
import TerminationSection from '../domains/TerminationSection';
import TlsCertConfig from './TlsCertConfig';
import { TerminationPill } from './tlsLook';
import type { DomainTls } from '../../lib/tlsHouse';
import type { TraefikInstance } from '../../types';

export default function TlsAxisA({ v }: { v: DomainTls }) {
  const { t } = useTranslation(['certificates', 'domains']);
  const d = v.domain;
  const { data: instances } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const instance = instances?.find((i) => i.id === d.traefikId);
  const canMove = d.certificateType === 'LETSENCRYPT' && instance?.role === 'DISPATCHER' && !!instance.parentId;
  return (
    <div className="space-y-4" data-testid="tls-axis-a">
      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-content-muted uppercase tracking-wide">{t('house.axisA.which')}</h4>
        <TlsCertConfig domain={d} />
      </div>
      <div className="space-y-2 pt-3 border-t border-border/50">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-xs font-semibold text-content-muted uppercase tracking-wide">{t('house.axisA.where')}</h4>
          <TerminationPill v={v} />
        </div>
        {v.termination.handover && <p className="text-xs text-warning">{t('house.handover', { from: t(`house.termination.${v.termination.active}`), to: t(`house.termination.${v.termination.wish}`) })}</p>}
        {canMove ? <TerminationSection domain={d} embedded /> : <p className="text-xs text-content-secondary" data-testid="tls-termination-fixed">{t('house.axisA.masterOnly')}</p>}
      </div>
    </div>
  );
}
