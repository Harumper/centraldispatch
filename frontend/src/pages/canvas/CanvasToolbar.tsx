import type { UseMutationResult } from '@tanstack/react-query';
import { Panel } from 'reactflow';
import {
  PlusIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  Squares2X2Icon,
  TableCellsIcon,
  EyeIcon,
  EyeSlashIcon,
  GlobeAltIcon,
} from '@heroicons/react/24/outline';

type ViewMode = 'canvas' | 'table';

interface PendingChangesData {
  count: number;
}

interface ApplyAllResponse {
  data: {
    results: Array<{ success: boolean }>;
  };
}

interface CanvasToolbarProps {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  showInternet: boolean;
  setShowInternet: (show: boolean) => void;
  showServices: boolean;
  setShowServices: (show: boolean) => void;
  pendingChanges: PendingChangesData | undefined;
  applyAllChanges: UseMutationResult<ApplyAllResponse, Error, void>;
  onRefresh: () => void;
  showAddMenu: boolean;
  setShowAddMenu: (show: boolean) => void;
}

export default function CanvasToolbar({
  viewMode,
  setViewMode,
  showInternet,
  setShowInternet,
  showServices,
  setShowServices,
  pendingChanges,
  applyAllChanges,
  onRefresh,
  showAddMenu,
  setShowAddMenu,
}: CanvasToolbarProps) {
  return (
    <>
      {/* Top Left - Title */}
      <Panel position="top-left" className="flex gap-2">
        <div className="bg-gray-800 rounded-lg border border-gray-700 p-2">
          <h1 className="text-white font-semibold px-2">Infrastructure Canvas</h1>
        </div>
      </Panel>

      {/* Top Right - Controls */}
      <Panel position="top-right" className="flex gap-2">
        {/* View Mode Toggle */}
        <div className="flex bg-gray-800 rounded-lg border border-gray-700 p-1">
          <button
            onClick={() => setViewMode('canvas')}
            className={`flex items-center px-3 py-1.5 rounded transition-colors ${
              viewMode === 'canvas'
                ? 'bg-primary-600 text-white'
                : 'text-gray-400 hover:text-white'
            }`}
            title="Canvas View"
          >
            <Squares2X2Icon className="h-4 w-4 mr-1" />
            Canvas
          </button>
          <button
            onClick={() => setViewMode('table')}
            className={`flex items-center px-3 py-1.5 rounded transition-colors ${
              viewMode === 'table'
                ? 'bg-primary-600 text-white'
                : 'text-gray-400 hover:text-white'
            }`}
            title="Table View"
          >
            <TableCellsIcon className="h-4 w-4 mr-1" />
            Table
          </button>
        </div>

        {/* Show/Hide Internet Toggle */}
        {viewMode === 'canvas' && (
          <button
            onClick={() => setShowInternet(!showInternet)}
            className={`flex items-center px-3 py-2 rounded-lg border transition-colors ${
              showInternet
                ? 'bg-emerald-600/20 border-emerald-600/50 text-emerald-400'
                : 'bg-gray-800 border-gray-700 text-gray-300 hover:text-white'
            }`}
            title={showInternet ? 'Hide Internet' : 'Show Internet'}
          >
            <GlobeAltIcon className="h-4 w-4 mr-1" />
            Internet
          </button>
        )}

        {/* Show/Hide Services Toggle */}
        {viewMode === 'canvas' && (
          <button
            onClick={() => setShowServices(!showServices)}
            className={`flex items-center px-3 py-2 rounded-lg border transition-colors ${
              showServices
                ? 'bg-gray-800 border-gray-700 text-gray-300 hover:text-white'
                : 'bg-orange-600/20 border-orange-600/50 text-orange-400'
            }`}
            title={showServices ? 'Hide Services' : 'Show Services'}
          >
            {showServices ? (
              <EyeIcon className="h-4 w-4 mr-1" />
            ) : (
              <EyeSlashIcon className="h-4 w-4 mr-1" />
            )}
            Services
          </button>
        )}

        {/* Pending Changes Indicator */}
        {pendingChanges?.count != null && pendingChanges.count > 0 && (
          <button
            onClick={() => applyAllChanges.mutate()}
            disabled={applyAllChanges.isPending}
            className="flex items-center gap-2 px-4 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors text-white disabled:opacity-50"
            title={`${pendingChanges.count} instance(s) with pending changes`}
          >
            <ExclamationTriangleIcon className="h-5 w-5" />
            <span className="font-medium">
              {applyAllChanges.isPending ? 'Applying...' : `Apply Changes (${pendingChanges.count})`}
            </span>
          </button>
        )}
        {pendingChanges?.count === 0 && (
          <div className="flex items-center gap-2 px-4 py-2 bg-green-600/20 rounded-lg border border-green-600/50 text-green-400">
            <CheckCircleIcon className="h-5 w-5" />
            <span className="text-sm">Config synced</span>
          </div>
        )}
        <button
          onClick={onRefresh}
          className="p-2 bg-gray-800 rounded-lg border border-gray-700 hover:bg-gray-700 transition-colors"
        >
          <ArrowPathIcon className="h-5 w-5 text-gray-300" />
        </button>
        <div className="relative">
          <button
            onClick={() => setShowAddMenu(!showAddMenu)}
            className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Add
          </button>
          {showAddMenu && (
            <div className="absolute right-0 mt-2 w-48 bg-gray-800 rounded-lg border border-gray-700 shadow-xl z-50">
              <a
                href="/traefik?add=true"
                className="block px-4 py-3 text-gray-300 hover:bg-gray-700 hover:text-white rounded-t-lg"
              >
                New Traefik Instance
              </a>
              <a
                href="/domains?add=true"
                className="block px-4 py-3 text-gray-300 hover:bg-gray-700 hover:text-white"
              >
                New Domain
              </a>
              <a
                href="/services?add=true"
                className="block px-4 py-3 text-gray-300 hover:bg-gray-700 hover:text-white rounded-b-lg"
              >
                New Service
              </a>
            </div>
          )}
        </div>
      </Panel>
    </>
  );
}
