import { createContext, useContext, useState, useCallback } from 'react';
import { ExclamationTriangleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'info';
}

interface ConfirmContextType {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextType | null>(null);

export function useConfirm(): (options: ConfirmOptions) => Promise<boolean> {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within ConfirmProvider');
  return ctx.confirm;
}

const variantStyles = {
  danger: { bg: 'bg-red-500/20', text: 'text-red-400', btn: 'bg-red-600 hover:bg-red-700' },
  warning: { bg: 'bg-amber-500/20', text: 'text-amber-400', btn: 'bg-amber-600 hover:bg-amber-700' },
  info: { bg: 'bg-primary-500/20', text: 'text-primary-400', btn: 'bg-primary-600 hover:bg-primary-700' },
};

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{
    options: ConfirmOptions;
    resolve: (val: boolean) => void;
  } | null>(null);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setState({ options, resolve });
    });
  }, []);

  const handleConfirm = () => {
    state?.resolve(true);
    setState(null);
  };

  const handleCancel = () => {
    state?.resolve(false);
    setState(null);
  };

  const v = state ? variantStyles[state.options.variant || 'danger'] : variantStyles.danger;

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {state && (
        <ConfirmDialog
          options={state.options}
          variant={v}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
        />
      )}
    </ConfirmContext.Provider>
  );
}

interface ConfirmDialogProps {
  options: ConfirmOptions;
  variant: typeof variantStyles[keyof typeof variantStyles];
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmDialog({ options, variant, onConfirm, onCancel }: ConfirmDialogProps) {
  const dialogRef = useFocusTrap<HTMLDivElement>(true, onCancel);
  const titleId = 'confirm-dialog-title';
  const descId = 'confirm-dialog-desc';

  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-[70]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="bg-surface-secondary rounded-xl p-6 w-full max-w-md mx-4 border border-border shadow-2xl"
      >
        <div className="flex items-start gap-4">
          <div className={`p-2 rounded-lg ${variant.bg}`}>
            <ExclamationTriangleIcon className={`h-6 w-6 ${variant.text}`} aria-hidden="true" />
          </div>
          <div className="flex-1">
            <h3 id={titleId} className="text-lg font-semibold text-content-primary">
              {options.title || 'Confirm'}
            </h3>
            <p id={descId} className="text-content-secondary text-sm mt-2 whitespace-pre-line">
              {options.message}
            </p>
          </div>
          <button
            onClick={onCancel}
            aria-label="Close dialog"
            className="p-1 text-content-secondary hover:text-content-primary"
          >
            <XMarkIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="flex justify-end gap-3 mt-6">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors"
          >
            {options.cancelLabel || 'Cancel'}
          </button>
          <button
            onClick={onConfirm}
            className={`px-4 py-2 text-content-primary rounded-lg transition-colors ${variant.btn}`}
          >
            {options.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
