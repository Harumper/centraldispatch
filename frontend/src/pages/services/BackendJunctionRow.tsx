// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot E — ONE row per junction in a service's Backends tab: the backend's name (a link to its page), the protocol as a
 * chip (out of the URL — it decides « clear »), LAN / VPN, the weight (weighted LB), its TLS posture, the health in
 * words with its error and date (never a silent green dot), then what the probe measured.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { ServiceBackend } from '../../types/models';
import type { PostureEntry } from '../../lib/servicePosture';
import { postureLook, usePostureLabel } from './postureLook';
import JunctionProbeFacts from './JunctionProbeFacts';
import BackendAccessBadge from '../../components/BackendAccessBadge';
import type { BackendAccess } from '../../lib/backendAccess';

const chip = 'text-xs px-2 py-0.5 rounded';

function Health({ j }: { j: ServiceBackend }) {
  const { t } = useTranslation('services');
  const when = j.lastHealthCheck ? new Date(j.lastHealthCheck).toLocaleString() : null;
  const [cls, label] = j.lastHealthCheck == null ? ['text-neutral', t('backends.healthUnknown')]
    : j.healthy ? ['text-success', t('backends.healthy')] : ['text-danger', t('backends.unhealthy')];
  return (
    <p className="text-xs" data-testid="junction-health" data-health={j.lastHealthCheck == null ? 'unknown' : j.healthy ? 'ok' : 'down'}>
      <span className={`font-medium ${cls}`}>{label}</span>
      {!j.healthy && j.healthError && <span className="text-content-secondary"> — {j.healthError}</span>}
      {when && <span className="text-content-muted"> · {t('backends.checkedAt', { date: when })}</span>}
    </p>
  );
}

export default function BackendJunctionRow({ j, weighted, posture, access }: { j: ServiceBackend; weighted: boolean; posture?: PostureEntry; access?: BackendAccess }) {
  const { t } = useTranslation('services');
  const label = usePostureLabel();
  const look = posture?.state ? postureLook(posture.state, posture) : null;
  const vpn = !!j.backend?.meshNodeId;
  return (
    <li className="p-4 bg-surface-tertiary rounded-lg space-y-2" data-testid="junction-row">
      <div className="flex flex-wrap items-center gap-2">
        {j.backend
          ? <Link to={`/backends/${j.backendId}`} className="text-sm font-medium text-link hover:text-link-hover">{j.backend.name}</Link>
          : <span className="text-sm text-content-muted">{t('backends.unknownBackend')}</span>}
        <span className={`${chip} badge-neutral font-mono uppercase`} data-testid="junction-protocol">{j.protocol}</span>
        <span className={`${chip} ${vpn ? 'badge-info' : 'badge-neutral'}`} data-testid="junction-location">{t(vpn ? 'backends.vpn' : 'backends.lan')}</span>
        <BackendAccessBadge access={access} />
        {weighted && <span className={`${chip} badge-neutral`}>{t('backends.weight')} {j.weight}</span>}
        {look && posture?.state && (
          <span className={`${chip} border inline-flex items-center gap-1 ${look.cls}`} data-testid="junction-posture" data-posture={posture.state}>
            <span aria-hidden="true">{look.glyph}</span>{label(posture.state, posture)}
          </span>
        )}
      </div>
      <p className="font-mono text-sm text-content-primary break-all">{j.backend?.host ?? '?'}:{j.port}</p>
      <Health j={j} />
      <JunctionProbeFacts j={j} />
    </li>
  );
}
