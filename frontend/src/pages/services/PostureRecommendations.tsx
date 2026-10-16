// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 5 — the posture recommendations of a service (axis B), from the MEASURED probe facts
 * (lib/postureRecommend): only upward, or a flag. Nothing is ever applied from here: « Fix… » pre-fills the brique 3
 * form, whose guarded route re-probes the exact name + anchor before writing (409 unless confirmed); from a
 * skipped verification it is ONE atomic, probe-confirmed write (brique 5-bis), and « just untick » stays in the
 * General tab. Stale measure → « re-probe first ».
 */
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Service } from '../../types/models';
import { recommendService, type ApplyPrefill, type JunctionReco } from '../../lib/postureRecommend';

const TONE: Record<JunctionReco['kind'], string> = {
  upgrade: 'badge-info', claimOverstated: 'badge-danger', noTls: 'badge-warning', tlsAvailable: 'badge-info', chainInvalid: 'badge-warning',
  mixedClear: 'badge-warning', certExpiring: 'badge-warning', certExpired: 'badge-danger', agentManaged: 'badge-neutral', reprobe: 'badge-neutral',
};
/** The upgrade needs a name or an anchor (not just untick skip-verify): the strict form, atomically. */
const needsChange = (r: JunctionReco & { kind: 'upgrade' }) => !!(r.prefill.serverName || r.prefill.anchorId || r.needsAnchor);
const BTN = 'px-3 py-1 rounded-lg text-xs bg-primary-600 hover:bg-primary-700 text-white';

interface Props { service: Service; freshDays?: number; onFix: (prefill: ApplyPrefill, needsAnchor: boolean) => void; onReprobe: () => void }

function text(r: JunctionReco, t: (k: string, o?: Record<string, unknown>) => string): string {
  const day = (iso: string) => new Date(iso).toLocaleDateString();
  switch (r.kind) {
    case 'upgrade': return t(`reco.upgrade.${r.prefill.serverName ? 'withName' : 'sameName'}_${r.to}`, { name: r.prefill.serverName ?? '' });
    case 'claimOverstated': return t('reco.claimOverstated', { name: r.name, error: r.error ?? '—' });
    case 'noTls': return t(r.configuredHttps ? 'reco.noTlsHttps' : 'reco.noTls');
    case 'chainInvalid': return t('reco.chainInvalid', { error: r.error ?? '—' });
    case 'certExpiring': return t('reco.certExpiring', { date: day(r.date), count: r.days });
    case 'certExpired': return t('reco.certExpired', { date: day(r.date) });
    case 'reprobe': return r.probedAt ? t('reco.reprobeStale', { date: day(r.probedAt) }) : t('reco.reprobeNever');
    default: return t(`reco.${r.kind}`);
  }
}

export default function PostureRecommendations({ service, freshDays, onFix, onReprobe }: Props) {
  const { t } = useTranslation('services');
  const navigate = useNavigate();
  const { items } = recommendService(service, { freshDays });
  if (items.length === 0) return null;
  return (
    <div className="space-y-2 rounded-lg border border-border p-3" data-testid="posture-reco">
      <div>
        <h4 className="text-sm font-semibold text-content-primary">{t('reco.title')}</h4>
        <p className="text-xs text-content-muted">{t('reco.help')}</p>
      </div>
      <ul className="space-y-2">
        {items.map((r, i) => (
          <li key={`${r.junctionId}-${r.kind}-${i}`} className="flex flex-wrap items-start gap-2 text-xs" data-testid="posture-reco-item" data-kind={r.kind}>
            <span className={`rounded px-2 py-0.5 ${TONE[r.kind]}`}>{t(`reco.tag.${r.kind}`)}</span>
            <span className="flex-1 min-w-[12rem] text-content-secondary"><span className="font-mono text-content-primary">{r.target}</span> — {text(r, t)}
              {r.kind === 'upgrade' && r.needsAnchor && <> {t('reco.needsAnchor')}</>}
              {r.kind === 'upgrade' && r.prerequisite && <> {t(needsChange(r) ? 'reco.atomic' : 'reco.skipOffOnly')}</>}
            </span>
            {r.kind === 'upgrade' && r.prerequisite && !needsChange(r) && (
              <button type="button" className={BTN} onClick={() => navigate(`/services/${service.id}?tab=general`)} data-testid="posture-reco-general">{t('reco.openGeneral')}</button>
            )}
            {r.kind === 'upgrade' && needsChange(r) && ( // brique 5-bis: one atomic, probe-confirmed step (skipVerifyOff) — pre-filled, applied on Save
              <button type="button" className={BTN} data-testid="posture-reco-apply" onClick={() => onFix(r.prefill, r.needsAnchor)}>{t('reco.apply')}</button>
            )}
            {r.kind === 'claimOverstated' && r.fix && (
              <button type="button" className={BTN} data-testid="posture-reco-fix"
                onClick={() => onFix({ serverName: r.fix!.serverName, anchorId: null }, r.fix!.needsAnchor)}>{t('reco.fix')}</button>
            )}
            {r.kind === 'reprobe' && <button type="button" className={BTN} onClick={onReprobe} data-testid="posture-reco-reprobe">{t('tlsProbe.reprobe')}</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
