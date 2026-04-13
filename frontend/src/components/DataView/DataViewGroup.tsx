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
    <div>
      {/* Header — same structure as DataViewListItem */}
      <div
        onClick={() => setOpen(!open)}
        className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary flex items-center gap-4 ${borderColor ?? 'border-border'}`}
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

      {/* Expanded content */}
      {open && (
        <div className="mt-2 ml-6 pl-6 border-l-2 border-border">
          <div className="space-y-3 py-1">
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
