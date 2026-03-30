import type { TraefikInstance } from '../../types/models';
import { XMarkIcon } from '@heroicons/react/24/outline';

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
  const content = (
    <div>
      {!inline && (
        <div className="p-6 border-b border-gray-700 flex items-center justify-between">
          <h2 className="text-xl font-semibold text-white">Config - {instance.name}</h2>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <XMarkIcon className="h-6 w-6" />
          </button>
        </div>
      )}
      <div className={inline ? '' : 'p-6'}>
        {configLoading ? (
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
          </div>
        ) : configPreview ? (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-medium text-gray-400 mb-2">traefik.yml</h3>
              <pre className="bg-gray-900 rounded-lg p-4 overflow-x-auto text-sm text-gray-300 font-mono">
                {configPreview.staticConfig}
              </pre>
            </div>
            <div>
              <h3 className="text-sm font-medium text-gray-400 mb-2">dynamic.yml</h3>
              <pre className="bg-gray-900 rounded-lg p-4 overflow-x-auto text-sm text-gray-300 font-mono">
                {configPreview.dynamicConfig}
              </pre>
            </div>
          </div>
        ) : (
          <p className="text-center text-gray-400">Failed to load config</p>
        )}
      </div>
    </div>
  );

  if (inline) return content;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-xl w-full max-w-4xl border border-gray-700 max-h-[90vh] overflow-y-auto">
        {content}
      </div>
    </div>
  );
}
