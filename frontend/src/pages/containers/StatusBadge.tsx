import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { TraefikInstance, TraefikStatus, TraefikRole, WafMode } from '../../types/models';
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
  label: string;
}> = {
  RUNNING: { icon: CheckCircleIcon, bg: 'bg-green-500/20', text: 'text-green-400', dot: 'bg-green-400', label: 'Running' },
  ERROR: { icon: XCircleIcon, bg: 'bg-red-500/20', text: 'text-red-400', dot: 'bg-red-400', label: 'Error' },
  // STOPPED and PENDING are intended states, not failures → grey, never red.
  STOPPED: { icon: XCircleIcon, bg: 'bg-gray-500/20', text: 'text-gray-400', dot: 'bg-gray-400', label: 'Stopped' },
  PENDING: { icon: ClockIcon, bg: 'bg-gray-500/20', text: 'text-gray-400', dot: 'bg-gray-400', label: 'Not deployed' },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const c = statusConfig[status] || statusConfig.PENDING;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${c.bg} ${c.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot} animate-pulse`} />
      {c.label}
    </span>
  );
}

// --- Role Badge ---

interface RoleBadgeProps {
  role: TraefikRole;
}

export function RoleBadge({ role }: RoleBadgeProps) {
  const isMaster = role === 'MASTER';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
      isMaster ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'
    }`}>
      {isMaster ? 'Master' : 'Dispatcher'}
    </span>
  );
}

// --- WAF Mode Color Helper ---

export function getWafModeColor(mode: WafMode | string): string {
  switch (mode) {
    case 'BLOCK': return 'bg-red-500/20 text-red-300';
    case 'DETECT': return 'bg-yellow-500/20 text-yellow-300';
    default: return 'bg-gray-500/20 text-gray-300';
  }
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
    { key: 'logs', label: t('containers:viewLogs'), icon: CommandLineIcon, color: 'text-orange-400' },
    { key: 'config', label: t('containers:previewConfig'), icon: DocumentTextIcon, color: 'text-cyan-400' },
    { key: 'deploy', label: deployLabel, icon: ArrowPathIcon, color: 'text-blue-400' },
    { type: 'divider' },
    { key: 'update', label: t('containers:update'), icon: ArrowUpCircleIcon, color: 'text-emerald-400', disabled: instance.status === 'PENDING' },
    { type: 'divider' },
    { key: 'delete', label: t('common:delete'), icon: TrashIcon, color: 'text-red-400', disabled: instance.status === 'RUNNING' },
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
