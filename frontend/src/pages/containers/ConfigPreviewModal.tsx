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

/**
 * One configuration file: its name as a header, its content in a viewer of BOUNDED height (relative units) that
 * scrolls inside — several files stay scannable instead of one endless page.
 */
function ConfigFile({ name, hint, content }: { name: string; hint: string; content: string }) {
  return (
    <section className="rounded-lg border border-border overflow-hidden" data-testid={`config-file-${name}`}>
      <header className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2 bg-surface-tertiary border-b border-border">
        <h3 className="font-mono text-sm font-medium text-content-primary">{name}</h3>
        <span className="text-xs text-content-muted">{hint}</span>
      </header>
      <pre className="max-h-[clamp(16rem,55vh,40rem)] overflow-auto bg-surface-primary p-4 text-sm text-content-secondary font-mono" data-testid={`config-file-${name}-body`}>{content}</pre>
    </section>
  );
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
      <div className={inline ? '' : 'p-6'} data-testid={inline ? 'config-preview-viewer' : undefined}>
        {configLoading ? (
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
          </div>
        ) : configPreview ? (
          <div className="space-y-6">
            <ConfigFile name="traefik.yml" hint={t('containers:detail.staticConfigHint')} content={configPreview.staticConfig} />
            <ConfigFile name="dynamic.yml" hint={t('containers:detail.dynamicConfigHint')} content={configPreview.dynamicConfig} />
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
