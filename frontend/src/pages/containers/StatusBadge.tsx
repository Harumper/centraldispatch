// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { TraefikStatus } from '../../types/models';
import {
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
} from '@heroicons/react/24/outline';

// --- Status Badge ---

interface StatusBadgeProps {
  status: TraefikStatus;
}

const statusConfig: Record<string, {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  bg: string;
  text: string;
  dot: string;
  /** i18n key resolved at render time. */
  label: string;
}> = {
  RUNNING: { icon: CheckCircleIcon, bg: 'bg-success-bg', text: 'text-success', dot: 'bg-success', label: 'common:status.running' },
  ERROR: { icon: XCircleIcon, bg: 'bg-danger-bg', text: 'text-danger', dot: 'bg-danger', label: 'common:status.error' },
  // STOPPED and PENDING are intended states, not failures → grey, never red.
  STOPPED: { icon: XCircleIcon, bg: 'bg-neutral-bg', text: 'text-content-secondary', dot: 'bg-content-secondary', label: 'common:status.stopped' },
  PENDING: { icon: ClockIcon, bg: 'bg-neutral-bg', text: 'text-content-secondary', dot: 'bg-content-secondary', label: 'containers:config.notDeployed' },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const { t } = useTranslation(['containers', 'common']);
  const c = statusConfig[status] || statusConfig.PENDING;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${c.bg} ${c.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot} animate-pulse`} />
      {t(c.label)}
    </span>
  );
}
