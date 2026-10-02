// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S4: detail-header indicator of the scheduled local-resolution check,
 * with the last-check date in its tooltip. A button when `onClick` is given
 * (opens the DNS tab, where the TxtBlockerPanel shows the live detail).
 */
import { useTranslation } from 'react-i18next';
import { LOCAL_CHECK_STYLE, formatCheckedAt, type Monitored } from '../../lib/localCheck';

interface Props extends Monitored { onClick?: () => void }

export default function LocalCheckBadge({ localZone, localCheckStatus, localCheckedAt, onClick }: Props) {
  const { t } = useTranslation(['domains']);
  if (!localZone || !localCheckStatus) return null;
  const { className, icon: Icon } = LOCAL_CHECK_STYLE[localCheckStatus];
  const statusLabel = t(`domains:localCheck.${localCheckStatus}`);
  const title = t('domains:localCheck.lastCheck', { date: formatCheckedAt(localCheckedAt) }) + (onClick ? ` — ${t('domains:localCheck.openDns')}` : '');
  const cls = `inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded ${className}`;
  const body = <><Icon className="h-3.5 w-3.5" />{statusLabel}</>;
  if (!onClick) return <span className={cls} title={title}>{body}</span>;
  return (
    <button type="button" onClick={onClick} className={`${cls} hover:brightness-125 transition`} title={title}
      aria-label={`${t('domains:localCheck.label')}: ${statusLabel}`}>
      {body}
    </button>
  );
}
