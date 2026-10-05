// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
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

function ActionButton({ action }: { action: Action }) {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      onClick={action.onClick}
      disabled={action.disabled}
      title={action.label}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="px-2.5 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 border transition-transform duration-100 active:scale-95 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
      style={{
        backgroundColor: hovered ? '#0ea5e9' : 'var(--bg-tertiary)',
        color: hovered ? '#ffffff' : 'var(--text-secondary)',
        borderColor: hovered ? '#0ea5e9' : 'var(--border-primary)',
      }}
    >
      <action.icon className={`h-3.5 w-3.5 ${action.spinning ? 'animate-spin' : ''}`} />
      <span className="hidden sm:inline">{action.label}</span>
    </button>
  );
}

function DetailButton({ to }: { to: string }) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const [hovered, setHovered] = useState(false);

  return (
    <button
      onClick={() => navigate(to)}
      title={t('common:details')}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="px-2.5 py-1.5 rounded-lg text-sm font-medium flex items-center gap-1.5 border transition-transform duration-100 active:scale-95 cursor-pointer"
      style={{
        backgroundColor: hovered ? '#0284c7' : 'rgba(2, 132, 199, 0.1)',
        color: hovered ? '#ffffff' : '#38bdf8',
        borderColor: hovered ? '#0284c7' : 'rgba(14, 165, 233, 0.3)',
      }}
    >
      <span className="hidden sm:inline">Details</span>
      <ChevronRightIcon className="h-3.5 w-3.5" />
    </button>
  );
}

export default function DataViewActions({ detailTo, primaryAction, menuActions }: DataViewActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuHovered, setMenuHovered] = useState(false);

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
    <div className="flex items-center gap-1.5 flex-shrink-0" onClick={stop}>
      {primaryAction && <ActionButton action={primaryAction} />}

      {menuActions && menuActions.length > 0 && (
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            onMouseEnter={() => setMenuHovered(true)}
            onMouseLeave={() => setMenuHovered(false)}
            className="px-2.5 py-1.5 rounded-lg flex items-center border transition-transform duration-100 active:scale-95 cursor-pointer"
            style={{
              backgroundColor: menuHovered ? 'var(--bg-tertiary)' : 'var(--bg-tertiary)',
              color: menuHovered ? 'var(--text-primary)' : 'var(--text-secondary)',
              borderColor: menuHovered ? 'var(--border-secondary)' : 'var(--border-primary)',
            }}
          >
            <EllipsisVerticalIcon className="h-3.5 w-3.5" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-full mt-1 w-44 bg-surface-secondary border border-border rounded-lg shadow-xl z-10 py-1">
              {menuActions.map((action) => (
                <button
                  key={action.label}
                  onClick={() => { setMenuOpen(false); action.onClick(); }}
                  disabled={action.disabled}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm transition-colors disabled:opacity-40 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-tertiary)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                >
                  <action.icon className={`h-4 w-4 ${action.spinning ? 'animate-spin' : ''}`} />
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <DetailButton to={detailTo} />
    </div>
  );
}
