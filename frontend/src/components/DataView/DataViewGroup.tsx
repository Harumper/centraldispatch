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
        className="w-full flex items-center gap-4 px-5 py-5 bg-surface-tertiary/50 hover:bg-surface-tertiary transition-colors text-left"
      >
        <div className="p-2.5 rounded-lg bg-surface-tertiary flex-shrink-0 flex items-center justify-center">
          {icon || (open
            ? <ChevronDownIcon className="h-5 w-5 text-content-muted" />
            : <ChevronRightIcon className="h-5 w-5 text-content-muted" />
          )}
        </div>
        <div className="flex items-center gap-2 flex-1">
          {open
            ? <ChevronDownIcon className="h-4 w-4 text-content-muted flex-shrink-0" />
            : <ChevronRightIcon className="h-4 w-4 text-content-muted flex-shrink-0" />
          }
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
