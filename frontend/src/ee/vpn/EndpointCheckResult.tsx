// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { EndpointCheck } from './vpnApi';

/** Outcome of the endpoint resolution check (E1) — informative, it never blocks the save. */
export default function EndpointCheckResult({ result }: { result: EndpointCheck }) {
  const { t } = useTranslation('vpn');
  const ok = result.verdict === 'ok';
  const Icon = ok ? CheckCircleIcon : ExclamationTriangleIcon;
  const vars = { host: result.host, resolved: result.resolved.join(', '), publicIp: result.publicIp ?? '?' };
  return (
    <p role={ok ? undefined : 'alert'} data-testid="vpn-endpoint-check"
      className={`flex items-start gap-2 text-xs rounded-lg p-3 border ${ok ? 'text-green-300 bg-green-500/10 border-green-500/30' : 'text-amber-300 bg-amber-500/10 border-amber-500/30'}`}>
      <Icon className="h-4 w-4 shrink-0" /><span>{t(`endpointCheck.${result.verdict}`, vars)}</span>
    </p>
  );
}
