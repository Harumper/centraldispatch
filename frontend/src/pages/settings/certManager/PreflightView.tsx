// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-2b — the preflight of the switch to CD's certificates, as `certsMaster status` shows it. */
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import type { Preflight } from '../../../services/certManagerApi';

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? CheckCircleIcon : XCircleIcon;
  return <li className="flex items-start gap-2"><Icon className={`h-4 w-4 flex-shrink-0 mt-0.5 ${ok ? 'text-green-400' : 'text-red-400'}`} /><span>{children}</span></li>;
}

export default function PreflightView({ p }: { p: Preflight }) {
  const { t } = useTranslation('certificates');
  return (
    <ul className="space-y-1 text-sm text-content-secondary" data-testid="master-preflight">
      <Check ok={p.issuerOn}>{t(p.issuerOn ? 'master.pf.issuerOn' : 'master.pf.issuerOff')}</Check>
      <Check ok={!p.directoryRefused}>
        {t('master.pf.directory', { kind: t(p.production ? 'master.pf.production' : 'master.pf.notProduction'), directory: p.directory })}
        {p.directoryRefused && <span className="block text-red-300 break-words" data-testid="preflight-directory-refused">{p.directoryRefused}</span>}
      </Check>
      <Check ok={p.uncovered.length === 0}>
        {t('master.pf.coverage', { served: p.served, required: p.required })}
        {p.uncovered.length > 0 && <span className="block text-red-300 [overflow-wrap:anywhere]">{t('master.pf.uncovered', { count: p.uncovered.length, names: p.uncovered.slice(0, 8).join(', ') })}</span>}
      </Check>
      {p.expiringSoon.length > 0 && <li className="text-yellow-300 text-xs">{t('master.pf.expiringSoon', { count: p.expiringSoon.length })}</li>}
    </ul>
  );
}
