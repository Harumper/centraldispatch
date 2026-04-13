import { useState, type ReactNode } from 'react';
import DataViewHeader from './DataViewHeader';
import DataViewToolbar, { type ViewMode } from './DataViewToolbar';
import DataViewEmpty from './DataViewEmpty';
import { SkeletonCard, Skeleton } from '../Skeleton';

const VALID_MODES: ViewMode[] = ['list', 'grid'];

function readViewMode(key: string): ViewMode {
  const stored = localStorage.getItem(`${key}-view`);
  return stored && VALID_MODES.includes(stored as ViewMode) ? (stored as ViewMode) : 'list';
}

interface DataViewProps<T> {
  /** Page header */
  title: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  addButton?: { label: string; to: string };

  /** Data */
  data: T[];
  isLoading: boolean;
  keyExtractor: (item: T) => string;

  /** Render props for the two view modes */
  renderListItem: (item: T) => ReactNode;
  renderGridItem: (item: T) => ReactNode;

  /** Search (controlled by parent) */
  searchPlaceholder?: string;
  searchValue?: string;
  onSearch?: (query: string) => void;

  /** Filters (rendered by parent, placed in toolbar) */
  filterSlot?: ReactNode;

  /** Extra buttons next to the Add button (e.g. health check, CA download) */
  headerExtra?: ReactNode;

  /** Alert banner between header and toolbar (e.g. pending approvals) */
  alertSlot?: ReactNode;

  /** Empty state */
  emptyIcon?: React.ComponentType<{ className?: string }>;
  emptyText?: string;
  emptyHint?: string;

  /** localStorage key for view persistence */
  viewKey: string;
}

export default function DataView<T>({
  title,
  subtitle,
  icon,
  addButton,
  data,
  isLoading,
  keyExtractor,
  renderListItem,
  renderGridItem,
  searchPlaceholder,
  searchValue,
  onSearch,
  filterSlot,
  headerExtra,
  alertSlot,
  emptyIcon,
  emptyText,
  emptyHint,
  viewKey,
}: DataViewProps<T>) {
  const [viewMode, setViewMode] = useState<ViewMode>(() => readViewMode(viewKey));

  const handleViewChange = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem(`${viewKey}-view`, mode);
  };

  return (
    <div className="p-8">
      <DataViewHeader title={title} subtitle={subtitle} icon={icon} addButton={addButton} extra={headerExtra} />

      {alertSlot && <div className="mb-6">{alertSlot}</div>}

      <DataViewToolbar
        searchValue={searchValue}
        onSearch={onSearch}
        searchPlaceholder={searchPlaceholder}
        filterSlot={filterSlot}
        viewMode={viewMode}
        onViewModeChange={handleViewChange}
      />

      {isLoading ? (
        viewMode === 'grid' ? (
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="bg-surface-secondary rounded-xl p-5 border border-border">
                <div className="flex items-center gap-4">
                  <Skeleton className="h-10 w-10 rounded-lg flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-5 w-1/3" />
                    <Skeleton className="h-3 w-2/3" />
                  </div>
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        )
      ) : data.length === 0 ? (
        <DataViewEmpty
          icon={emptyIcon}
          text={emptyText ?? 'No items yet'}
          hint={emptyHint}
          addButton={addButton}
        />
      ) : viewMode === 'grid' ? (
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {data.map((item) => (
            <div key={keyExtractor(item)}>{renderGridItem(item)}</div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {data.map((item) => (
            <div key={keyExtractor(item)}>{renderListItem(item)}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export type { DataViewProps };
