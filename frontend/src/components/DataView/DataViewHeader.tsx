// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { PlusIcon } from '@heroicons/react/24/outline';

interface DataViewHeaderProps {
  title: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  /** `tourId`: stable data-tour anchor for the guided tour (never a CSS selector). */
  addButton?: { label: string; to: string; tourId?: string };
  extra?: React.ReactNode;
}

export default function DataViewHeader({ title, subtitle, icon: Icon, addButton, extra }: DataViewHeaderProps) {
  const navigate = useNavigate();

  return (
    <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
      <div className="flex items-center gap-4 min-w-0">
        {Icon && (
          <div className="p-3 rounded-xl bg-surface-tertiary border border-border">
            <Icon className="h-7 w-7 text-content-secondary" />
          </div>
        )}
        <div>
          <h1 className="text-2xl font-bold text-content-primary">{title}</h1>
          {subtitle && <p className="text-content-secondary mt-1">{subtitle}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {extra}
        {addButton && (
          <button
            onClick={() => navigate(addButton.to)}
            data-tour={addButton.tourId}
            className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
          >
            <PlusIcon className="h-5 w-5" />
            {addButton.label}
          </button>
        )}
      </div>
    </div>
  );
}
