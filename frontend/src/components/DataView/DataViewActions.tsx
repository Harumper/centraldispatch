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
  primaryAction?: Action;
  menuActions?: Action[];
}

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

  const btnBase = 'px-2.5 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 flex items-center gap-1.5 border cursor-pointer';
  const btnAction = `${btnBase} border-border bg-surface-tertiary text-content-secondary hover:bg-primary-500 hover:text-white hover:border-primary-500 active:scale-95 disabled:opacity-40 disabled:pointer-events-none`;
  const btnMenu = `${btnBase} border-border bg-surface-tertiary text-content-secondary hover:bg-content-muted/20 hover:text-content-primary hover:border-content-muted/40 active:scale-95`;
  const btnDetail = `${btnBase} border-primary-500/30 bg-primary-600/10 text-primary-400 hover:bg-primary-600 hover:text-white hover:border-primary-600 active:scale-95`;

  return (
    <div className="flex items-center gap-1.5 flex-shrink-0" onClick={stop}>
      {/* Primary action */}
      {primaryAction && (
        <button
          onClick={primaryAction.onClick}
          disabled={primaryAction.disabled}
          title={primaryAction.label}
          className={btnAction}
        >
          <primaryAction.icon className={`h-3.5 w-3.5 ${primaryAction.spinning ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{primaryAction.label}</span>
        </button>
      )}

      {/* Overflow menu */}
      {menuActions && menuActions.length > 0 && (
        <div className="relative" ref={menuRef}>
          <button onClick={() => setMenuOpen(!menuOpen)} className={btnMenu}>
            <EllipsisVerticalIcon className="h-3.5 w-3.5" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-full mt-1 w-44 bg-surface-secondary border border-border rounded-lg shadow-xl z-10 py-1">
              {menuActions.map((action) => (
                <button
                  key={action.label}
                  onClick={() => { setMenuOpen(false); action.onClick(); }}
                  disabled={action.disabled}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-content-secondary hover:bg-surface-tertiary transition-colors disabled:opacity-40"
                >
                  <action.icon className={`h-4 w-4 ${action.spinning ? 'animate-spin' : ''}`} />
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Details button */}
      <button
        onClick={() => navigate(detailTo)}
        title="Details"
        className={btnDetail}
      >
        <span className="hidden sm:inline">Details</span>
        <ChevronRightIcon className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
