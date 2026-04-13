import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRightIcon, EllipsisVerticalIcon } from '@heroicons/react/24/outline';

interface Action {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  disabled?: boolean;
  spinning?: boolean;
}

interface DataViewActionsProps {
  detailTo: string;
  /** Primary action — always visible as icon button */
  primaryAction?: Action;
  /** Secondary actions — in overflow menu */
  menuActions?: Action[];
}

/** Action buttons for list items. Stops click propagation so the card navigation isn't triggered. */
export default function DataViewActions({ detailTo, primaryAction, menuActions }: DataViewActionsProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const stop = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div className="flex items-center gap-1 flex-shrink-0" onClick={stop}>
      {/* Primary action */}
      {primaryAction && (
        <button
          onClick={primaryAction.onClick}
          disabled={primaryAction.disabled}
          title={primaryAction.label}
          className="p-1.5 text-content-secondary hover:text-primary-400 hover:bg-surface-tertiary rounded-lg transition-colors disabled:opacity-50"
        >
          <primaryAction.icon className={`h-4 w-4 ${primaryAction.spinning ? 'animate-spin' : ''}`} />
        </button>
      )}

      {/* Overflow menu */}
      {menuActions && menuActions.length > 0 && (
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="p-1.5 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors"
          >
            <EllipsisVerticalIcon className="h-4 w-4" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-full mt-1 w-40 bg-surface-secondary border border-border rounded-lg shadow-xl z-10 py-1">
              {menuActions.map((action) => (
                <button
                  key={action.label}
                  onClick={() => { setMenuOpen(false); action.onClick(); }}
                  disabled={action.disabled}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-content-secondary hover:bg-surface-tertiary transition-colors disabled:opacity-50"
                >
                  <action.icon className={`h-4 w-4 ${action.spinning ? 'animate-spin' : ''}`} />
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Details chevron */}
      <button
        onClick={() => navigate(detailTo)}
        title="Details"
        className="p-1.5 text-content-muted hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors"
      >
        <ChevronRightIcon className="h-4 w-4" />
      </button>
    </div>
  );
}
