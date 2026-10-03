// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';

interface DataViewEmptyProps {
  icon?: React.ComponentType<{ className?: string }>;
  text: string;
  hint?: string;
  /** `tourId`: stable data-tour anchor for the guided tour (never a CSS selector). */
  addButton?: { label: string; to: string; tourId?: string };
}

export default function DataViewEmpty({ icon: Icon, text, hint, addButton }: DataViewEmptyProps) {
  const navigate = useNavigate();

  return (
    <div className="text-center py-12 bg-surface-secondary rounded-xl border border-border">
      {Icon && <Icon className="h-12 w-12 text-content-muted mx-auto mb-4" />}
      <p className="text-content-secondary">{text}</p>
      {hint && <p className="text-sm text-content-muted mt-1">{hint}</p>}
      {addButton && (
        <button
          onClick={() => navigate(addButton.to)}
            data-tour={addButton.tourId}
          className="mt-4 text-primary-400 hover:text-primary-300 transition-colors"
        >
          {addButton.label}
        </button>
      )}
    </div>
  );
}
