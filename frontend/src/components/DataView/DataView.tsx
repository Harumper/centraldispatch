// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useMemo, type ReactNode } from 'react';
import DataViewHeader from './DataViewHeader';
import DataViewToolbar, { type ViewMode } from './DataViewToolbar';
import DataViewEmpty from './DataViewEmpty';
import DataViewGroup from './DataViewGroup';
import { SkeletonCard, Skeleton } from '../Skeleton';

const VALID_MODES: ViewMode[] = ['list', 'grid'];

function readViewMode(key: string): ViewMode {
  const stored = localStorage.getItem(`${key}-view`);
  return stored && VALID_MODES.includes(stored as ViewMode) ? (stored as ViewMode) : 'list';
}

interface GroupByConfig<T> {
  /** Extract the group key from an item */
  key: (item: T) => string;
  /** Display label for the group */
  label: (key: string, items: T[]) => string;
  /** Optional icon component for the group header */
  icon?: (key: string) => React.ComponentType<{ className?: string }>;
  /** Icon color */
  iconColor?: (key: string) => string;
  /** Border color for the group */
  borderColor?: (key: string) => string;
  /** Meta line for the group (2nd line text segments) */
  meta?: (key: string, items: T[]) => (string | React.ReactNode)[];
  /** Sort groups (by key). Default: alphabetical on label */
  sort?: (a: string, b: string) => number;
  /** Groups open by default? Default: true */
  defaultOpen?: boolean;
}

interface DataViewProps<T> {
  title: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  /** `tourId`: stable data-tour anchor for the guided tour (never a CSS selector). */
  addButton?: { label: string; to: string; tourId?: string };

  data: T[];
  isLoading: boolean;
  keyExtractor: (item: T) => string;

  renderListItem: (item: T) => ReactNode;
  renderGridItem: (item: T) => ReactNode;

  searchPlaceholder?: string;
  searchValue?: string;
  onSearch?: (query: string) => void;

  filterSlot?: ReactNode;
  headerExtra?: ReactNode;
  alertSlot?: ReactNode;

  /** Optional grouping — items are rendered inside collapsible sections */
  groupBy?: GroupByConfig<T>;

  emptyIcon?: React.ComponentType<{ className?: string }>;
  emptyText?: string;
  emptyHint?: string;

  viewKey: string;
}

export default function DataView<T>({
  title, subtitle, icon, addButton,
  data, isLoading, keyExtractor,
  renderListItem, renderGridItem,
  searchPlaceholder, searchValue, onSearch,
  filterSlot, headerExtra, alertSlot,
  groupBy,
  emptyIcon, emptyText, emptyHint,
  viewKey,
}: DataViewProps<T>) {
  const [viewMode, setViewMode] = useState<ViewMode>(() => readViewMode(viewKey));

  const handleViewChange = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem(`${viewKey}-view`, mode);
  };

  // Group data if groupBy is provided
  const groups = useMemo(() => {
    if (!groupBy || data.length === 0) return null;
    const map = new Map<string, T[]>();
    for (const item of data) {
      const k = groupBy.key(item);
      const arr = map.get(k);
      if (arr) arr.push(item);
      else map.set(k, [item]);
    }
    const entries = Array.from(map.entries());
    if (groupBy.sort) {
      entries.sort(([a], [b]) => groupBy.sort!(a, b));
    } else {
      entries.sort(([a, aItems], [b, bItems]) =>
        groupBy.label(a, aItems).localeCompare(groupBy.label(b, bItems))
      );
    }
    return entries;
  }, [data, groupBy]);

  const renderItems = (items: T[], mode: ViewMode) => {
    if (mode === 'grid') {
      return (
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((item) => (
            <div key={keyExtractor(item)}>{renderGridItem(item)}</div>
          ))}
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {items.map((item) => (
          <div key={keyExtractor(item)}>{renderListItem(item)}</div>
        ))}
      </div>
    );
  };

  const renderContent = () => {
    if (groups) {
      return (
        <div className="space-y-3">
          {groups.map(([gKey, items]) => (
            <DataViewGroup
              key={gKey}
              groupKey={gKey}
              label={groupBy!.label(gKey, items)}
              icon={groupBy!.icon?.(gKey)}
              iconColor={groupBy!.iconColor?.(gKey)}
              borderColor={groupBy!.borderColor?.(gKey)}
              meta={groupBy!.meta?.(gKey, items)}
              count={items.length}
              defaultOpen={groupBy!.defaultOpen ?? true}
            >
              {renderItems(items, viewMode)}
            </DataViewGroup>
          ))}
        </div>
      );
    }
    return renderItems(data, viewMode);
  };

  return (
    <div className="p-4 sm:p-8">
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
      ) : (
        renderContent()
      )}
    </div>
  );
}

export type { DataViewProps, GroupByConfig };
