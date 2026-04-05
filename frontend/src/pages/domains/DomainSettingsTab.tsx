import { ExclamationTriangleIcon, TrashIcon } from '@heroicons/react/24/outline';

interface DomainSettingsTabProps {
  onDelete: () => void;
  hasRoutes: boolean;
}

export default function DomainSettingsTab({ onDelete, hasRoutes }: DomainSettingsTabProps) {
  return (
    <div className="space-y-8">
      {/* Danger Zone */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
          <h3 className="text-red-400 font-medium">Danger Zone</h3>
        </div>
        <div className="border border-red-500/20 rounded-lg p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-300">Delete this domain</p>
              <p className="text-xs text-gray-500 mt-0.5">
                {hasRoutes
                  ? 'All routes and DNS records will be deleted with this domain.'
                  : 'This action cannot be undone. All DNS records will be deleted.'}
              </p>
            </div>
            <button onClick={onDelete}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors">
              <TrashIcon className="h-4 w-4" /> Delete Domain
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
