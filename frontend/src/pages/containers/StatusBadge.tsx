// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { TraefikInstance, TraefikStatus, TraefikRole } from '../../types/models';
import {
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  EllipsisVerticalIcon,
  CommandLineIcon,
  DocumentTextIcon,
  ArrowPathIcon,
  ArrowUpCircleIcon,
  TrashIcon,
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

// --- Role Badge ---

interface RoleBadgeProps {
  role: TraefikRole;
}

export function RoleBadge({ role }: RoleBadgeProps) {
  const { t } = useTranslation(['common']);
  const isMaster = role === 'MASTER';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
      isMaster ? 'badge-cat-purple' : 'badge-cat-blue'
    }`}>
      {isMaster ? t('common:roles.master') : t('common:roles.dispatcher')}
    </span>
  );
}

// --- Action Dropdown Menu ---

type ActionKey = 'logs' | 'config' | 'deploy' | 'update' | 'delete';

interface ActionMenuProps {
  instance: TraefikInstance;
  onAction: (action: ActionKey) => void;
  isLoading: boolean;
}

interface ActionItem {
  type?: never;
  key: ActionKey;
  label: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  color: string;
  disabled?: boolean;
}

interface DividerItem {
  type: 'divider';
}

type MenuItem = ActionItem | DividerItem;

export function ActionMenu({ instance, onAction, isLoading }: ActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const { t } = useTranslation(['containers', 'common']);
  const deployLabel = instance.status === 'PENDING' ? t('containers:deploy') : t('containers:redeploy');

  const actions: MenuItem[] = [
    { key: 'logs', label: t('containers:viewLogs'), icon: CommandLineIcon, color: 'text-cat-orange-accent' },
    { key: 'config', label: t('containers:previewConfig'), icon: DocumentTextIcon, color: 'text-cat-cyan-accent' },
    { key: 'deploy', label: deployLabel, icon: ArrowPathIcon, color: 'text-cat-blue-accent' },
    { type: 'divider' },
    { key: 'update', label: t('containers:update'), icon: ArrowUpCircleIcon, color: 'text-cat-emerald-accent', disabled: instance.status === 'PENDING' },
    { type: 'divider' },
    { key: 'delete', label: t('common:delete'), icon: TrashIcon, color: 'text-cat-red-accent', disabled: instance.status === 'RUNNING' },
  ];

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors"
      >
        <EllipsisVerticalIcon className="h-5 w-5" />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1 w-48 bg-surface-secondary border border-border rounded-lg shadow-xl z-50 py-1">
          {actions.map((action, i) =>
            action.type === 'divider' ? (
              <div key={i} className="my-1 border-t border-border" />
            ) : (
              <button
                key={action.key}
                onClick={() => {
                  setIsOpen(false);
                  onAction(action.key);
                }}
                disabled={action.disabled || isLoading}
                className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-surface-tertiary disabled:opacity-50 disabled:cursor-not-allowed ${action.color}`}
              >
                <action.icon className="h-4 w-4" />
                {action.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
