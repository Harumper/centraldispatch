// SPDX-License-Identifier: AGPL-3.0-or-later
/** Maison TLS — the small read-only badges of a domain's TLS story (certificate, axis A, WAF, axis B), shared by both levels. */
import { useTranslation } from 'react-i18next';
import type { DomainTls } from '../../lib/tlsHouse';
import type { CertLockTone } from '../../lib/certLock';
import { postureLook, usePostureLabel } from '../services/postureLook';

const TONE: Record<CertLockTone, string> = { ok: 'badge-success', warn: 'badge-warning', bad: 'badge-danger', unknown: 'badge-neutral', none: 'badge-neutral' };
const pill = 'inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded';

export function CertPill({ v }: { v: DomainTls }) {
  const { t } = useTranslation(['certificates', 'canvas']);
  const days = v.cert.notAfter ? Math.floor((new Date(v.cert.notAfter).getTime() - Date.now()) / 86_400_000) : null;
  return (
    <span className={`${pill} ${TONE[v.cert.tone]}`} title={t(`canvas:certLock.${v.cert.tone}`)} data-testid="tls-cert" data-tone={v.cert.tone}>
      {v.cert.status ?? t('certificates:house.unchecked')}{days !== null && v.cert.tone !== 'none' ? ` · ${t('certificates:house.daysLeft', { count: days })}` : ''}
      {v.cert.renewalFailing && <span data-testid="tls-cert-renewal-failing"> · {t('certificates:house.renewalFailing')}</span>}
    </span>
  );
}

export function TerminationPill({ v }: { v: DomainTls }) {
  const { t } = useTranslation('certificates');
  return (
    <span className={`${pill} ${v.termination.handover ? 'badge-warning' : 'badge-info'}`} data-testid="tls-termination" data-active={v.termination.backend ? 'BACKEND' : v.termination.active}>
      {v.termination.backend ? t('house.termination.BACKEND') : t(`house.termination.${v.termination.active}`)}{v.termination.handover && !v.termination.backend ? ` → ${t(`house.termination.${v.termination.wish}`)}` : ''}
    </span>
  );
}

export function WafPill({ v }: { v: DomainTls }) {
  const { t } = useTranslation('waf');
  if (!v.waf.on) return <span className={`${pill} badge-neutral`} data-testid="tls-waf" data-on="false">{t('domains.off')}</span>;
  return <span className={`${pill} ${v.waf.mode === 'BLOCK' ? 'badge-danger' : 'badge-warning'}`} data-testid="tls-waf" data-on="true">{v.waf.mode === 'BLOCK' ? t('overview.modeBlock') : t('overview.modeDetect')} · {v.waf.level}</span>;
}

export function BackendPill({ v }: { v: DomainTls }) {
  const label = usePostureLabel();
  const head = v.backend.head ?? 'noRoute';
  const { glyph, cls } = postureLook(head, v.backend);
  return <span className={`${pill} border ${cls}`} data-testid="tls-backend" data-posture={head} data-clear={v.backend.clear}><span aria-hidden="true">{glyph}</span>{label(head, v.backend)}</span>;
}
