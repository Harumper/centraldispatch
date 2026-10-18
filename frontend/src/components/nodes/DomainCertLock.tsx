// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * T4 — the domain's SINGLE lock on the canvas, layer on or off: its colour is the certificate's state
 * (lib/certLock), a click opens the domain's TLS transit (Certificate tab, T2) without opening the node's
 * window. A client has no domain page: the lock only tells, it does not lead.
 */
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { LockClosedIcon, LockOpenIcon } from '@heroicons/react/24/solid';
import { useAuthStore } from '../../stores/authStore';
import { useCertLayer } from '../../pages/canvas/certLayer';
import { certLockTone, type CertLockTone } from '../../lib/certLock';
import type { CertCheckStatus } from '../../types/models';
import { tlsTransitPath } from '../../lib/tlsLinks';

const TONE: Record<CertLockTone, string> = {
  ok: 'bg-success-bg text-success', warn: 'bg-warning-bg text-warning', bad: 'bg-danger-bg text-danger',
  unknown: 'bg-neutral-bg text-neutral', none: 'bg-gray-500/10 text-content-secondary',
};

export default function DomainCertLock({ domain }: { domain: { id: string; certificateType?: string | null; certCheckStatus?: CertCheckStatus | null } }) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const layer = useCertLayer();
  const client = useAuthStore((s) => s.user?.role === 'CLIENT');
  const tone = certLockTone(domain.certificateType, domain.certCheckStatus, layer.on && layer.failing.has(domain.id));
  const Icon = tone === 'none' ? LockOpenIcon : LockClosedIcon;
  const label = t(`certLock.${tone}`);
  const cls = clsx('inline-flex items-center justify-center rounded p-1', TONE[tone]);
  if (client) return <span className={cls} title={label} aria-label={label} data-testid="domain-cert-lock" data-tone={tone}><Icon className="h-3.5 w-3.5" /></span>;
  return (
    <button type="button" className={clsx(cls, 'nodrag hover:ring-1 hover:ring-current focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400')}
      title={`${label} — ${t('certLock.open')}`} aria-label={`${label} — ${t('certLock.open')}`} data-testid="domain-cert-lock" data-tone={tone}
      onClick={(e) => { e.stopPropagation(); navigate(tlsTransitPath(domain.id)); }}>
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}
