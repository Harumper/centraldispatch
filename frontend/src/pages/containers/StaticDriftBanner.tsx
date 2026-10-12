// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * B4 — "recreate required": Traefik reads its static config (entrypoints, ACME
 * resolver/email/challenge) and the injected OVH_* credential only at container
 * start. When the generated static state differs from what the running container
 * was created with, say so and offer the recreate — never do it automatically
 * (a recreate is a short outage). Same wording whatever the trigger (ACME settings,
 * entry points, credential rotation): one mechanism instead of scattered notes.
 */
import { useTranslation } from 'react-i18next';
import { ArrowUpCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { StaticDrift } from '../../types/models';

interface Props { drift?: StaticDrift; onRecreate: () => void; disabled?: boolean }

export default function StaticDriftBanner({ drift, onRecreate, disabled }: Props) {
  const { t } = useTranslation(['containers']);
  if (!drift?.recreateRequired) return null;
  const KEY = { 'credential-env': 'reasonEnv', 'broker-identity': 'reasonBroker', 'static-config': 'reasonStatic' } as const; // lot C2: a rotated broker identity
  const reasons = drift.reasons.map(r => t(`containers:staticDrift.${KEY[r] ?? 'reasonStatic'}`));
  return (
    <div role="alert" data-testid="static-drift" className="mb-6 flex items-start gap-3 p-4 rounded-lg bg-amber-500/10 border border-amber-500/40">
      <ExclamationTriangleIcon className="h-5 w-5 text-amber-400 flex-shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0 text-sm">
        <p className="text-amber-200 font-medium">{t('containers:staticDrift.title')}</p>
        <p className="text-content-secondary mt-1">
          {t('containers:staticDrift.desc')}{reasons.length > 0 && <> {t('containers:staticDrift.changed')} {reasons.join(', ')}.</>}
          {drift.detectedBy === 'mtime' && <span className="block text-xs text-content-muted mt-1">{t('containers:staticDrift.legacyHint')}</span>}
        </p>
      </div>
      <button type="button" onClick={onRecreate} disabled={disabled}
        className="flex items-center gap-2 px-3 py-1.5 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg disabled:opacity-50 flex-shrink-0">
        <ArrowUpCircleIcon className="h-4 w-4" /> {t('containers:staticDrift.action')}
      </button>
    </div>
  );
}
