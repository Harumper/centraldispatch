// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { MagnifyingGlassIcon, Bars3Icon, Squares2X2Icon } from '@heroicons/react/24/outline';

type ViewMode = 'list' | 'grid';

interface DataViewToolbarProps {
  searchValue?: string;
  onSearch?: (query: string) => void;
  searchPlaceholder?: string;
  filterSlot?: React.ReactNode;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

export default function DataViewToolbar({
  searchValue,
  onSearch,
  searchPlaceholder = 'Search...',
  filterSlot,
  viewMode,
  onViewModeChange,
}: DataViewToolbarProps) {
  const { t } = useTranslation('common');
  return (
    <div className="flex items-center gap-3 mb-6">
      {/* Search */}
      {onSearch && (
        <div className="relative flex-1 max-w-md">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-content-muted" />
          <input
            type="text"
            value={searchValue ?? ''}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full pl-10 pr-4 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary placeholder-content-muted focus:outline-none focus:ring-2 focus:ring-primary-500/50 text-sm"
          />
        </div>
      )}

      {/* Filter slot (dropdowns rendered by the page) */}
      {filterSlot}

      {/* Spacer */}
      <div className="flex-1" />

      {/* View toggle */}
      <div className="flex items-center border border-border rounded-lg overflow-hidden">
        <button
          onClick={() => onViewModeChange('list')}
          className={`p-2 transition-colors ${
            viewMode === 'list'
              ? 'bg-primary-600 text-white'
              : 'bg-surface-secondary text-content-secondary hover:text-content-primary'
          }`}
          title={t('common:view.list')}
        >
          <Bars3Icon className="h-4 w-4" />
        </button>
        <button
          onClick={() => onViewModeChange('grid')}
          className={`p-2 transition-colors ${
            viewMode === 'grid'
              ? 'bg-primary-600 text-white'
              : 'bg-surface-secondary text-content-secondary hover:text-content-primary'
          }`}
          title={t('common:view.grid')}
        >
          <Squares2X2Icon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export type { ViewMode };
