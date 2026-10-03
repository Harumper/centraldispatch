// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { HostPortUse } from '../lib/hostPorts';

/** "Port 80 is already used on this host by …": one line per taken port, nothing when all are free. */
export default function HostPortWarning({ conflicts }: { conflicts: HostPortUse[] }) {
  const { t } = useTranslation('common');
  if (conflicts.length === 0) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300" data-testid="host-port-warning">
      <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
      <div className="space-y-1">
        {conflicts.map((c) => (
          <p key={`${c.port}-${c.container}`}>
            {t('hostPorts.taken', { port: c.port, owner: c.instance ? t('hostPorts.ownerInstance', { name: c.instance }) : t('hostPorts.ownerContainer', { name: c.container }) })}
          </p>
        ))}
        <p className="text-xs text-amber-200/80">{t('hostPorts.hint')}</p>
      </div>
    </div>
  );
}
