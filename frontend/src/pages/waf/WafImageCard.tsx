// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import type { UseMutationResult } from '@tanstack/react-query';
import type { WafImageData } from '../../hooks/useWafStatus';

interface WafImageCardProps {
  image?: WafImageData;
  isWafDeployed: boolean;
  /** When given (the /waf/:id page), an out-of-date WAF offers "Update" = recreate. */
  update?: Pick<UseMutationResult<unknown, unknown, void>, 'mutate' | 'isPending'>;
}

const short = (digest: string) => digest.replace(/^sha256:/, '').slice(0, 12);

/**
 * Engine & ruleset (Track 1, lot 1): which OWASP CRS / ModSecurity the WAF runs,
 * the pinned image (digest + date) and whether the container provably runs it.
 * Honest by construction: "up to date" only when the running digest IS the pin.
 */
export default function WafImageCard({ image, isWafDeployed, update }: WafImageCardProps) {
  const { t } = useTranslation('waf');
  if (!image) return null;
  const { target } = image;
  const facts: Array<[string, string | null]> = [
    [t('image.crs'), target.crsVersion],
    [t('image.modsec'), target.modsecVersion],
    [t('image.date'), target.imageDate],
    [t('image.digest'), short(target.digest)],
  ];
  const stale = isWafDeployed && !image.upToDate;
  return (
    <div className="space-y-3" data-testid="waf-image-card">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h4 className="text-sm font-semibold text-content-primary">{t('image.title')}</h4>
        {isWafDeployed && (
          <span className={`text-xs px-2 py-1 rounded ${stale ? 'badge-warning' : 'badge-success'}`}>
            {stale ? t('image.updateAvailable') : t('image.upToDate')}
          </span>
        )}
      </div>
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {facts.filter(([, v]) => v).map(([label, value]) => (
          <div key={label} className="bg-surface-tertiary rounded-lg p-3">
            <dt className="text-xs text-content-muted mb-1">{label}</dt>
            <dd className="text-sm text-content-primary font-mono">{value}</dd>
          </div>
        ))}
      </dl>
      {target.source === 'override' && <p className="text-xs text-warning">{t('image.override')}</p>}
      {!isWafDeployed && <p className="text-xs text-content-muted">{t('image.notDeployed')}</p>}
      {stale && (
        <div className="flex items-center justify-between gap-4 flex-wrap rounded-lg border border-warning-border bg-warning-bg p-3">
          <p className="text-sm text-warning">{t('image.updateText', { running: image.running ?? t('image.unknownImage') })}</p>
          {update && (
            <button type="button" onClick={() => update.mutate()} disabled={update.isPending}
              className="flex items-center gap-2 px-3 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors text-white text-sm font-medium disabled:opacity-50">
              <ArrowPathIcon className={`h-4 w-4 ${update.isPending ? 'animate-spin' : ''}`} />
              {update.isPending ? t('image.updating') : t('image.update')}
            </button>
          )}
        </div>
      )}
      <p className="text-xs text-content-muted">{t('image.hint')}</p>
    </div>
  );
}
