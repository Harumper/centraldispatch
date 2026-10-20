// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TraefikInstance } from '../../types/models';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { useTranslation } from 'react-i18next';

export interface ConfigPreviewData {
  staticConfig: string;
  dynamicConfig: string;
}

interface ConfigPreviewModalProps {
  instance: TraefikInstance;
  configPreview: ConfigPreviewData | null;
  configLoading: boolean;
  onClose: () => void;
  inline?: boolean;
}

export default function ConfigPreviewModal({
  instance,
  configPreview,
  configLoading,
  onClose,
  inline,
}: ConfigPreviewModalProps) {
  const { t } = useTranslation(['containers', 'common']);
  const content = (
    <div>
      {!inline && (
        <div className="p-6 border-b border-border flex items-center justify-between">
          <h2 className="text-xl font-semibold text-content-primary">{t('containers:detail.configTitle', { name: instance.name })}</h2>
          <button onClick={onClose} aria-label={t('common:closeDialog')} className="p-1 text-content-secondary hover:text-content-primary">
            <XMarkIcon className="h-6 w-6" />
          </button>
        </div>
      )}
      <div className={inline ? 'flex-1 min-h-0 overflow-y-auto' : 'p-6'} data-testid={inline ? 'config-preview-viewer' : undefined}>
        {configLoading ? (
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
          </div>
        ) : configPreview ? (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-medium text-content-secondary mb-2">traefik.yml</h3>
              <pre className="bg-surface-primary rounded-lg p-4 overflow-x-auto text-sm text-content-secondary font-mono">
                {configPreview.staticConfig}
              </pre>
            </div>
            <div>
              <h3 className="text-sm font-medium text-content-secondary mb-2">dynamic.yml</h3>
              <pre className="bg-surface-primary rounded-lg p-4 overflow-x-auto text-sm text-content-secondary font-mono">
                {configPreview.dynamicConfig}
              </pre>
            </div>
          </div>
        ) : (
          <p className="text-center text-content-secondary">{t('containers:detail.configLoadFailed')}</p>
        )}
      </div>
    </div>
  );

  if (inline) return content;

  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-50 p-4">
      <div className="bg-surface-secondary rounded-xl w-full max-w-4xl border border-border max-h-[90vh] overflow-y-auto">
        {content}
      </div>
    </div>
  );
}
