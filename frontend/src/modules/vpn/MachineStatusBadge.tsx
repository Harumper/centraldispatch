// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { MachineStatus } from './vpnApi';

const STYLE: Record<MachineStatus, string> = {
  PENDING: 'bg-amber-500/20 text-amber-300',
  ACTIVE: 'bg-green-500/20 text-green-300',
  REVOKED: 'bg-red-500/20 text-red-300',
};

export default function MachineStatusBadge({ status }: { status: MachineStatus }) {
  const { t } = useTranslation('vpn');
  return <span className={`text-xs px-2 py-1 rounded ${STYLE[status]}`} data-testid="machine-status">{t(`machines.status.${status}`)}</span>;
}
