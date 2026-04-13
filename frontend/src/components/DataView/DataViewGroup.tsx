import { useState, type ReactNode } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import DataViewIcon from './DataViewIcon';

interface DataViewGroupProps {
  groupKey: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  iconColor?: string;
  iconBg?: string;
  count: number;
  defaultOpen?: boolean;
  children: ReactNode;
}

export default function DataViewGroup({ label, icon, iconColor, iconBg, count, defaultOpen = true, children }: DataViewGroupProps) {
  const [open, setOpen] = useState(defaultOpen);
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;

  return (
    <div className="border border-border-secondary rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-4 px-5 py-5 bg-surface-tertiary/50 hover:bg-surface-tertiary transition-colors text-left"
      >
        <DataViewIcon icon={icon ?? Chevron} color={iconColor} bg={iconBg ?? 'bg-surface-tertiary'} />
        <div className="flex items-center gap-2 flex-1">
          <Chevron className="h-4 w-4 text-content-muted flex-shrink-0" />
          <span className="font-semibold text-content-primary">{label}</span>
          <span className="text-xs text-content-muted">({count})</span>
        </div>
      </button>
      {open && (
        <div className="p-3">
          {children}
        </div>
      )}
    </div>
  );
}
