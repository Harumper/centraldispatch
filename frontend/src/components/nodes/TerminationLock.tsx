// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-3b — the lock on the node where the selected domain's TLS ends (certificate layer): and whose key it serves. */
import { useTranslation } from 'react-i18next';
import { LockClosedIcon } from '@heroicons/react/24/solid';
import { useCertLayer } from '../../pages/canvas/certLayer';

export default function TerminationLock({ nodeId }: { nodeId: string }) {
  const { t } = useTranslation('canvas');
  const { on, lock } = useCertLayer();
  if (!on || lock?.nodeId !== nodeId) return null;
  return (
    <div className="flex items-center gap-1 mb-2 text-xs px-2 py-1 rounded bg-cyan-500/20 text-cyan-200" data-testid="termination-lock" data-kind={lock.kind}>
      <LockClosedIcon className="h-3.5 w-3.5 flex-shrink-0" />{t(`certLayer.lock.${lock.kind}`)}
    </div>
  );
}
