import { useState, type ReactNode } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';

interface DataViewGroupProps {
  groupKey: string;
  label: string;
  icon?: ReactNode;
  count: number;
  defaultOpen?: boolean;
  children: ReactNode;
}

export default function DataViewGroup({ label, icon, count, defaultOpen = true, children }: DataViewGroupProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-5 py-3 bg-surface-tertiary/50 hover:bg-surface-tertiary transition-colors text-left"
      >
        {open
          ? <ChevronDownIcon className="h-4 w-4 text-content-muted flex-shrink-0" />
          : <ChevronRightIcon className="h-4 w-4 text-content-muted flex-shrink-0" />
        }
        {icon && <span className="flex-shrink-0">{icon}</span>}
        <span className="font-medium text-content-primary">{label}</span>
        <span className="text-xs text-content-muted">({count})</span>
      </button>
      {open && (
        <div className="p-3">
          {children}
        </div>
      )}
    </div>
  );
}
