// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { hasUnverifiedHttpsBackend } from '../lib/serviceFormModel';
import type { ServiceValues } from '../lib/serviceFormModel';

interface UnverifiedHttpsWarningProps {
  service: Pick<ServiceValues, 'backends' | 'insecureSkipVerify'>;
  className?: string;
}

/**
 * Level-1 guard (warning, never a block): an https backend row without
 * "skip backend certificate verification" fails with x509 on self-signed or
 * IP-addressed backends. Renders nothing when the combination is fine.
 */
export default function UnverifiedHttpsWarning({ service, className = '' }: UnverifiedHttpsWarningProps) {
  const { t } = useTranslation(['services']);
  if (!hasUnverifiedHttpsBackend(service)) return null;
  return (
    <div role="alert" className={`flex items-start gap-3 p-3 bg-amber-500/10 border border-warning-border rounded-lg ${className}`}>
      <ExclamationTriangleIcon className="h-5 w-5 text-amber-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
      <p className="text-sm text-amber-200">{t('services:general.unverifiedHttpsWarning')}</p>
    </div>
  );
}
