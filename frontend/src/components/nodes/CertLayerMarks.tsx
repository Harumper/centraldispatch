// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3a — a domain block under the certificate layer: WHO HOLDS THE KEY (the first thing to read,
 * no selection needed), where TLS ends, a handover under way (wish ≠ now, as in the inventory), a
 * renewal failing. Nothing when the layer is off or the domain serves no Let's Encrypt certificate.
 */
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { KeyIcon, ArrowsRightLeftIcon, ServerIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { useCertLayer } from '../../pages/canvas/certLayer';
import { certLayerMark, type DomainCertFields } from '../../lib/certLayer';

export default function CertLayerMarks({ domain }: { domain: DomainCertFields & { id: string } }) {
  const { t } = useTranslation('canvas');
  const layer = useCertLayer();
  if (!layer.on) return null;
  const mark = certLayerMark(domain, layer.masterTlsSource);
  if (!mark) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 mb-3" data-testid="cert-layer-marks">
      <span className={clsx('inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded', mark.central ? 'bg-primary-500/20 text-primary-300' : 'bg-purple-500/20 text-purple-300')}
        data-testid="cert-key-holder" data-holder={mark.holder} title={t(`certLayer.keyTitle.${mark.holder}`)}>
        <KeyIcon className="h-3 w-3" />{t(`certLayer.key.${mark.holder}`)}
      </span>
      <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary" data-testid="cert-terminates">
        <ServerIcon className="h-3 w-3" />{t(`certLayer.terminates.${mark.terminates}`)}{/* T4: the only lock is the domain's own */}
      </span>
      {mark.handoverTo && (
        <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300" data-testid="cert-handover"
          title={t('certLayer.handoverTitle', { wish: t(`certLayer.terminates.${mark.handoverTo}`), active: t(`certLayer.terminates.${mark.terminates}`) })}>
          <ArrowsRightLeftIcon className="h-3 w-3" />{t('certLayer.handover')}
        </span>
      )}
      {layer.failing.has(domain.id) && (
        <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-red-500/20 text-red-300" data-testid="cert-renewal-failing">
          <ExclamationTriangleIcon className="h-3 w-3" />{t('certLayer.renewalFailing')}
        </span>
      )}
    </div>
  );
}
