import { useState, type ReactNode } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import DataViewIcon from './DataViewIcon';

interface DataViewGroupProps {
  groupKey: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  iconColor?: string;
  iconBg?: string;
  borderColor?: string;
  count: number;
  defaultOpen?: boolean;
  children: ReactNode;
}

export default function DataViewGroup({ label, icon, iconColor, iconBg, borderColor, count, defaultOpen = true, children }: DataViewGroupProps) {
  const [open, setOpen] = useState(defaultOpen);
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;

  return (
    <div className={`rounded-xl overflow-hidden border ${borderColor ?? 'border-border'}`}>
      <div
        onClick={() => setOpen(!open)}
        className="bg-surface-secondary p-5 flex items-center gap-4 cursor-pointer transition-colors hover:border-border-secondary"
      >
        <DataViewIcon icon={icon ?? Chevron} color={iconColor} bg={iconBg ?? 'bg-surface-tertiary'} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Chevron className="h-4 w-4 text-content-muted flex-shrink-0" />
            <span className="font-semibold text-content-primary truncate">{label}</span>
            <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-muted">{count}</span>
          </div>
        </div>
      </div>
      {open && (
        <div className="p-3 border-t border-border">
          {children}
        </div>
      )}
    </div>
  );
}
